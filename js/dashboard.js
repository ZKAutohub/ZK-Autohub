/**
 * ZK AUTOHUB — LIVE SUPABASE USER DASHBOARD
 * Zero hardcoded mock data.
 * Fetches & mutates profiles, vehicles, and service_bookings using the
 * authenticated user's Supabase session so Row Level Security (RLS) is respected.
 */

(function () {
  'use strict';

  let supabaseClient = null;
  let currentUser = null;
  let userProfile = null;
  let vehicles = [];
  let bookings = [];
  let currentFilter = 'all';
  let selectedBookingId = null;

  /* ==========================================================================
     1. HELPERS
     ========================================================================== */
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatINR(amount) {
    if (amount === null || amount === undefined || amount === '' || isNaN(Number(amount))) return '—';
    return '₹' + Number(amount).toLocaleString('en-IN');
  }

  function formatDate(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function getInitials(name, email) {
    const src = String(name || '').trim();
    if (src) {
      const parts = src.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      return src.slice(0, 2).toUpperCase();
    }
    return String(email || 'ZK').slice(0, 2).toUpperCase();
  }

  function normalizeStatusKey(status) {
    const s = String(status || 'pending').toLowerCase().trim();
    if (s.includes('complete') || s === 'done' || s === 'delivered' || s === 'closed') return 'completed';
    if (s.includes('progress') || s.includes('active') || s.includes('service') || s.includes('inspect') || s.includes('qc')) {
      return 'in_progress';
    }
    return 'pending';
  }

  function statusBadgeMeta(status) {
    const key = normalizeStatusKey(status);
    const label = status ? String(status) : 'Pending';
    if (key === 'completed') return { label, className: 'completed', key };
    if (key === 'in_progress') return { label, className: 'in-progress', key };
    return { label, className: 'pending', key };
  }

  function getVehicleLabel(v) {
    if (!v) return 'No vehicle registered yet';
    const make = v.make || v.brand || v.vehicle_make || '';
    const model = v.model || v.vehicle_model || '';
    const name = v.name || `${make} ${model}`.trim();
    return name || 'Vehicle';
  }

  function getVehicleReg(v) {
    if (!v) return '';
    return v.registration_number || v.reg_no || v.license_plate || v.plate_number || '';
  }

  function getBookingPrice(b) {
    const raw = b.estimated_price ?? b.estimated_cost ?? b.final_amount ?? b.total_price ?? b.amount ?? b.price;
    const n = Number(raw);
    return isNaN(n) ? 0 : n;
  }

  function getBookingDelivery(b) {
    return b.estimated_delivery_date || b.estimated_delivery || b.delivery_date || b.scheduled_date || b.preferred_date || null;
  }

  function getBookingTitle(b) {
    return b.service_type || b.service_category || b.title || b.service_name || 'Service Booking';
  }

  function getBookingNotes(b) {
    return b.notes || b.description || b.additional_notes || '';
  }

  function getBookingDivision(b) {
    return b.division || b.category || b.service_type || 'Workshop';
  }

  function getBookingCode(b) {
    if (b.job_id) return String(b.job_id);
    if (b.booking_code) return String(b.booking_code);
    if (b.id) return `#${String(b.id).slice(0, 8).toUpperCase()}`;
    return '—';
  }

  /* ==========================================================================
     2. PROFILE DROPDOWN, LOGOUT & VIEW SWITCHING
     ========================================================================== */
  const avatarBtn = document.getElementById('profile-avatar-btn');
  const profileDropdown = document.getElementById('profile-dropdown');
  const logoutBtn = document.getElementById('btn-logout');

  function setDropdownOpen(isOpen) {
    if (!avatarBtn || !profileDropdown) return;
    profileDropdown.classList.toggle('open', isOpen);
    avatarBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    profileDropdown.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
  }

  if (avatarBtn && profileDropdown) {
    avatarBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setDropdownOpen(!profileDropdown.classList.contains('open'));
    });
    document.addEventListener('click', (e) => {
      if (!profileDropdown.contains(e.target) && !avatarBtn.contains(e.target)) {
        setDropdownOpen(false);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        if (supabaseClient) await supabaseClient.auth.signOut();
      } catch (e) {}
      window.location.href = 'index.html';
    });
  }

  const navLinks = document.querySelectorAll('.dash-nav-link');
  const viewDashboard = document.getElementById('view-dashboard');
  const viewPrevious = document.getElementById('view-previous');
  const logoLink = document.getElementById('dash-logo-link');
  const backToDashBtn = document.getElementById('btn-back-to-dashboard');

  function switchView(viewName, updateHash = true) {
    const target = viewName === 'previous' ? 'previous' : 'dashboard';
    if (viewDashboard) viewDashboard.classList.toggle('active', target === 'dashboard');
    if (viewPrevious) viewPrevious.classList.toggle('active', target === 'previous');
    navLinks.forEach(link => link.classList.toggle('active', link.getAttribute('data-view') === target));

    if (updateHash && history.replaceState) {
      history.replaceState(null, '', `#${target}`);
    }
    setDropdownOpen(false);
    if (target === 'dashboard') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(link.getAttribute('data-view'));
    });
  });

  if (logoLink) {
    logoLink.addEventListener('click', (e) => {
      e.preventDefault();
      switchView('dashboard');
    });
  }

  if (backToDashBtn) {
    backToDashBtn.addEventListener('click', () => switchView('dashboard'));
  }

  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.replace('#', '');
    switchView(hash === 'previous' ? 'previous' : 'dashboard', false);
  });

  /* ==========================================================================
     3. RENDER PROFILE & SUMMARY METRICS
     ========================================================================== */
  function renderProfileHeader() {
    const email = (userProfile && userProfile.email) || (currentUser && currentUser.email) || '';
    const fullName = (userProfile && userProfile.full_name) ||
      (currentUser && currentUser.user_metadata && currentUser.user_metadata.full_name) ||
      (email ? email.split('@')[0] : 'Driver');
    const firstName = fullName.split(/\s+/)[0] || 'DRIVER';
    const initials = getInitials(fullName, email);

    const greetingEl = document.getElementById('dash-user-greeting');
    const dropdownNameEl = document.getElementById('dropdown-user-name');
    const dropdownEmailEl = document.getElementById('dropdown-user-email');
    const avatarInitialsEl = document.getElementById('profile-avatar-initials');
    const dropdownInitialsEl = document.getElementById('dropdown-avatar-initials');

    if (greetingEl) greetingEl.textContent = firstName.toUpperCase();
    if (dropdownNameEl) dropdownNameEl.textContent = fullName;
    if (dropdownEmailEl) dropdownEmailEl.textContent = email;
    if (dropdownInitialsEl) dropdownInitialsEl.textContent = initials;
    if (avatarInitialsEl) avatarInitialsEl.textContent = initials;
  }

  function getActiveBookings() {
    return bookings.filter(b => normalizeStatusKey(b.status) !== 'completed');
  }

  function getCompletedBookings() {
    return bookings.filter(b => normalizeStatusKey(b.status) === 'completed');
  }

  function renderSummaryMetrics() {
    const vehicleEl = document.getElementById('dash-vehicle-name');
    const jobIdEl = document.getElementById('dash-job-id');
    const statusEl = document.getElementById('metric-status');
    const statusNoteEl = document.getElementById('metric-status-note');
    const deliveryEl = document.getElementById('metric-delivery');
    const deliveryNoteEl = document.getElementById('metric-delivery-note');
    const priceEl = document.getElementById('metric-price');
    const totalEl = document.getElementById('dash-work-total');
    const itemsCountEl = document.getElementById('dash-items-count');

    const activeList = getActiveBookings();
    const primaryBooking = activeList.find(b => b.id === selectedBookingId) || activeList[0] || null;
    const primaryVehicle = (primaryBooking && primaryBooking.vehicle_id)
      ? vehicles.find(v => v.id === primaryBooking.vehicle_id) || vehicles[0]
      : vehicles[0] || null;

    if (vehicleEl) {
      if (primaryVehicle) {
        const reg = getVehicleReg(primaryVehicle);
        vehicleEl.textContent = reg ? `${getVehicleLabel(primaryVehicle)} (${reg})` : getVehicleLabel(primaryVehicle);
      } else {
        vehicleEl.textContent = 'No vehicle registered yet';
      }
    }

    if (jobIdEl) {
      jobIdEl.textContent = primaryBooking ? getBookingCode(primaryBooking) : 'No active booking';
    }

    if (statusEl) statusEl.textContent = primaryBooking ? (primaryBooking.status || 'Pending') : 'No Active Service';
    if (statusNoteEl) {
      statusNoteEl.textContent = primaryBooking
        ? getBookingTitle(primaryBooking)
        : 'Book a service to track live workshop status';
    }

    const estDelivery = primaryBooking ? getBookingDelivery(primaryBooking) : null;
    if (deliveryEl) deliveryEl.textContent = estDelivery ? formatDate(estDelivery) : '—';
    if (deliveryNoteEl) {
      deliveryNoteEl.textContent = estDelivery ? 'Target handover date' : 'Scheduled after booking confirmation';
    }

    const activeTotal = activeList.reduce((sum, b) => sum + getBookingPrice(b), 0);
    if (priceEl) priceEl.textContent = activeList.length ? formatINR(activeTotal) : '—';
    if (totalEl) totalEl.textContent = formatINR(activeTotal);
    if (itemsCountEl) {
      itemsCountEl.textContent = `${activeList.length} active booking${activeList.length === 1 ? '' : 's'}`;
    }
  }

  /* ==========================================================================
     4. RENDER LOADING / ERROR / EMPTY STATES & LISTS
     ========================================================================== */
  function renderLoadingState() {
    const listContainer = document.getElementById('dash-work-list');
    const historyContainer = document.getElementById('dash-history-list');
    const html = `
      <div class="state-box">
        <div class="loader-spinner" style="width:28px;height:28px;border-width:2.5px;"></div>
        <span class="state-box-desc">Loading live records from Supabase...</span>
      </div>
    `;
    if (listContainer) listContainer.innerHTML = html;
    if (historyContainer) historyContainer.innerHTML = html;
  }

  function renderErrorState(message) {
    const listContainer = document.getElementById('dash-work-list');
    const historyContainer = document.getElementById('dash-history-list');
    const html = `
      <div class="state-box state-box-error">
        <span class="state-box-title">Could not load your data</span>
        <p class="state-box-desc">${escapeHtml(message)}</p>
        <button type="button" class="btn btn-outline btn-sm" data-retry-load>Retry</button>
      </div>
    `;
    if (listContainer) listContainer.innerHTML = html;
    if (historyContainer) historyContainer.innerHTML = html;

    document.querySelectorAll('[data-retry-load]').forEach(btn => {
      btn.addEventListener('click', loadDashboardData);
    });
  }

  function renderEmptyWorkState(container) {
    container.innerHTML = `
      <div class="state-box">
        <span class="state-box-title">No Data Present</span>
        <p class="state-box-desc">
          ${vehicles.length === 0
            ? 'Add your first vehicle or create a service booking below to track it directly in your dashboard.'
            : 'No active service bookings found. Book a service to track live workshop status.'}
        </p>
        <div style="display:flex; gap:10px; flex-wrap:wrap; justify-content:center; margin-top:4px;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-show-add-vehicle">+ Add Vehicle</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-show-book-service">+ Book Service</button>
        </div>
        <div id="dash-inline-action-form" style="width:100%; max-width:560px; margin-top:12px;"></div>
      </div>
    `;

    const addVehBtn = document.getElementById('btn-show-add-vehicle');
    const bookBtn = document.getElementById('btn-show-book-service');
    if (addVehBtn) addVehBtn.addEventListener('click', showAddVehicleForm);
    if (bookBtn) bookBtn.addEventListener('click', showBookServiceForm);
  }

  function showAddVehicleForm() {
    const slot = document.getElementById('dash-inline-action-form');
    if (!slot) return;
    slot.innerHTML = `
      <form id="dash-add-vehicle-form" class="dash-quick-form" style="text-align:left; margin-top:8px;">
        <div class="form-group">
          <label class="form-label" for="dv-make">Make / Brand</label>
          <input type="text" id="dv-make" class="form-input" placeholder="e.g. Mercedes-Benz" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="dv-model">Model</label>
          <input type="text" id="dv-model" class="form-input" placeholder="e.g. GLC 300" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="dv-reg">Registration No.</label>
          <input type="text" id="dv-reg" class="form-input" placeholder="MH 20 XX 0000" required>
        </div>
        <div class="form-group">
          <label class="form-label" for="dv-year">Year</label>
          <input type="number" id="dv-year" class="form-input" min="1990" max="2030" placeholder="2024">
        </div>
        <div id="dv-error" class="auth-inline-alert full" style="display:none; margin:0;"></div>
        <div class="full" style="display:flex; justify-content:flex-end; gap:8px;">
          <button type="submit" class="btn btn-primary btn-sm">Save Vehicle</button>
        </div>
      </form>
    `;

    const form = document.getElementById('dash-add-vehicle-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('dv-error');
      errEl.style.display = 'none';
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Saving...';

      try {
        const make = document.getElementById('dv-make').value.trim();
        const model = document.getElementById('dv-model').value.trim();
        const reg = document.getElementById('dv-reg').value.trim();
        const yearVal = parseInt(document.getElementById('dv-year').value, 10);

        const payload = {
          user_id: currentUser.id,
          make,
          model,
          registration_number: reg
        };
        if (!isNaN(yearVal)) payload.year = yearVal;

        const { error } = await supabaseClient.from('vehicles').insert(payload);
        if (error) throw error;
        await loadDashboardData();
      } catch (err) {
        errEl.textContent = err && err.message ? err.message : 'Unable to save vehicle.';
        errEl.style.display = 'block';
        btn.disabled = false;
        btn.textContent = 'Save Vehicle';
      }
    });
  }

  function showBookServiceForm() {
    const slot = document.getElementById('dash-inline-action-form');
    if (!slot) return;
    const vehOptions = vehicles.map(v =>
      `<option value="${escapeHtml(v.id)}">${escapeHtml(getVehicleLabel(v))} ${escapeHtml(getVehicleReg(v))}</option>`
    ).join('');

    slot.innerHTML = `
      <form id="dash-book-service-form" class="dash-quick-form" style="text-align:left; margin-top:8px;">
        <div class="form-group">
          <label class="form-label" for="db-service">Service Type</label>
          <select id="db-service" class="form-select" required>
            <option value="Service & Repair">Service &amp; Repair</option>
            <option value="Detailing Studio">Detailing Studio</option>
            <option value="Tyres & Wheels">Tyres &amp; Wheels</option>
            <option value="Diagnostics">Diagnostics</option>
            <option value="Spares & Accessories">Spares &amp; Accessories</option>
            <option value="Denting & Painting">Denting &amp; Painting</option>
          </select>
        </div>
        ${vehicles.length > 0 ? `
          <div class="form-group">
            <label class="form-label" for="db-vehicle">Vehicle</label>
            <select id="db-vehicle" class="form-select">${vehOptions}</select>
          </div>
        ` : ''}
        <div class="form-group full">
          <label class="form-label" for="db-notes">Notes</label>
          <textarea id="db-notes" class="form-textarea" rows="2" placeholder="Describe what your vehicle needs..."></textarea>
        </div>
        <div id="db-error" class="auth-inline-alert full" style="display:none; margin:0;"></div>
        <div class="full" style="display:flex; justify-content:flex-end; gap:8px;">
          <button type="submit" class="btn btn-primary btn-sm">Submit Booking</button>
        </div>
      </form>
    `;

    const form = document.getElementById('dash-book-service-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('db-error');
      errEl.style.display = 'none';
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Submitting...';

      try {
        const payload = {
          user_id: currentUser.id,
          service_type: document.getElementById('db-service').value,
          notes: document.getElementById('db-notes').value.trim(),
          status: 'Pending'
        };
        const vehSelect = document.getElementById('db-vehicle');
        if (vehSelect && vehSelect.value) payload.vehicle_id = vehSelect.value;

        const { error } = await supabaseClient.from('service_bookings').insert(payload);
        if (error) throw error;
        await loadDashboardData();
      } catch (err) {
        errEl.textContent = err && err.message ? err.message : 'Unable to submit booking.';
        errEl.style.display = 'block';
        btn.disabled = false;
        btn.textContent = 'Submit Booking';
      }
    });
  }

  function renderWorkList() {
    const listContainer = document.getElementById('dash-work-list');
    if (!listContainer) return;

    const active = getActiveBookings();
    const filtered = active.filter(item => {
      if (currentFilter === 'all') return true;
      return normalizeStatusKey(item.status) === currentFilter;
    });

    if (active.length === 0) {
      renderEmptyWorkState(listContainer);
      return;
    }

    if (filtered.length === 0) {
      listContainer.innerHTML = `<div class="state-box"><span class="state-box-desc">No bookings match this status filter.</span></div>`;
      return;
    }

    listContainer.innerHTML = filtered.map(b => {
      const meta = statusBadgeMeta(b.status);
      const isSelected = b.id === selectedBookingId ? ' selected' : '';
      const price = getBookingPrice(b);
      return `
        <button type="button" class="dash-work-item${isSelected}" data-booking-id="${escapeHtml(b.id)}">
          <div class="dash-work-item-meta">
            <span class="dash-status-pill ${meta.className}">${escapeHtml(meta.label)}</span>
            <span class="dash-division-tag">${escapeHtml(getBookingDivision(b))}</span>
          </div>
          <div class="dash-work-item-body">
            <div class="dash-work-item-title">${escapeHtml(getBookingTitle(b))}</div>
            <div class="dash-work-item-desc">${escapeHtml(getBookingNotes(b) || 'No additional notes yet.')}</div>
          </div>
          <div class="dash-work-item-right">
            <span class="dash-work-price">${price > 0 ? formatINR(price) : 'TBD'}</span>
            <span class="dash-work-view-hint">Inspect in 3D ↑</span>
          </div>
        </button>
      `;
    }).join('');

    listContainer.querySelectorAll('.dash-work-item').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedBookingId = btn.getAttribute('data-booking-id');
        renderSummaryMetrics();
        listContainer.querySelectorAll('.dash-work-item').forEach(el => {
          el.classList.toggle('selected', el.getAttribute('data-booking-id') === selectedBookingId);
        });

        const booking = active.find(b => String(b.id) === String(selectedBookingId));
        const div = booking ? getBookingDivision(booking).toLowerCase() : '';
        const targetBtnId = div.includes('tyre') || div.includes('wheel') ? 'btn-side-view' : 'btn-front-view';
        const camBtn = document.getElementById(targetBtnId);
        if (camBtn) camBtn.click();

        const stageEl = document.getElementById('dash-3d-stage');
        if (stageEl) {
          const rect = stageEl.getBoundingClientRect();
          if (rect.top < 60 || rect.bottom > window.innerHeight + 60) {
            stageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      });
    });
  }

  function renderPreviousServices() {
    const listEl = document.getElementById('dash-history-list');
    const totalVisitsEl = document.getElementById('prev-total-visits');
    const lastDateEl = document.getElementById('prev-last-date');
    const totalSpendEl = document.getElementById('prev-total-spend');

    const completed = getCompletedBookings();
    const totalSpend = completed.reduce((s, b) => s + getBookingPrice(b), 0);

    if (totalVisitsEl) totalVisitsEl.textContent = String(completed.length);
    if (lastDateEl) {
      lastDateEl.textContent = completed.length
        ? formatDate(getBookingDelivery(completed[0]) || completed[0].updated_at || completed[0].created_at)
        : '—';
    }
    if (totalSpendEl) totalSpendEl.textContent = formatINR(totalSpend);

    if (!listEl) return;

    if (completed.length === 0) {
      listEl.innerHTML = `
        <div class="state-box">
          <span class="state-box-title">No Data Present</span>
          <p class="state-box-desc">Completed service records will appear here once your bookings are finished.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = completed.map(b => {
      const price = getBookingPrice(b);
      const dateStr = formatDate(getBookingDelivery(b) || b.updated_at || b.created_at);
      return `
        <article class="dash-history-card">
          <div class="dash-history-summary" style="cursor:default;">
            <div class="dash-history-left">
              <div class="dash-history-meta">
                <span class="dash-status-pill completed">${escapeHtml(b.status || 'Completed')}</span>
                <span>${escapeHtml(getBookingCode(b))}</span>
                <span>•</span>
                <span>${escapeHtml(dateStr)}</span>
              </div>
              <h3 class="dash-history-title">${escapeHtml(getBookingTitle(b))}</h3>
              <p style="font-size:0.84rem; color:var(--color-text-secondary);">${escapeHtml(getBookingNotes(b) || 'Completed service record.')}</p>
            </div>
            <div class="dash-history-right">
              <div class="dash-history-amount">
                <strong>${price > 0 ? formatINR(price) : '—'}</strong>
                <span>${escapeHtml(getBookingDivision(b))}</span>
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  document.querySelectorAll('.dash-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentFilter = btn.getAttribute('data-filter') || 'all';
      document.querySelectorAll('.dash-filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderWorkList();
    });
  });

  /* ==========================================================================
     5. LIVE SUPABASE DATA FETCH (RLS-enforced via authenticated session)
     ========================================================================== */
  async function loadDashboardData() {
    renderLoadingState();

    try {
      const [profileRes, vehiclesRes, bookingsRes] = await Promise.all([
        supabaseClient.from('profiles').select('*').eq('id', currentUser.id).maybeSingle(),
        supabaseClient.from('vehicles').select('*').eq('user_id', currentUser.id),
        supabaseClient.from('service_bookings').select('*').eq('user_id', currentUser.id)
      ]);

      if (profileRes.error && profileRes.error.code !== 'PGRST116') {
        throw profileRes.error;
      }
      if (vehiclesRes.error) throw vehiclesRes.error;
      if (bookingsRes.error) throw bookingsRes.error;

      userProfile = profileRes.data || null;
      vehicles = Array.isArray(vehiclesRes.data) ? vehiclesRes.data : [];
      bookings = Array.isArray(bookingsRes.data) ? bookingsRes.data : [];

      const active = getActiveBookings();
      if (!selectedBookingId && active.length > 0) {
        selectedBookingId = active[0].id;
      }

      renderProfileHeader();
      renderSummaryMetrics();
      renderWorkList();
      renderPreviousServices();
    } catch (err) {
      console.error('[ZK Dashboard Load Error]', err);
      renderErrorState(err && err.message ? err.message : 'Unable to fetch records from Supabase.');
    }
  }

  async function init() {
    renderLoadingState();
    try {
      supabaseClient = await window.zkSupabase.getClient();
      const { data: sessionData, error } = await supabaseClient.auth.getSession();
      if (error) throw error;

      if (!sessionData || !sessionData.session || !sessionData.session.user) {
        window.location.replace('index.html?auth=login');
        return;
      }

      currentUser = sessionData.session.user;
      renderProfileHeader();
      await loadDashboardData();

      if (window.location.hash.replace('#', '') === 'previous') {
        switchView('previous', false);
      }
    } catch (err) {
      console.error('[ZK Dashboard Auth Guard Error]', err);
      renderErrorState(err && err.message ? err.message : 'Authentication check failed.');
    }
  }

  init();
})();
