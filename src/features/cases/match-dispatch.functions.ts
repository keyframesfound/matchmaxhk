/**
 * Issue #508 — Ownership dispatch filter for the desk tutor picker.
 *
 * "Do not work for free": once a tutor's 6-month intro window with a
 * counterparty (centre or parent) has closed, MatchMax does not facilitate
 * that match again — the fee would be $0. The desk shortlist therefore
 * excludes such tutors from the primary hits (surfacing them in a separate
 * warning section) and assigning one requires the operator to acknowledge
 * the #508 hard warning, which is audited.
 *
 * The window itself is defined by ownership-window.ts / the #536 engine:
 * it opens on the tutor's FIRST COMPLETED PAID Lesson 1 with that
 * counterparty and closes 180 days later.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asAdminDb } from "@/features/materials/storage-helpers";
import { insertAudit, requireAdmin, selectRows, type Db } from "@/features/cases/desk-db";
import { decrementTutorCapacity } from "@/features/tutors/capacity";
import {
  INTRO_WINDOW_DAYS,
  isPastOwnershipWindow,
  outOfWindowWarning,
  type CounterpartyKind,
} from "@/features/cases/ownership-window";

type DbError = { message: string } | null;

/** One tutor hit in the case-context picker, with its ownership-window flag. */
export type CaseTutorHit = {
  id: string;
  displayName: string;
  tutorCode: string | null;
  hourlyRate: number;
  minHourlyRateHkd: number | null;
  photoUrl: string | null;
  referrerName: string | null;
  /** True when the 6-month window with this case's counterparty has closed. */
  outOfWindow: boolean;
  /** ISO close of the window (start + 180 d); null while open / not started. */
  windowEndsAt: string | null;
  /** The exact #508 hard-warning copy; null while open / not started. */
  warning: string | null;
  /** ISO end of a running #529 tutor-flake shadowban; null when none. */
  shadowbanUntil: string | null;
  /** #782: why this tutor cannot be introduced right now (hard block). */
  introBlock?: "SAFETY_ATTESTATION_REQUIRED" | "MATCH_PAUSED_STRIKES" | null;
};

type CaseParty = {
  id: string;
  case_code: string;
  status: string | null;
  matched_tutor_id: string | null;
  organisation_id: string | null;
  parent_id: string | null;
};

function counterpartyOf(c: CaseParty): { kind: CounterpartyKind; col: string; id: string } | null {
  if (c.organisation_id) return { kind: "centre", col: "organisation_id", id: c.organisation_id };
  if (c.parent_id) return { kind: "parent", col: "parent_id", id: c.parent_id };
  return null;
}

/**
 * Earliest completed paid Lesson 1 between each tutor and the counterparty,
 * as an ISO string keyed by tutor id. Tutors with no shared history are
 * absent from the map (window not started).
 */
async function earliestPaidL1WithCounterparty(
  db: Db,
  tutorIds: readonly string[],
  party: { kind: CounterpartyKind; col: string; id: string },
): Promise<Map<string, string>> {
  const byTutor = new Map<string, string>();
  // #918: only centres have the 180-day ownership boundary; a private parent
  // can always be matched with the same tutor again at the 1.5 fee.
  if (tutorIds.length === 0 || party.kind !== "centre") return byTutor;

  // Prior cases between these tutors and THIS counterparty (same column the
  // #536 fee engine's loadPriorCases reads, so both paths agree on history).
  const priorCases = await selectRows<{ id: string; matched_tutor_id: string }>(
    db,
    "tutoring_cases",
    "id, matched_tutor_id",
    [
      { col: "matched_tutor_id", op: "in", value: [...tutorIds] },
      { col: party.col, op: "eq", value: party.id },
    ],
  );
  if (priorCases.length === 0) return byTutor;

  const lessons = await selectRows<{ case_id: string; done_at: string | null }>(
    db,
    "case_lessons",
    "case_id, done_at",
    [
      { col: "case_id", op: "in", value: priorCases.map((c) => c.id) },
      { col: "sequence", op: "eq", value: 1 },
      { col: "status", op: "eq", value: "done" },
    ],
  );
  const l1ByCase = new Map(lessons.map((l) => [l.case_id, l.done_at]));
  for (const c of priorCases) {
    const doneAt = l1ByCase.get(c.id);
    if (!doneAt || !c.matched_tutor_id) continue;
    const prev = byTutor.get(c.matched_tutor_id);
    if (!prev || Date.parse(doneAt) < Date.parse(prev)) {
      byTutor.set(c.matched_tutor_id, doneAt);
    }
  }
  return byTutor;
}

function windowFlagFor(
  firstPaidL1At: string | undefined,
  now: Date,
): Pick<CaseTutorHit, "outOfWindow" | "windowEndsAt" | "warning"> {
  if (!firstPaidL1At || !isPastOwnershipWindow(firstPaidL1At, now)) {
    return { outOfWindow: false, windowEndsAt: null, warning: null };
  }
  const endsAt = new Date(Date.parse(firstPaidL1At) + INTRO_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return {
    outOfWindow: true,
    windowEndsAt: endsAt.toISOString(),
    warning: outOfWindowWarning(endsAt.toISOString()),
  };
}

/**
 * Per-tutor ISO close of the intro window with `party`, for tutors whose
 * window has CLOSED. Consumers flag rather than block (e.g. the board
 * applications card: the fee engine prices those matches at $0 anyway, staff
 * just deserve to see it before approving).
 */
export async function closedWindowEndsByTutor(
  db: Db,
  party: { kind: CounterpartyKind; col: string; id: string },
  tutorIds: readonly string[],
  now: Date,
): Promise<Map<string, string>> {
  const firstL1 = await earliestPaidL1WithCounterparty(db, tutorIds, party);
  const closed = new Map<string, string>();
  for (const [tutorId, l1At] of firstL1) {
    if (isPastOwnershipWindow(l1At, now)) {
      closed.set(
        tutorId,
        new Date(Date.parse(l1At) + INTRO_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString(),
      );
    }
  }
  return closed;
}

export const searchCaseTutorsForMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        caseId: z.string().uuid(),
        query: z.string().trim().min(2).max(60),
      })
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<{ hits: CaseTutorHit[] }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = asAdminDb(supabaseAdmin);
    await requireAdmin(db, context.userId);

    const cases = await selectRows<CaseParty>(
      db,
      "tutoring_cases",
      "id, case_code, status, matched_tutor_id, organisation_id, parent_id",
      [{ col: "id", op: "eq", value: data.caseId }],
    );
    const c = cases[0];
    if (!c) throw new Error("CASE_NOT_FOUND");

    // The structural Rows builder has no ilike; cast just this chain
    // (desk-search.functions.ts precedent).
    const tutorsAny = db.from<Record<string, unknown>>("tutors") as unknown as {
      select: (cols: string) => {
        or: (condition: string) => {
          limit: (n: number) => PromiseLike<{
            data: Array<{
              id: string;
              display_name: string;
              tutor_code: string | null;
              hourly_rate: number;
              min_hourly_rate_hkd: number | null;
              photo_url: string | null;
              referrer: { display_name: string } | { display_name: string }[] | null;
            }> | null;
            error: DbError;
          }>;
        };
      };
    };
    const q = data.query.replace(/[,()%]/g, "");
    const { data: tutorRows, error } = await tutorsAny
      .select(
        "id, display_name, tutor_code, hourly_rate, min_hourly_rate_hkd, photo_url, referrer:tutors!tutors_referred_by_fkey(display_name)",
      )
      .or(`display_name.ilike.%${q}%,tutor_code.ilike.%${q}%`)
      .limit(8);
    if (error) throw new Error(error.message);
    const tutorHits = tutorRows ?? [];
    if (tutorHits.length === 0) return { hits: [] };

    const party = counterpartyOf(c);
    const firstL1ByTutor = party
      ? await earliestPaidL1WithCounterparty(
          db,
          tutorHits.map((t) => t.id),
          party,
        )
      : new Map<string, string>();
    const now = new Date();
    const { activeShadowbansByTutor } = await import("@/features/trust/trust-db");
    const shadowbans = await activeShadowbansByTutor(
      db,
      tutorHits.map((t) => t.id),
      now,
    );

    const { tutorIntroBlocks } = await import("@/features/trust/match-eligibility.server");
    const introBlocks = await tutorIntroBlocks(
      db,
      tutorHits.map((t) => t.id),
    );

    const hits: CaseTutorHit[] = tutorHits.map((t) => {
      // The fkey embed's runtime shape oscillates between object and array
      // depending on the generated client; normalize both.
      const referrer = Array.isArray(t.referrer) ? (t.referrer[0] ?? null) : t.referrer;
      return {
        id: t.id,
        displayName: t.display_name,
        tutorCode: t.tutor_code,
        hourlyRate: t.hourly_rate,
        minHourlyRateHkd: t.min_hourly_rate_hkd,
        photoUrl: t.photo_url,
        referrerName: referrer?.display_name ?? null,
        ...windowFlagFor(firstL1ByTutor.get(t.id), now),
        shadowbanUntil: shadowbans.get(t.id) ?? null,
        introBlock: introBlocks.get(t.id) ?? null,
      };
    });
    // Active hits first: the shortlist must read as if out-of-window tutors
    // were excluded, while still being findable for the "centre asks by name"
    // path (#508 dispatch filter). Shadowbanned tutors (#529) sit below the
    // active ones but stay matchable.
    const rank = (h: CaseTutorHit) =>
      h.introBlock ? 3 : h.outOfWindow ? 2 : h.shadowbanUntil ? 1 : 0;
    hits.sort((a, b) => rank(a) - rank(b));
    return { hits };
  });

export type MatchTutorResult = { outcome: "matched" } | { outcome: "needs_ack"; warning: string };

/**
 * Issue #715: a confirmed match consumes one of the tutor's open student
 * slots (floor 0). Reaching 0 flips is_accepting_students off, which drops
 * the tutor out of the discovery carousels on their next load until they
 * manually raise the count again. App-side on purpose — no DB trigger.
 */
async function consumeTutorSlotOnMatch(db: Db, tutorId: string): Promise<void> {
  const tutors = await selectRows<{
    remaining_student_slots: number | null;
    is_accepting_students: boolean | null;
  }>(db, "tutors", "remaining_student_slots, is_accepting_students", [
    { col: "id", op: "eq", value: tutorId },
  ]);
  const tutor = tutors[0];
  if (!tutor) return;
  const next = decrementTutorCapacity({
    remainingStudentSlots: tutor.remaining_student_slots,
    isAcceptingStudents: tutor.is_accepting_students,
  });
  const { error } = await db
    .from("tutors")
    .update({
      remaining_student_slots: next.remainingStudentSlots,
      is_accepting_students: next.isAcceptingStudents,
    })
    .eq("id", tutorId);
  if (error) throw new Error(error.message);
}

/**
 * The match itself, shared by the staff desk (matchCaseTutor) and the parent
 * instant-match flow, so both pass the same gates: compliance hold, serial
 * hopper, #772 trial lock, #782 eligibility, #508 window, slot consumption,
 * lead notification and funnel logging. Callers do their own auth.
 */
export async function performCaseMatch(
  db: Db,
  input: {
    caseId: string;
    tutorId: string;
    actorId: string | null;
    acknowledgeOutOfWindow?: boolean;
    rankPosition?: number;
    requestSource?: "staff_shortlist" | "parent_clicked_specific";
  },
): Promise<MatchTutorResult> {
  const cases = await selectRows<
    CaseParty & {
      subjects: string[] | null;
      student_level: string | null;
      district: string | null;
      who_for: string | null;
      sor_status: string | null;
      mode: string | null;
    }
  >(
    db,
    "tutoring_cases",
    "id, case_code, status, matched_tutor_id, organisation_id, parent_id, subjects, student_level, district, who_for, sor_status, mode",
    [{ col: "id", op: "eq", value: input.caseId }],
  );
  const c = cases[0];
  if (!c) throw new Error("CASE_NOT_FOUND");
  if (c.status === "compliance_hold") {
    // Issue #412: a compliance-held request cannot be matched until staff
    // re-screen and clear the hold.
    throw new Error("COMPLIANCE_HOLD");
  }

  // #783 §2.6 (#529 item 9): a serial hopper's next dispatch is an online
  // trial only. Staff either set the case to online or resolve the flag
  // (a human decision). MatchMax never takes an L1 deposit instead.
  if (c.mode !== "online") {
    const hopperFlags = await selectRows<{ resolved_at: string | null }>(
      db,
      "case_risk_flags",
      "resolved_at",
      [
        { col: "case_id", op: "eq", value: c.id },
        { col: "flag_type", op: "eq", value: "SERIAL_HOPPER_PARENT" },
      ],
    );
    if (hopperFlags.some((f) => f.resolved_at === null)) {
      throw new Error("SERIAL_HOPPER_ONLINE_ONLY");
    }
  }

  // #772 Part 1: while this request's trial is live, the matched tutor owns
  // the slot — re-assigning to a different tutor is the anti-shopping bypass.
  if (
    c.matched_tutor_id &&
    c.matched_tutor_id !== input.tutorId &&
    (c.sor_status === "introduced" ||
      c.sor_status === "lesson_1_scheduled" ||
      c.sor_status === "lesson_1_done")
  ) {
    const { loadTrialLock } = await import("@/features/cases/trial-lock.server");
    const lock = await loadTrialLock(db, c.id);
    if (lock.active && lock.active.tutorId !== input.tutorId) {
      throw new Error("LOCKED_BY_ACTIVE_TRIAL");
    }
  }

  const tutors = await selectRows<{ id: string; display_name: string }>(
    db,
    "tutors",
    "id, display_name",
    [{ col: "id", op: "eq", value: input.tutorId }],
  );
  const tutor = tutors[0];
  if (!tutor) throw new Error("TUTOR_NOT_FOUND");

  // #782 (CEO 2026-11-20): hard block, never "match now, attest later".
  // Unattested tutors and parties paused by the AC-703-3 strike ladder get
  // no NEW introductions; existing cases are untouched.
  if (c.matched_tutor_id !== tutor.id) {
    const { assertTutorCanBeIntroduced, assertParentCanBeMatched } =
      await import("@/features/trust/match-eligibility.server");
    await assertTutorCanBeIntroduced(db, tutor.id);
    await assertParentCanBeMatched(db, c.parent_id);
  }

  const party = counterpartyOf(c);
  let overrideNote: string | null = null;
  if (party) {
    const firstL1 = await earliestPaidL1WithCounterparty(db, [tutor.id], party);
    const flag = windowFlagFor(firstL1.get(tutor.id), new Date());
    if (flag.outOfWindow && flag.warning) {
      if (!input.acknowledgeOutOfWindow) return { outcome: "needs_ack", warning: flag.warning };
      overrideNote = flag.warning;
    }
  }

  const { error } = await db
    .from("tutoring_cases")
    .update({
      status: "matched",
      matched_tutor_id: tutor.id,
      matched_at: new Date().toISOString(),
    })
    .eq("id", c.id);
  if (error) throw new Error(error.message);

  await insertAudit(
    db,
    c.id,
    input.actorId,
    "matched",
    overrideNote ? `[#508 override] ${overrideNote}` : `matched to ${tutor.display_name}`,
  );

  // Issue #715: only the transition INTO matched consumes a slot — re-picking
  // the same tutor on an already-matched case must not burn another one.
  // Fail-open (engagement-summary precedent): capacity is advisory state and
  // must never block the match itself.
  if (c.status !== "matched" || c.matched_tutor_id !== tutor.id) {
    try {
      await consumeTutorSlotOnMatch(db, tutor.id);
    } catch (capacityError) {
      console.error("[match-dispatch] capacity decrement failed:", capacityError);
    }
  }

  // Issue #412 F: the engagement summary is ensured at match time. Fail-open
  // (transitionCase precedent) — it re-ensures idempotently later.
  try {
    const { ensureEngagementSummaryRow } = await import("@/features/cases/engagement.functions");
    await ensureEngagementSummaryRow(c.id);
  } catch (summaryError) {
    console.error("[engagement] failed to ensure summary on match:", summaryError);
  }

  // #542 Trigger 1 / #561 AR-2: the matched tutor receives the case lead
  // (bell + email) as an Action Required item until they claim or decline.
  try {
    const { emitActionEvent } = await import("@/features/cases/action-required.functions");
    const isParent = c.who_for !== "myself";
    await emitActionEvent(
      db,
      "case.lead_new",
      {
        case_id: c.id,
        case_code: c.case_code,
        tutor_id: tutor.id,
        subject: (c.subjects ?? [])[0] ?? "",
        curriculum: c.student_level ?? "",
        station: c.district ?? "",
        badge: isParent ? "Parent Account" : "Independent Student",
        badge_zh: isParent ? "家長帳戶" : "獨立學生帳戶",
      },
      c.id,
    );
  } catch (leadError) {
    console.warn("[match-dispatch] lead notification failed:", leadError);
  }
  // #428 Phase 1: staff shortlist pick (algorithm-trust metric carries the
  // rank position when the tutor came from the ranked desk shortlist).
  try {
    const { logFunnelEvent } = await import("@/features/cases/funnel-events");
    await logFunnelEvent(
      db,
      {
        case_id: c.id,
        tutor_id: tutor.id,
        event_type: "recommendation_used",
        request_source: input.requestSource ?? "staff_shortlist",
        rank_position: input.rankPosition ?? null,
      },
      input.actorId,
    );
  } catch (funnelError) {
    console.warn("[match-dispatch] funnel log failed:", funnelError);
  }
  return { outcome: "matched" };
}

/**
 * Assign a tutor to a case from the desk (#508). Returns `needs_ack` with the
 * hard-warning copy when the tutor's intro window with this counterparty has
 * closed; the panel must surface that copy and re-call with
 * `acknowledgeOutOfWindow: true` to proceed — the override is audited.
 */
export const matchCaseTutor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        caseId: z.string().uuid(),
        tutorId: z.string().uuid(),
        acknowledgeOutOfWindow: z.boolean().default(false),
        // #428: desk shortlist rank when the pick came from ranked hits.
        rankPosition: z.number().int().min(1).max(50).optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<MatchTutorResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = asAdminDb(supabaseAdmin);
    await requireAdmin(db, context.userId);
    return performCaseMatch(db, {
      caseId: data.caseId,
      tutorId: data.tutorId,
      actorId: context.userId,
      acknowledgeOutOfWindow: data.acknowledgeOutOfWindow,
      rankPosition: data.rankPosition,
    });
  });
