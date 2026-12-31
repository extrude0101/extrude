/* ==========================================================================
   EXTRUDE — Optional Cloud Sync Adapter Hook
   Defaults to localStorage only (zero network calls when unconfigured).
   To enable cloud sync (e.g. Supabase or Firebase), see INTEGRATION_GUIDE.md
   and replace window.EXTRUDE_SYNC with your provider implementation.
   ========================================================================== */
(() => {
  'use strict';

  window.EXTRUDE_SYNC = {
    enabled: false,
    provider: 'local-only',

    // Replace with async POST/upsert to your backend when enabled
    async pushPlan(/* plan */) {
      return { ok: true, mode: 'local-only' };
    },

    // Replace with async SELECT/fetch from your backend when enabled
    async pullPlans() {
      return [];
    }
  };
})();
