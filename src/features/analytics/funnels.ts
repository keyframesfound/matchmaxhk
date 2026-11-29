/**
 * Issue #895: pure funnel math for the staff analytics view.
 *
 * Site funnel = the coarse first-party steps, in order. Case funnel = the
 * existing case_funnel_events milestones. Milestones that still have no
 * emitter (#891) are flagged so the view shows "Not tracked yet", never a
 * fake zero.
 */

export const SITE_FUNNEL_STEPS = [
  "landing_view",
  "explore_search_used",
  "tutor_saved",
  "case_request_started",
  "auth_started",
  "auth_completed",
  "case_request_submitted",
] as const;

export const CASE_FUNNEL_STEPS = [
  "tutor_profile_viewed",
  "tutor_requested",
  "recommendation_used",
  "tutor_pinged",
  "tutor_replied_yes",
  "parent_approved_ok",
  "intro_group_opened",
  "lesson_1_confirmed",
  "lesson_2_confirmed",
  "fee_invoiced",
  "fee_marked_paid",
  "session_logged",
  "verified_review_published",
] as const;

/** Side counts shown under the case funnel (not steps in the chain). */
export const CASE_FUNNEL_SIDE = [
  "tutor_replied_no",
  "case_stopped_early",
  "case_rematch_requested",
  "notes_or_shop_purchase",
] as const;

/** Still without a case-scoped emitter after #892 / #896 (tracked in #891). */
export const NOT_INSTRUMENTED_891: ReadonlySet<string> = new Set([
  "tutor_profile_viewed",
  "notes_or_shop_purchase",
]);

export type FunnelStep = {
  key: string;
  count: number | null;
  /** Share of the previous counted step (0–100), null for the first or untracked. */
  conversionPct: number | null;
  /** Absolute drop from the previous counted step. */
  dropOff: number | null;
  untracked: boolean;
};

export function buildFunnel(
  steps: readonly string[],
  counts: ReadonlyMap<string, number>,
  untracked: (key: string) => boolean = () => false,
): FunnelStep[] {
  let previous: number | null = null;
  return steps.map((key) => {
    if (untracked(key)) {
      return { key, count: null, conversionPct: null, dropOff: null, untracked: true };
    }
    const count = counts.get(key) ?? 0;
    const step: FunnelStep = {
      key,
      count,
      conversionPct:
        previous === null ? null : previous > 0 ? Math.round((count / previous) * 100) : null,
      dropOff: previous === null ? null : Math.max(previous - count, 0),
      untracked: false,
    };
    previous = count;
    return step;
  });
}

/** Rows from admin_case_funnel → per-milestone untracked predicate. */
export function caseUntracked(
  rows: readonly { event_type: string; ever_emitted: boolean }[],
): (key: string) => boolean {
  const emitted = new Set(rows.filter((r) => r.ever_emitted).map((r) => r.event_type));
  return (key) => NOT_INSTRUMENTED_891.has(key) && !emitted.has(key);
}

/** HKT calendar date (YYYY-MM-DD) `daysAgo` days before `now`. */
export function hktDate(now: Date, daysAgo = 0): string {
  const hkt = new Date(now.getTime() + 8 * 3_600_000 - daysAgo * 86_400_000);
  return hkt.toISOString().slice(0, 10);
}
