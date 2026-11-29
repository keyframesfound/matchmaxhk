import type { PriorityTier } from "@/features/cases/priority-tier";
import { normalizeWaDigits } from "@/features/safety/safety-share";

export type CaseStatus =
  | "new"
  | "contacted"
  | "compliance_hold"
  | "matched"
  | "failed_trial_pivot"
  | "released"
  | "closed"
  | "rejected";

export type CaseRow = {
  id: string;
  // #552: raw taxonomy column; centre rows also carry organisation_id.
  case_type: string | null;
  organisation_id: string | null;
  case_code: string;
  title: string;
  description: string | null;
  subjects: string[];
  exam_system: string | null;
  student_level: string;
  student_grade_current: string | null;
  student_school: string | null;
  district: string | null;
  mode: "online" | "in_person" | "either";
  sessions_per_week: number;
  session_length_minutes: number;
  schedule_note: string | null;
  start_timing: string | null;
  preferred_gender: "any" | "male" | "female";
  // Issue #437: case-level demographics (absent on pre-migration rows).
  who_for?: "my_child" | "myself" | "someone_else" | null;
  student_gender?: "female" | "male" | "prefer_not_to_say" | null;
  language_of_instruction: string;
  urgency: "low" | "normal" | "high";
  budget_min: number | null;
  budget_max: number | null;
  budget_currency: string;
  budget_min_hkd: number | null;
  budget_max_hkd: number | null;
  contact_name: string;
  contact_phone: string;
  status: CaseStatus;
  /** #451 desk language for macro insertion (EN / 繁中 / 简体). */
  desk_language: "en" | "zh-HK" | "zh-CN";
  matched_tutor_id: string | null;
  matched_at: string | null;
  fee_collected_at: string | null;
  fee_amount_cents: number | null;
  /** #816 AC-55-4: SoR milestone; granted to authenticated and safe to read. */
  sor_status?: string | null;
  tags: string[];
  source: string;
  /**
   * #737: BYOS / hire carve-out. Both waiver columns are service-role only and
   * the authenticated role holds NO column SELECT grant for them, so a desk
   * query cannot read them today — they stay optional and the badge falls back
   * to `source` (caseFeeWaived below).
   */
  case_source?: string | null;
  admin_fee_waived?: boolean | null;
  // Issue #190: vertical columns (absent on rows selected before the
  // migration, hence optional).
  academic_tier?: string | null;
  uni_field?: string | null;
  uni_name?: string | null;
  uni_program?: string | null;
  uni_course_codes?: string | null;
  kindergarten_focus?: string[] | null;
  last_contacted_at: string | null;
  board_published_at: string | null;
  // Issue #443: short-case fee flag + package inputs (absent on rows selected
  // before the migration, hence optional). Duration rides on the EXISTING
  // session_length_minutes column (already in ADMIN_CASE_SELECT_COLUMNS) —
  // hours per lesson are derived in code, never stored. short_case_fee /
  // short_case_confirmed_by/_at stay INTERNAL — the desk reads them via
  // getShortCaseState (service role).
  is_short_case?: boolean;
  scheduled_lesson_count?: number | null;
  // Issue #412: triage answers + hold note (absent on pre-migration rows).
  compliance_triage?: Record<string, unknown> | null;
  compliance_note?: string | null;
  // Issue #438: manual P1–P4 triage tier (optional pre-migration; junk
  // normalizes to UNASSIGNED via normalizePriorityTier at render time).
  priority_tier?: PriorityTier | null;
  created_at: string;
  updated_at: string;
};

export type CaseNoteRow = {
  id: string;
  case_id: string;
  author_id: string | null;
  author_name: string | null;
  body: string;
  created_at: string;
};

export const CASE_STATUSES: CaseStatus[] = [
  "new",
  "contacted",
  "compliance_hold",
  "matched",
  "failed_trial_pivot",
  // #454: 24h silent chase after shortlist → RELEASED (hidden from Active).
  "released",
  "closed",
  "rejected",
];

export const STATUS_LABEL: Record<CaseStatus, string> = {
  new: "New",
  contacted: "Contacted",
  compliance_hold: "Compliance hold",
  matched: "Matched",
  failed_trial_pivot: "Failed-trial pivot",
  released: "Released",
  closed: "Closed",
  rejected: "Rejected",
};

export const STATUS_PILL_CLASS: Record<CaseStatus, string> = {
  new: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  contacted: "bg-blue-500/15 text-blue-700 dark:text-blue-400",
  compliance_hold: "bg-purple-500/15 text-purple-700 dark:text-purple-400",
  matched: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  failed_trial_pivot: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  released: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  closed: "bg-muted text-muted-foreground",
  rejected: "bg-red-500/15 text-red-700 dark:text-red-400",
};

/** Issue #438: priority chip colors — P1 hottest, UNASSIGNED quiet. */
export const PRIORITY_PILL_CLASS: Record<PriorityTier, string> = {
  UNASSIGNED: "border border-[color:var(--ink)]/15 text-muted-foreground",
  P1: "bg-red-500/15 text-red-700 dark:text-red-400",
  P2: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  P3: "bg-purple-500/15 text-purple-700 dark:text-purple-400",
  P4: "bg-[color:var(--ink)]/[0.06] text-muted-foreground",
};

/**
 * #737 ops visibility: a BYOS_DIRECT case carries admin_fee_waived = true and
 * `source` = "byos_direct" (written by admin_create_sor_case when the invite is
 * claimed). Only `source` is readable by the desk's authenticated query, so the
 * badge accepts any of the three signals — a future column grant needs no UI
 * change.
 */
export const BYOS_SOURCE_VALUE = "byos_direct";

export const FEE_WAIVED_PILL_CLASS = "bg-teal-500/15 text-teal-700 dark:text-teal-400";

export function caseFeeWaived(
  row: Pick<CaseRow, "source"> & Partial<Pick<CaseRow, "case_source" | "admin_fee_waived">>,
): boolean {
  if (row.admin_fee_waived === true) return true;
  if (row.case_source === "BYOS_DIRECT") return true;
  return (row.source ?? "").trim().toLowerCase() === BYOS_SOURCE_VALUE;
}

export const MODE_LABEL: Record<string, string> = {
  online: "Online",
  in_person: "In-person",
  either: "Hybrid",
};

/**
 * Issue #451: desk language flag on a case (EN / 繁中 / 简体). Desk macros
 * insert the flagged language block first; the flag never auto-sends.
 */
export const DESK_LANGUAGE_LABEL: Record<string, string> = {
  en: "EN",
  "zh-HK": "繁中",
  "zh-CN": "简体",
};

export const START_LABEL: Record<string, string> = {
  asap: "Starts ASAP",
  two_weeks: "Within 2 weeks",
  one_month: "Within 1 month",
  flexible: "Flexible start",
};

export const GENDER_LABEL: Record<string, string> = {
  any: "No preference",
  female: "Female tutor",
  male: "Male tutor",
};

/** Issue #437: readable labels for the case-level demographics fields. */
export const WHO_FOR_LABEL: Record<string, string> = {
  my_child: "My child",
  myself: "Myself",
  someone_else: "Someone else",
};

export const STUDENT_GENDER_LABEL: Record<string, string> = {
  female: "Female",
  male: "Male",
  prefer_not_to_say: "Prefer not to say",
};

export function whatsappUrl(phone: string): string {
  // QA fix (2026-11-29): cases store the parent's number exactly as typed, and
  // most are 8-digit local HK numbers ("61991509"). Digits-only produced
  // https://wa.me/61991509, which WhatsApp resolves as an international number
  // (+61 …) — staff would open a chat with a stranger. normalizeWaDigits adds
  // the 852 prefix for local 8-digit numbers and leaves already-prefixed ones
  // alone (same helper the safety-share links use).
  return `https://wa.me/${normalizeWaDigits(phone)}`;
}

export function formatBudget(min: number | null, max: number | null): string {
  if (min === null && max === null) return "Not set";
  return `HK$${min ?? "?"}-${max ?? "?"}/hr`;
}

/**
 * Budget bounds as stored by the requester (native currency) vs the
 * HKD-normalized snapshots the DB trigger maintains (issue #112). Admin
 * surfaces show normalized values so mixed-currency cases stay comparable;
 * the fallback covers pre-migration rows where snapshots are still null.
 */
export function caseBudgetHkdBounds(
  row: Pick<CaseRow, "budget_min" | "budget_max" | "budget_min_hkd" | "budget_max_hkd">,
): { min: number | null; max: number | null } {
  return {
    min: row.budget_min_hkd ?? row.budget_min,
    max: row.budget_max_hkd ?? row.budget_max,
  };
}

/**
 * The explicit column list the desk's client list query selects (admin
 * cases route). The table grants authenticated a column-level SELECT
 * (admin-only fields, internal_note, whatsapp_group_url, hourly_rate_hkd —
 * are excluded DB-side), so select(*) would fail with permission denied.
 * Shared with findCasesByTutorCode (#55) so both surfaces stay in lockstep.
 */
export const ADMIN_CASE_SELECT_COLUMNS =
  "case_type, organisation_id, id, case_code, title, description, subjects, exam_system, student_level, student_grade_current, student_school, academic_tier, uni_field, uni_name, uni_program, uni_course_codes, kindergarten_focus, district, mode, sessions_per_week, session_length_minutes, schedule_note, start_timing, preferred_gender, who_for, student_gender, language_of_instruction, urgency, budget_min, budget_max, budget_currency, budget_min_hkd, budget_max_hkd, contact_name, contact_phone, status, priority_tier, desk_language, matched_tutor_id, matched_at, fee_collected_at, fee_amount_cents, sor_status, tags, source, last_contacted_at, board_published_at, compliance_triage, compliance_note, is_short_case, scheduled_lesson_count, created_at, updated_at";
