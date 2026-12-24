/**
 * Protected Admin Staff CRUD:
 *   GET    /api/admin/staff          -> /.netlify/functions/admin-staff
 *   POST   /api/admin/staff          -> /.netlify/functions/admin-staff
 *   PATCH  /api/admin/staff/:id      -> /.netlify/functions/admin-staff?id=:id
 *   DELETE /api/admin/staff/:id      -> /.netlify/functions/admin-staff?id=:id
 *
 * salary and salary_type are strictly restricted to this protected admin route.
 */

import {
  getRuntimeConfig,
  handlePreflight,
  isValidUuid,
  jsonResponse,
  mapPostgrestError,
  readJsonBody,
  requireAdminResponse,
  requireServiceRoleResponse,
  sanitizeStaffPayload,
  supabaseAdminFetch
} from './_lib/admin-utils.mjs';

function extractStaffId(req) {
  const url = new URL(req.url);
  const queryId = url.searchParams.get('id');
  if (queryId) return queryId.trim();

  // Fallback for direct path invocation (e.g. /api/admin/staff/<uuid> or /.netlify/functions/admin-staff/<uuid>)
  const match = url.pathname.match(/\/(?:api\/admin\/staff|admin-staff)\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]).trim() : '';
}

export default async (req) => {
  if (req.method === 'OPTIONS') return handlePreflight('GET, POST, PATCH, DELETE, OPTIONS');

  const cfg = getRuntimeConfig();
  const authErr = requireAdminResponse(req, cfg);
  if (authErr) return authErr;
  const dbErr = requireServiceRoleResponse(cfg);
  if (dbErr) return dbErr;

  if (req.method === 'GET') {
    const result = await supabaseAdminFetch(cfg, 'staff?select=*&order=created_at.desc');
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to load staff.');
      return jsonResponse(mapped.status, { error: mapped.error });
    }
    return jsonResponse(200, result.data || []);
  }

  if (req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return jsonResponse(err.status || 400, { error: err.message || 'Invalid request body.' });
    }

    const { payload, errors } = sanitizeStaffPayload(body, true);
    if (errors.length > 0) {
      return jsonResponse(400, { error: errors[0] });
    }

    const result = await supabaseAdminFetch(cfg, 'staff', {
      method: 'POST',
      headers: { 'Prefer': 'return=representation' },
      body: payload
    });
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to create staff member.');
      return jsonResponse(mapped.status, { error: mapped.error });
    }
    const created = Array.isArray(result.data) ? result.data[0] : result.data;
    return jsonResponse(201, created);
  }

  if (req.method === 'PATCH' || req.method === 'DELETE') {
    const staffId = extractStaffId(req);
    if (!isValidUuid(staffId)) {
      return jsonResponse(400, { error: 'Invalid staff ID format.' });
    }

    if (req.method === 'PATCH') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        return jsonResponse(err.status || 400, { error: err.message || 'Invalid request body.' });
      }

      const { payload, errors } = sanitizeStaffPayload(body, false);
      if (errors.length > 0) {
        return jsonResponse(400, { error: errors[0] });
      }
      if (Object.keys(payload).length === 0) {
        return jsonResponse(400, { error: 'No valid fields provided for update.' });
      }

      const result = await supabaseAdminFetch(cfg, `staff?id=eq.${encodeURIComponent(staffId)}`, {
        method: 'PATCH',
        headers: { 'Prefer': 'return=representation' },
        body: payload
      });
      if (!result.ok) {
        const mapped = mapPostgrestError(result, 'Failed to update staff member.');
        return jsonResponse(mapped.status, { error: mapped.error });
      }
      const updated = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!updated) return jsonResponse(404, { error: 'Staff member not found.' });
      return jsonResponse(200, updated);
    }

    const result = await supabaseAdminFetch(cfg, `staff?id=eq.${encodeURIComponent(staffId)}`, {
      method: 'DELETE',
      headers: { 'Prefer': 'return=representation' }
    });
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to delete staff member.');
      return jsonResponse(mapped.status, { error: mapped.error });
    }
    return jsonResponse(200, { deleted: true, id: staffId });
  }

  return jsonResponse(405, { error: 'Method Not Allowed' });
};
