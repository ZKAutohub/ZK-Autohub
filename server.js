/**
 * ZK AUTOHUB — Zero-Dependency Local Server & Secure Admin Auth Gateway
 *
 * Reads ADMIN_LOGIN_EMAIL and ADMIN_LOGIN_PASSWORD strictly server-side from .env.
 * Never exposes .env or credentials to the browser/frontend.
 *
 * Usage:
 *   node server.js
 *   Then open http://localhost:8080/admin.html
 */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = __dirname;
const PORT = parseInt(process.env.PORT || '8080', 10);
const SESSION_COOKIE_NAME = 'zk_admin_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_BODY_BYTES = 16 * 1024; // 16 KB

/* ==========================================================================
   1. SERVER-SIDE .env LOADER (Values never logged or sent to client)
   ========================================================================== */
function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const vars = {};
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;

    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();

    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }

    if (key) {
      vars[key] = val;
    }
  }
  return vars;
}

// Load .env first, then .env.local (taking precedence if present)
const dotEnv = {
  ...loadDotEnv(path.join(ROOT_DIR, '.env')),
  ...loadDotEnv(path.join(ROOT_DIR, '.env.local'))
};
const ADMIN_EMAIL = (process.env.ADMIN_LOGIN_EMAIL || dotEnv.ADMIN_LOGIN_EMAIL || '').trim();
const ADMIN_PASSWORD = process.env.ADMIN_LOGIN_PASSWORD || dotEnv.ADMIN_LOGIN_PASSWORD || '';
const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  dotEnv.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  dotEnv.NEXT_PUBLIC_SUPABASE_URL ||
  ''
).trim().replace(/\/+$/, '');
const SUPABASE_PUBLISHABLE_KEY = (
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  dotEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();
const SUPABASE_SERVICE_ROLE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  dotEnv.SUPABASE_SERVICE_ROLE_KEY ||
  ''
).trim();

const authConfigured = Boolean(ADMIN_EMAIL && ADMIN_PASSWORD);
const adminDbConfigured = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
if (!authConfigured) {
  console.warn('[ZK Server] Warning: ADMIN_LOGIN_EMAIL or ADMIN_LOGIN_PASSWORD missing in .env.');
}
if (!adminDbConfigured) {
  console.warn('[ZK Server] Warning: SUPABASE_SERVICE_ROLE_KEY is missing in .env — admin database endpoints will return 503 until added.');
}

/* ==========================================================================
   2. TIMING-SAFE COMPARISON & IN-MEMORY SESSIONS
   ========================================================================== */
const sessions = new Map(); // token -> { expiresAt: number }

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function timingSafeMatch(input, expected) {
  const hashA = sha256(input);
  const hashB = sha256(expected);
  return crypto.timingSafeEqual(hashA, hashB);
}

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const key = pair.slice(0, idx).trim();
    const value = decodeURIComponent(pair.slice(idx + 1).trim());
    cookies[key] = value;
  });
  return cookies;
}

function isAuthenticated(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return false;
  const entry = sessions.get(token);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    sessions.delete(token);
    return false;
  }
  return true;
}

// Periodically prune expired sessions
setInterval(() => {
  const now = Date.now();
  for (const [token, entry] of sessions.entries()) {
    if (now > entry.expiresAt) sessions.delete(token);
  }
}, 60 * 60 * 1000).unref();

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function isSecureRequest(req) {
  return req.headers['x-forwarded-proto'] === 'https' || Boolean(req.socket.encrypted);
}

/* ==========================================================================
   2B. ADMIN AUTH MIDDLEWARE & SERVER-ONLY SUPABASE SERVICE_ROLE CLIENT
   ========================================================================== */
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_SALARY_TYPES = new Set(['monthly', 'daily', 'hourly']);
const ALLOWED_STAFF_ROLES = new Set(['admin', 'manager', 'mechanic', 'receptionist']);

function requireAdmin(req, res) {
  if (!isAuthenticated(req)) {
    sendJson(res, 401, { error: 'Admin authentication required.' });
    return false;
  }
  return true;
}

function requireServiceRole(res) {
  if (!adminDbConfigured) {
    sendJson(res, 503, {
      error: 'SUPABASE_SERVICE_ROLE_KEY is not configured in .env. Add it server-side and restart node server.js.'
    });
    return false;
  }
  return true;
}

async function supabaseAdminFetch(restPath, options = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${restPath}`;
  const isNewSecretKey = SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_');
  const headers = {
    'apikey': SUPABASE_SERVICE_ROLE_KEY,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    ...(isNewSecretKey ? {} : { 'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` }),
    ...(options.headers || {})
  };

  const resp = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });

  const text = await resp.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (e) {
      data = { message: text };
    }
  }

  return { ok: resp.ok, status: resp.status, data };
}

async function enrichProfilesWithAuthUsers(profileRows) {
  if (!Array.isArray(profileRows) || profileRows.length === 0) return profileRows;
  try {
    const isNewSecretKey = SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_');
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1000`, {
      method: 'GET',
      headers: {
        'apikey': SUPABASE_SERVICE_ROLE_KEY,
        'Accept': 'application/json',
        ...(isNewSecretKey ? {} : { 'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` })
      }
    });
    if (!resp.ok) return profileRows;
    const data = await resp.json();
    const authUsers = Array.isArray(data && data.users) ? data.users : [];
    const byId = new Map(authUsers.map(u => [u.id, u]));

    return profileRows.map(p => {
      const au = byId.get(p.id);
      if (!au) return p;
      const meta = (au.user_metadata && typeof au.user_metadata === 'object') ? au.user_metadata : {};
      const resolvedPhone = p.phone || au.phone || meta.phone || meta.phone_number || null;
      const resolvedEmail = p.email || au.email || null;
      return { ...p, email: resolvedEmail, phone: resolvedPhone };
    });
  } catch (e) {
    return profileRows;
  }
}

function sanitizeStaffPayload(body, isCreate) {
  const errors = [];
  const payload = {};

  if (isCreate || 'full_name' in body) {
    const full_name = typeof body.full_name === 'string' ? body.full_name.trim() : '';
    if (!full_name) errors.push('Full name is required.');
    else payload.full_name = full_name;
  }

  if (isCreate || 'email' in body) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Valid email is required.');
    else payload.email = email;
  }

  if ('phone' in body) {
    payload.phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;
  }

  if (isCreate || 'role' in body) {
    const role = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'mechanic';
    payload.role = ALLOWED_STAFF_ROLES.has(role) ? role : 'mechanic';
  }

  if ('specialization' in body) {
    payload.specialization = typeof body.specialization === 'string' && body.specialization.trim()
      ? body.specialization.trim()
      : null;
  }

  if (isCreate || 'salary' in body) {
    const salary = Number(body.salary);
    if (!Number.isFinite(salary) || salary < 0) errors.push('Valid non-negative salary is required.');
    else payload.salary = Number(salary.toFixed(2));
  }

  if (isCreate || 'salary_type' in body) {
    const salary_type = typeof body.salary_type === 'string' ? body.salary_type.trim().toLowerCase() : 'monthly';
    if (!ALLOWED_SALARY_TYPES.has(salary_type)) errors.push('Invalid salary_type.');
    else payload.salary_type = salary_type;
  }

  if (isCreate || 'is_active' in body) {
    payload.is_active = body.is_active === undefined ? true : Boolean(body.is_active);
  }

  if ('joined_at' in body && typeof body.joined_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.joined_at.trim())) {
    payload.joined_at = body.joined_at.trim();
  }

  return { payload, errors };
}

const ALLOWED_SERVICE_TYPES = new Set([
  'service',
  'detailing',
  'diagnostics',
  'spares',
  'denting_painting'
]);

const DB_STATUS_CANONICAL = {
  waiting: 'pending',
  pending: 'pending',
  confirmed: 'confirmed',
  'in progress': 'in_progress',
  in_progress: 'in_progress',
  completed: 'completed',
  delivered: 'completed',
  cancelled: 'cancelled'
};

function sanitizeBookingPayload(body, isCreate) {
  const errors = [];
  const payload = {};

  if (isCreate || 'customer_id' in body) {
    const cid = typeof body.customer_id === 'string' ? body.customer_id.trim() : '';
    if (!UUID_REGEX.test(cid)) errors.push('Valid customer is required.');
    else payload.customer_id = cid;
  }

  if (isCreate || 'vehicle_id' in body) {
    const vid = typeof body.vehicle_id === 'string' ? body.vehicle_id.trim() : '';
    if (!UUID_REGEX.test(vid)) errors.push('Valid vehicle is required.');
    else payload.vehicle_id = vid;
  }

  if (isCreate || 'service_type' in body) {
    const st = typeof body.service_type === 'string' ? body.service_type.trim().toLowerCase() : '';
    if (!ALLOWED_SERVICE_TYPES.has(st)) {
      errors.push('Service type must be one of: service, detailing, diagnostics, spares, denting_painting.');
    } else {
      payload.service_type = st;
    }
  }

  if (isCreate || 'preferred_date' in body) {
    const pd = typeof body.preferred_date === 'string' ? body.preferred_date.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pd)) {
      if (isCreate) {
        payload.preferred_date = new Date().toISOString().slice(0, 10);
      } else {
        errors.push('preferred_date must be YYYY-MM-DD.');
      }
    } else {
      payload.preferred_date = pd;
    }
  }

  if (isCreate || 'status' in body) {
    const rawStatus = typeof body.status === 'string' ? body.status.trim() : 'pending';
    const key = rawStatus.toLowerCase();
    if (!(key in DB_STATUS_CANONICAL)) {
      errors.push('Status must be Waiting (pending), Confirmed, In Progress (in_progress), Completed, Delivered, or Cancelled.');
    } else {
      payload.status = DB_STATUS_CANONICAL[key];
    }
  }

  if ('notes' in body) {
    payload.notes = body.notes === null || body.notes === undefined
      ? null
      : String(body.notes).slice(0, 10000);
  }

  return { payload, errors };
}

function mapPostgrestError(result, fallback) {
  const errObj = result && result.data && typeof result.data === 'object' ? result.data : {};
  const code = String(errObj.code || '');
  const msg = String(errObj.message || fallback);
  const hint = errObj.hint ? ` (${errObj.hint})` : '';
  if (code === '23505' || /duplicate key/i.test(msg)) {
    return { status: 409, error: 'Email already used' };
  }
  if (code === '42501') {
    return { status: 403, error: `${msg}${hint}` };
  }
  if (result.status === 401) {
    return { status: 401, error: 'Supabase rejected the service_role key. Verify SUPABASE_SERVICE_ROLE_KEY in .env.' };
  }
  return { status: result.status >= 400 ? result.status : 500, error: `${msg}${hint}` };
}

/* ==========================================================================
   3. STATIC FILE SERVER (Blocks .env, server.js, dotfiles, traversal)
   ========================================================================== */
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

const BLOCKED_BASENAMES = new Set([
  'server.js',
  'package.json',
  'package-lock.json',
  '.env',
  '.gitignore'
]);

function isForbiddenPath(relPath) {
  const normalized = path.posix.normalize(relPath.replace(/\\/g, '/'));
  const segments = normalized.split('/').filter(Boolean);
  for (const seg of segments) {
    if (seg.startsWith('.') || BLOCKED_BASENAMES.has(seg.toLowerCase())) {
      return true;
    }
    if (/^\.env/i.test(seg)) {
      return true;
    }
  }
  return false;
}

function serveStaticFile(req, res, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  if (decodedPath === '/') {
    decodedPath = '/index.html';
  }

  if (isForbiddenPath(decodedPath)) {
    res.writeHead(403, {
      'Content-Type': 'text/plain; charset=utf-8',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end('Forbidden');
    return;
  }

  const resolvedPath = path.resolve(ROOT_DIR, '.' + decodedPath);
  const relativeCheck = path.relative(ROOT_DIR, resolvedPath);
  if (relativeCheck.startsWith('..') || path.isAbsolute(relativeCheck)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(resolvedPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const noCache = ext === '.html' || ext === '.js' || ext === '.css';
    res.writeHead(200, {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': noCache ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600'
    });

    const stream = fs.createReadStream(resolvedPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
    });
    stream.pipe(res);
  });
}

/* ==========================================================================
   4. HTTP SERVER ROUTER
   ========================================================================== */
const server = http.createServer(async (req, res) => {
  const host = req.headers.host || `localhost:${PORT}`;
  let urlObj;
  try {
    urlObj = new URL(req.url, `http://${host}`);
  } catch (e) {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const pathname = urlObj.pathname;

  // API: Public Supabase client config ONLY (never exposes admin credentials or private secrets)
  if (pathname === '/api/config' && req.method === 'GET') {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      return sendJson(res, 500, { error: 'Supabase environment variables are not configured on the server.' });
    }
    return sendJson(res, 200, {
      supabaseUrl: SUPABASE_URL,
      supabasePublishableKey: SUPABASE_PUBLISHABLE_KEY
    });
  }

  // API: Check Admin Session
  if (pathname === '/api/admin/session' && req.method === 'GET') {
    if (isAuthenticated(req)) {
      return sendJson(res, 200, { authenticated: true });
    }
    return sendJson(res, 401, { authenticated: false });
  }

  // API: Admin Login (Verifies strictly against .env on server)
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    if (!authConfigured) {
      return sendJson(res, 500, { error: 'Admin authentication is not configured on the server.' });
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      if (err.message === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, { error: 'Request payload too large.' });
      }
      return sendJson(res, 400, { error: 'Invalid JSON request body.' });
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    const emailOk = timingSafeMatch(email, ADMIN_EMAIL.toLowerCase());
    const passwordOk = timingSafeMatch(password, ADMIN_PASSWORD);

    if (!emailOk || !passwordOk) {
      return sendJson(res, 401, { error: 'Invalid administrator credentials.' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { expiresAt: Date.now() + SESSION_TTL_MS });

    const secureFlag = isSecureRequest(req) ? '; Secure' : '';
    const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
    const cookieValue = `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}${secureFlag}`;

    return sendJson(res, 200, { authenticated: true }, { 'Set-Cookie': cookieValue });
  }

  // API: Admin Logout
  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (token) sessions.delete(token);

    const secureFlag = isSecureRequest(req) ? '; Secure' : '';
    const clearCookie = `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`;

    return sendJson(res, 200, { authenticated: false }, { 'Set-Cookie': clearCookie });
  }

  // API: Protected Admin Overview (profiles, staff, vehicles, service_bookings)
  if (pathname === '/api/admin/overview' && req.method === 'GET') {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;

    const [profRes, staffRes, vehRes, bookRes] = await Promise.allSettled([
      supabaseAdminFetch('profiles?select=*&order=created_at.desc'),
      supabaseAdminFetch('staff?select=*&order=created_at.desc'),
      supabaseAdminFetch('vehicles?select=*'),
      supabaseAdminFetch('service_bookings?select=*&order=created_at.desc')
    ]);

    const errors = {};
    const unwrap = (settled, key) => {
      if (settled.status === 'fulfilled' && settled.value.ok && Array.isArray(settled.value.data)) {
        return settled.value.data;
      }
      if (settled.status === 'fulfilled' && !settled.value.ok) {
        errors[key] = mapPostgrestError(settled.value, `Failed to load ${key}`).error;
      } else if (settled.status === 'rejected') {
        errors[key] = settled.reason && settled.reason.message ? settled.reason.message : `Failed to load ${key}`;
      }
      return [];
    };

    const enrichedProfiles = await enrichProfilesWithAuthUsers(unwrap(profRes, 'profiles'));

    const payload = {
      profiles: enrichedProfiles,
      staff: unwrap(staffRes, 'staff'),
      vehicles: unwrap(vehRes, 'vehicles'),
      bookings: unwrap(bookRes, 'service_bookings'),
      errors
    };
    return sendJson(res, 200, payload);
  }

  // API: Protected individual GET routes
  if (pathname === '/api/admin/profiles' && req.method === 'GET') {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;
    const result = await supabaseAdminFetch('profiles?select=*&order=created_at.desc');
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to load profiles.');
      return sendJson(res, mapped.status, { error: mapped.error });
    }
    const enriched = await enrichProfilesWithAuthUsers(result.data || []);
    return sendJson(res, 200, enriched);
  }

  if (pathname === '/api/admin/vehicles' && req.method === 'GET') {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;
    const result = await supabaseAdminFetch('vehicles?select=*');
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to load vehicles.');
      return sendJson(res, mapped.status, { error: mapped.error });
    }
    const enriched = await enrichProfilesWithAuthUsers(result.data || []);
    return sendJson(res, 200, enriched);
  }

  if (pathname === '/api/admin/bookings' && req.method === 'GET') {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;
    const result = await supabaseAdminFetch('service_bookings?select=*&order=created_at.desc');
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to load service bookings.');
      return sendJson(res, mapped.status, { error: mapped.error });
    }
    const enriched = await enrichProfilesWithAuthUsers(result.data || []);
    return sendJson(res, 200, enriched);
  }

  if (pathname === '/api/admin/bookings' && req.method === 'POST') {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { error: 'Invalid request body.' });
    }
    const { payload, errors } = sanitizeBookingPayload(body, true);
    if (errors.length > 0) return sendJson(res, 400, { error: errors[0] });
    const result = await supabaseAdminFetch('service_bookings', {
      method: 'POST',
      headers: { 'Prefer': 'return=representation' },
      body: payload
    });
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to add vehicle to service center.');
      return sendJson(res, mapped.status, { error: mapped.error });
    }
    const created = Array.isArray(result.data) ? result.data[0] : result.data;
    return sendJson(res, 201, created);
  }

  // API: Update / Delete Service Booking (PATCH / DELETE /api/admin/bookings/:id)
  const bookingIdMatch = pathname.match(/^\/api\/admin\/bookings\/([^/]+)$/);
  if (bookingIdMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;
    const bookingId = decodeURIComponent(bookingIdMatch[1]);
    if (!UUID_REGEX.test(bookingId)) {
      return sendJson(res, 400, { error: 'Invalid booking ID format.' });
    }

    if (req.method === 'PATCH') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        return sendJson(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { error: 'Invalid request body.' });
      }
      const { payload, errors } = sanitizeBookingPayload(body, false);
      if (errors.length > 0) return sendJson(res, 400, { error: errors[0] });
      if (Object.keys(payload).length === 0) {
        return sendJson(res, 400, { error: 'No valid fields provided for update.' });
      }
      const result = await supabaseAdminFetch(`service_bookings?id=eq.${encodeURIComponent(bookingId)}`, {
        method: 'PATCH',
        headers: { 'Prefer': 'return=representation' },
        body: payload
      });
      if (!result.ok) {
        const mapped = mapPostgrestError(result, 'Failed to update service record.');
        return sendJson(res, mapped.status, { error: mapped.error });
      }
      const updated = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!updated) return sendJson(res, 404, { error: 'Service record not found.' });
      return sendJson(res, 200, updated);
    }

    const result = await supabaseAdminFetch(`service_bookings?id=eq.${encodeURIComponent(bookingId)}`, {
      method: 'DELETE',
      headers: { 'Prefer': 'return=representation' }
    });
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to delete service record.');
      return sendJson(res, mapped.status, { error: mapped.error });
    }
    return sendJson(res, 200, { deleted: true, id: bookingId });
  }

  if (pathname === '/api/admin/staff' && req.method === 'GET') {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;
    const result = await supabaseAdminFetch('staff?select=*&order=created_at.desc');
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to load staff.');
      return sendJson(res, mapped.status, { error: mapped.error });
    }
    const enriched = await enrichProfilesWithAuthUsers(result.data || []);
    return sendJson(res, 200, enriched);
  }

  // API: Create Staff (POST /api/admin/staff)
  if (pathname === '/api/admin/staff' && req.method === 'POST') {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;

    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { error: 'Invalid request body.' });
    }

    const { payload, errors } = sanitizeStaffPayload(body, true);
    if (errors.length > 0) {
      return sendJson(res, 400, { error: errors[0] });
    }

    const result = await supabaseAdminFetch('staff', {
      method: 'POST',
      headers: { 'Prefer': 'return=representation' },
      body: payload
    });
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to create staff member.');
      return sendJson(res, mapped.status, { error: mapped.error });
    }
    const created = Array.isArray(result.data) ? result.data[0] : result.data;
    return sendJson(res, 201, created);
  }

  // API: Update / Delete Staff (PATCH / DELETE /api/admin/staff/:id)
  const staffIdMatch = pathname.match(/^\/api\/admin\/staff\/([^/]+)$/);
  if (staffIdMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
    if (!requireAdmin(req, res) || !requireServiceRole(res)) return;

    const staffId = decodeURIComponent(staffIdMatch[1]);
    if (!UUID_REGEX.test(staffId)) {
      return sendJson(res, 400, { error: 'Invalid staff ID format.' });
    }

    if (req.method === 'PATCH') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        return sendJson(res, err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { error: 'Invalid request body.' });
      }

      const { payload, errors } = sanitizeStaffPayload(body, false);
      if (errors.length > 0) {
        return sendJson(res, 400, { error: errors[0] });
      }
      if (Object.keys(payload).length === 0) {
        return sendJson(res, 400, { error: 'No valid fields provided for update.' });
      }

      const result = await supabaseAdminFetch(`staff?id=eq.${encodeURIComponent(staffId)}`, {
        method: 'PATCH',
        headers: { 'Prefer': 'return=representation' },
        body: payload
      });
      if (!result.ok) {
        const mapped = mapPostgrestError(result, 'Failed to update staff member.');
        return sendJson(res, mapped.status, { error: mapped.error });
      }
      const updated = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!updated) return sendJson(res, 404, { error: 'Staff member not found.' });
      return sendJson(res, 200, updated);
    }

    if (req.method === 'DELETE') {
      const result = await supabaseAdminFetch(`staff?id=eq.${encodeURIComponent(staffId)}`, {
        method: 'DELETE',
        headers: { 'Prefer': 'return=representation' }
      });
      if (!result.ok) {
        const mapped = mapPostgrestError(result, 'Failed to delete staff member.');
        return sendJson(res, mapped.status, { error: mapped.error });
      }
      return sendJson(res, 200, { deleted: true, id: staffId });
    }
  }

  // Block unknown /api routes
  if (pathname.startsWith('/api/')) {
    return sendJson(res, 404, { error: 'API endpoint not found.' });
  }

  // Clean OAuth callback route (/auth/callback or /auth/callback/ -> /auth/callback/index.html)
  if ((pathname === '/auth/callback' || pathname === '/auth/callback/') && (req.method === 'GET' || req.method === 'HEAD')) {
    serveStaticFile(req, res, '/auth/callback/index.html');
    return;
  }

  // Protect /admin.html server-side: redirect unauthenticated requests to /index.html?auth=login
  if ((pathname === '/admin.html' || pathname === '/admin') && (req.method === 'GET' || req.method === 'HEAD')) {
    if (!isAuthenticated(req)) {
      res.writeHead(302, {
        'Location': '/index.html?auth=login',
        'Cache-Control': 'no-store'
      });
      res.end();
      return;
    }
    serveStaticFile(req, res, '/admin.html');
    return;
  }

  // Serve static files
  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStaticFile(req, res, pathname);
    return;
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Method Not Allowed');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`ZK AUTOHUB server running at http://localhost:${PORT}`);
  console.log(`Admin Panel: http://localhost:${PORT}/admin.html`);
});
