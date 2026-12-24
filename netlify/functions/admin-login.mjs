/**
 * POST /api/admin/login -> /.netlify/functions/admin-login
 * Verifies credentials strictly against ADMIN_LOGIN_EMAIL / ADMIN_LOGIN_PASSWORD
 * and issues a stateless HMAC-SHA256 signed HttpOnly cookie.
 */

import {
  buildSessionCookie,
  createSessionToken,
  getRuntimeConfig,
  handlePreflight,
  jsonResponse,
  readJsonBody,
  timingSafeMatch
} from './_lib/admin-utils.mjs';

export default async (req) => {
  if (req.method === 'OPTIONS') return handlePreflight('POST, OPTIONS');
  if (req.method !== 'POST') return jsonResponse(405, { error: 'Method Not Allowed' });

  const cfg = getRuntimeConfig();
  if (!cfg.authConfigured) {
    return jsonResponse(500, {
      error: 'Admin authentication is not configured in Netlify environment variables.'
    });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    return jsonResponse(err.status || 400, { error: err.message || 'Invalid JSON request body.' });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  const emailOk = timingSafeMatch(email, cfg.adminEmail.toLowerCase());
  const passwordOk = timingSafeMatch(password, cfg.adminPassword);

  if (!emailOk || !passwordOk) {
    return jsonResponse(401, { error: 'Invalid administrator credentials.' });
  }

  const token = createSessionToken(cfg);
  return jsonResponse(
    200,
    { authenticated: true },
    { 'Set-Cookie': buildSessionCookie(req, token) }
  );
};
