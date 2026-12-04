/**
 * Instant match (Denise, 4 Dec 2026), pure rules.
 *
 * Flow: a parent submits a request → the app suggests up to 3 best-fit tutors
 * → the parent picks 1-3 and ranks them → each picked tutor is asked whether
 * they are interested → the highest-priority tutor who says yes is matched
 * automatically (staff may undo within 24 hours) → if nobody says yes within
 * 12 hours the case goes to staff.
 *
 * The resolver never matches a lower-priority "yes" while a higher-priority
 * tutor can still answer: the parent's ranking always wins.
 */

import { isHongKongTime } from "../tutors/recommended-order";

export const SUGGESTION_COUNT = 3;
export const REPLY_WINDOW_HOURS = 12;
export const UNDO_WINDOW_HOURS = 24;
export const INSTANT_MATCH_SETTING = "instant_match_enabled";

const HOUR_MS = 60 * 60 * 1000;

export type InviteStatus = "pending" | "interested" | "declined" | "expired" | "cancelled";

export type InviteRow = {
  tutorId: string;
  priority: number;
  status: InviteStatus;
  respondsBy: string;
};

export type Resolution =
  | { action: "match"; tutorId: string; priority: number }
  | { action: "wait" }
  | { action: "handoff" };

/** A pending invite whose reply window has passed counts as expired. */
export function effectiveStatus(invite: InviteRow, now: Date): InviteStatus {
  if (invite.status === "pending" && Date.parse(invite.respondsBy) <= now.getTime()) {
    return "expired";
  }
  return invite.status;
}

/**
 * Walk the parent's ranking top-down:
 *   - the first "interested" tutor wins, as long as everyone ranked above
 *     them has declined or run out of time;
 *   - a higher-ranked tutor still inside their window means wait;
 *   - nobody left → hand the case to staff.
 */
export function resolveInvites(invites: readonly InviteRow[], now: Date): Resolution {
  const ranked = [...invites].sort((a, b) => a.priority - b.priority);
  for (const invite of ranked) {
    const status = effectiveStatus(invite, now);
    if (status === "interested") {
      return { action: "match", tutorId: invite.tutorId, priority: invite.priority };
    }
    if (status === "pending") return { action: "wait" };
    // declined / expired / cancelled → fall through to the next priority.
  }
  return { action: "handoff" };
}

export function replyDeadline(now: Date): string {
  return new Date(now.getTime() + REPLY_WINDOW_HOURS * HOUR_MS).toISOString();
}

/** Staff can undo an automatic match for 24 hours after it happened. */
export function canUndoInstantMatch(matchedAt: string | null, now: Date): boolean {
  if (!matchedAt) return false;
  const t = Date.parse(matchedAt);
  return Number.isFinite(t) && now.getTime() - t <= UNDO_WINDOW_HOURS * HOUR_MS;
}

/**
 * The parent's ordered pick must be 1-3 distinct tutors, all from the
 * suggestions the app actually offered for this case.
 */
export function validatePicks(
  picks: readonly string[],
  suggested: readonly string[],
): "ok" | "EMPTY" | "TOO_MANY" | "DUPLICATE" | "NOT_SUGGESTED" {
  if (picks.length === 0) return "EMPTY";
  if (picks.length > SUGGESTION_COUNT) return "TOO_MANY";
  if (new Set(picks).size !== picks.length) return "DUPLICATE";
  if (picks.some((id) => !suggested.includes(id))) return "NOT_SUGGESTED";
  return "ok";
}

/**
 * Match reasons a parent may see. The shortlist RPC also emits desk-only
 * tokens (paid_fee, easy_desk); those never leave the staff desk.
 */
const PARENT_WHY = new Set([
  "subject",
  "district",
  "rate_full",
  "rate_partial",
  "mode",
  "gender",
  "background",
  "language",
  "experience",
]);

export function parentWhyTokens(tokens: readonly string[] | null | undefined): string[] {
  return (tokens ?? []).filter((token) => PARENT_WHY.has(token));
}

/** Prefilled WhatsApp message staff send by hand (or the Cloud API sends). */
export function inviteWhatsAppText(input: {
  tutorName: string;
  caseCode: string;
  subject: string;
  level: string;
  district: string;
  link: string;
}): string {
  return [
    `Hi ${input.tutorName}, a parent on MatchMax picked you for case ${input.caseCode}: ${input.subject}${input.level ? ` (${input.level})` : ""}${input.district ? `, ${input.district}` : ""}.`,
    `Are you interested? Please reply within ${REPLY_WINDOW_HOURS} hours: ${input.link}`,
    `你好 ${input.tutorName}，有家長在 MatchMax 揀選了你負責個案 ${input.caseCode}。有興趣嗎？請於 ${REPLY_WINDOW_HOURS} 小時內回覆：${input.link}`,
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Weighted fit score (Denise's staff shortlist, 4 Dec 2026).          */
/* ------------------------------------------------------------------ */

/** A tutor may sit at most this far above the parent's budget. */
export const BUDGET_TOLERANCE_HKD = 50;
/** Capacity older than this is a staff watch-out, not a block. */
export const CAPACITY_STALE_DAYS = 30;

/**
 * Weights out of 100. Subject is also a hard gate (0 = excluded), so it
 * carries the most weight among the tutors who remain.
 */
export const FIT_WEIGHTS = {
  subject: 30,
  rate: 15,
  background: 10,
  mode: 10,
  experience: 10,
  district: 5,
  language: 5,
  gender: 5,
  fastResponder: 5,
  hongKongTime: 5,
} as const;

/** One row of public.match_tutors_for_case plus the tutor fields we add. */
export type FitCandidate = {
  id: string;
  factor_subject: number | null;
  factor_rate: number | null;
  factor_background: number | null;
  factor_mode: number | null;
  factor_district: number | null;
  factor_language: number | null;
  factor_gender: number | null;
  experience_years: number | null;
  hourly_rate: number | null;
  min_hourly_rate_hkd?: number | null;
  is_fast_responder?: boolean | null;
  timezone?: string | null;
  is_accepting_students?: boolean | null;
  remaining_student_slots?: number | null;
  availability_confirmed_at?: string | null;
};

export type ExcludeReason = "subject" | "over_budget" | "not_accepting" | "full";
export type WatchOut = "overseas_timezone" | "capacity_stale" | "no_rate";

/** The rate the budget gate checks: the tutor's lowest advertised rate. */
export function comparableRate(c: FitCandidate): number | null {
  const min = c.min_hourly_rate_hkd;
  if (typeof min === "number" && min > 0) return min;
  return typeof c.hourly_rate === "number" && c.hourly_rate > 0 ? c.hourly_rate : null;
}

/** Hard filters: an excluded tutor is never suggested to the parent. */
export function excludeReason(c: FitCandidate, budgetMaxHkd: number | null): ExcludeReason | null {
  if (!c.factor_subject || c.factor_subject <= 0) return "subject";
  if (c.is_accepting_students === false) return "not_accepting";
  if (c.remaining_student_slots === 0) return "full";
  const rate = comparableRate(c);
  if (budgetMaxHkd && budgetMaxHkd > 0 && rate !== null) {
    if (rate > budgetMaxHkd + BUDGET_TOLERANCE_HKD) return "over_budget";
  }
  return null;
}

const share = (factor: number | null | undefined, max: number, weight: number) =>
  factor && factor > 0 ? Math.min(1, factor / max) * weight : 0;

/**
 * 0-100. The RPC's factor columns carry their own maxima (subject 40,
 * district 15, rate 15 full / 5 partial, background 15, mode / gender /
 * language 10); each is rescaled onto FIT_WEIGHTS.
 */
export function fitScore(c: FitCandidate): number {
  const w = FIT_WEIGHTS;
  const years = Math.max(0, c.experience_years ?? 0);
  const total =
    share(c.factor_subject, 40, w.subject) +
    share(c.factor_rate, 15, w.rate) +
    share(c.factor_background, 15, w.background) +
    share(c.factor_mode, 10, w.mode) +
    Math.min(1, years / 10) * w.experience +
    share(c.factor_district, 15, w.district) +
    share(c.factor_language, 10, w.language) +
    share(c.factor_gender, 10, w.gender) +
    (c.is_fast_responder ? w.fastResponder : 0) +
    (isHongKongTime(c.timezone) ? w.hongKongTime : 0);
  return Math.round(Math.min(100, total));
}

/** Staff-only risk flags. Shown on the desk, never to the parent. */
export function watchOuts(c: FitCandidate, now: Date): WatchOut[] {
  const out: WatchOut[] = [];
  if (!isHongKongTime(c.timezone)) out.push("overseas_timezone");
  const confirmed = c.availability_confirmed_at ? Date.parse(c.availability_confirmed_at) : NaN;
  if (
    !Number.isFinite(confirmed) ||
    now.getTime() - confirmed > CAPACITY_STALE_DAYS * 24 * HOUR_MS
  ) {
    out.push("capacity_stale");
  }
  if (comparableRate(c) === null) out.push("no_rate");
  return out;
}

export type RankedCandidate<T extends FitCandidate> = T & {
  fitScore: number;
  watchOuts: WatchOut[];
};

/**
 * Drop excluded tutors, score the rest, highest first (ties: the RPC's own
 * order, which is stable). The first SUGGESTION_COUNT go to the parent; the
 * next two are the staff standbys.
 */
export function rankCandidates<T extends FitCandidate>(
  rows: readonly T[],
  budgetMaxHkd: number | null,
  now: Date,
): { ranked: RankedCandidate<T>[]; excluded: { id: string; reason: ExcludeReason }[] } {
  const excluded: { id: string; reason: ExcludeReason }[] = [];
  const kept: { row: RankedCandidate<T>; index: number }[] = [];
  rows.forEach((row, index) => {
    const reason = excludeReason(row, budgetMaxHkd);
    if (reason) {
      excluded.push({ id: row.id, reason });
      return;
    }
    kept.push({ row: { ...row, fitScore: fitScore(row), watchOuts: watchOuts(row, now) }, index });
  });
  kept.sort((a, b) => b.row.fitScore - a.row.fitScore || a.index - b.index);
  return { ranked: kept.map((k) => k.row), excluded };
}
