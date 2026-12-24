/**
 * Protected Admin Service Bookings CRUD:
 *   GET    /api/admin/bookings       -> /.netlify/functions/admin-bookings
 *   POST   /api/admin/bookings       -> /.netlify/functions/admin-bookings
 *   PATCH  /api/admin/bookings/:id   -> /.netlify/functions/admin-bookings?id=:id
 *   DELETE /api/admin/bookings/:id   -> /.netlify/functions/admin-bookings?id=:id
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
  sanitizeBookingPayload,
  supabaseAdminFetch
} from './_lib/admin-utils.mjs';

function extractBookingId(req) {
  const url = new URL(req.url);
  const queryId = url.searchParams.get('id');
  if (queryId) return queryId.trim();
  const match = url.pathname.match(/\/(?:api\/admin\/bookings|admin-bookings)\/([^/]+)$/);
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
    const result = await supabaseAdminFetch(cfg, 'service_bookings?select=*&order=created_at.desc');
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to load service bookings.');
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

    const { payload, errors } = sanitizeBookingPayload(body, true);
    if (errors.length > 0) {
      return jsonResponse(400, { error: errors[0] });
    }

    const result = await supabaseAdminFetch(cfg, 'service_bookings', {
      method: 'POST',
      headers: { 'Prefer': 'return=representation' },
      body: payload
    });
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to add vehicle to service center.');
      return jsonResponse(mapped.status, { error: mapped.error });
    }
    const created = Array.isArray(result.data) ? result.data[0] : result.data;
    return jsonResponse(201, created);
  }

  if (req.method === 'PATCH' || req.method === 'DELETE') {
    const bookingId = extractBookingId(req);
    if (!isValidUuid(bookingId)) {
      return jsonResponse(400, { error: 'Invalid booking ID format.' });
    }

    if (req.method === 'PATCH') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        return jsonResponse(err.status || 400, { error: err.message || 'Invalid request body.' });
      }

      const { payload, errors } = sanitizeBookingPayload(body, false);
      if (errors.length > 0) {
        return jsonResponse(400, { error: errors[0] });
      }
      if (Object.keys(payload).length === 0) {
        return jsonResponse(400, { error: 'No valid fields provided for update.' });
      }

      const result = await supabaseAdminFetch(cfg, `service_bookings?id=eq.${encodeURIComponent(bookingId)}`, {
        method: 'PATCH',
        headers: { 'Prefer': 'return=representation' },
        body: payload
      });
      if (!result.ok) {
        const mapped = mapPostgrestError(result, 'Failed to update service record.');
        return jsonResponse(mapped.status, { error: mapped.error });
      }
      const updated = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!updated) return jsonResponse(404, { error: 'Service record not found.' });
      return jsonResponse(200, updated);
    }

    const result = await supabaseAdminFetch(cfg, `service_bookings?id=eq.${encodeURIComponent(bookingId)}`, {
      method: 'DELETE',
      headers: { 'Prefer': 'return=representation' }
    });
    if (!result.ok) {
      const mapped = mapPostgrestError(result, 'Failed to delete service record.');
      return jsonResponse(mapped.status, { error: mapped.error });
    }
    return jsonResponse(200, { deleted: true, id: bookingId });
  }

  return jsonResponse(405, { error: 'Method Not Allowed' });
};
