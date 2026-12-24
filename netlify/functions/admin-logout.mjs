/**
 * POST /api/admin/logout -> /.netlify/functions/admin-logout
 * Clears the admin session cookie.
 */

import { buildSessionCookie, handlePreflight, jsonResponse } from './_lib/admin-utils.mjs';

export default async (req) => {
  if (req.method === 'OPTIONS') return handlePreflight('POST, OPTIONS');
  if (req.method !== 'POST') return jsonResponse(405, { error: 'Method Not Allowed' });

  return jsonResponse(
    200,
    { authenticated: false },
    { 'Set-Cookie': buildSessionCookie(req, '', 0) }
  );
};
