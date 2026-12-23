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

  function statusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s.includes('complete') || s === 'active' || s === 'paid' || s === 'delivered') return 'green';
    if (s.includes('progress') || s === 'due' || s === 'unpaid' || s === 'inactive') return 'red';
    if (s === 'credit' || s === 'pending' || s === 'on leave') return 'amber';
    return 'blue';
  }

  function bookingAmount(b) {
    const raw = b.final_amount ?? b.estimated_price ?? b.estimated_cost ?? b.total_price ?? b.amount ?? b.price;
    const n = Number(raw);
    return isNaN(n) ? 0 : n;
  }

  function bookingPaymentStatus(b) {
    const raw = String(b.payment_status || '').trim();
    if (raw) return raw;
    return String(b.status || '').toLowerCase().includes('complete') ? 'Completed' : 'Due';
  }

  function isCompletedBooking(b) {
    const s = String(b.status || '').toLowerCase();
    return s.includes('complete') || s === 'delivered' || s === 'closed' || s === 'done';
  }

  function getProfileById(userId) {
    return profiles.find(p => p.id === userId) || null;
  }

  function getVehicleById(vehicleId, userId) {
    if (vehicleId) {
      const found = vehicles.find(v => v.id === vehicleId);
      if (found) return found;
    }
    if (userId) return vehicles.find(v => v.user_id === userId) || null;
    return null;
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
    return b.service_type || b.service_category || b.title || b.service_name || 'Service Booking';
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
      } catch (e) {}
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
     7. USERS (READ-ONLY PROFILE MODAL)
     ========================================================================== */
  function openUserReadModal(user) {
    const userVehicles = vehicles.filter(v => v.user_id === user.id);
    const userBookings = bookings.filter(b => b.user_id === user.id);
    const spent = userBookings.reduce((s, b) => s + bookingAmount(b), 0);
    const primaryVeh = userVehicles[0];
    const displayName = user.full_name || user.email || 'User';

    openModal({
      eyebrow: 'USER PROFILE • READ ONLY',
      title: displayName,
      bodyHtml: `
        <div class="admin-profile-banner">
          <div class="admin-profile-avatar-lg">${escapeHtml(initials(displayName))}</div>
          <div>
            <div style="font-family:var(--font-display); font-size:1.1rem; font-weight:800;">${escapeHtml(displayName)}</div>
            <div style="font-family:var(--font-mono); font-size:0.75rem; color:var(--color-text-muted);">${escapeHtml(user.id)} • Joined ${escapeHtml(formatDate(user.created_at))}</div>
          </div>
        </div>
        <div class="admin-detail-grid">
          <div class="admin-detail-field"><span class="admin-detail-label">Email</span><span class="admin-detail-value">${escapeHtml(user.email || '—')}</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Phone</span><span class="admin-detail-value">${escapeHtml(user.phone || '—')}</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Vehicle</span><span class="admin-detail-value">${escapeHtml(vehicleLabel(primaryVeh))}</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Registration</span><span class="admin-detail-value admin-mono">${escapeHtml(vehicleReg(primaryVeh))}</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Total Bookings</span><span class="admin-detail-value">${userBookings.length}</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Total Billed</span><span class="admin-detail-value text-red admin-mono">${formatINR(spent)}</span></div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-outline btn-sm" data-modal-close>Close</button>`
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
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--color-text-muted); padding:28px; font-weight:600;">No Data Present</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(u => {
      const name = u.full_name || u.email || 'User';
      const veh = getVehicleById(null, u.id);
      const userBookings = bookings.filter(b => b.user_id === u.id);
      const spent = userBookings.reduce((s, b) => s + bookingAmount(b), 0);
      return `
        <tr class="clickable" data-user-id="${escapeHtml(u.id)}">
          <td>
            <div class="admin-user-cell">
              <span class="admin-mini-avatar">${escapeHtml(initials(name))}</span>
              <div>
                <span class="admin-cell-main">${escapeHtml(name)}</span>
                <span class="admin-cell-sub">${escapeHtml(u.email || '—')}</span>
              </div>
            </div>
          </td>
          <td class="admin-mono">${escapeHtml(u.phone || '—')}</td>
          <td><span class="admin-cell-main">${escapeHtml(vehicleLabel(veh))}</span><span class="admin-cell-sub admin-mono">${escapeHtml(vehicleReg(veh))}</span></td>
          <td>${userBookings.length}</td>
          <td class="admin-mono">${formatINR(spent)}</td>
          <td><span class="admin-link-hint">View Profile →</span></td>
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
          <button type="button" class="btn btn-outline btn-sm" id="btn-staff-delete" style="margin-right:auto; border-color:var(--color-primary); color:var(--color-primary);">Delete</button>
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
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--color-text-muted); padding:28px; font-weight:600;">No Data Present</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(s => `
      <tr class="clickable" data-staff-id="${escapeHtml(s.id)}">
        <td>
          <div class="admin-user-cell">
            <span class="admin-mini-avatar">${escapeHtml(initials(s.full_name))}</span>
            <div>
              <span class="admin-cell-main">${escapeHtml(s.full_name)}</span>
              <span class="admin-cell-sub">${escapeHtml(s.email)}</span>
            </div>
          </div>
        </td>
        <td>
          <span class="admin-cell-main" style="text-transform:capitalize;">${escapeHtml(s.role)}</span>
          <span class="admin-cell-sub">${escapeHtml(s.specialization || '—')}</span>
        </td>
        <td>${escapeHtml(formatDate(s.joined_at))}</td>
        <td><span class="admin-badge ${s.is_active ? 'green' : 'red'}">${s.is_active ? 'Active' : 'Inactive'}</span></td>
        <td class="admin-mono">${formatINR(s.salary)} / ${salarySuffix(s.salary_type)}</td>
        <td><span class="admin-link-hint">View / Edit →</span></td>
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
     9. SERVICE CENTER (Active Bookings)
     ========================================================================== */
  function openServiceDetailModal(b) {
    const owner = getProfileById(b.user_id);
    const veh = getVehicleById(b.vehicle_id, b.user_id);
    openModal({
      eyebrow: `ACTIVE SERVICE • ${bookingCode(b)}`,
      title: bookingTitle(b),
      bodyHtml: `
        <div class="admin-detail-grid">
          <div class="admin-detail-field"><span class="admin-detail-label">Owner</span><span class="admin-detail-value">${escapeHtml((owner && owner.full_name) || '—')}</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Vehicle</span><span class="admin-detail-value">${escapeHtml(vehicleLabel(veh))} (${escapeHtml(vehicleReg(veh))})</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Status</span><span class="admin-detail-value"><span class="admin-badge ${statusBadgeClass(b.status)}">${escapeHtml(b.status || 'Pending')}</span></span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Estimated Cost</span><span class="admin-detail-value text-red admin-mono">${formatINR(bookingAmount(b))}</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Created</span><span class="admin-detail-value">${escapeHtml(formatDate(b.created_at))}</span></div>
          <div class="admin-detail-field"><span class="admin-detail-label">Est. Delivery</span><span class="admin-detail-value">${escapeHtml(formatDate(b.estimated_delivery_date || b.delivery_date || b.scheduled_date))}</span></div>
          <div class="admin-detail-field full"><span class="admin-detail-label">Notes</span><span class="admin-detail-value">${escapeHtml(b.notes || b.description || '—')}</span></div>
        </div>
      `,
      footerHtml: `<button type="button" class="btn btn-outline btn-sm" data-modal-close>Close</button>`
    });
  }

  function renderServiceCenter() {
    const grid = document.getElementById('service-center-grid');
    const countTag = document.getElementById('service-count-tag');
    if (!grid) return;

    const active = bookings.filter(b => !isCompletedBooking(b));
    const filtered = active.filter(b => serviceFilter === 'all' || String(b.status || '').toLowerCase() === serviceFilter.toLowerCase());
    if (countTag) countTag.textContent = `${filtered.length} vehicle${filtered.length === 1 ? '' : 's'}`;

    if (!filtered.length) {
      grid.innerHTML = `<div class="admin-card" style="grid-column: 1 / -1;"><div class="state-box"><span class="state-box-title">No Data Present</span></div></div>`;
      return;
    }

    grid.innerHTML = filtered.map(b => {
      const owner = getProfileById(b.user_id);
      const veh = getVehicleById(b.vehicle_id, b.user_id);
      return `
        <button type="button" class="admin-service-card" data-booking-id="${escapeHtml(b.id)}">
          <div class="admin-service-top">
            <div>
              <span class="admin-detail-label">${escapeHtml(bookingCode(b))} • ${escapeHtml(vehicleReg(veh))}</span>
              <div class="admin-service-vehicle">${escapeHtml(vehicleLabel(veh))}</div>
            </div>
            <span class="admin-badge ${statusBadgeClass(b.status)}">${escapeHtml(b.status || 'Pending')}</span>
          </div>
          <div class="admin-service-meta">
            <div><span class="admin-meta-label">Owner</span><span class="admin-meta-val">${escapeHtml((owner && owner.full_name) || '—')}</span></div>
            <div><span class="admin-meta-label">Service</span><span class="admin-meta-val">${escapeHtml(bookingTitle(b))}</span></div>
          </div>
          <div class="admin-service-foot">
            <span class="admin-service-price">${bookingAmount(b) > 0 ? formatINR(bookingAmount(b)) : '₹0'}</span>
            <span class="admin-link-hint">Full Details →</span>
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll('.admin-service-card').forEach(card => {
      card.addEventListener('click', () => {
        const b = bookings.find(item => String(item.id) === card.getAttribute('data-booking-id'));
        if (b) openServiceDetailModal(b);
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
    const completed = bookings.filter(isCompletedBooking).filter(b => {
      const owner = getProfileById(b.user_id);
      const veh = getVehicleById(b.vehicle_id, b.user_id);
      return !q ||
        bookingCode(b).toLowerCase().includes(q) ||
        vehicleLabel(veh).toLowerCase().includes(q) ||
        String((owner && owner.full_name) || '').toLowerCase().includes(q);
    });

    if (countTag) countTag.textContent = `${completed.length} record${completed.length === 1 ? '' : 's'}`;
    if (!completed.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--color-text-muted); padding:28px; font-weight:600;">No Data Present</td></tr>`;
      return;
    }

    tbody.innerHTML = completed.map(b => {
      const owner = getProfileById(b.user_id);
      const veh = getVehicleById(b.vehicle_id, b.user_id);
      return `
        <tr class="clickable" data-history-id="${escapeHtml(b.id)}">
          <td class="admin-mono">${escapeHtml(bookingCode(b))}</td>
          <td><span class="admin-cell-main">${escapeHtml(vehicleLabel(veh))}</span><span class="admin-cell-sub admin-mono">${escapeHtml(vehicleReg(veh))}</span></td>
          <td>${escapeHtml((owner && owner.full_name) || '—')}</td>
          <td>${escapeHtml(formatDate(b.updated_at || b.created_at))}</td>
          <td class="admin-mono">${formatINR(bookingAmount(b))}</td>
          <td><span class="admin-link-hint">Details →</span></td>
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
      const owner = getProfileById(b.user_id);
      const veh = getVehicleById(b.vehicle_id, b.user_id);
      const matchesFilter = paymentFilter === 'all' || pStatus === paymentFilter;
      const matchesQuery = !q ||
        bookingCode(b).toLowerCase().includes(q) ||
        String((owner && owner.full_name) || '').toLowerCase().includes(q) ||
        vehicleLabel(veh).toLowerCase().includes(q);
      return matchesFilter && matchesQuery;
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--color-text-muted); padding:28px; font-weight:600;">No Data Present</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(b => {
      const owner = getProfileById(b.user_id);
      const veh = getVehicleById(b.vehicle_id, b.user_id);
      const pStatus = bookingPaymentStatus(b);
      return `
        <tr class="clickable" data-pay-id="${escapeHtml(b.id)}">
          <td class="admin-mono">${escapeHtml(bookingCode(b))}</td>
          <td>${escapeHtml((owner && owner.full_name) || '—')}</td>
          <td>${escapeHtml(vehicleLabel(veh))}</td>
          <td>${escapeHtml(formatDate(b.created_at))}</td>
          <td>${escapeHtml(b.payment_method || '—')}</td>
          <td class="admin-mono">${formatINR(bookingAmount(b))}</td>
          <td><span class="admin-badge ${statusBadgeClass(pStatus)}">${escapeHtml(pStatus)}</span></td>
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
