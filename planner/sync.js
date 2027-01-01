/* ==========================================================================
   EXTRUDE — Supabase Cloud Sync Adapter (Zero-Dependency REST + Auth)
   Uses ONLY the public publishable client key protected by Row-Level Security.
   Local browser storage always remains the instant offline primary store.
   ========================================================================== */
(() => {
  'use strict';

  const SUPABASE_URL = 'https://qwcqgqphqupvfsoiomkx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_6TMKlu5lIPWnlEaLQqG9fQ_BaWS3Hti';
  const SESSION_KEY = 'extrude.auth.v1';

  const listeners = new Set();
  const emit = (session) => listeners.forEach((cb) => { try { cb(session); } catch { /* ignore */ } });

  function readSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  function writeSession(session) {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch { /* ignore */ }
    emit(session);
  }

  function baseHeaders(token) {
    const h = {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json'
    };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }

  async function fetchUser(accessToken) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: baseHeaders(accessToken)
    });
    if (!res.ok) return null;
    return res.json();
  }

  // Handle magic-link redirect fragment (#access_token=...&refresh_token=...)
  async function consumeAuthHash() {
    const hash = window.location.hash;
    if (!hash || !hash.includes('access_token=')) return false;
    const p = new URLSearchParams(hash.slice(1));
    const accessToken = p.get('access_token');
    const refreshToken = p.get('refresh_token');
    const expiresIn = Number(p.get('expires_in') || 3600);
    if (!accessToken) return false;

    const user = await fetchUser(accessToken);
    if (!user) return false;

    writeSession({
      access_token: accessToken,
      refresh_token: refreshToken || '',
      expires_at: Date.now() + Math.max(60, expiresIn - 30) * 1000,
      user: { id: user.id, email: user.email || '' }
    });
    // Remove sensitive tokens from URL bar cleanly
    history.replaceState(null, '', window.location.pathname + window.location.search);
    return true;
  }

  async function ensureSession() {
    const s = readSession();
    if (!s || !s.access_token) return null;
    if (s.expires_at && Date.now() < s.expires_at) return s;
    if (!s.refresh_token) { writeSession(null); return null; }

    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: baseHeaders(),
        body: JSON.stringify({ refresh_token: s.refresh_token })
      });
      if (!res.ok) { writeSession(null); return null; }
      const data = await res.json();
      const next = {
        access_token: data.access_token,
        refresh_token: data.refresh_token || s.refresh_token,
        expires_at: Date.now() + Math.max(60, (data.expires_in || 3600) - 30) * 1000,
        user: data.user ? { id: data.user.id, email: data.user.email || '' } : s.user
      };
      writeSession(next);
      return next;
    } catch {
      return s; // stay optimistic if momentarily offline
    }
  }

  async function signInWithMagicLink(email) {
    const clean = (email || '').trim();
    if (!clean || !clean.includes('@')) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    const redirectTo = `${window.location.origin}/planner/`;
    const res = await fetch(`${SUPABASE_URL}/auth/v1/otp`, {
      method: 'POST',
      headers: baseHeaders(),
      body: JSON.stringify({ email: clean, create_user: true, options: { email_redirect_to: redirectTo } })
    });
    if (!res.ok) {
      let msg = `Sign-in failed (${res.status})`;
      try { const j = await res.json(); msg = j.error_description || j.msg || j.message || msg; } catch { /* ignore */ }
      return { ok: false, error: msg };
    }
    return { ok: true };
  }

  async function signOut() {
    const s = readSession();
    try {
      if (s && s.access_token) {
        await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
          method: 'POST',
          headers: baseHeaders(s.access_token)
        });
      }
    } catch { /* ignore */ }
    writeSession(null);
  }

  async function pushPlan(plan) {
    const s = await ensureSession();
    if (!s || !s.user || !s.user.id) return { ok: false, reason: 'signed-out' };
    if (!plan || !plan.id) return { ok: false, reason: 'invalid-plan' };

    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/extrude_plans`, {
        method: 'POST',
        headers: {
          ...baseHeaders(s.access_token),
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify({
          id: plan.id,
          user_id: s.user.id,
          title: plan.title || 'Untitled plan',
          data: plan,
          updated_at: new Date(plan.updatedAt || Date.now()).toISOString()
        })
      });
      if (!res.ok) {
        let msg = `Sync failed (${res.status})`;
        try { const j = await res.json(); msg = j.message || j.hint || msg; } catch { /* ignore */ }
        return { ok: false, error: msg };
      }
      return { ok: true, mode: 'supabase' };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Network error' };
    }
  }

  async function pullPlans() {
    const s = await ensureSession();
    if (!s) return { ok: false, reason: 'signed-out', plans: [] };

    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/extrude_plans?select=id,title,data,updated_at&order=updated_at.desc`,
        { headers: baseHeaders(s.access_token) }
      );
      if (!res.ok) {
        let msg = `Could not load cloud plans (${res.status})`;
        try { const j = await res.json(); msg = j.message || j.hint || msg; } catch { /* ignore */ }
        return { ok: false, error: msg, plans: [] };
      }
      const rows = await res.json();
      return { ok: true, plans: Array.isArray(rows) ? rows : [] };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Network error', plans: [] };
    }
  }

  async function deleteCloudPlan(id) {
    const s = await ensureSession();
    if (!s) return { ok: false, reason: 'signed-out' };
    try {
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/extrude_plans?id=eq.${encodeURIComponent(id)}`,
        { method: 'DELETE', headers: baseHeaders(s.access_token) }
      );
      return { ok: res.ok };
    } catch {
      return { ok: false };
    }
  }

  window.EXTRUDE_SYNC = {
    enabled: true,
    provider: 'supabase',
    projectUrl: SUPABASE_URL,
    init: async () => {
      await consumeAuthHash();
      return ensureSession();
    },
    getSession: () => readSession(),
    onAuthChange: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    signInWithMagicLink,
    signOut,
    pushPlan,
    pullPlans,
    deleteCloudPlan
  };
})();
