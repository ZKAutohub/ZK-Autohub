/**
 * GET /api/admin/overview -> /.netlify/functions/admin-overview
 * Protected endpoint returning profiles, staff, vehicles, bookings, and per-table errors.
 */

import {
  enrichProfilesWithAuthUsers,
  getRuntimeConfig,
  handlePreflight,
  jsonResponse,
  mapPostgrestError,
  requireAdminResponse,
  requireServiceRoleResponse,
  supabaseAdminFetch
} from './_lib/admin-utils.mjs';

export default async (req) => {
  if (req.method === 'OPTIONS') return handlePreflight('GET, OPTIONS');
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method Not Allowed' });

  const cfg = getRuntimeConfig();
  const authErr = requireAdminResponse(req, cfg);
  if (authErr) return authErr;
  const dbErr = requireServiceRoleResponse(cfg);
  if (dbErr) return dbErr;

  const [profRes, staffRes, vehRes, bookRes] = await Promise.allSettled([
    supabaseAdminFetch(cfg, 'profiles?select=*&order=created_at.desc'),
    supabaseAdminFetch(cfg, 'staff?select=*&order=created_at.desc'),
    supabaseAdminFetch(cfg, 'vehicles?select=*'),
    supabaseAdminFetch(cfg, 'service_bookings?select=*&order=created_at.desc')
  ]);

  const errors = {};
  const unwrap = (settled, key) => {
    if (settled.status === 'fulfilled' && settled.value.ok && Array.isArray(settled.value.data)) {
      return settled.value.data;
    }
    if (settled.status === 'fulfilled' && !settled.value.ok) {
      errors[key] = mapPostgrestError(settled.value, `Failed to load ${key}`).error;
    } else if (settled.status === 'rejected') {
      errors[key] = settled.reason && settled.reason.message
        ? settled.reason.message
        : `Failed to load ${key}`;
    }
    return [];
  };

  const rawProfiles = unwrap(profRes, 'profiles');
  const enrichedProfiles = await enrichProfilesWithAuthUsers(cfg, rawProfiles);

  return jsonResponse(200, {
    profiles: enrichedProfiles,
    staff: unwrap(staffRes, 'staff'),
    vehicles: unwrap(vehRes, 'vehicles'),
    bookings: unwrap(bookRes, 'service_bookings'),
    errors
  });
};
