/**
 * Shared server-side helpers for ZK AUTOHUB Netlify Functions.
 *
 * Uses stateless HMAC-SHA256 signed HttpOnly cookies so admin sessions survive
 * serverless cold starts across Netlify Function containers without needing
 * a database sessions table.
 *
 * Reads all credentials and keys strictly from environment variables.
 */

import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'zk_admin_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours
export const MAX_BODY_BYTES = 16 * 1024; // 16 KB

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_SALARY_TYPES = new Set(['monthly', 'daily', 'hourly']);
const ALLOWED_STAFF_ROLES = new Set(['admin', 'manager', 'mechanic', 'receptionist']);

export function getEnv(name) {
  try {
    if (typeof globalThis.Netlify !== 'undefined' && globalThis.Netlify.env?.get) {
      const val = globalThis.Netlify.env.get(name);
      if (val !== undefined) return String(val);
    }
  } catch (e) {}
  return process.env[name] !== undefined ? String(process.env[name]) : '';
}

export function getRuntimeConfig() {
  const adminEmail = getEnv('ADMIN_LOGIN_EMAIL').trim();
  const adminPassword = getEnv('ADMIN_LOGIN_PASSWORD');
  const supabaseUrl = (getEnv('SUPABASE_URL') || getEnv('NEXT_PUBLIC_SUPABASE_URL'))
    .trim()
    .replace(/\/+$/, '');
  const supabasePublishableKey = (
    getEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') ||
    getEnv('SUPABASE_PUBLISHABLE_KEY')
  ).trim();
  const supabaseServiceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY').trim();
  const explicitSessionSecret = getEnv('ADMIN_SESSION_SECRET').trim();

  return {
    adminEmail,
    adminPassword,
    supabaseUrl,
    supabasePublishableKey,
    supabaseServiceRoleKey,
    explicitSessionSecret,
    authConfigured: Boolean(adminEmail && adminPassword),
    adminDbConfigured: Boolean(supabaseUrl && supabaseServiceRoleKey)
  };
}

function getSigningKey(cfg) {
  if (cfg.explicitSessionSecret) {
    return crypto.createHash('sha256').update(cfg.explicitSessionSecret, 'utf8').digest();
  }
  // Deterministic server-only derived key so sessions work across containers
  // even if ADMIN_SESSION_SECRET is not explicitly configured.
  const material = `zk-autohub-session-v1\0${cfg.adminEmail.toLowerCase()}\0${cfg.adminPassword}`;
  return crypto.createHash('sha256').update(material, 'utf8').digest();
}

export function timingSafeMatch(input, expected) {
  const hashA = crypto.createHash('sha256').update(String(input), 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(String(expected), 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function createSessionToken(cfg) {
  const payload = {
    sub: 'admin',
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
    jti: crypto.randomBytes(16).toString('hex')
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey(cfg))
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

export function verifySessionToken(token, cfg) {
  if (!token || typeof token !== 'string' || !cfg.authConfigured) return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx === -1) return false;

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey(cfg))
    .update(encodedPayload)
    .digest('base64url');

  if (!timingSafeMatch(providedSig, expectedSig)) return false;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (payload.sub !== 'admin') return false;
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return false;
    return true;
  } catch (e) {
    return false;
  }
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch (e) {
      cookies[key] = rawVal;
    }
  });
  return cookies;
}

export function isRequestSecure(req) {
  const forwardedProto = (req.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  if (forwardedProto) return forwardedProto === 'https';
  try {
    return new URL(req.url).protocol === 'https:';
  } catch (e) {
    return true;
  }
}

export function buildSessionCookie(req, token, maxAgeSeconds = SESSION_TTL_SECONDS) {
  const secureFlag = isRequestSecure(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secureFlag}`;
}

export function isAuthenticated(req, cfg = getRuntimeConfig()) {
  const cookies = parseCookies(req.headers.get('cookie') || '');
  const token = cookies[SESSION_COOKIE_NAME];
  return verifySessionToken(token, cfg);
}

export function jsonResponse(status, payload, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders
    }
  });
}

export function handlePreflight(allowedMethods) {
  return new Response(null, {
    status: 204,
    headers: {
      'Allow': allowedMethods,
      'Cache-Control': 'no-store'
    }
  });
}

export function requireAdminResponse(req, cfg = getRuntimeConfig()) {
  if (!isAuthenticated(req, cfg)) {
    return jsonResponse(401, { error: 'Admin authentication required.' });
  }
  return null;
}

export function requireServiceRoleResponse(cfg = getRuntimeConfig()) {
  if (!cfg.adminDbConfigured) {
    return jsonResponse(503, {
      error: 'SUPABASE_SERVICE_ROLE_KEY is not configured in Netlify environment variables.'
    });
  }
  return null;
}

export async function readJsonBody(req) {
  const text = await req.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
    const err = new Error('Request payload too large.');
    err.status = 413;
    throw err;
  }
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch (e) {
    const err = new Error('Invalid JSON request body.');
    err.status = 400;
    throw err;
  }
}

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export async function supabaseAdminFetch(cfg, restPath, options = {}) {
  const url = `${cfg.supabaseUrl}/rest/v1/${restPath}`;
  const isNewSecretKey = cfg.supabaseServiceRoleKey.startsWith('sb_secret_');
  const headers = {
    'apikey': cfg.supabaseServiceRoleKey,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    ...(isNewSecretKey ? {} : { 'Authorization': `Bearer ${cfg.supabaseServiceRoleKey}` }),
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

/**
 * Enriches public.profiles rows with email and fallback phone from auth.users
 * (since public.profiles has no email column and some triggers don't copy user_metadata.phone).
 */
export async function enrichProfilesWithAuthUsers(cfg, profileRows) {
  if (!Array.isArray(profileRows) || profileRows.length === 0) return profileRows;
  try {
    const isNewSecretKey = cfg.supabaseServiceRoleKey.startsWith('sb_secret_');
    const resp = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users?page=1&per_page=1000`, {
      method: 'GET',
      headers: {
        'apikey': cfg.supabaseServiceRoleKey,
        'Accept': 'application/json',
        ...(isNewSecretKey ? {} : { 'Authorization': `Bearer ${cfg.supabaseServiceRoleKey}` })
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

export function sanitizeStaffPayload(body, isCreate) {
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

export function sanitizeBookingPayload(body, isCreate) {
  const errors = [];
  const payload = {};

  if (isCreate || 'customer_id' in body) {
    const cid = typeof body.customer_id === 'string' ? body.customer_id.trim() : '';
    if (!isValidUuid(cid)) errors.push('Valid customer is required.');
    else payload.customer_id = cid;
  }

  if (isCreate || 'vehicle_id' in body) {
    const vid = typeof body.vehicle_id === 'string' ? body.vehicle_id.trim() : '';
    if (!isValidUuid(vid)) errors.push('Valid vehicle is required.');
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

export function mapPostgrestError(result, fallback) {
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
    return { status: 401, error: 'Supabase rejected the service_role key. Verify SUPABASE_SERVICE_ROLE_KEY in Netlify environment variables.' };
  }
  return { status: result.status >= 400 ? result.status : 500, error: `${msg}${hint}` };
}
