/**
 * ZK AUTOHUB — SUPABASE CLIENT LOADER
 *
 * Fetches public client configuration from /api/config (backed by .env.local / .env on server.js).
 * No Supabase URLs, API keys, or secrets are hardcoded anywhere in frontend code.
 */

(function () {
  'use strict';

  let clientPromise = null;

  async function initSupabaseClient() {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error('Supabase JS library failed to load. Check your network connection.');
    }

    let resp;
    try {
      resp = await fetch('/api/config', {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        cache: 'no-store'
      });
    } catch (err) {
      const e = new Error('Please open the app at http://localhost:8080 (run "node server.js").');
      e.isServerConfigError = true;
      throw e;
    }

    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const e = new Error('Live Server does not support /api routes. Open http://localhost:8080 (run "node server.js") instead.');
      e.isServerConfigError = true;
      throw e;
    }

    const config = await resp.json();
    if (!resp.ok || !config.supabaseUrl || !config.supabasePublishableKey) {
      throw new Error(config.error || 'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.');
    }

    // Disable auto URL-code detection on /auth/callback so the callback page
    // performs exchangeCodeForSession(code) exactly once (prevents PKCE verifier race).
    const isAuthCallback = window.location.pathname.startsWith('/auth/callback');

    return window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: !isAuthCallback
      }
    });
  }

  window.zkSupabase = {
    getClient() {
      if (!clientPromise) {
        clientPromise = initSupabaseClient().catch((err) => {
          console.error('[ZK Supabase Init Error]', err);
          // Reset so caller can retry cleanly
          clientPromise = null;
          throw err;
        });
      }
      return clientPromise;
    }
  };
})();
