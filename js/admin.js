/**
 * ZK AUTOHUB — ADMIN PANEL CONTROLLER
 *
 * Zero hardcoded mock data.
 * Routes all admin CRUD operations through authenticated server-side
 * endpoints (/api/admin/*) in server.js backed by the Supabase service_role key.
 * The service_role key and admin credentials are never exposed to the browser.
 *
 * Empty states display "No Data Present".
 * Bar graphs and pie charts always render with 0 when no records exist.
 */

(function () {
  'use strict';

  /* ==========================================================================
     1. LIVE STATE
     ========================================================================== */
  let profiles = [];
  let staffRows = [];
  let vehicles = [];
  let bookings = [];

  let tableErrors = {
    profiles: null,
    staff: null,
    vehicles: null,
    service_bookings: null
  };
  let globalApiError = null;

  let serviceFilter = 'all';
  let paymentFilter = 'all';

  /* ==========================================================================
     2. HELPERS
     ========================================================================== */
  function formatINR(amount) {
    return '₹' + Number(amount || 0).toLocaleString('en-IN');
  }

  function formatCompactINR(amount) {
    const n = Number(amount || 0);
    if (n === 0) return '₹0';
    if (n >= 100000) return '₹' + (n / 100000).toFixed(1) + 'L';
    if (n >= 1000) return '₹' + Math.round(n / 1000) + 'k';
    return '₹' + n;
  }

  function formatDate(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function salarySuffix(type) {
    if (type === 'daily') return 'day';
    if (type === 'hourly') return 'hr';
    return 'mo';
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return (parts[0] || 'ZK').slice(0, 2).toUpperCase();
  }

  const SERVICE_STATUSES = ['Waiting', 'In Progress', 'Completed', 'Delivered'];
  const SERVICE_TYPE_OPTIONS = [
    { value: 'service', label: 'Service & Repair' },
    { value: 'detailing', label: 'Detailing Studio' },
    { value: 'diagnostics', label: 'Diagnostics' },
    { value: 'spares', label: 'Spares & Accessories' },
    { value: 'denting_painting', label: 'Denting & Painting' }
  ];
  const SERVICE_TYPE_LABELS = Object.fromEntries(SERVICE_TYPE_OPTIONS.map(o => [o.value, o.label]));
  const ZK_META_KEY = 'zk_meta';

  function uiStatusToDbStatus(uiStatus) {
    const k = String(uiStatus || '').trim().toLowerCase();
    if (k === 'delivered') return 'completed';
    if (k === 'completed') return 'completed';
    if (k === 'in progress' || k === 'in_progress') return 'in_progress';
    return 'pending';
  }

  function serviceTypeLabel(val) {
    const key = String(val || '').trim().toLowerCase();
    return SERVICE_TYPE_LABELS[key] || val || 'Service & Repair';
  }

  function bookingOwnerId(b) {
    return b ? (b.customer_id || b.user_id || null) : null;
  }

  function vehicleOwnerId(v) {
    return v ? (v.owner_id || v.user_id || null) : null;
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
    const key = normalizeTaskStatus(status);
    if (key === 'done') return 'Done';
    if (key === 'ongoing') return 'On Going';
    return 'Pending';
  }

  function parseBookingMeta(b) {
    const fallback = {
      workflow_status: '',
      work_title: '',
      tasks: [],
      charges: 0,
      estimated_delivery: (b && (b.estimated_delivery_date || b.delivery_date || b.preferred_date || b.scheduled_date)) || '',
      note: '',
      payment_method: '',
      payment_status: '',
      delivered_at: ''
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
      } catch (e) { }
    }
    return { ...fallback, note: raw };
  }

  function serializeBookingNotes({
    workflow_status = '',
    work_title = '',
    tasks = [],
    charges = 0,
    estimated_delivery = '',
    note = '',
    payment_method = '',
    payment_status = '',
    delivered_at = ''
  }) {
    const cleanTasks = Array.isArray(tasks)
      ? tasks
        .filter(t => t && String(t.title || '').trim())
        .map(t => ({ title: String(t.title).trim().slice(0, 160), status: normalizeTaskStatus(t.status) }))
      : [];
    const numCharges = Number(charges);
    return JSON.stringify({
      [ZK_META_KEY]: 1,
      workflow_status: String(workflow_status || '').trim(),
      work_title: String(work_title || '').trim().slice(0, 200),
      tasks: cleanTasks,
      charges: Number.isFinite(numCharges) && numCharges >= 0 ? Number(numCharges.toFixed(2)) : 0,
      estimated_delivery: String(estimated_delivery || '').trim(),
      note: String(note || '').trim(),
      payment_method: String(payment_method || '').trim(),
      payment_status: String(payment_status || '').trim(),
      delivered_at: String(delivered_at || '').trim()
    });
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

  function toPreferredDate(val) {
    const str = String(val || '').trim();
    const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : todayISO();
  }

  function toDateTimeLocalValue(val) {
    const str = String(val || '').trim();
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str)) return str.slice(0, 16);
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return `${str}T18:00`;
    return `${todayISO()}T18:00`;
  }

  function statusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('complete') || s === 'active' || s === 'paid' || s === 'delivered') return 'green';
    if (s.includes('progress')) return 'blue';
    if (s === 'due' || s === 'unpaid' || s === 'inactive') return 'red';
    if (s === 'credit' || s === 'pending' || s === 'waiting' || s === 'on leave') return 'amber';
    return 'blue';
  }

  function bookingAmount(b) {
    const raw = b.final_amount ?? b.estimated_price ?? b.estimated_cost ?? b.total_price ?? b.amount ?? b.price;
    if (raw !== undefined && raw !== null && raw !== '') {
      const n = Number(raw);
      if (!isNaN(n)) return n;
    }
    return parseBookingMeta(b).charges || 0;
  }

  function bookingPaymentMethod(b) {
    const raw = String(b.payment_method || '').trim();
    if (raw) return raw;
    return parseBookingMeta(b).payment_method || '';
  }

  function bookingPaymentStatus(b) {
    const raw = String(b.payment_status || '').trim();
    if (raw) return raw;
    const meta = parseBookingMeta(b);
    if (meta.payment_status) return meta.payment_status;
    if (meta.payment_method === 'Credit') return 'Credit';
    if (meta.payment_method) return 'Completed';
    const norm = normalizeServiceStatus(b.status, b);
    return (norm === 'Completed' || norm === 'Delivered') ? 'Completed' : 'Due';
  }

  function renderPhoneHtml(phone) {
    const clean = String(phone || '').trim();
    if (!clean) return '—';
    const telHref = clean.replace(/[^\d+]/g, '');
    return `<a href="tel:${escapeHtml(telHref)}" style="color:inherit; text-decoration:none;">${escapeHtml(clean)}</a>`;
  }

  function showDeliveredPaymentDialog({ vehicleName, ownerName, amount, currentMethod = '' }) {
    return new Promise((resolve) => {
      const existing = document.getElementById('admin-confirm-overlay');
      if (existing) existing.remove();

      const modes = ['Cash', 'Card', 'UPI', 'Credit'];
      const defaultMode = modes.includes(currentMethod) ? currentMethod : '';

      const overlay = document.createElement('div');
      overlay.id = 'admin-confirm-overlay';
      overlay.className = 'admin-confirm-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = `
        <div class="admin-confirm-card">
          <div class="admin-confirm-title">Mark Vehicle as Delivered?</div>
          <div class="admin-confirm-desc">
            Confirm delivery for <strong>${escapeHtml(vehicleName)}</strong> (${escapeHtml(ownerName)})${amount > 0 ? ` — Amount: <strong>${escapeHtml(formatINR(amount))}</strong>` : ''}. It will move from Service Center to History.
          </div>
          <div class="form-group" style="margin:0;">
            <label class="form-label" for="dlv-payment-mode">Mode of Payment <span class="required">*</span></label>
            <select id="dlv-payment-mode" class="form-select" required>
              <option value="">Select payment mode</option>
              ${modes.map(m => `<option value="${m}"${m === defaultMode ? ' selected' : ''}>${m}</option>`).join('')}
            </select>
          </div>
          <div id="dlv-error" class="auth-inline-alert" style="display:none; margin:0;"></div>
          <div class="admin-confirm-actions">
            <button type="button" class="btn btn-outline btn-sm" id="dlv-btn-cancel">Cancel</button>
            <button type="button" class="btn btn-primary btn-sm" id="dlv-btn-confirm">Confirm &amp; Deliver</button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);

      const modeSelect = overlay.querySelector('#dlv-payment-mode');
      const errBox = overlay.querySelector('#dlv-error');

      const cleanup = (result) => {
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(result);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') cleanup(null);
      };
      document.addEventListener('keydown', onKey);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) cleanup(null);
      });
      overlay.querySelector('#dlv-btn-cancel').addEventListener('click', () => cleanup(null));
      overlay.querySelector('#dlv-btn-confirm').addEventListener('click', () => {
        const selected = modeSelect.value.trim();
        if (!selected || !modes.includes(selected)) {
          errBox.textContent = 'Please select a mode of payment (Cash, Card, UPI, or Credit).';
          errBox.style.display = 'block';
          modeSelect.focus();
          return;
        }
        cleanup(selected);
      });
      setTimeout(() => modeSelect.focus(), 50);
    });
  }

  function isDeliveredBooking(b) {
    return normalizeServiceStatus(b.status, b) === 'Delivered';
  }

  function isCompletedBooking(b) {
    return isDeliveredBooking(b);
  }

  function getProfileById(userId) {
    return profiles.find(p => p.id === userId) || null;
  }

  function getVehicleById(vehicleId, userId) {
    if (vehicleId) {
      const found = vehicles.find(v => v.id === vehicleId);
      if (found) return found;
    }
    if (userId) return vehicles.find(v => vehicleOwnerId(v) === userId) || null;
    return null;
  }

  function showConfirmDialog({ title, description, confirmText = 'Yes', cancelText = 'Cancel', confirmDanger = false }) {
    return new Promise((resolve) => {
      const existing = document.getElementById('admin-confirm-overlay');
      if (existing) existing.remove();

      const overlay = document.createElement('div');
      overlay.id = 'admin-confirm-overlay';
      overlay.className = 'admin-confirm-overlay';
      overlay.setAttribute('role', 'alertdialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = `
        <div class="admin-confirm-card">
          <div class="admin-confirm-title">${escapeHtml(title)}</div>
          <div class="admin-confirm-desc">${escapeHtml(description)}</div>
          <div class="admin-confirm-actions">
            <button type="button" class="btn btn-outline btn-sm" id="confirm-btn-cancel">${escapeHtml(cancelText)}</button>
            <button type="button" class="btn btn-primary btn-sm" id="confirm-btn-yes"${confirmDanger ? ' style="background:#E53935;"' : ''}>${escapeHtml(confirmText)}</button>
          </div>
        </div>
      `;
      document.body.appendChild(overlay);

      const cleanup = (result) => {
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(result);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') cleanup(false);
      };
      document.addEventListener('keydown', onKey);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) cleanup(false);
      });
      overlay.querySelector('#confirm-btn-cancel').addEventListener('click', () => cleanup(false));
      overlay.querySelector('#confirm-btn-yes').addEventListener('click', () => cleanup(true));
    });
  }

  function vehicleLabel(v) {
    if (!v) return '—';
    const make = v.make || v.brand || v.vehicle_make || '';
    const model = v.model || v.vehicle_model || '';
    return v.name || `${make} ${model}`.trim() || 'Vehicle';
  }

  function vehicleReg(v) {
    if (!v) return '—';
    return v.registration_number || v.reg_no || v.license_plate || '—';
  }

  function bookingCode(b) {
    return b.job_id || b.booking_code || (b.id ? `#${String(b.id).slice(0, 8).toUpperCase()}` : '—');
  }

  function bookingTitle(b) {
    const meta = parseBookingMeta(b);
    if (meta.work_title) return meta.work_title;
    return serviceTypeLabel(b.service_type || b.service_category || b.title || b.service_name);
  }

  function friendlyDbError(err, fallback) {
    if (!err) return fallback;
    if (typeof err === 'string') return err;
    const msg = String(err.message || '');
    if (/duplicate key|already used/i.test(msg)) return 'Email already used';
    return msg || fallback;
  }

  async function adminApiFetch(url, options = {}) {
    const headers = {
      'Accept': 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    };

    const resp = await fetch(url, {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });

    const contentType = resp.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await resp.json() : null;

    if (resp.status === 401) {
      window.location.replace('index.html?auth=login');
      const authErr = new Error((data && data.error) || 'Admin session expired. Please log in again.');
      authErr.status = 401;
      throw authErr;
    }

    if (!resp.ok) {
      const apiErr = new Error((data && data.error) || `Request failed (${resp.status})`);
      apiErr.status = resp.status;
      throw apiErr;
    }

    return data;
  }

  function renderAdminBanner(message) {
    let banner = document.getElementById('admin-api-banner');
    if (!message) {
      if (banner) banner.remove();
      return;
    }
    if (!banner) {
      const container = document.querySelector('.admin-content') || document.querySelector('.admin-main') || adminApp;
      if (!container) return;
      banner = document.createElement('div');
      banner.id = 'admin-api-banner';
      banner.className = 'auth-inline-alert';
      banner.style.margin = '0 0 18px 0';
      banner.setAttribute('role', 'alert');
      container.prepend(banner);
    }
    banner.textContent = message;
  }

  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('admin-toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  /* ==========================================================================
     3. SESSION GUARD
     ========================================================================== */
  const adminApp = document.getElementById('admin-app');
  const logoutBtn = document.getElementById('admin-logout-btn');

  async function checkSessionOnLoad() {
    try {
      const resp = await fetch('/api/admin/session', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { 'Accept': 'application/json' }
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json') || !resp.ok) {
        window.location.replace('index.html?auth=login');
        return;
      }

      if (adminApp) adminApp.style.display = 'flex';
      initListeners();
      await loadLiveData();
    } catch (err) {
      console.error('[ZK Admin Session Error]', err);
      window.location.replace('index.html?auth=login');
    }
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
      } catch (e) { }
      window.location.href = 'index.html?auth=login';
    });
  }

  /* ==========================================================================
     4. SIDEBAR & MODAL
     ========================================================================== */
  const SECTION_META = {
    'dashboard': { title: 'Dashboard', sub: 'Monthly sales, vehicle entries, and workshop analytics' },
    'users': { title: 'Users', sub: 'Registered users from database — click to view profile (read mode)' },
    'staffs': { title: 'Staffs', sub: 'Staff directory & salaries — add, view, or edit staff members' },
    'service-center': { title: 'Service Center', sub: 'Currently serviced vehicles — click for full details' },
    'history': { title: 'History', sub: 'Old completed vehicles from database' },
    'payments': { title: 'Payments', sub: 'Completed, Credit, and Due payment records' }
  };

  const sidebar = document.getElementById('admin-sidebar');
  const sidebarBackdrop = document.getElementById('admin-sidebar-backdrop');
  const menuToggle = document.getElementById('admin-menu-toggle');
  const sidebarClose = document.getElementById('admin-sidebar-close');
  const navItems = document.querySelectorAll('.admin-nav-item');
  const sections = document.querySelectorAll('.admin-section');
  const pageTitleEl = document.getElementById('admin-page-title');
  const pageSubEl = document.getElementById('admin-page-subtitle');
  const adminLogoLink = document.getElementById('admin-logo-link');

  function setSidebarOpen(open) {
    if (sidebar) sidebar.classList.toggle('open', open);
    if (sidebarBackdrop) sidebarBackdrop.classList.toggle('open', open);
  }

  if (menuToggle) menuToggle.addEventListener('click', () => setSidebarOpen(true));
  if (sidebarClose) sidebarClose.addEventListener('click', () => setSidebarOpen(false));
  if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));

  function switchSection(sectionKey) {
    const key = SECTION_META[sectionKey] ? sectionKey : 'dashboard';
    navItems.forEach(item => item.classList.toggle('active', item.getAttribute('data-section') === key));
    sections.forEach(sec => sec.classList.toggle('active', sec.id === `admin-view-${key}`));
    if (pageTitleEl) pageTitleEl.textContent = SECTION_META[key].title;
    if (pageSubEl) pageSubEl.textContent = SECTION_META[key].sub;
    if (history.replaceState) history.replaceState(null, '', `#${key}`);
    setSidebarOpen(false);
  }

  navItems.forEach(item => {
    item.addEventListener('click', () => switchSection(item.getAttribute('data-section')));
  });
  if (adminLogoLink) {
    adminLogoLink.addEventListener('click', (e) => {
      e.preventDefault();
      switchSection('dashboard');
    });
  }

  const modalOverlay = document.getElementById('admin-modal-overlay');
  const modalEyebrow = document.getElementById('admin-modal-eyebrow');
  const modalTitle = document.getElementById('admin-modal-title');
  const modalBody = document.getElementById('admin-modal-body');
  const modalFooter = document.getElementById('admin-modal-footer');
  const modalClose = document.getElementById('admin-modal-close');

  function openModal({ eyebrow, title, bodyHtml, footerHtml }) {
    if (!modalOverlay) return;
    modalEyebrow.textContent = eyebrow || 'DETAILS';
    modalTitle.textContent = title || '';
    modalBody.innerHTML = bodyHtml || '';
    modalFooter.innerHTML = footerHtml || '<button type="button" class="btn btn-outline btn-sm" data-modal-close>Close</button>';
    modalOverlay.classList.add('open');
    modalOverlay.setAttribute('aria-hidden', 'false');
    modalFooter.querySelectorAll('[data-modal-close]').forEach(btn => btn.addEventListener('click', closeModal));
  }

  function closeModal() {
    if (!modalOverlay) return;
    modalOverlay.classList.remove('open');
    modalOverlay.setAttribute('aria-hidden', 'true');
  }

  if (modalClose) modalClose.addEventListener('click', closeModal);
  if (modalOverlay) {
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalOverlay.classList.contains('open')) closeModal();
    });
  }

  /* ==========================================================================
     5. SERVER-SIDE ADMIN DATA FETCH (Protected by session cookie + service_role)
     ========================================================================== */
  async function loadLiveData() {
    tableErrors = { profiles: null, staff: null, vehicles: null, service_bookings: null };
    globalApiError = null;

    try {
      const data = await adminApiFetch('/api/admin/overview', { method: 'GET' });
      profiles = Array.isArray(data && data.profiles) ? data.profiles : [];
      staffRows = Array.isArray(data && data.staff) ? data.staff : [];
      vehicles = Array.isArray(data && data.vehicles) ? data.vehicles : [];
      bookings = Array.isArray(data && data.bookings) ? data.bookings : [];

      const errs = (data && data.errors && typeof data.errors === 'object') ? data.errors : {};
      tableErrors.profiles = errs.profiles || null;
      tableErrors.staff = errs.staff || null;
      tableErrors.vehicles = errs.vehicles || null;
      tableErrors.service_bookings = errs.service_bookings || null;

      const errMessages = Object.entries(errs)
        .filter(([, msg]) => Boolean(msg))
        .map(([table, msg]) => `${table}: ${msg}`);

      if (errMessages.length > 0) {
        console.error('[ZK Admin Data Errors]', errs);
        renderAdminBanner(`Some database tables failed to load — ${errMessages.join(' | ')}`);
      } else {
        renderAdminBanner('');
      }
    } catch (err) {
      profiles = [];
      staffRows = [];
      vehicles = [];
      bookings = [];
      if (err && err.status === 401) return;
      globalApiError = friendlyDbError(err, 'Failed to load workshop data from server.');
      console.error('[ZK Admin Overview Error]', err);
      renderAdminBanner(globalApiError);
    }

    renderDashboard();
    renderUsers(document.getElementById('users-search')?.value || '');
    renderStaffs(document.getElementById('staffs-search')?.value || '');
    renderServiceCenter();
    renderHistory(document.getElementById('history-search')?.value || '');
    renderPayments(document.getElementById('payments-search')?.value || '');
  }

  /* ==========================================================================
     6. CHARTS (Always render with 0 when database has no rows)
     ========================================================================== */
  function renderBarChart(containerId, data, valueKey, color, valueFormatter) {
    const el = document.getElementById(containerId);
    if (!el) return;

    const svgW = 540;
    const svgH = 240;
    const padL = 56;
    const padR = 16;
    const padT = 24;
    const padB = 34;
    const chartW = svgW - padL - padR;
    const chartH = svgH - padT - padB;
    const maxVal = Math.max(...data.map(d => d[valueKey]), 0);
    const stepBase = maxVal > 1000 ? 10000 : 4;
    const niceMax = maxVal === 0 ? stepBase : Math.ceil((maxVal * 1.15) / stepBase) * stepBase;

    let gridSvg = '';
    for (let i = 0; i <= 4; i++) {
      const y = padT + chartH - (chartH * i) / 4;
      const tickVal = Math.round((niceMax * i) / 4);
      gridSvg += `
        <line x1="${padL}" y1="${y}" x2="${svgW - padR}" y2="${y}" stroke="var(--color-border)" stroke-dasharray="${i === 0 ? '' : '4 4'}" />
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--color-text-muted)" font-size="11" font-family="var(--font-mono)">${escapeHtml(valueFormatter(tickVal))}</text>
      `;
    }

    const slotW = chartW / Math.max(data.length, 1);
    const barW = Math.min(44, slotW * 0.56);
    const barsSvg = data.map((d, idx) => {
      const val = Number(d[valueKey] || 0);
      const barH = val > 0 ? Math.max(4, (val / niceMax) * chartH) : 3;
      const x = padL + idx * slotW + (slotW - barW) / 2;
      const y = padT + chartH - barH;
      const fill = val > 0 ? color : 'var(--color-border)';
      return `
        <g>
          <rect class="admin-bar-rect" x="${x}" y="${y}" width="${barW}" height="${barH}" rx="${val > 0 ? 6 : 2}" fill="${fill}">
            <title>${escapeHtml(d.month)}: ${escapeHtml(valueFormatter(val))}</title>
          </rect>
          <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" fill="${val > 0 ? 'var(--color-text-primary)' : 'var(--color-text-muted)'}" font-size="11" font-weight="700" font-family="var(--font-mono)">${escapeHtml(valueFormatter(val))}</text>
          <text x="${x + barW / 2}" y="${svgH - 10}" text-anchor="middle" fill="var(--color-text-secondary)" font-size="12" font-family="var(--font-mono)">${escapeHtml(d.month)}</text>
        </g>
      `;
    }).join('');

    el.innerHTML = `<svg class="admin-bar-svg" viewBox="0 0 ${svgW} ${svgH}" role="img">${gridSvg}${barsSvg}</svg>`;
  }

  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function describeSlice(cx, cy, r, startAngle, endAngle) {
    const start = polarToCartesian(cx, cy, r, endAngle);
    const end = polarToCartesian(cx, cy, r, startAngle);
    const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
    return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
  }

  function renderPieChart(containerId, slices, valueFormatter, centerLabel) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const total = slices.reduce((sum, s) => sum + Number(s.value || 0), 0);
    const cx = 100;
    const cy = 100;
    const r = 84;

    let paths = '';
    if (total <= 0) {
      // Clean zero-value donut track
      paths = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--color-border)" />`;
    } else {
      let angle = 0;
      paths = slices.filter(s => s.value > 0).map(slice => {
        const sweep = (slice.value / total) * 360;
        const pct = Math.round((slice.value / total) * 100);
        const startAngle = angle;
        const endAngle = angle + Math.min(sweep, 359.99);
        angle += sweep;
        return `<path class="admin-pie-slice" d="${describeSlice(cx, cy, r, startAngle, endAngle)}" fill="${slice.color}"><title>${escapeHtml(slice.label)}: ${escapeHtml(valueFormatter(slice.value))} (${pct}%)</title></path>`;
      }).join('');
    }

    const legend = slices.map(slice => {
      const val = Number(slice.value || 0);
      const pct = total > 0 ? Math.round((val / total) * 100) : 0;
      return `
        <div class="admin-legend-row">
          <span class="admin-legend-label"><span class="admin-legend-dot" style="background:${slice.color};"></span><span>${escapeHtml(slice.label)} (${pct}%)</span></span>
          <span class="admin-legend-val">${escapeHtml(valueFormatter(val))}</span>
        </div>
      `;
    }).join('');

    el.innerHTML = `
      <svg class="admin-pie-svg" viewBox="0 0 200 200" role="img">
        ${paths}
        <circle cx="${cx}" cy="${cy}" r="42" fill="var(--color-bg-card)" />
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" fill="var(--color-text-muted)" font-size="9" font-family="var(--font-mono)" font-weight="700">${escapeHtml(centerLabel)}</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="var(--color-text-primary)" font-size="13" font-family="var(--font-display)" font-weight="800">${escapeHtml(valueFormatter(total))}</text>
      </svg>
      <div class="admin-pie-legend">${legend}</div>
    `;
  }

  function buildMonthlySeries() {
    const map = new Map();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short' });
      map.set(key, { month: label, sales: 0, entries: 0 });
    }
    bookings.forEach(b => {
      const d = new Date(b.created_at || b.scheduled_date || Date.now());
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (map.has(key)) {
        const entry = map.get(key);
        entry.entries += 1;
        entry.sales += bookingAmount(b);
      }
    });
    return Array.from(map.values());
  }

  function renderDashboard() {
    const kpiEl = document.getElementById('admin-dashboard-kpis');
    const monthly = buildMonthlySeries();
    const latest = monthly[monthly.length - 1] || { month: '—', sales: 0, entries: 0 };
    const activeCount = bookings.filter(b => !isCompletedBooking(b)).length;
    const totalDue = bookings.filter(b => bookingPaymentStatus(b) === 'Due').reduce((s, b) => s + bookingAmount(b), 0);
    const totalCredit = bookings.filter(b => bookingPaymentStatus(b) === 'Credit').reduce((s, b) => s + bookingAmount(b), 0);
    const totalCompleted = bookings.filter(b => bookingPaymentStatus(b) === 'Completed').reduce((s, b) => s + bookingAmount(b), 0);

    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="admin-kpi-card accent">
          <span class="admin-kpi-label">Monthly Sales (${escapeHtml(latest.month)})</span>
          <div class="admin-kpi-value text-red">${formatINR(latest.sales)}</div>
          <span class="admin-kpi-note">${bookings.length ? 'Live revenue' : 'No Data Present'}</span>
        </div>
        <div class="admin-kpi-card">
          <span class="admin-kpi-label">Monthly Entries (${escapeHtml(latest.month)})</span>
          <div class="admin-kpi-value">${latest.entries}</div>
          <span class="admin-kpi-note">Bookings this month</span>
        </div>
        <div class="admin-kpi-card">
          <span class="admin-kpi-label">Active Services</span>
          <div class="admin-kpi-value">${activeCount}</div>
          <span class="admin-kpi-note">Currently in bays</span>
        </div>
        <div class="admin-kpi-card">
          <span class="admin-kpi-label">Payments Due</span>
          <div class="admin-kpi-value">${formatINR(totalDue)}</div>
          <span class="admin-kpi-note">Pending clearance</span>
        </div>
      `;
    }

    renderBarChart('chart-monthly-sales', monthly, 'sales', '#E53935', formatCompactINR);
    renderBarChart('chart-monthly-entries', monthly, 'entries', '#0284C7', v => String(v));

    const palette = ['#E53935', '#F59E0B', '#0284C7', '#10B981', '#8B5CF6', '#EC4899'];
    const defaultDivisions = [
      'Service & Repair',
      'Detailing Studio',
      'Tyres & Wheels',
      'Diagnostics',
      'Denting & Painting'
    ];
    const divMap = new Map();
    if (bookings.length === 0) {
      defaultDivisions.forEach(name => divMap.set(name, 0));
    } else {
      bookings.forEach(b => {
        const key = bookingTitle(b);
        divMap.set(key, (divMap.get(key) || 0) + bookingAmount(b));
      });
    }
    const divSlices = Array.from(divMap.entries()).map(([label, value], i) => ({
      label, value, color: palette[i % palette.length]
    }));

    renderPieChart('chart-division-pie', divSlices, formatCompactINR, 'TOTAL');
    renderPieChart('chart-payment-pie', [
      { label: 'Completed', value: totalCompleted, color: '#10B981' },
      { label: 'Credit', value: totalCredit, color: '#F59E0B' },
      { label: 'Due', value: totalDue, color: '#E53935' }
    ], formatCompactINR, 'LEDGER');
  }

  /* ==========================================================================
     7. USERS (READ-ONLY PROFILE MODAL — 3 TABS: PROFILE / CAR DETAILS / HISTORY)
     ========================================================================== */
  function openUserReadModal(user) {
    const userVehicles = vehicles.filter(v => vehicleOwnerId(v) === user.id);
    const userBookings = bookings
      .filter(b => bookingOwnerId(b) === user.id)
      .slice()
      .sort((a, b) => new Date(b.created_at || b.preferred_date || 0) - new Date(a.created_at || a.preferred_date || 0));
    const spent = userBookings.reduce((s, b) => s + bookingAmount(b), 0);
    const completedCount = userBookings.filter(b => {
      const st = normalizeServiceStatus(b.status, b);
      return st === 'Completed' || st === 'Delivered';
    }).length;
    const activeCount = userBookings.length - completedCount;
    const primaryVeh = userVehicles[0];
    const displayName = user.full_name || user.email || 'User';

    const carsHtml = userVehicles.length
      ? userVehicles.map(v => {
        const make = v.make || v.brand || v.vehicle_make || '—';
        const model = v.model || v.vehicle_model || '—';
        const year = v.year || v.manufacture_year || v.model_year || '—';
        const reg = vehicleReg(v);
        const fuel = v.fuel_type || v.fuel || '—';
        const transmission = v.transmission || '—';
        const color = v.color || v.colour || '—';
        const odometer = v.odometer ?? v.mileage ?? v.km_driven;
        const vin = v.vin || v.chassis_number || v.engine_number || null;

        return `
          <div class="admin-subcard">
            <div class="admin-subcard-head">
              <div>
                <div class="admin-subcard-title">${escapeHtml(vehicleLabel(v))}</div>
                <div class="admin-subcard-sub">${escapeHtml(reg !== '—' ? reg : 'No registration number')}</div>
              </div>
              ${reg !== '—' ? `<span class="admin-badge blue admin-mono">${escapeHtml(reg)}</span>` : ''}
            </div>
            <div class="admin-subcard-grid">
              <div class="admin-subcard-item"><span class="admin-detail-label">Make / Brand</span><span class="admin-detail-value">${escapeHtml(make)}</span></div>
              <div class="admin-subcard-item"><span class="admin-detail-label">Model</span><span class="admin-detail-value">${escapeHtml(model)}</span></div>
              <div class="admin-subcard-item"><span class="admin-detail-label">Year</span><span class="admin-detail-value admin-mono">${escapeHtml(year)}</span></div>
              <div class="admin-subcard-item"><span class="admin-detail-label">Registration</span><span class="admin-detail-value admin-mono">${escapeHtml(reg)}</span></div>
              <div class="admin-subcard-item"><span class="admin-detail-label">Fuel Type</span><span class="admin-detail-value">${escapeHtml(fuel)}</span></div>
              <div class="admin-subcard-item"><span class="admin-detail-label">Transmission</span><span class="admin-detail-value">${escapeHtml(transmission)}</span></div>
              <div class="admin-subcard-item"><span class="admin-detail-label">Color</span><span class="admin-detail-value">${escapeHtml(color)}</span></div>
              <div class="admin-subcard-item"><span class="admin-detail-label">Odometer</span><span class="admin-detail-value admin-mono">${odometer !== undefined && odometer !== null && odometer !== '' ? escapeHtml(`${Number(odometer).toLocaleString('en-IN')} km`) : '—'}</span></div>
              ${vin ? `<div class="admin-subcard-item full"><span class="admin-detail-label">VIN / Chassis No.</span><span class="admin-detail-value admin-mono">${escapeHtml(vin)}</span></div>` : ''}
              <div class="admin-subcard-item full"><span class="admin-detail-label">Added On</span><span class="admin-detail-value">${escapeHtml(formatDate(v.created_at))}</span></div>
            </div>
          </div>
        `;
      }).join('')
      : `<div class="admin-empty-panel">No Data Present</div>`;

    const historyHtml = userBookings.length
      ? `
        <div class="admin-history-summary">
          <div class="admin-history-stat">
            <span class="admin-detail-label">Total</span>
            <div class="admin-history-stat-val">${userBookings.length}</div>
          </div>
          <div class="admin-history-stat">
            <span class="admin-detail-label">Active</span>
            <div class="admin-history-stat-val">${activeCount}</div>
          </div>
          <div class="admin-history-stat">
            <span class="admin-detail-label">Completed</span>
            <div class="admin-history-stat-val" style="color:var(--color-accent-green);">${completedCount}</div>
          </div>
          <div class="admin-history-stat">
            <span class="admin-detail-label">Total Billed</span>
            <div class="admin-history-stat-val text-red admin-mono">${formatCompactINR(spent)}</div>
          </div>
        </div>
        ${userBookings.map(b => {
        const veh = getVehicleById(b.vehicle_id, bookingOwnerId(b));
        const meta = parseBookingMeta(b);
        const pStatus = bookingPaymentStatus(b);
        const bStatus = normalizeServiceStatus(b.status, b);
        const notes = meta.note || '';
        return `
            <div class="admin-subcard">
              <div class="admin-subcard-head">
                <div>
                  <div class="admin-subcard-title">${escapeHtml(bookingTitle(b))}</div>
                  <div class="admin-subcard-sub">${escapeHtml(bookingCode(b))} • ${escapeHtml(formatDate(b.created_at || b.preferred_date))}</div>
                </div>
                <div class="admin-subcard-badges">
                  <span class="admin-badge ${statusBadgeClass(bStatus)}">${escapeHtml(bStatus)}</span>
                  <span class="admin-badge ${statusBadgeClass(pStatus)}">${escapeHtml(pStatus)}</span>
                </div>
              </div>
              <div class="admin-subcard-grid">
                <div class="admin-subcard-item"><span class="admin-detail-label">Vehicle</span><span class="admin-detail-value">${escapeHtml(vehicleLabel(veh))}</span></div>
                <div class="admin-subcard-item"><span class="admin-detail-label">Amount</span><span class="admin-detail-value text-red admin-mono">${formatINR(bookingAmount(b))}</span></div>
                ${meta.estimated_delivery ? `<div class="admin-subcard-item"><span class="admin-detail-label">Est. Delivery</span><span class="admin-detail-value">${escapeHtml(formatDateTimeDisplay(meta.estimated_delivery))}</span></div>` : ''}
                ${bookingPaymentMethod(b) ? `<div class="admin-subcard-item"><span class="admin-detail-label">Payment Mode</span><span class="admin-detail-value">${escapeHtml(bookingPaymentMethod(b))}</span></div>` : ''}
                ${notes ? `<div class="admin-subcard-item full"><span class="admin-detail-label">Notes</span><span class="admin-detail-value">${escapeHtml(notes)}</span></div>` : ''}
              </div>
            </div>
          `;
      }).join('')}
      `
      : `<div class="admin-empty-panel">No Data Present</div>`;

    openModal({
      eyebrow: 'USER PROFILE • READ ONLY',
      title: displayName,
      bodyHtml: `
        <div class="admin-modal-tabs" role="tablist" aria-label="User Profile Sections">
          <button type="button" class="admin-modal-tab active" role="tab" aria-selected="true" data-user-tab="profile">
            <span>Profile</span>
          </button>
          <button type="button" class="admin-modal-tab" role="tab" aria-selected="false" data-user-tab="cars">
            <span>Car Details</span>
            <span class="admin-tab-count">${userVehicles.length}</span>
          </button>
          <button type="button" class="admin-modal-tab" role="tab" aria-selected="false" data-user-tab="history">
            <span>History</span>
            <span class="admin-tab-count">${userBookings.length}</span>
          </button>
        </div>

        <div class="admin-modal-tab-panel active" role="tabpanel" data-user-panel="profile">
          <div class="admin-profile-banner">
            <div class="admin-profile-avatar-lg">${escapeHtml(initials(displayName))}</div>
            <div>
              <div style="font-family:var(--font-display); font-size:1.1rem; font-weight:800;">${escapeHtml(displayName)}</div>
              <div style="font-family:var(--font-mono); font-size:0.75rem; color:var(--color-text-muted);">${escapeHtml(user.id)} • Joined ${escapeHtml(formatDate(user.created_at))}</div>
            </div>
          </div>
          <div class="admin-detail-grid">
            <div class="admin-detail-field"><span class="admin-detail-label">Email</span><span class="admin-detail-value">${escapeHtml(user.email || '—')}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Phone</span><span class="admin-detail-value admin-mono">${renderPhoneHtml(user.phone)}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Vehicle</span><span class="admin-detail-value">${escapeHtml(vehicleLabel(primaryVeh))}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Registration</span><span class="admin-detail-value admin-mono">${escapeHtml(vehicleReg(primaryVeh))}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Total Bookings</span><span class="admin-detail-value">${userBookings.length}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Total Billed</span><span class="admin-detail-value text-red admin-mono">${formatINR(spent)}</span></div>
            ${user.address || user.city ? `<div class="admin-detail-field full"><span class="admin-detail-label">Address</span><span class="admin-detail-value">${escapeHtml([user.address, user.city].filter(Boolean).join(', '))}</span></div>` : ''}
          </div>
        </div>

        <div class="admin-modal-tab-panel" role="tabpanel" data-user-panel="cars">
          ${carsHtml}
        </div>

        <div class="admin-modal-tab-panel" role="tabpanel" data-user-panel="history">
          ${historyHtml}
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-outline btn-sm" data-modal-close>Close</button>`
    });

    const tabBtns = modalBody.querySelectorAll('[data-user-tab]');
    const tabPanels = modalBody.querySelectorAll('[data-user-panel]');
    tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-user-tab');
        tabBtns.forEach(b => {
          const isActive = b === btn;
          b.classList.toggle('active', isActive);
          b.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        tabPanels.forEach(panel => {
          panel.classList.toggle('active', panel.getAttribute('data-user-panel') === target);
        });
      });
    });
  }

  function renderUsers(query = '') {
    const tbody = document.getElementById('users-table-body');
    const countTag = document.getElementById('users-count-tag');
    if (!tbody) return;

    const q = query.trim().toLowerCase();
    const filtered = profiles.filter(u => {
      const name = String(u.full_name || '').toLowerCase();
      const email = String(u.email || '').toLowerCase();
      const phone = String(u.phone || '').toLowerCase();
      return !q || name.includes(q) || email.includes(q) || phone.includes(q);
    });

    if (countTag) countTag.textContent = `${filtered.length} user${filtered.length === 1 ? '' : 's'}`;
    if (!filtered.length) {
      tbody.innerHTML = `<tr class="admin-empty-row"><td colspan="6" style="text-align:center; color:var(--color-text-muted); padding:28px; font-weight:600;">No Data Present</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(u => {
      const name = u.full_name || u.email || 'User';
      const veh = getVehicleById(null, u.id);
      const userBookings = bookings.filter(b => bookingOwnerId(b) === u.id);
      const spent = userBookings.reduce((s, b) => s + bookingAmount(b), 0);
      return `
        <tr class="clickable" data-user-id="${escapeHtml(u.id)}">
          <td data-label="User">
            <div class="admin-user-cell">
              <span class="admin-mini-avatar">${escapeHtml(initials(name))}</span>
              <div>
                <span class="admin-cell-main">${escapeHtml(name)}</span>
                <span class="admin-cell-sub">${escapeHtml(u.email || '—')}</span>
              </div>
            </div>
          </td>
          <td data-label="Phone" class="admin-mono">${renderPhoneHtml(u.phone)}</td>
          <td data-label="Vehicle"><div><span class="admin-cell-main">${escapeHtml(vehicleLabel(veh))}</span><span class="admin-cell-sub admin-mono">${escapeHtml(vehicleReg(veh))}</span></div></td>
          <td data-label="Bookings">${userBookings.length}</td>
          <td data-label="Total Billed" class="admin-mono">${formatINR(spent)}</td>
          <td data-label="Action"><span class="admin-link-hint">View Profile →</span></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('tr[data-user-id]').forEach(tr => {
      tr.addEventListener('click', () => {
        const user = profiles.find(u => u.id === tr.getAttribute('data-user-id'));
        if (user) openUserReadModal(user);
      });
    });
  }

  /* ==========================================================================
     8. STAFFS (public.staff — ADD, READ & EDIT MODE)
     ========================================================================== */
  function openAddStaffModal() {
    openModal({
      eyebrow: 'NEW STAFF MEMBER',
      title: 'Add Staff',
      bodyHtml: `
        <div id="add-sf-error" class="auth-inline-alert" style="display:none; margin:0;"></div>
        <form id="staff-add-form" class="admin-edit-grid" novalidate>
          <div class="form-group">
            <label class="form-label" for="asf-name">Full Name <span class="required">*</span></label>
            <input type="text" id="asf-name" class="form-input" placeholder="Enter full name" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="asf-email">Email <span class="required">*</span></label>
            <input type="email" id="asf-email" class="form-input" placeholder="staff@zkautohub.com" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="asf-phone">Phone</label>
            <input type="tel" id="asf-phone" class="form-input" placeholder="+91 98765 43210">
          </div>
          <div class="form-group">
            <label class="form-label" for="asf-role">Role <span class="required">*</span></label>
            <select id="asf-role" class="form-select">
              <option value="mechanic">Mechanic</option>
              <option value="manager">Manager</option>
              <option value="receptionist">Receptionist</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="asf-spec">Specialization</label>
            <input type="text" id="asf-spec" class="form-input" placeholder="e.g. Engine Repair, Detailing">
          </div>
          <div class="form-group">
            <label class="form-label" for="asf-joined">Joined Date</label>
            <input type="date" id="asf-joined" class="form-input" value="${todayISO()}">
          </div>
          <div class="form-group">
            <label class="form-label" for="asf-salary">Salary (₹) <span class="required">*</span></label>
            <input type="number" id="asf-salary" class="form-input" min="0" step="0.01" placeholder="0.00" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="asf-salary-type">Salary Type <span class="required">*</span></label>
            <select id="asf-salary-type" class="form-select">
              <option value="monthly">Monthly</option>
              <option value="daily">Daily</option>
              <option value="hourly">Hourly</option>
            </select>
          </div>
          <div class="form-group full">
            <label class="checkbox-label">
              <input type="checkbox" id="asf-active" checked>
              <span>Active staff member</span>
            </label>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline btn-sm" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-staff-create">Save Staff</button>
      `
    });

    const createBtn = document.getElementById('btn-staff-create');
    createBtn.addEventListener('click', async () => {
      const errEl = document.getElementById('add-sf-error');
      errEl.style.display = 'none';

      const full_name = document.getElementById('asf-name').value.trim();
      const email = document.getElementById('asf-email').value.trim().toLowerCase();
      const phone = document.getElementById('asf-phone').value.trim() || null;
      const role = document.getElementById('asf-role').value;
      const specialization = document.getElementById('asf-spec').value.trim() || null;
      const joined_at = document.getElementById('asf-joined').value || todayISO();
      const salary = parseFloat(document.getElementById('asf-salary').value);
      const salary_type = document.getElementById('asf-salary-type').value;
      const is_active = Boolean(document.getElementById('asf-active').checked);

      if (!full_name) {
        errEl.textContent = 'Full name is required.';
        errEl.style.display = 'block';
        return;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errEl.textContent = 'Please enter a valid email address.';
        errEl.style.display = 'block';
        return;
      }
      if (isNaN(salary) || salary < 0) {
        errEl.textContent = 'Please enter a valid salary amount.';
        errEl.style.display = 'block';
        return;
      }

      createBtn.disabled = true;
      createBtn.textContent = 'Saving...';

      try {
        await adminApiFetch('/api/admin/staff', {
          method: 'POST',
          body: {
            full_name,
            email,
            phone,
            role,
            specialization,
            salary,
            salary_type,
            is_active,
            joined_at
          }
        });

        await loadLiveData();
        closeModal();
        showToast(`Added ${full_name} to staff.`);
      } catch (err) {
        if (err && err.status === 401) return;
        console.error('[ZK Admin Add Staff Error]', err);
        errEl.textContent = friendlyDbError(err, 'Unable to add staff member.');
        errEl.style.display = 'block';
        createBtn.disabled = false;
        createBtn.textContent = 'Save Staff';
      }
    });
  }

  function openStaffModal(staff, editMode = false) {
    const statusLabel = staff.is_active ? 'Active' : 'Inactive';
    const salaryText = `${formatINR(staff.salary)} / ${salarySuffix(staff.salary_type)}`;

    if (!editMode) {
      openModal({
        eyebrow: 'STAFF PROFILE • READ MODE',
        title: staff.full_name,
        bodyHtml: `
          <div id="sf-read-error" class="auth-inline-alert" style="display:none; margin:0 0 12px 0;"></div>
          <div class="admin-profile-banner">
            <div class="admin-profile-avatar-lg">${escapeHtml(initials(staff.full_name))}</div>
            <div style="flex:1;">
              <div style="font-family:var(--font-display); font-size:1.1rem; font-weight:800;">${escapeHtml(staff.full_name)}</div>
              <div style="font-size:0.84rem; color:var(--color-text-secondary); text-transform:capitalize;">${escapeHtml(staff.role)}${staff.specialization ? ' • ' + escapeHtml(staff.specialization) : ''}</div>
            </div>
            <span class="admin-badge ${staff.is_active ? 'green' : 'red'}">${statusLabel}</span>
          </div>
          <div class="admin-detail-grid">
            <div class="admin-detail-field"><span class="admin-detail-label">Email</span><span class="admin-detail-value">${escapeHtml(staff.email || '—')}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Phone</span><span class="admin-detail-value">${escapeHtml(staff.phone || '—')}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Role</span><span class="admin-detail-value" style="text-transform:capitalize;">${escapeHtml(staff.role)}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Specialization</span><span class="admin-detail-value">${escapeHtml(staff.specialization || '—')}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Salary</span><span class="admin-detail-value text-red admin-mono">${escapeHtml(salaryText)}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Joined</span><span class="admin-detail-value">${escapeHtml(formatDate(staff.joined_at))}</span></div>
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline btn-sm" id="btn-staff-delete" style="margin-right:auto;">Delete</button>
          <button type="button" class="btn btn-outline btn-sm" data-modal-close>Close</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-staff-edit-mode">Edit Profile</button>
        `
      });
      const editBtn = document.getElementById('btn-staff-edit-mode');
      if (editBtn) editBtn.addEventListener('click', () => openStaffModal(staff, true));
      const deleteBtn = document.getElementById('btn-staff-delete');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', async () => {
          const confirmed = window.confirm(`Delete staff member "${staff.full_name}"? This action cannot be undone.`);
          if (!confirmed) return;
          const errEl = document.getElementById('sf-read-error');
          if (errEl) errEl.style.display = 'none';
          deleteBtn.disabled = true;
          deleteBtn.textContent = 'Deleting...';
          try {
            await adminApiFetch(`/api/admin/staff/${encodeURIComponent(staff.id)}`, { method: 'DELETE' });
            await loadLiveData();
            closeModal();
            showToast(`Removed ${staff.full_name} from staff.`);
          } catch (err) {
            if (err && err.status === 401) return;
            console.error('[ZK Admin Delete Staff Error]', err);
            if (errEl) {
              errEl.textContent = friendlyDbError(err, 'Unable to delete staff member.');
              errEl.style.display = 'block';
            }
            deleteBtn.disabled = false;
            deleteBtn.textContent = 'Delete';
          }
        });
      }
      return;
    }

    openModal({
      eyebrow: 'STAFF PROFILE • EDIT MODE',
      title: `Edit ${staff.full_name}`,
      bodyHtml: `
        <div id="sf-error" class="auth-inline-alert" style="display:none; margin:0;"></div>
        <form id="staff-edit-form" class="admin-edit-grid" novalidate>
          <div class="form-group">
            <label class="form-label" for="sf-name">Full Name <span class="required">*</span></label>
            <input type="text" id="sf-name" class="form-input" value="${escapeHtml(staff.full_name)}" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="sf-email">Email <span class="required">*</span></label>
            <input type="email" id="sf-email" class="form-input" value="${escapeHtml(staff.email)}" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="sf-phone">Phone</label>
            <input type="tel" id="sf-phone" class="form-input" value="${escapeHtml(staff.phone || '')}">
          </div>
          <div class="form-group">
            <label class="form-label" for="sf-role">Role</label>
            <select id="sf-role" class="form-select">
              ${['mechanic', 'manager', 'receptionist', 'admin']
          .map(r => `<option value="${r}"${r === staff.role ? ' selected' : ''}>${r.charAt(0).toUpperCase() + r.slice(1)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="sf-spec">Specialization</label>
            <input type="text" id="sf-spec" class="form-input" value="${escapeHtml(staff.specialization || '')}">
          </div>
          <div class="form-group">
            <label class="form-label" for="sf-joined">Joined Date</label>
            <input type="date" id="sf-joined" class="form-input" value="${escapeHtml(staff.joined_at || todayISO())}">
          </div>
          <div class="form-group">
            <label class="form-label" for="sf-salary">Salary (₹)</label>
            <input type="number" id="sf-salary" class="form-input" min="0" step="0.01" value="${Number(staff.salary || 0)}">
          </div>
          <div class="form-group">
            <label class="form-label" for="sf-salary-type">Salary Type</label>
            <select id="sf-salary-type" class="form-select">
              ${['monthly', 'daily', 'hourly']
          .map(t => `<option value="${t}"${t === staff.salary_type ? ' selected' : ''}>${t.charAt(0).toUpperCase() + t.slice(1)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group full">
            <label class="checkbox-label">
              <input type="checkbox" id="sf-active"${staff.is_active ? ' checked' : ''}>
              <span>Active staff member</span>
            </label>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline btn-sm" id="btn-staff-cancel-edit">Cancel</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-staff-save">Save Changes</button>
      `
    });

    document.getElementById('btn-staff-cancel-edit').addEventListener('click', () => openStaffModal(staff, false));
    document.getElementById('btn-staff-save').addEventListener('click', async () => {
      const errEl = document.getElementById('sf-error');
      errEl.style.display = 'none';
      const saveBtn = document.getElementById('btn-staff-save');

      const full_name = document.getElementById('sf-name').value.trim();
      const email = document.getElementById('sf-email').value.trim().toLowerCase();
      const phone = document.getElementById('sf-phone').value.trim() || null;
      const role = document.getElementById('sf-role').value;
      const specialization = document.getElementById('sf-spec').value.trim() || null;
      const joined_at = document.getElementById('sf-joined').value || staff.joined_at;
      const salary = parseFloat(document.getElementById('sf-salary').value);
      const salary_type = document.getElementById('sf-salary-type').value;
      const is_active = Boolean(document.getElementById('sf-active').checked);

      if (!full_name || !email || isNaN(salary) || salary < 0) {
        errEl.textContent = 'Please enter valid name, email, and salary.';
        errEl.style.display = 'block';
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      try {
        await adminApiFetch(`/api/admin/staff/${encodeURIComponent(staff.id)}`, {
          method: 'PATCH',
          body: { full_name, email, phone, role, specialization, joined_at, salary, salary_type, is_active }
        });

        await loadLiveData();
        const updated = staffRows.find(s => s.id === staff.id) || { ...staff, full_name, email, phone, role, specialization, joined_at, salary, salary_type, is_active };
        openStaffModal(updated, false);
        showToast(`Updated ${full_name}'s profile.`);
      } catch (err) {
        if (err && err.status === 401) return;
        console.error('[ZK Admin Edit Staff Error]', err);
        errEl.textContent = friendlyDbError(err, 'Unable to update staff profile.');
        errEl.style.display = 'block';
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Changes';
      }
    });
  }

  function renderStaffs(query = '') {
    const tbody = document.getElementById('staffs-table-body');
    const countTag = document.getElementById('staffs-count-tag');
    const kpiEl = document.getElementById('staff-summary-kpis');
    if (!tbody) return;

    const activeCount = staffRows.filter(s => s.is_active).length;
    const monthlyPayroll = staffRows
      .filter(s => s.is_active && s.salary_type === 'monthly')
      .reduce((sum, s) => sum + Number(s.salary || 0), 0);

    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="admin-kpi-card"><span class="admin-kpi-label">Total Staff</span><div class="admin-kpi-value">${staffRows.length}</div><span class="admin-kpi-note">${staffRows.length ? 'In public.staff' : 'No Data Present'}</span></div>
        <div class="admin-kpi-card"><span class="admin-kpi-label">Active Staff</span><div class="admin-kpi-value">${activeCount}</div><span class="admin-kpi-note">${staffRows.length - activeCount} inactive</span></div>
        <div class="admin-kpi-card accent"><span class="admin-kpi-label">Monthly Payroll</span><div class="admin-kpi-value text-red">${formatINR(monthlyPayroll)}</div><span class="admin-kpi-note">Active monthly staff</span></div>
      `;
    }

    const q = query.trim().toLowerCase();
    const filtered = staffRows.filter(s =>
      !q ||
      String(s.full_name || '').toLowerCase().includes(q) ||
      String(s.email || '').toLowerCase().includes(q) ||
      String(s.role || '').toLowerCase().includes(q) ||
      String(s.specialization || '').toLowerCase().includes(q)
    );

    if (countTag) countTag.textContent = `${filtered.length} staff`;
    if (!filtered.length) {
      tbody.innerHTML = `<tr class="admin-empty-row"><td colspan="6" style="text-align:center; color:var(--color-text-muted); padding:28px; font-weight:600;">No Data Present</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(s => `
      <tr class="clickable" data-staff-id="${escapeHtml(s.id)}">
        <td data-label="Staff">
          <div class="admin-user-cell">
            <span class="admin-mini-avatar">${escapeHtml(initials(s.full_name))}</span>
            <div>
              <span class="admin-cell-main">${escapeHtml(s.full_name)}</span>
              <span class="admin-cell-sub">${escapeHtml(s.email)}</span>
            </div>
          </div>
        </td>
        <td data-label="Role">
          <div>
            <span class="admin-cell-main" style="text-transform:capitalize;">${escapeHtml(s.role)}</span>
            <span class="admin-cell-sub">${escapeHtml(s.specialization || '—')}</span>
          </div>
        </td>
        <td data-label="Joined">${escapeHtml(formatDate(s.joined_at))}</td>
        <td data-label="Status"><span class="admin-badge ${s.is_active ? 'green' : 'red'}">${s.is_active ? 'Active' : 'Inactive'}</span></td>
        <td data-label="Salary" class="admin-mono">${formatINR(s.salary)} / ${salarySuffix(s.salary_type)}</td>
        <td data-label="Action"><span class="admin-link-hint">View / Edit →</span></td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr[data-staff-id]').forEach(tr => {
      tr.addEventListener('click', () => {
        const staff = staffRows.find(s => s.id === tr.getAttribute('data-staff-id'));
        if (staff) openStaffModal(staff, false);
      });
    });
  }

  /* ==========================================================================
     9. SERVICE CENTER (Add Vehicle, Auto-Suggest, Tasks, Status & Delivered)
     ========================================================================== */
  function openAddServiceVehicleModal() {
    let selectedUser = null;
    let selectedVehicleId = null;
    let draftTasks = [];

    openModal({
      eyebrow: 'SERVICE CENTER • NEW ENTRY',
      title: 'Add Vehicle to Service Center',
      bodyHtml: `
        <div id="asv-error" class="auth-inline-alert" style="display:none; margin:0;"></div>

        <div class="form-group">
          <label class="form-label" for="asv-user-search">Customer Name <span class="required">*</span></label>
          <div id="asv-user-picker-wrap">
            <div class="admin-suggest-wrap">
              <input type="text" id="asv-user-search" class="form-input" placeholder="Start typing user name, email, or phone..." autocomplete="off">
              <div class="admin-suggest-list" id="asv-suggest-list" role="listbox"></div>
            </div>
          </div>
          <div id="asv-selected-user-chip" style="display:none;"></div>
        </div>

        <div class="form-group" id="asv-vehicle-section" style="display:none;">
          <label class="form-label" style="margin-bottom:6px;">Select Vehicle <span class="required">*</span></label>
          <div id="asv-vehicle-list"></div>
        </div>

        <div class="admin-edit-grid">
          <div class="form-group">
            <label class="form-label" for="asv-service-category">Service Category <span class="required">*</span></label>
            <select id="asv-service-category" class="form-select">
              ${SERVICE_TYPE_OPTIONS.map(o => `<option value="${o.value}">${escapeHtml(o.label)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="asv-service-type">Work Title / Summary <span class="required">*</span></label>
            <input type="text" id="asv-service-type" class="form-input" placeholder="e.g. Periodic Service, Ceramic Coating">
          </div>

          <div class="form-group full">
            <label class="form-label" for="asv-task-input">Tasks to be Done</label>
            <div class="admin-task-input-row">
              <input type="text" id="asv-task-input" class="form-input" placeholder="Type a task (e.g. Engine oil change) and press Enter or click Add">
              <button type="button" class="btn btn-outline btn-sm" id="asv-add-task-btn">+ Add Task</button>
            </div>
            <div class="admin-task-list" id="asv-draft-tasks" style="margin-top:8px;"></div>
          </div>

          <div class="form-group">
            <label class="form-label" for="asv-delivery">Estimated Delivery Date &amp; Time <span class="required">*</span></label>
            <input type="datetime-local" id="asv-delivery" class="form-input" value="${toDateTimeLocalValue(todayISO())}">
          </div>

          <div class="form-group">
            <label class="form-label" for="asv-charges">Estimated Charges (₹) <span class="required">*</span></label>
            <input type="number" id="asv-charges" class="form-input" min="0" step="1" placeholder="0">
          </div>

          <div class="form-group full">
            <label class="form-label" for="asv-note">Additional Notes</label>
            <textarea id="asv-note" class="form-input" rows="2" placeholder="Optional customer instructions or inspection notes"></textarea>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline btn-sm" data-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-asv-submit">Add to Service Center</button>
      `
    });

    const errEl = document.getElementById('asv-error');
    const userSearch = document.getElementById('asv-user-search');
    const suggestList = document.getElementById('asv-suggest-list');
    const userPickerWrap = document.getElementById('asv-user-picker-wrap');
    const selectedChip = document.getElementById('asv-selected-user-chip');
    const vehicleSection = document.getElementById('asv-vehicle-section');
    const vehicleList = document.getElementById('asv-vehicle-list');
    const taskInput = document.getElementById('asv-task-input');
    const addTaskBtn = document.getElementById('asv-add-task-btn');
    const draftTasksEl = document.getElementById('asv-draft-tasks');
    const submitBtn = document.getElementById('btn-asv-submit');

    function showErr(msg) {
      errEl.textContent = msg;
      errEl.style.display = 'block';
    }
    function hideErr() {
      errEl.textContent = '';
      errEl.style.display = 'none';
    }

    function renderDraftTasks() {
      if (!draftTasks.length) {
        draftTasksEl.innerHTML = `<div style="font-size:0.78rem; color:var(--color-text-muted);">No individual tasks added yet — the primary work title will be added as the default task.</div>`;
        return;
      }
      draftTasksEl.innerHTML = draftTasks.map((t, i) => `
        <div class="admin-task-row">
          <span class="admin-task-title">${escapeHtml(t.title)}</span>
          <span class="admin-badge amber">Pending</span>
          <button type="button" class="admin-task-remove" data-remove-idx="${i}" aria-label="Remove task">&times;</button>
        </div>
      `).join('');
      draftTasksEl.querySelectorAll('[data-remove-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.getAttribute('data-remove-idx'));
          draftTasks.splice(idx, 1);
          renderDraftTasks();
        });
      });
    }

    function addDraftTask() {
      const val = taskInput.value.trim();
      if (!val) return;
      draftTasks.push({ title: val, status: 'pending' });
      taskInput.value = '';
      renderDraftTasks();
      taskInput.focus();
    }

    addTaskBtn.addEventListener('click', addDraftTask);
    taskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addDraftTask();
      }
    });
    renderDraftTasks();

    function renderUserVehicles() {
      if (!selectedUser) {
        vehicleSection.style.display = 'none';
        return;
      }
      vehicleSection.style.display = 'flex';
      const userVehs = vehicles.filter(v => vehicleOwnerId(v) === selectedUser.id);
      if (!userVehs.length) {
        selectedVehicleId = null;
        vehicleList.innerHTML = `<div class="admin-empty-panel" style="padding:18px 12px;">No vehicles registered for this user. Please ask the customer to register their vehicle from their dashboard first.</div>`;
        return;
      }
      if (!selectedVehicleId || !userVehs.some(v => v.id === selectedVehicleId)) {
        selectedVehicleId = userVehs[0].id;
      }
      vehicleList.innerHTML = `
        <div class="admin-veh-picker">
          ${userVehs.map(v => `
            <button type="button" class="admin-veh-option${v.id === selectedVehicleId ? ' selected' : ''}" data-veh-id="${escapeHtml(v.id)}">
              <div style="font-weight:700; font-size:0.9rem;">${escapeHtml(vehicleLabel(v))}</div>
              <div class="admin-mono" style="font-size:0.75rem; color:var(--color-text-muted); margin-top:2px;">${escapeHtml(vehicleReg(v))}${v.year ? ' • ' + escapeHtml(v.year) : ''}${v.fuel_type ? ' • ' + escapeHtml(v.fuel_type) : ''}</div>
            </button>
          `).join('')}
        </div>
      `;
      vehicleList.querySelectorAll('[data-veh-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          selectedVehicleId = btn.getAttribute('data-veh-id');
          renderUserVehicles();
        });
      });
    }

    function selectUser(user) {
      selectedUser = user;
      selectedVehicleId = null;
      suggestList.classList.remove('open');
      userPickerWrap.style.display = 'none';
      const displayName = user.full_name || user.email || 'User';
      selectedChip.style.display = 'block';
      selectedChip.innerHTML = `
        <div class="admin-selected-chip">
          <div class="admin-selected-chip-info">
            <span class="admin-mini-avatar">${escapeHtml(initials(displayName))}</span>
            <div>
              <div class="admin-cell-main">${escapeHtml(displayName)}</div>
              <div class="admin-cell-sub">${escapeHtml(user.email || user.phone || user.id)}</div>
            </div>
          </div>
          <button type="button" class="admin-chip-clear" id="asv-clear-user">Change</button>
        </div>
      `;
      selectedChip.querySelector('#asv-clear-user').addEventListener('click', () => {
        selectedUser = null;
        selectedVehicleId = null;
        selectedChip.style.display = 'none';
        userPickerWrap.style.display = 'block';
        vehicleSection.style.display = 'none';
        userSearch.value = '';
        userSearch.focus();
      });
      renderUserVehicles();
      hideErr();
    }

    function renderSuggestions(query) {
      const q = String(query || '').trim().toLowerCase();
      const matches = profiles.filter(u => {
        const name = String(u.full_name || '').toLowerCase();
        const email = String(u.email || '').toLowerCase();
        const phone = String(u.phone || '').toLowerCase();
        return !q || name.includes(q) || email.includes(q) || phone.includes(q);
      }).slice(0, 8);

      if (!matches.length) {
        suggestList.innerHTML = `<div class="admin-suggest-empty">No matching users found</div>`;
        suggestList.classList.add('open');
        return;
      }

      suggestList.innerHTML = matches.map(u => {
        const displayName = u.full_name || u.email || 'User';
        const sub = [u.email, u.phone].filter(Boolean).join(' • ') || u.id;
        return `
          <button type="button" class="admin-suggest-item" role="option" data-suggest-id="${escapeHtml(u.id)}">
            <span class="admin-mini-avatar">${escapeHtml(initials(displayName))}</span>
            <div style="min-width:0;">
              <div class="admin-cell-main">${escapeHtml(displayName)}</div>
              <div class="admin-cell-sub">${escapeHtml(sub)}</div>
            </div>
          </button>
        `;
      }).join('');
      suggestList.classList.add('open');

      suggestList.querySelectorAll('[data-suggest-id]').forEach(btn => {
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const u = profiles.find(p => p.id === btn.getAttribute('data-suggest-id'));
          if (u) selectUser(u);
        });
      });
    }

    userSearch.addEventListener('input', () => renderSuggestions(userSearch.value));
    userSearch.addEventListener('focus', () => renderSuggestions(userSearch.value));
    userSearch.addEventListener('blur', () => {
      setTimeout(() => suggestList.classList.remove('open'), 150);
    });

    submitBtn.addEventListener('click', async () => {
      hideErr();
      if (!selectedUser) return showErr('Please search and select a customer.');
      if (!selectedVehicleId) return showErr('Please select a vehicle registered by this customer.');

      const service_type = document.getElementById('asv-service-category').value;
      const work_title = document.getElementById('asv-service-type').value.trim() || serviceTypeLabel(service_type);
      const estimated_delivery = document.getElementById('asv-delivery').value.trim();
      const chargesRaw = document.getElementById('asv-charges').value.trim();
      const charges = chargesRaw === '' ? 0 : parseFloat(chargesRaw);
      const note = document.getElementById('asv-note').value.trim();

      if (!work_title) return showErr('Please describe what work is going to be done.');
      if (!estimated_delivery) return showErr('Please enter an estimated delivery date and time.');
      if (isNaN(charges) || charges < 0) return showErr('Please enter valid estimated charges.');

      const pendingTaskText = taskInput.value.trim();
      const finalTasks = draftTasks.slice();
      if (pendingTaskText) finalTasks.push({ title: pendingTaskText, status: 'pending' });
      if (!finalTasks.length) finalTasks.push({ title: work_title, status: 'pending' });

      const notes = serializeBookingNotes({
        workflow_status: 'Waiting',
        work_title,
        tasks: finalTasks,
        charges,
        estimated_delivery,
        note
      });

      submitBtn.disabled = true;
      submitBtn.textContent = 'Adding...';
      try {
        await adminApiFetch('/api/admin/bookings', {
          method: 'POST',
          body: {
            customer_id: selectedUser.id,
            vehicle_id: selectedVehicleId,
            service_type,
            preferred_date: toPreferredDate(estimated_delivery),
            status: 'pending',
            notes
          }
        });
        await loadLiveData();
        closeModal();
        showToast('Vehicle added to Service Center.');
      } catch (err) {
        if (err && err.status === 401) return;
        console.error('[ZK Admin Add Service Booking Error]', err);
        showErr(friendlyDbError(err, 'Unable to add vehicle to Service Center.'));
        submitBtn.disabled = false;
        submitBtn.textContent = 'Add to Service Center';
      }
    });
  }

  function openServiceDetailModal(b, editMode = false) {
    const owner = getProfileById(bookingOwnerId(b));
    const veh = getVehicleById(b.vehicle_id, bookingOwnerId(b));
    const meta = parseBookingMeta(b);
    const currentStatus = normalizeServiceStatus(b.status, b);
    const ownerName = (owner && (owner.full_name || owner.email)) || '—';

    if (!editMode) {
      const doneCount = meta.tasks.filter(t => t.status === 'done').length;
      const tasksHtml = meta.tasks.length
        ? `
          <div class="admin-task-list">
            ${meta.tasks.map((t, idx) => `
              <div class="admin-task-row">
                <span class="admin-task-title${t.status === 'done' ? ' is-done' : ''}">${escapeHtml(t.title)}</span>
                <div class="admin-task-status-group" role="group" aria-label="Task status">
                  <button type="button" class="admin-task-status-btn pending${t.status === 'pending' ? ' active' : ''}" data-task-idx="${idx}" data-task-status="pending">Pending</button>
                  <button type="button" class="admin-task-status-btn ongoing${t.status === 'ongoing' ? ' active' : ''}" data-task-idx="${idx}" data-task-status="ongoing">On Going</button>
                  <button type="button" class="admin-task-status-btn done${t.status === 'done' ? ' active' : ''}" data-task-idx="${idx}" data-task-status="done">Done</button>
                </div>
              </div>
            `).join('')}
          </div>
        `
        : `<div class="admin-empty-panel" style="padding:16px;">No tasks listed yet. Click <strong>Edit Details</strong> to add tasks.</div>`;

      openModal({
        eyebrow: `${currentStatus.toUpperCase()} • ${bookingCode(b)}`,
        title: `${vehicleLabel(veh)} — ${bookingTitle(b)}`,
        bodyHtml: `
          <div id="svc-detail-err" class="auth-inline-alert" style="display:none; margin:0;"></div>

          <div class="admin-detail-grid">
            <div class="admin-detail-field"><span class="admin-detail-label">Customer</span><span class="admin-detail-value">${escapeHtml(ownerName)}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Contact (Phone)</span><span class="admin-detail-value admin-mono">${renderPhoneHtml(owner && owner.phone)}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Email</span><span class="admin-detail-value">${escapeHtml((owner && owner.email) || '—')}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Vehicle</span><span class="admin-detail-value">${escapeHtml(vehicleLabel(veh))}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Registration</span><span class="admin-detail-value admin-mono">${escapeHtml(vehicleReg(veh))}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Est. Delivery</span><span class="admin-detail-value">${escapeHtml(formatDateTimeDisplay(meta.estimated_delivery || b.preferred_date))}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Estimated Charges</span><span class="admin-detail-value text-red admin-mono">${formatINR(bookingAmount(b))}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Payment Mode</span><span class="admin-detail-value">${escapeHtml(bookingPaymentMethod(b) || '—')}</span></div>
            <div class="admin-detail-field"><span class="admin-detail-label">Payment Status</span><span class="admin-detail-value"><span class="admin-badge ${statusBadgeClass(bookingPaymentStatus(b))}">${escapeHtml(bookingPaymentStatus(b))}</span></span></div>
            ${meta.note ? `<div class="admin-detail-field full"><span class="admin-detail-label">Notes</span><span class="admin-detail-value">${escapeHtml(meta.note)}</span></div>` : ''}
          </div>

          <div>
            <div class="admin-detail-label" style="margin-bottom:6px;">Overall Vehicle Status</div>
            <div class="admin-status-picker" id="svc-status-picker">
              ${SERVICE_STATUSES.map(st => `
                <button type="button" class="admin-status-opt${st === currentStatus ? ' active' : ''}" data-status="${escapeHtml(st)}">${escapeHtml(st)}</button>
              `).join('')}
            </div>
          </div>

          <div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
              <span class="admin-detail-label" style="margin:0;">Work Tasks</span>
              <div style="display:inline-flex; align-items:center; gap:8px;">
                ${meta.tasks.length && doneCount < meta.tasks.length
            ? `<button type="button" class="btn btn-outline btn-sm" id="btn-tasks-all-done" style="padding:4px 10px; font-size:0.74rem;">✓ All Completed</button>`
            : ''}
                <span class="dash-card-tag">${doneCount}/${meta.tasks.length} Done</span>
              </div>
            </div>
            ${tasksHtml}
          </div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-outline btn-sm" id="btn-svc-delete" style="margin-right:auto;">Delete</button>
          <button type="button" class="btn btn-outline btn-sm" data-modal-close>Close</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-svc-edit">Edit Details</button>
        `
      });

      const errEl = document.getElementById('svc-detail-err');
      const showSvcErr = (msg) => {
        if (!errEl) return;
        errEl.textContent = msg;
        errEl.style.display = 'block';
      };

      // Status change handler (with Delivered confirmation popup -> History)
      modalBody.querySelectorAll('#svc-status-picker [data-status]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const nextStatus = btn.getAttribute('data-status');
          if (!nextStatus || nextStatus === currentStatus) return;

          let chosenPaymentMethod = meta.payment_method || '';
          let chosenPaymentStatus = meta.payment_status || '';
          let deliveredAt = meta.delivered_at || '';

          if (nextStatus === 'Delivered') {
            const selectedMode = await showDeliveredPaymentDialog({
              vehicleName: vehicleLabel(veh),
              ownerName,
              amount: bookingAmount(b),
              currentMethod: meta.payment_method
            });
            if (!selectedMode) return;
            chosenPaymentMethod = selectedMode;
            chosenPaymentStatus = selectedMode === 'Credit' ? 'Credit' : 'Completed';
            deliveredAt = new Date().toISOString();
          }

          btn.disabled = true;
          try {
            const dbStatus = uiStatusToDbStatus(nextStatus);
            const nextNotes = serializeBookingNotes({
              workflow_status: nextStatus,
              work_title: meta.work_title || bookingTitle(b),
              tasks: meta.tasks,
              charges: meta.charges,
              estimated_delivery: meta.estimated_delivery,
              note: meta.note,
              payment_method: chosenPaymentMethod,
              payment_status: chosenPaymentStatus,
              delivered_at: deliveredAt
            });
            const updated = await adminApiFetch(`/api/admin/bookings/${encodeURIComponent(b.id)}`, {
              method: 'PATCH',
              body: { status: dbStatus, notes: nextNotes }
            });
            await loadLiveData();
            if (nextStatus === 'Delivered') {
              closeModal();
              showToast(`${vehicleLabel(veh)} marked as Delivered (${chosenPaymentMethod}) and moved to History.`);
            } else {
              const fresh = bookings.find(item => item.id === b.id) || { ...b, ...updated, status: dbStatus, notes: nextNotes };
              openServiceDetailModal(fresh, false);
              showToast(`Status updated to ${nextStatus}.`);
            }
          } catch (err) {
            if (err && err.status === 401) return;
            console.error('[ZK Admin Status Update Error]', err);
            showSvcErr(friendlyDbError(err, 'Unable to update vehicle status.'));
            btn.disabled = false;
          }
        });
      });

      // Individual task status toggle handler (Pending / On Going / Done)
      modalBody.querySelectorAll('[data-task-idx][data-task-status]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const idx = Number(btn.getAttribute('data-task-idx'));
          const nextTaskStatus = btn.getAttribute('data-task-status');
          if (!meta.tasks[idx] || meta.tasks[idx].status === nextTaskStatus) return;

          const nextTasks = meta.tasks.map((t, i) => i === idx ? { ...t, status: nextTaskStatus } : t);
          const nextNotes = serializeBookingNotes({
            workflow_status: currentStatus,
            work_title: meta.work_title || bookingTitle(b),
            tasks: nextTasks,
            charges: meta.charges,
            estimated_delivery: meta.estimated_delivery,
            note: meta.note,
            payment_method: meta.payment_method,
            payment_status: meta.payment_status,
            delivered_at: meta.delivered_at
          });

          btn.disabled = true;
          try {
            const updated = await adminApiFetch(`/api/admin/bookings/${encodeURIComponent(b.id)}`, {
              method: 'PATCH',
              body: { notes: nextNotes }
            });
            await loadLiveData();
            const fresh = bookings.find(item => item.id === b.id) || { ...b, ...updated, notes: nextNotes };
            openServiceDetailModal(fresh, false);
            showToast(`Task marked ${taskStatusLabel(nextTaskStatus)}.`);
          } catch (err) {
            if (err && err.status === 401) return;
            console.error('[ZK Admin Task Update Error]', err);
            showSvcErr(friendlyDbError(err, 'Unable to update task status.'));
            btn.disabled = false;
          }
        });
      });

      // "All Completed" button for subtasks (marks every task done in one click)
      const allDoneBtn = document.getElementById('btn-tasks-all-done');
      if (allDoneBtn) {
        allDoneBtn.addEventListener('click', async () => {
          const nextTasks = meta.tasks.map(t => ({ ...t, status: 'done' }));
          const nextNotes = serializeBookingNotes({
            workflow_status: currentStatus,
            work_title: meta.work_title || bookingTitle(b),
            tasks: nextTasks,
            charges: meta.charges,
            estimated_delivery: meta.estimated_delivery,
            note: meta.note,
            payment_method: meta.payment_method,
            payment_status: meta.payment_status,
            delivered_at: meta.delivered_at
          });
          allDoneBtn.disabled = true;
          allDoneBtn.textContent = 'Updating...';
          try {
            const updated = await adminApiFetch(`/api/admin/bookings/${encodeURIComponent(b.id)}`, {
              method: 'PATCH',
              body: { notes: nextNotes }
            });
            await loadLiveData();
            const fresh = bookings.find(item => item.id === b.id) || { ...b, ...updated, notes: nextNotes };
            openServiceDetailModal(fresh, false);
            showToast('All tasks marked as completed.');
          } catch (err) {
            if (err && err.status === 401) return;
            console.error('[ZK Admin All Tasks Done Error]', err);
            showSvcErr(friendlyDbError(err, 'Unable to update tasks.'));
            allDoneBtn.disabled = false;
            allDoneBtn.textContent = '✓ All Completed';
          }
        });
      }

      document.getElementById('btn-svc-edit').addEventListener('click', () => openServiceDetailModal(b, true));
      document.getElementById('btn-svc-delete').addEventListener('click', async () => {
        const confirmed = await showConfirmDialog({
          title: 'Delete Service Record?',
          description: `Permanently delete "${bookingTitle(b)}" for ${vehicleLabel(veh)}? This cannot be undone.`,
          confirmText: 'Yes, Delete',
          cancelText: 'Cancel',
          confirmDanger: true
        });
        if (!confirmed) return;
        try {
          await adminApiFetch(`/api/admin/bookings/${encodeURIComponent(b.id)}`, { method: 'DELETE' });
          await loadLiveData();
          closeModal();
          showToast('Service record deleted.');
        } catch (err) {
          if (err && err.status === 401) return;
          console.error('[ZK Admin Delete Booking Error]', err);
          showSvcErr(friendlyDbError(err, 'Unable to delete service record.'));
        }
      });
      return;
    }

    // EDIT MODE
    let editTasks = meta.tasks.map(t => ({ ...t }));

    openModal({
      eyebrow: `EDIT SERVICE • ${bookingCode(b)}`,
      title: `Edit ${vehicleLabel(veh)}`,
      bodyHtml: `
        <div id="svc-edit-err" class="auth-inline-alert" style="display:none; margin:0;"></div>
        <div class="admin-edit-grid">
          <div class="form-group">
            <label class="form-label" for="sve-service-category">Service Category <span class="required">*</span></label>
            <select id="sve-service-category" class="form-select">
              ${SERVICE_TYPE_OPTIONS.map(o => `<option value="${o.value}"${String(b.service_type || '').toLowerCase() === o.value ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="sve-service-type">Work Title / Summary <span class="required">*</span></label>
            <input type="text" id="sve-service-type" class="form-input" value="${escapeHtml(bookingTitle(b))}">
          </div>
          <div class="form-group">
            <label class="form-label" for="sve-delivery">Estimated Delivery Date &amp; Time</label>
            <input type="datetime-local" id="sve-delivery" class="form-input" value="${escapeHtml(toDateTimeLocalValue(meta.estimated_delivery || b.preferred_date))}">
          </div>
          <div class="form-group">
            <label class="form-label" for="sve-charges">Estimated Charges (₹)</label>
            <input type="number" id="sve-charges" class="form-input" min="0" step="1" value="${Number(meta.charges || bookingAmount(b) || 0)}">
          </div>
          <div class="form-group full">
            <label class="form-label" for="sve-note">Notes</label>
            <textarea id="sve-note" class="form-input" rows="2">${escapeHtml(meta.note || '')}</textarea>
          </div>
          <div class="form-group full">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
              <label class="form-label" for="sve-task-input" style="margin:0;">Manage Tasks</label>
              <button type="button" class="admin-chip-clear" id="sve-all-done-btn" style="border-color:var(--color-accent-green); color:var(--color-accent-green);">✓ All Completed</button>
            </div>
            <div class="admin-task-input-row">
              <input type="text" id="sve-task-input" class="form-input" placeholder="Add a new task and press Enter">
              <button type="button" class="btn btn-outline btn-sm" id="sve-add-task-btn">+ Add Task</button>
            </div>
            <div class="admin-task-list" id="sve-tasks-list" style="margin-top:8px;"></div>
          </div>
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-outline btn-sm" id="btn-sve-cancel">Cancel</button>
        <button type="button" class="btn btn-primary btn-sm" id="btn-sve-save">Save Changes</button>
      `
    });

    const editErr = document.getElementById('svc-edit-err');
    const editTaskInput = document.getElementById('sve-task-input');
    const editTasksList = document.getElementById('sve-tasks-list');

    function renderEditTasks() {
      if (!editTasks.length) {
        editTasksList.innerHTML = `<div style="font-size:0.78rem; color:var(--color-text-muted);">No tasks yet.</div>`;
        return;
      }
      editTasksList.innerHTML = editTasks.map((t, i) => `
        <div class="admin-task-row">
          <input type="text" class="form-input" style="flex:1 1 160px; padding:6px 10px;" data-edit-title="${i}" value="${escapeHtml(t.title)}">
          <div class="admin-task-status-group">
            <button type="button" class="admin-task-status-btn pending${t.status === 'pending' ? ' active' : ''}" data-edit-idx="${i}" data-edit-status="pending">Pending</button>
            <button type="button" class="admin-task-status-btn ongoing${t.status === 'ongoing' ? ' active' : ''}" data-edit-idx="${i}" data-edit-status="ongoing">On Going</button>
            <button type="button" class="admin-task-status-btn done${t.status === 'done' ? ' active' : ''}" data-edit-idx="${i}" data-edit-status="done">Done</button>
          </div>
          <button type="button" class="admin-task-remove" data-edit-remove="${i}" aria-label="Remove task">&times;</button>
        </div>
      `).join('');

      editTasksList.querySelectorAll('[data-edit-title]').forEach(inp => {
        inp.addEventListener('input', () => {
          editTasks[Number(inp.getAttribute('data-edit-title'))].title = inp.value;
        });
      });
      editTasksList.querySelectorAll('[data-edit-idx][data-edit-status]').forEach(btn => {
        btn.addEventListener('click', () => {
          editTasks[Number(btn.getAttribute('data-edit-idx'))].status = btn.getAttribute('data-edit-status');
          renderEditTasks();
        });
      });
      editTasksList.querySelectorAll('[data-edit-remove]').forEach(btn => {
        btn.addEventListener('click', () => {
          editTasks.splice(Number(btn.getAttribute('data-edit-remove')), 1);
          renderEditTasks();
        });
      });
    }

    function pushEditTask() {
      const val = editTaskInput.value.trim();
      if (!val) return;
      editTasks.push({ title: val, status: 'pending' });
      editTaskInput.value = '';
      renderEditTasks();
      editTaskInput.focus();
    }
    document.getElementById('sve-add-task-btn').addEventListener('click', pushEditTask);
    const editAllDoneBtn = document.getElementById('sve-all-done-btn');
    if (editAllDoneBtn) {
      editAllDoneBtn.addEventListener('click', () => {
        if (!editTasks.length) return;
        editTasks = editTasks.map(t => ({ ...t, status: 'done' }));
        renderEditTasks();
      });
    }
    editTaskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        pushEditTask();
      }
    });
    renderEditTasks();

    document.getElementById('btn-sve-cancel').addEventListener('click', () => openServiceDetailModal(b, false));
    document.getElementById('btn-sve-save').addEventListener('click', async () => {
      editErr.style.display = 'none';
      const service_type = document.getElementById('sve-service-category').value;
      const work_title = document.getElementById('sve-service-type').value.trim() || serviceTypeLabel(service_type);
      const estimated_delivery = document.getElementById('sve-delivery').value.trim();
      const charges = parseFloat(document.getElementById('sve-charges').value || '0');
      const note = document.getElementById('sve-note').value.trim();
      if (!work_title) {
        editErr.textContent = 'Work title is required.';
        editErr.style.display = 'block';
        return;
      }
      if (isNaN(charges) || charges < 0) {
        editErr.textContent = 'Enter a valid charges amount.';
        editErr.style.display = 'block';
        return;
      }
      const pendingNew = editTaskInput.value.trim();
      if (pendingNew) editTasks.push({ title: pendingNew, status: 'pending' });

      const notes = serializeBookingNotes({
        workflow_status: currentStatus,
        work_title,
        tasks: editTasks,
        charges,
        estimated_delivery,
        note,
        payment_method: meta.payment_method,
        payment_status: meta.payment_status,
        delivered_at: meta.delivered_at
      });

      const saveBtn = document.getElementById('btn-sve-save');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      try {
        const updated = await adminApiFetch(`/api/admin/bookings/${encodeURIComponent(b.id)}`, {
          method: 'PATCH',
          body: {
            service_type,
            preferred_date: toPreferredDate(estimated_delivery),
            notes
          }
        });
        await loadLiveData();
        const fresh = bookings.find(item => item.id === b.id) || { ...b, ...updated, service_type, notes };
        openServiceDetailModal(fresh, false);
        showToast('Service details updated.');
      } catch (err) {
        if (err && err.status === 401) return;
        console.error('[ZK Admin Edit Booking Error]', err);
        editErr.textContent = friendlyDbError(err, 'Unable to save service details.');
        editErr.style.display = 'block';
        saveBtn.disabled = false;
        saveBtn.textContent = 'Save Changes';
      }
    });
  }

  function renderServiceCenter() {
    const grid = document.getElementById('service-center-grid');
    const countTag = document.getElementById('service-count-tag');
    if (!grid) return;

    const active = bookings.filter(b => !isDeliveredBooking(b));
    const filtered = active.filter(b => serviceFilter === 'all' || normalizeServiceStatus(b.status, b) === serviceFilter);
    if (countTag) countTag.textContent = `${filtered.length} vehicle${filtered.length === 1 ? '' : 's'}`;

    if (!filtered.length) {
      grid.innerHTML = `<div class="admin-card" style="grid-column: 1 / -1;"><div class="state-box"><span class="state-box-title">No Data Present</span></div></div>`;
      return;
    }

    grid.innerHTML = filtered.map(b => {
      const owner = getProfileById(bookingOwnerId(b));
      const veh = getVehicleById(b.vehicle_id, bookingOwnerId(b));
      const meta = parseBookingMeta(b);
      const status = normalizeServiceStatus(b.status, b);
      const doneCount = meta.tasks.filter(t => t.status === 'done').length;
      const taskSummary = meta.tasks.length ? `${doneCount}/${meta.tasks.length} tasks done` : 'No tasks yet';
      return `
        <button type="button" class="admin-service-card" data-booking-id="${escapeHtml(b.id)}">
          <div class="admin-service-top">
            <div>
              <span class="admin-detail-label">${escapeHtml(bookingCode(b))} • ${escapeHtml(vehicleReg(veh))}</span>
              <div class="admin-service-vehicle">${escapeHtml(vehicleLabel(veh))}</div>
            </div>
            <span class="admin-badge ${statusBadgeClass(status)}">${escapeHtml(status)}</span>
          </div>
          <div class="admin-service-meta">
            <div><span class="admin-meta-label">Owner</span><span class="admin-meta-val">${escapeHtml((owner && (owner.full_name || owner.email)) || '—')}</span></div>
            <div><span class="admin-meta-label">Service</span><span class="admin-meta-val">${escapeHtml(bookingTitle(b))}</span></div>
            <div><span class="admin-meta-label">Tasks</span><span class="admin-meta-val">${escapeHtml(taskSummary)}</span></div>
            <div><span class="admin-meta-label">Delivery</span><span class="admin-meta-val">${escapeHtml(formatDateTimeDisplay(meta.estimated_delivery || b.preferred_date))}</span></div>
          </div>
          <div class="admin-service-foot">
            <span class="admin-service-price">${bookingAmount(b) > 0 ? formatINR(bookingAmount(b)) : '₹0'}</span>
            <span class="admin-link-hint">Manage →</span>
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('.admin-service-card').forEach(card => {
      card.addEventListener('click', () => {
        const b = bookings.find(item => String(item.id) === card.getAttribute('data-booking-id'));
        if (b) openServiceDetailModal(b, false);
      });
    });
  }

  /* ==========================================================================
     10. HISTORY & PAYMENTS
     ========================================================================== */
  function renderHistory(query = '') {
    const tbody = document.getElementById('history-table-body');
    const countTag = document.getElementById('history-count-tag');
    if (!tbody) return;

    const q = query.trim().toLowerCase();
    const completed = bookings.filter(isDeliveredBooking).filter(b => {
      const owner = getProfileById(bookingOwnerId(b));
      const veh = getVehicleById(b.vehicle_id, bookingOwnerId(b));
      return !q ||
        bookingCode(b).toLowerCase().includes(q) ||
        vehicleLabel(veh).toLowerCase().includes(q) ||
        String((owner && owner.full_name) || '').toLowerCase().includes(q);
    });

    if (countTag) countTag.textContent = `${completed.length} record${completed.length === 1 ? '' : 's'}`;
    if (!completed.length) {
      tbody.innerHTML = `<tr class="admin-empty-row"><td colspan="6" style="text-align:center; color:var(--color-text-muted); padding:28px; font-weight:600;">No Data Present</td></tr>`;
      return;
    }

    tbody.innerHTML = completed.map(b => {
      const owner = getProfileById(bookingOwnerId(b));
      const veh = getVehicleById(b.vehicle_id, bookingOwnerId(b));
      return `
        <tr class="clickable" data-history-id="${escapeHtml(b.id)}">
          <td data-label="Job ID" class="admin-mono">${escapeHtml(bookingCode(b))}</td>
          <td data-label="Vehicle"><div><span class="admin-cell-main">${escapeHtml(vehicleLabel(veh))}</span><span class="admin-cell-sub admin-mono">${escapeHtml(vehicleReg(veh))}</span></div></td>
          <td data-label="Owner">${escapeHtml((owner && owner.full_name) || '—')}</td>
          <td data-label="Delivered">${escapeHtml(formatDate(parseBookingMeta(b).delivered_at || b.updated_at || b.created_at))}</td>
          <td data-label="Final Amount" class="admin-mono">${formatINR(bookingAmount(b))}</td>
          <td data-label="Action"><span class="admin-link-hint">Details →</span></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('tr[data-history-id]').forEach(tr => {
      tr.addEventListener('click', () => {
        const b = bookings.find(item => String(item.id) === tr.getAttribute('data-history-id'));
        if (b) openServiceDetailModal(b);
      });
    });
  }

  function renderPayments(query = '') {
    const tbody = document.getElementById('payments-table-body');
    const kpiEl = document.getElementById('payments-summary-kpis');
    if (!tbody) return;

    const completedSum = bookings.filter(b => bookingPaymentStatus(b) === 'Completed').reduce((s, b) => s + bookingAmount(b), 0);
    const creditSum = bookings.filter(b => bookingPaymentStatus(b) === 'Credit').reduce((s, b) => s + bookingAmount(b), 0);
    const dueSum = bookings.filter(b => bookingPaymentStatus(b) === 'Due').reduce((s, b) => s + bookingAmount(b), 0);

    if (kpiEl) {
      kpiEl.innerHTML = `
        <div class="admin-kpi-card"><span class="admin-kpi-label">Total Ledger</span><div class="admin-kpi-value">${formatINR(completedSum + creditSum + dueSum)}</div><span class="admin-kpi-note">${bookings.length} records</span></div>
        <div class="admin-kpi-card"><span class="admin-kpi-label">Completed</span><div class="admin-kpi-value" style="color:var(--color-accent-green);">${formatINR(completedSum)}</div><span class="admin-kpi-note">Paid &amp; settled</span></div>
        <div class="admin-kpi-card"><span class="admin-kpi-label">Credit</span><div class="admin-kpi-value" style="color:var(--color-accent-amber);">${formatINR(creditSum)}</div><span class="admin-kpi-note">On credit terms</span></div>
        <div class="admin-kpi-card accent"><span class="admin-kpi-label">Due</span><div class="admin-kpi-value text-red">${formatINR(dueSum)}</div><span class="admin-kpi-note">Awaiting payment</span></div>
      `;
    }

    const q = query.trim().toLowerCase();
    const filtered = bookings.filter(b => {
      const pStatus = bookingPaymentStatus(b);
      const owner = getProfileById(bookingOwnerId(b));
      const veh = getVehicleById(b.vehicle_id, bookingOwnerId(b));
      const matchesFilter = paymentFilter === 'all' || pStatus === paymentFilter;
      const matchesQuery = !q ||
        bookingCode(b).toLowerCase().includes(q) ||
        String((owner && owner.full_name) || '').toLowerCase().includes(q) ||
        vehicleLabel(veh).toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr class="admin-empty-row"><td colspan="7" style="text-align:center; color:var(--color-text-muted); padding:28px; font-weight:600;">No Data Present</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(b => {
      const owner = getProfileById(bookingOwnerId(b));
      const veh = getVehicleById(b.vehicle_id, bookingOwnerId(b));
      const pStatus = bookingPaymentStatus(b);
      return `
        <tr class="clickable" data-pay-id="${escapeHtml(b.id)}">
          <td data-label="Invoice" class="admin-mono">${escapeHtml(bookingCode(b))}</td>
          <td data-label="Customer">${escapeHtml((owner && owner.full_name) || '—')}</td>
          <td data-label="Vehicle">${escapeHtml(vehicleLabel(veh))}</td>
          <td data-label="Date">${escapeHtml(formatDate(b.created_at))}</td>
          <td data-label="Method">${escapeHtml(bookingPaymentMethod(b) || '—')}</td>
          <td data-label="Amount" class="admin-mono">${formatINR(bookingAmount(b))}</td>
          <td data-label="Status"><span class="admin-badge ${statusBadgeClass(pStatus)}">${escapeHtml(pStatus)}</span></td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('tr[data-pay-id]').forEach(tr => {
      tr.addEventListener('click', () => {
        const b = bookings.find(item => String(item.id) === tr.getAttribute('data-pay-id'));
        if (b) openServiceDetailModal(b);
      });
    });
  }

  /* ==========================================================================
     11. LISTENERS & INIT
     ========================================================================== */
  let listenersBound = false;
  function initListeners() {
    if (listenersBound) return;
    listenersBound = true;

    const addStaffBtn = document.getElementById('btn-add-staff');
    if (addStaffBtn) addStaffBtn.addEventListener('click', openAddStaffModal);

    const addServiceVehicleBtn = document.getElementById('btn-add-service-vehicle');
    if (addServiceVehicleBtn) addServiceVehicleBtn.addEventListener('click', openAddServiceVehicleModal);

    const usersSearch = document.getElementById('users-search');
    if (usersSearch) usersSearch.addEventListener('input', e => renderUsers(e.target.value));

    const staffsSearch = document.getElementById('staffs-search');
    if (staffsSearch) staffsSearch.addEventListener('input', e => renderStaffs(e.target.value));

    const historySearch = document.getElementById('history-search');
    if (historySearch) historySearch.addEventListener('input', e => renderHistory(e.target.value));

    const paymentsSearch = document.getElementById('payments-search');
    if (paymentsSearch) paymentsSearch.addEventListener('input', e => renderPayments(e.target.value));

    document.querySelectorAll('#service-filter-pills .dash-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        serviceFilter = btn.getAttribute('data-filter') || 'all';
        document.querySelectorAll('#service-filter-pills .dash-filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderServiceCenter();
      });
    });

    document.querySelectorAll('#payments-filter-pills .dash-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        paymentFilter = btn.getAttribute('data-filter') || 'all';
        document.querySelectorAll('#payments-filter-pills .dash-filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        renderPayments(paymentsSearch ? paymentsSearch.value : '');
      });
    });

    const hash = window.location.hash.replace('#', '');
    if (hash && SECTION_META[hash]) switchSection(hash);
  }

  checkSessionOnLoad();
})();
