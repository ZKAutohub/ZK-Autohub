/**
 * GET /api/config -> /.netlify/functions/config
 * Returns ONLY public Supabase client configuration (URL + publishable key).
 * Never exposes admin credentials or SUPABASE_SERVICE_ROLE_KEY.
 */

import { getRuntimeConfig, handlePreflight, jsonResponse } from './_lib/admin-utils.mjs';

export default async (req) => {
  if (req.method === 'OPTIONS') return handlePreflight('GET, OPTIONS');
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method Not Allowed' });

  const cfg = getRuntimeConfig();
  if (!cfg.supabaseUrl || !cfg.supabasePublishableKey) {
    return jsonResponse(500, {
      error: 'Supabase environment variables are not configured on Netlify.'
    });
  }

  return jsonResponse(200, {
    supabaseUrl: cfg.supabaseUrl,
    supabasePublishableKey: cfg.supabasePublishableKey
  });
};
