/**
 * GET /api/admin/vehicles -> /.netlify/functions/admin-vehicles
 * Read-only on Admin side: vehicles are registered by customers in their own dashboard.
 */

import {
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

  const result = await supabaseAdminFetch(cfg, 'vehicles?select=*');
  if (!result.ok) {
    const mapped = mapPostgrestError(result, 'Failed to load vehicles.');
    return jsonResponse(mapped.status, { error: mapped.error });
  }
  return jsonResponse(200, result.data || []);
};
