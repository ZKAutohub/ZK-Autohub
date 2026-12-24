/**
 * ZK AUTOHUB — LIVE SUPABASE USER DASHBOARD
 * Zero hardcoded mock data.
 *
 * Syncs directly with the real Supabase schema:
 *   - public.profiles         (id = auth.uid())
 *   - public.vehicles         (owner_id = auth.uid())
 *   - public.service_bookings (customer_id = auth.uid())
 *
 * Reads the same zk_meta:1 structured payload written by the Admin Service Center
 * (tasks with Pending / On Going / Done statuses, charges, estimated delivery, notes).
 */

(function () {
  'use strict';

  const ZK_META_KEY = 'zk_meta';

  let supabaseClient = null;
  let currentUser = null;
  let userProfile = null;
  let vehicles = [];
  let bookings = [];
  let selectedVehicleId = null;
  let currentFilter = 'all';

  /* ==========================================================================
     1. HELPERS & SHARED META PARSER (matches js/admin.js)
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

  function formatDateTimeDisplay(val) {
    if (!val) return '—';
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) {
      const d = new Date(str);
      if (!isNaN(d.getTime())) {
        return d.toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });
      }
    }
    return formatDate(str);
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

  const SERVICE_TYPE_LABELS = {
    service: 'Service & Repair',
    detailing: 'Detailing Studio',
    diagnostics: 'Diagnostics',
    spares: 'Spares & Accessories',
    denting_painting: 'Denting & Painting'
  };

  function serviceTypeLabel(val) {
    const k = String(val || '').trim().toLowerCase();
    return SERVICE_TYPE_LABELS[k] || val || 'Service & Repair';
  }

  function normalizeServiceStatus(status, bookingObj = null) {
    const metaWf = bookingObj ? parseBookingMeta(bookingObj).workflow_status : '';
    const wfKey = String(metaWf || '').trim().toLowerCase();
    if (wfKey === 'delivered') return 'Delivered';
    if (wfKey === 'completed') return 'Completed';
    if (wfKey === 'in progress' || wfKey === 'in_progress') return 'In Progress';
    if (wfKey === 'waiting' || wfKey === 'pending') return 'Waiting';

    const s = String(status || '').trim().toLowerCase();
    if (s === 'delivered') return 'Delivered';
    if (s.includes('complete') || s === 'closed' || s === 'done') return 'Completed';
    if (s.includes('progress') || s === 'in_progress' || s === 'active' || s === 'inspection' || s === 'qc check') return 'In Progress';
    return 'Waiting';
  }

  function normalizeTaskStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    if (s === 'done' || s === 'completed') return 'done';
    if (s === 'ongoing' || s === 'on going' || s === 'in progress') return 'ongoing';
    return 'pending';
  }

  function taskStatusLabel(status) {
    const k = normalizeTaskStatus(status);
    if (k === 'done') return 'Done';
    if (k === 'ongoing') return 'On Going';
    return 'Pending';
  }

  function statusPillClass(status) {
    const norm = normalizeServiceStatus(status);
    if (norm === 'Completed' || norm === 'Delivered') return 'completed';
    if (norm === 'In Progress') return 'in-progress';
    return 'pending';
  }

  function parseBookingMeta(b) {
    const fallback = {
      workflow_status: '',
      work_title: '',
      tasks: [],
      charges: 0,
      estimated_delivery: (b && (b.estimated_delivery_date || b.estimated_delivery || b.delivery_date || b.preferred_date)) || '',
      note: ''
    };
    if (!b || !b.notes) return fallback;
    const raw = String(b.notes).trim();
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed[ZK_META_KEY] === 1) {
          return {
            workflow_status: typeof parsed.workflow_status === 'string' ? parsed.workflow_status.trim() : '',
            work_title: typeof parsed.work_title === 'string' ? parsed.work_title.trim() : '',
            tasks: Array.isArray(parsed.tasks)
              ? parsed.tasks
                .filter(t => t && String(t.title || '').trim())
                .map(t => ({ title: String(t.title).trim(), status: normalizeTaskStatus(t.status) }))
              : [],
            charges: Number.isFinite(Number(parsed.charges)) ? Number(parsed.charges) : 0,
            estimated_delivery: typeof parsed.estimated_delivery === 'string' && parsed.estimated_delivery.trim()
              ? parsed.estimated_delivery.trim()
              : fallback.estimated_delivery,
            note: typeof parsed.note === 'string' ? parsed.note : '',
            payment_method: typeof parsed.payment_method === 'string' ? parsed.payment_method.trim() : '',
            payment_status: typeof parsed.payment_status === 'string' ? parsed.payment_status.trim() : '',
            delivered_at: typeof parsed.delivered_at === 'string' ? parsed.delivered_at.trim() : ''
          };
        }
      } catch (e) {}
    }
    return { ...fallback, note: raw };
  }

  function getVehicleLabel(v) {
    if (!v) return 'No vehicle registered yet';
    const make = v.make || v.brand || v.vehicle_make || '';
    const model = v.model || v.vehicle_model || '';
    return v.name || `${make} ${model}`.trim() || 'Vehicle';
  }

  function getVehicleReg(v) {
    if (!v) return '';
    return v.registration_number || v.reg_no || v.license_plate || '';
  }

  function getBookingPrice(b) {
    if (!b) return 0;
    const raw = b.final_amount ?? b.estimated_price ?? b.estimated_cost ?? b.total_price ?? b.amount ?? b.price;
    if (raw !== undefined && raw !== null && raw !== '') {
      const n = Number(raw);
      if (!isNaN(n)) return n;
    }
    return parseBookingMeta(b).charges || 0;
  }

  function getBookingTitle(b) {
    const meta = parseBookingMeta(b);
    if (meta.work_title) return meta.work_title;
    return serviceTypeLabel(b.service_type || b.service_category || b.title || b.service_name);
  }

  function getBookingCode(b) {
    if (b.job_id) return String(b.job_id);
    if (b.booking_code) return String(b.booking_code);
    if (b.id) return `#${String(b.id).slice(0, 8).toUpperCase()}`;
    return '—';
  }

  function getActiveBookingForVehicle(vehicleId) {
    if (!vehicleId) return null;
    const matching = bookings
      .filter(b => b.vehicle_id === vehicleId && normalizeServiceStatus(b.status, b) !== 'Delivered')
      .sort((a, b) => new Date(b.created_at || b.preferred_date || 0) - new Date(a.created_at || a.preferred_date || 0));
    return matching[0] || null;
  }

  function getSelectedVehicle() {
    if (!vehicles.length) return null;
    return vehicles.find(v => v.id === selectedVehicleId) || vehicles[0];
  }

  function getDeliveredBookings() {
    return bookings
      .filter(b => normalizeServiceStatus(b.status, b) === 'Delivered')
      .sort((a, b) => new Date(b.created_at || b.preferred_date || 0) - new Date(a.created_at || a.preferred_date || 0));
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
  const viewCarDetails = document.getElementById('view-car-details');
  const viewPrevious = document.getElementById('view-previous');
  const logoLink = document.getElementById('dash-logo-link');
  const backToDashBtn = document.getElementById('btn-back-to-dashboard');

  function switchView(viewName, updateHash = true) {
    const valid = ['dashboard', 'car-details', 'previous'];
    const target = valid.includes(viewName) ? viewName : 'dashboard';
    if (viewDashboard) viewDashboard.classList.toggle('active', target === 'dashboard');
    if (viewCarDetails) viewCarDetails.classList.toggle('active', target === 'car-details');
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
    switchView(hash, false);
  });

  /* ==========================================================================
     3. ADD VEHICLE MODAL (Multiple vehicles per user -> public.vehicles.owner_id)
     ========================================================================== */
  const vehModalOverlay = document.getElementById('dash-vehicle-modal-overlay');
  const vehModalClose = document.getElementById('dash-veh-modal-close');
  const vehModalCancel = document.getElementById('dash-veh-modal-cancel');
  const vehModalSave = document.getElementById('dash-veh-modal-save');
  const vehModalErr = document.getElementById('dash-veh-modal-err');
  const openAddVehBtn = document.getElementById('btn-open-add-vehicle');

  function openAddVehicleModal() {
    if (!vehModalOverlay) return;
    const form = document.getElementById('dash-modal-vehicle-form');
    if (form) form.reset();
    if (vehModalErr) {
      vehModalErr.textContent = '';
      vehModalErr.style.display = 'none';
    }
    vehModalOverlay.classList.add('open');
    vehModalOverlay.setAttribute('aria-hidden', 'false');
    const makeInp = document.getElementById('dmv-make');
    if (makeInp) setTimeout(() => makeInp.focus(), 60);
  }

  function closeAddVehicleModal() {
    if (!vehModalOverlay) return;
    vehModalOverlay.classList.remove('open');
    vehModalOverlay.setAttribute('aria-hidden', 'true');
  }

  if (openAddVehBtn) openAddVehBtn.addEventListener('click', openAddVehicleModal);
  if (vehModalClose) vehModalClose.addEventListener('click', closeAddVehicleModal);
  if (vehModalCancel) vehModalCancel.addEventListener('click', closeAddVehicleModal);
  if (vehModalOverlay) {
    vehModalOverlay.addEventListener('click', (e) => {
      if (e.target === vehModalOverlay) closeAddVehicleModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && vehModalOverlay.classList.contains('open')) closeAddVehicleModal();
    });
  }

  if (vehModalSave) {
    vehModalSave.addEventListener('click', async () => {
      if (vehModalErr) {
        vehModalErr.textContent = '';
        vehModalErr.style.display = 'none';
      }

      const make = (document.getElementById('dmv-make')?.value || '').trim();
      const model = (document.getElementById('dmv-model')?.value || '').trim();
      const registration_number = (document.getElementById('dmv-reg')?.value || '').trim().toUpperCase();
      const yearRaw = (document.getElementById('dmv-year')?.value || '').trim();
      const fuel_type = (document.getElementById('dmv-fuel')?.value || '').trim();

      if (!make || !model || !registration_number) {
        if (vehModalErr) {
          vehModalErr.textContent = 'Please enter make, model, and registration number.';
          vehModalErr.style.display = 'block';
        }
        return;
      }

      vehModalSave.disabled = true;
      vehModalSave.textContent = 'Saving...';

      try {
        const payload = {
          owner_id: currentUser.id,
          make,
          model,
          registration_number
        };
        if (yearRaw) {
          const yearVal = parseInt(yearRaw, 10);
          if (!isNaN(yearVal) && yearVal >= 1950 && yearVal <= 2100) {
            payload.year = yearVal;
          }
        }
        if (fuel_type) payload.fuel_type = fuel_type.toLowerCase();

        const { data: created, error } = await supabaseClient
          .from('vehicles')
          .insert(payload)
          .select('*')
          .single();

        if (error) throw error;

        if (created && created.id) {
          selectedVehicleId = created.id;
        }
        closeAddVehicleModal();
        await loadDashboardData();
      } catch (err) {
        console.error('[ZK Dashboard Add Vehicle Error]', err);
        if (vehModalErr) {
          vehModalErr.textContent = (err && err.message) || 'Unable to save vehicle. Please try again.';
          vehModalErr.style.display = 'block';
        }
      } finally {
        vehModalSave.disabled = false;
        vehModalSave.textContent = 'Save Vehicle';
      }
    });
  }

  /* ==========================================================================
     4. RENDER PROFILE HEADER, VEHICLE DROPDOWN & SUMMARY METRICS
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

  function renderVehicleDropdown() {
    const wrap = document.getElementById('dash-vehicle-selector-wrap');
    const select = document.getElementById('dash-vehicle-select');
    if (!wrap || !select) return;

    if (!vehicles.length) {
      wrap.style.display = 'none';
      select.innerHTML = '';
      return;
    }

    if (!selectedVehicleId || !vehicles.some(v => v.id === selectedVehicleId)) {
      // Prefer a vehicle that is currently at the Service Center
      const activeVeh = vehicles.find(v => Boolean(getActiveBookingForVehicle(v.id)));
      selectedVehicleId = activeVeh ? activeVeh.id : vehicles[0].id;
    }

    wrap.style.display = 'flex';
    select.innerHTML = vehicles.map(v => {
      const reg = getVehicleReg(v);
      const active = getActiveBookingForVehicle(v.id);
      const tag = active ? ` • ${normalizeServiceStatus(active.status, active)}` : '';
      return `<option value="${escapeHtml(v.id)}"${v.id === selectedVehicleId ? ' selected' : ''}>${escapeHtml(getVehicleLabel(v))}${reg ? ' (' + escapeHtml(reg) + ')' : ''}${escapeHtml(tag)}</option>`;
    }).join('');
  }

  const vehicleSelectEl = document.getElementById('dash-vehicle-select');
  if (vehicleSelectEl) {
    vehicleSelectEl.addEventListener('change', (e) => {
      selectedVehicleId = e.target.value;
      renderSummaryMetrics();
      renderWorkList();
    });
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

    const selectedVeh = getSelectedVehicle();
    const activeBooking = selectedVeh ? getActiveBookingForVehicle(selectedVeh.id) : null;

    if (vehicleEl) {
      if (selectedVeh) {
        const reg = getVehicleReg(selectedVeh);
        vehicleEl.textContent = reg ? `${getVehicleLabel(selectedVeh)} (${reg})` : getVehicleLabel(selectedVeh);
      } else {
        vehicleEl.textContent = 'No vehicle registered yet';
      }
    }

    if (!selectedVeh) {
      if (jobIdEl) jobIdEl.textContent = 'No vehicle added';
      if (statusEl) statusEl.textContent = 'No Vehicle';
      if (statusNoteEl) statusNoteEl.textContent = 'Go to Car Details to register your vehicle';
      if (deliveryEl) deliveryEl.textContent = '—';
      if (deliveryNoteEl) deliveryNoteEl.textContent = 'Available once at Service Center';
      if (priceEl) priceEl.textContent = '—';
      if (totalEl) totalEl.textContent = '₹0';
      if (itemsCountEl) itemsCountEl.textContent = '0 tasks';
      return;
    }

    if (!activeBooking) {
      if (jobIdEl) jobIdEl.textContent = 'Not at Service Center';
      if (statusEl) statusEl.textContent = 'Not in Service';
      if (statusNoteEl) statusNoteEl.textContent = 'Vehicle is not at Service Center yet';
      if (deliveryEl) deliveryEl.textContent = '—';
      if (deliveryNoteEl) deliveryNoteEl.textContent = 'Scheduled once checked into Service Center';
      if (priceEl) priceEl.textContent = '—';
      if (totalEl) totalEl.textContent = '₹0';
      if (itemsCountEl) itemsCountEl.textContent = '0 active tasks';
      return;
    }

    const meta = parseBookingMeta(activeBooking);
    const status = normalizeServiceStatus(activeBooking.status, activeBooking);
    const price = getBookingPrice(activeBooking);
    const doneCount = meta.tasks.filter(t => t.status === 'done').length;

    if (jobIdEl) jobIdEl.textContent = getBookingCode(activeBooking);
    if (statusEl) statusEl.textContent = status;
    if (statusNoteEl) statusNoteEl.textContent = getBookingTitle(activeBooking);
    if (deliveryEl) {
      deliveryEl.textContent = meta.estimated_delivery
        ? formatDateTimeDisplay(meta.estimated_delivery)
        : (activeBooking.preferred_date ? formatDate(activeBooking.preferred_date) : '—');
    }
    if (deliveryNoteEl) deliveryNoteEl.textContent = 'Estimated handover time';
    if (priceEl) priceEl.textContent = price > 0 ? formatINR(price) : 'TBD';
    if (totalEl) totalEl.textContent = price > 0 ? formatINR(price) : '₹0';
    if (itemsCountEl) {
      itemsCountEl.textContent = meta.tasks.length
        ? `${doneCount}/${meta.tasks.length} tasks done`
        : 'Service in progress';
    }
  }

  /* ==========================================================================
     5. RENDER LOADING / ERROR / WORK LIST / CAR DETAILS / PREVIOUS SERVICES
     ========================================================================== */
  function renderLoadingState() {
    const workEl = document.getElementById('dash-work-list');
    const carsEl = document.getElementById('dash-cars-list');
    const historyEl = document.getElementById('dash-history-list');
    const html = `
      <div class="state-box">
        <div class="loader-spinner" style="width:28px;height:28px;border-width:2.5px;"></div>
        <span class="state-box-desc">Loading live records from Supabase...</span>
      </div>
    `;
    if (workEl) workEl.innerHTML = html;
    if (carsEl) carsEl.innerHTML = html;
    if (historyEl) historyEl.innerHTML = html;
  }

  function renderErrorState(message) {
    const workEl = document.getElementById('dash-work-list');
    const carsEl = document.getElementById('dash-cars-list');
    const historyEl = document.getElementById('dash-history-list');
    const html = `
      <div class="state-box state-box-error">
        <span class="state-box-title">Could not load your data</span>
        <p class="state-box-desc">${escapeHtml(message)}</p>
        <button type="button" class="btn btn-outline btn-sm" data-retry-load>Retry</button>
      </div>
    `;
    if (workEl) workEl.innerHTML = html;
    if (carsEl) carsEl.innerHTML = html;
    if (historyEl) historyEl.innerHTML = html;

    document.querySelectorAll('[data-retry-load]').forEach(btn => {
      btn.addEventListener('click', loadDashboardData);
    });
  }

  function renderWorkList() {
    const listContainer = document.getElementById('dash-work-list');
    if (!listContainer) return;

    const selectedVeh = getSelectedVehicle();
    if (!selectedVeh) {
      listContainer.innerHTML = `
        <div class="state-box">
          <span class="state-box-title">No Vehicle Registered Yet</span>
          <p class="state-box-desc">Add your vehicle in <strong>Car Details</strong> so our Service Center can link your live work status, tasks, and charges.</p>
          <button type="button" class="btn btn-primary btn-sm" id="btn-go-add-car">+ Add Vehicle in Car Details</button>
        </div>
      `;
      const goBtn = document.getElementById('btn-go-add-car');
      if (goBtn) {
        goBtn.addEventListener('click', () => {
          switchView('car-details');
          openAddVehicleModal();
        });
      }
      return;
    }

    const activeBooking = getActiveBookingForVehicle(selectedVeh.id);
    if (!activeBooking) {
      listContainer.innerHTML = `
        <div class="dash-basic-details-box">
          <div class="dash-not-in-service-msg">
            <span class="dash-status-pill pending">Not in Service</span>
            <span>Vehicle is not at Service Center yet</span>
          </div>
          <div class="dash-car-meta-grid">
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Make / Brand</span>
              <span class="admin-detail-value">${escapeHtml(selectedVeh.make || '—')}</span>
            </div>
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Model</span>
              <span class="admin-detail-value">${escapeHtml(selectedVeh.model || '—')}</span>
            </div>
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Registration No.</span>
              <span class="admin-detail-value admin-mono">${escapeHtml(getVehicleReg(selectedVeh) || '—')}</span>
            </div>
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Year</span>
              <span class="admin-detail-value admin-mono">${escapeHtml(selectedVeh.year || '—')}</span>
            </div>
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Fuel Type</span>
              <span class="admin-detail-value" style="text-transform:capitalize;">${escapeHtml(selectedVeh.fuel_type || '—')}</span>
            </div>
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Registered On</span>
              <span class="admin-detail-value">${escapeHtml(formatDate(selectedVeh.created_at))}</span>
            </div>
          </div>
          <p style="font-size:0.84rem; color:var(--color-text-secondary); margin:0;">
            Once the ZK AUTOHUB Service Center adds this vehicle, your live work tasks, status, estimated delivery time, and charges will appear here automatically.
          </p>
        </div>
      `;
      return;
    }

    const meta = parseBookingMeta(activeBooking);
    const items = meta.tasks.length
      ? meta.tasks
      : [{ title: getBookingTitle(activeBooking), status: normalizeServiceStatus(activeBooking.status, activeBooking) === 'Completed' ? 'done' : normalizeServiceStatus(activeBooking.status, activeBooking) === 'In Progress' ? 'ongoing' : 'pending' }];

    const filtered = items.filter(item => {
      if (currentFilter === 'all') return true;
      return normalizeTaskStatus(item.status) === currentFilter;
    });

    const notesBanner = meta.note
      ? `<div class="dash-basic-details-box" style="padding:12px 14px; margin-bottom:10px; border-style:solid;"><span class="admin-detail-label">Workshop Notes</span><span style="font-size:0.86rem; color:var(--color-text-secondary);">${escapeHtml(meta.note)}</span></div>`
      : '';

    if (!filtered.length) {
      listContainer.innerHTML = `${notesBanner}<div class="state-box"><span class="state-box-desc">No tasks match this status filter.</span></div>`;
      return;
    }

    listContainer.innerHTML = `${notesBanner}${filtered.map((task, idx) => {
      const key = normalizeTaskStatus(task.status);
      return `
        <div class="dash-work-item" style="cursor:default;">
          <div class="dash-work-item-meta">
            <span class="dash-task-pill ${key}">${escapeHtml(taskStatusLabel(key))}</span>
            <span class="dash-division-tag">${escapeHtml(getBookingTitle(activeBooking))}</span>
          </div>
          <div class="dash-work-item-body">
            <div class="dash-work-item-title">${escapeHtml(task.title)}</div>
            <div class="dash-work-item-desc">Task #${idx + 1} • ${escapeHtml(getBookingCode(activeBooking))}</div>
          </div>
          <div class="dash-work-item-right">
            <span class="dash-work-view-hint">${escapeHtml(normalizeServiceStatus(activeBooking.status, activeBooking))}</span>
          </div>
        </div>
      `;
    }).join('')}`;
  }

  function renderCarDetails() {
    const carsEl = document.getElementById('dash-cars-list');
    if (!carsEl) return;

    if (!vehicles.length) {
      carsEl.innerHTML = `
        <div class="state-box" style="grid-column: 1 / -1;">
          <span class="state-box-title">No Vehicles Registered Yet</span>
          <p class="state-box-desc">Click <strong>+ Add Vehicle</strong> above to register your car. You can add multiple vehicles to your account.</p>
        </div>
      `;
      return;
    }

    carsEl.innerHTML = vehicles.map(v => {
      const active = getActiveBookingForVehicle(v.id);
      const badgeClass = active ? statusPillClass(normalizeServiceStatus(active.status, active)) : 'pending';
      const badgeLabel = active ? normalizeServiceStatus(active.status, active) : 'Not at Service Center';
      const reg = getVehicleReg(v);
      return `
        <article class="dash-car-card">
          <div class="dash-car-card-head">
            <div>
              <h3 class="dash-car-title">${escapeHtml(getVehicleLabel(v))}</h3>
              <div class="dash-car-reg">${escapeHtml(reg || 'No registration number')}</div>
            </div>
            <span class="dash-status-pill ${badgeClass}">${escapeHtml(badgeLabel)}</span>
          </div>
          <div class="dash-car-meta-grid">
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Make / Brand</span>
              <span class="admin-detail-value">${escapeHtml(v.make || '—')}</span>
            </div>
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Model</span>
              <span class="admin-detail-value">${escapeHtml(v.model || '—')}</span>
            </div>
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Year</span>
              <span class="admin-detail-value admin-mono">${escapeHtml(v.year || '—')}</span>
            </div>
            <div class="dash-car-meta-item">
              <span class="admin-detail-label">Fuel Type</span>
              <span class="admin-detail-value" style="text-transform:capitalize;">${escapeHtml(v.fuel_type || '—')}</span>
            </div>
          </div>
          <div class="dash-car-card-foot">
            <span style="font-size:0.78rem; color:var(--color-text-muted);">
              ${active ? `Est. ${formatINR(getBookingPrice(active))}` : 'Vehicle is not at Service Center yet'}
            </span>
            <button type="button" class="btn btn-outline btn-sm" data-select-veh="${escapeHtml(v.id)}">View Status →</button>
          </div>
        </article>
      `;
    }).join('');

    carsEl.querySelectorAll('[data-select-veh]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedVehicleId = btn.getAttribute('data-select-veh');
        renderVehicleDropdown();
        renderSummaryMetrics();
        renderWorkList();
        switchView('dashboard');
      });
    });
  }

  function renderPreviousServices() {
    const listEl = document.getElementById('dash-history-list');
    const totalVisitsEl = document.getElementById('prev-total-visits');
    const lastDateEl = document.getElementById('prev-last-date');
    const totalSpendEl = document.getElementById('prev-total-spend');

    const delivered = getDeliveredBookings();
    const totalSpend = delivered.reduce((s, b) => s + getBookingPrice(b), 0);

    if (totalVisitsEl) totalVisitsEl.textContent = String(delivered.length);
    if (lastDateEl) {
      lastDateEl.textContent = delivered.length
        ? formatDate(parseBookingMeta(delivered[0]).estimated_delivery || delivered[0].preferred_date || delivered[0].created_at)
        : '—';
    }
    if (totalSpendEl) totalSpendEl.textContent = formatINR(totalSpend);

    if (!listEl) return;

    if (delivered.length === 0) {
      listEl.innerHTML = `
        <div class="state-box">
          <span class="state-box-title">No Data Present</span>
          <p class="state-box-desc">Delivered service records will appear here once completed by our Service Center.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = delivered.map(b => {
      const meta = parseBookingMeta(b);
      const veh = vehicles.find(v => v.id === b.vehicle_id) || null;
      const price = getBookingPrice(b);
      const dateStr = formatDateTimeDisplay(meta.delivered_at || meta.estimated_delivery || b.preferred_date || b.created_at);
      return `
        <article class="dash-history-card">
          <div class="dash-history-summary" style="cursor:default;">
            <div class="dash-history-left">
              <div class="dash-history-meta">
                <span class="dash-status-pill completed">Delivered</span>
                ${meta.payment_method ? `<span class="dash-status-pill ${meta.payment_method === 'Credit' ? 'pending' : 'completed'}">${escapeHtml(meta.payment_method)}</span>` : ''}
                <span>${escapeHtml(getBookingCode(b))}</span>
                <span>•</span>
                <span>${escapeHtml(dateStr)}</span>
                ${veh ? `<span>•</span><span>${escapeHtml(getVehicleLabel(veh))}</span>` : ''}
              </div>
              <h3 class="dash-history-title">${escapeHtml(getBookingTitle(b))}</h3>
              <p style="font-size:0.84rem; color:var(--color-text-secondary);">${escapeHtml(meta.note || (meta.tasks.length ? meta.tasks.map(t => t.title).join(', ') : 'Delivered service record.'))}</p>
            </div>
            <div class="dash-history-right">
              <div class="dash-history-amount">
                <strong>${price > 0 ? formatINR(price) : '—'}</strong>
                <span>${escapeHtml(meta.tasks.length ? `${meta.tasks.length} task${meta.tasks.length === 1 ? '' : 's'}` : 'Completed')}</span>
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
     6. LIVE SUPABASE DATA FETCH (Matches real schema: owner_id & customer_id)
     ========================================================================== */
  async function loadDashboardData() {
    renderLoadingState();

    try {
      const [profileRes, vehiclesRes, bookingsRes] = await Promise.all([
        supabaseClient.from('profiles').select('*').eq('id', currentUser.id).maybeSingle(),
        supabaseClient.from('vehicles').select('*').eq('owner_id', currentUser.id).order('created_at', { ascending: false }),
        supabaseClient.from('service_bookings').select('*').eq('customer_id', currentUser.id).order('created_at', { ascending: false })
      ]);

      if (profileRes.error && profileRes.error.code !== 'PGRST116') {
        throw profileRes.error;
      }
      if (vehiclesRes.error) throw vehiclesRes.error;
      if (bookingsRes.error) throw bookingsRes.error;

      userProfile = profileRes.data || null;
      vehicles = Array.isArray(vehiclesRes.data) ? vehiclesRes.data : [];
      bookings = Array.isArray(bookingsRes.data) ? bookingsRes.data : [];

      renderProfileHeader();
      renderVehicleDropdown();
      renderSummaryMetrics();
      renderWorkList();
      renderCarDetails();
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

      const hash = window.location.hash.replace('#', '');
      if (hash === 'car-details' || hash === 'previous') {
        switchView(hash, false);
      }
    } catch (err) {
      console.error('[ZK Dashboard Auth Guard Error]', err);
      renderErrorState(err && err.message ? err.message : 'Authentication check failed.');
    }
  }

  init();
})();
