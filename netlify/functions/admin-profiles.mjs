/**
 * GET /api/admin/profiles -> /.netlify/functions/admin-profiles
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

  const result = await supabaseAdminFetch(cfg, 'profiles?select=*&order=created_at.desc');
  if (!result.ok) {
    const mapped = mapPostgrestError(result, 'Failed to load profiles.');
    return jsonResponse(mapped.status, { error: mapped.error });
  }
  const enriched = await enrichProfilesWithAuthUsers(cfg, result.data || []);
  return jsonResponse(200, enriched);
};
