import { defineTask } from "nitro/task";

/**
 * Instant match: hourly sweep. Invites unanswered after 12 hours expire;
 * the case then goes to the next tutor who said yes (in the parent's
 * order) or to staff. Runs even with the switch off so cases already in
 * flight still finish. Nitro bundles `tasks/` separately, so this only
 * dynamic-imports the sweep from `src/` (tutor-suggestions precedent).
 */
export default defineTask({
  meta: {
    name: "instant-match",
    description: "Expire late instant-match invites and match or hand off the case.",
  },
  async run() {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { asAdminDb } = await import("@/features/materials/storage-helpers");
      const { runInstantMatchSweep } = await import("@/features/cases/instant-match.functions");
      const result = await runInstantMatchSweep(asAdminDb(supabaseAdmin), new Date());
      return { result: "ok", ...result };
    } catch (err) {
      // Never throw out of a scheduled task (fx-refresh precedent).
      console.error("[instant-match] sweep failed:", err);
      return { result: "error" };
    }
  },
});
