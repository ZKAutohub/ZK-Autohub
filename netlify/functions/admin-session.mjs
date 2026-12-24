/**
 * GET /api/admin/session -> /.netlify/functions/admin-session
 * Verifies the stateless HMAC-SHA256 signed HttpOnly admin session cookie.
 */

import { getRuntimeConfig, handlePreflight, isAuthenticated, jsonResponse } from './_lib/admin-utils.mjs';

export default async (req) => {
  if (req.method === 'OPTIONS') return handlePreflight('GET, OPTIONS');
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method Not Allowed' });

  const cfg = getRuntimeConfig();
  if (isAuthenticated(req, cfg)) {
    return jsonResponse(200, { authenticated: true });
  }
  return jsonResponse(401, { authenticated: false });
};
