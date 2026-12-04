/**
 * Instant match (Denise, 4 Dec 2026), server half.
 *
 * Parent:  getInstantMatch       → 3 best-fit tutors (weighted fit score) or
 *                                  the live status of the picks already sent
 *          submitTutorPicks      → rank 1-3, invite them all at once
 * Tutor:   getInstantInvite / respondToInstantInvite (yes / no)
 * Staff:   getInstantMatchDesk   → scores, watch-outs, exclusions, invite
 *                                  statuses, the WhatsApp text to send by hand
 *          markInviteWhatsAppSent, undoInstantMatch (24h)
 * Hourly:  runInstantMatchSweep  → expire late invites, match or hand off.
 *
 * Everything is behind app_settings.instant_match_enabled (default off),
 * except the resolver and the sweep, so invites already sent still finish
 * if the switch is turned off mid-flight.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asAdminDb } from "@/features/materials/storage-helpers";
import {
  insertAudit,
  readSetting,
  requireDeskStaff,
  selectRows,
  type Db,
} from "@/features/cases/desk-db";
import {
  INSTANT_MATCH_SETTING,
  REPLY_WINDOW_HOURS,
  SUGGESTION_COUNT,
  canUndoInstantMatch,
  effectiveStatus,
  inviteWhatsAppText,
  parentWhyTokens,
  rankCandidates,
  replyDeadline,
  resolveInvites,
  validatePicks,
  type ExcludeReason,
  type FitCandidate,
  type InviteStatus,
  type WatchOut,
} from "@/features/cases/instant-match";

const SITE = "https://matchmax.hk";
/** How many RPC rows to score before taking the top 3. */
const CANDIDATE_POOL = 25;
/** Picks are accepted from the top 3 plus the 2 standbys, so a re-rank between
 *  page load and submit (a tutor fills up) cannot reject a fair pick. */
const PICKABLE = SUGGESTION_COUNT + 2;

type Rpc = (
  fn: "match_tutors_for_case",
  args: { _case_id: string; _limit?: number },
) => PromiseLike<{ data: RpcRow[] | null; error: { message: string } | null }>;
type UserClient = { rpc: Rpc };

type RpcRow = {
  id: string;
  tutor_code: string;
  display_name: string;
  headline: string | null;
  subjects: string[] | null;
  district: string | null;
  hourly_rate: number | null;
  photo_url: string | null;
  experience_years: number | null;
  languages: string[] | null;
  score: number;
  why: string[] | null;
  factor_subject: number | null;
  factor_rate: number | null;
  factor_background: number | null;
  factor_mode: number | null;
  factor_district: number | null;
  factor_language: number | null;
  factor_gender: number | null;
};

type TutorExtra = {
  id: string;
  user_id: string | null;
  min_hourly_rate_hkd: number | null;
  is_fast_responder: boolean | null;
  timezone: string | null;
  is_accepting_students: boolean | null;
  remaining_student_slots: number | null;
  availability_confirmed_at: string | null;
};

type CaseRow = {
  id: string;
  case_code: string;
  parent_id: string | null;
  status: string;
  subjects: string[] | null;
  student_level: string | null;
  district: string | null;
  mode: string | null;
  budget_max_hkd: number | null;
  instant_match_state: string | null;
  instant_matched_at: string | null;
  matched_tutor_id: string | null;
  contact_phone: string | null;
  source: string | null;
};

type InviteDbRow = {
  id: string;
  case_id: string;
  tutor_id: string;
  priority: number;
  status: InviteStatus;
  response_token: string;
  invited_at: string;
  responds_by: string;
  responded_at: string | null;
  whatsapp_sent_at: string | null;
  whatsapp_channel: string | null;
};

const CASE_COLS =
  "id, case_code, parent_id, status, subjects, student_level, district, mode, budget_max_hkd, instant_match_state, instant_matched_at, matched_tutor_id, contact_phone, source";
const INVITE_COLS =
  "id, case_id, tutor_id, priority, status, response_token, invited_at, responds_by, responded_at, whatsapp_sent_at, whatsapp_channel";

async function adminDb(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return asAdminDb(supabaseAdmin);
}

export async function instantMatchEnabled(db: Db): Promise<boolean> {
  return (await readSetting(db, INSTANT_MATCH_SETTING)) === true;
}

async function loadCase(db: Db, caseId: string): Promise<CaseRow> {
  const rows = await selectRows<CaseRow>(db, "tutoring_cases", CASE_COLS, [
    { col: "id", op: "eq", value: caseId },
  ]);
  const c = rows[0];
  if (!c) throw new Error("CASE_NOT_FOUND");
  return c;
}

async function loadInvites(db: Db, caseId: string): Promise<InviteDbRow[]> {
  const rows = await selectRows<InviteDbRow>(db, "case_tutor_invites", INVITE_COLS, [
    { col: "case_id", op: "eq", value: caseId },
  ]);
  return rows.sort((a, b) => a.priority - b.priority);
}

function toResolverRow(row: InviteDbRow) {
  return {
    tutorId: row.tutor_id,
    priority: row.priority,
    status: row.status,
    respondsBy: row.responds_by,
  };
}

/** The case is still one instant match may start on. */
function caseIsOpenForPicks(c: CaseRow): boolean {
  return (
    (c.status === "new" || c.status === "contacted") &&
    !c.matched_tutor_id &&
    !c.instant_match_state
  );
}

type Scored = RpcRow & TutorExtra & { fitScore: number; watchOuts: WatchOut[] };

/**
 * The RPC (caller JWT: it gates on owner-or-staff) → tutor extras →
 * hard filters + weighted score → #782 eligibility.
 */
async function scoreCase(
  db: Db,
  userClient: UserClient,
  c: CaseRow,
  now: Date,
): Promise<{
  ranked: Scored[];
  excluded: { id: string; code: string; reason: ExcludeReason | "ineligible" }[];
}> {
  const { data, error } = await userClient.rpc("match_tutors_for_case", {
    _case_id: c.id,
    _limit: CANDIDATE_POOL,
  });
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  if (rows.length === 0) return { ranked: [], excluded: [] };

  const extras = await selectRows<TutorExtra>(
    db,
    "tutors",
    "id, user_id, min_hourly_rate_hkd, is_fast_responder, timezone, is_accepting_students, remaining_student_slots, availability_confirmed_at",
    [{ col: "id", op: "in", value: rows.map((r) => r.id) }],
  );
  const byId = new Map(extras.map((e) => [e.id, e]));
  const merged = rows
    .filter((r) => byId.has(r.id))
    .map((r) => ({ ...r, ...(byId.get(r.id) as TutorExtra) })) as (RpcRow &
    TutorExtra &
    FitCandidate)[];

  const { ranked, excluded } = rankCandidates(merged, c.budget_max_hkd, now);
  const codeOf = new Map(rows.map((r) => [r.id, r.tutor_code]));

  const { tutorIntroBlocks } = await import("@/features/trust/match-eligibility.server");
  const blocks = await tutorIntroBlocks(
    db,
    ranked.map((r) => r.id),
  );
  return {
    ranked: ranked.filter((r) => !blocks.has(r.id)) as Scored[],
    excluded: [
      ...excluded.map((e) => ({ id: e.id, code: codeOf.get(e.id) ?? "", reason: e.reason })),
      ...ranked
        .filter((r) => blocks.has(r.id))
        .map((r) => ({ id: r.id, code: r.tutor_code, reason: "ineligible" as const })),
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Parent                                                              */
/* ------------------------------------------------------------------ */

export type InstantTutorCard = {
  id: string;
  tutorCode: string;
  displayName: string;
  headline: string | null;
  subjects: string[];
  district: string | null;
  hourlyRate: number | null;
  photoUrl: string | null;
  experienceYears: number | null;
  languages: string[];
  why: string[];
};

export type ParentInviteView = {
  priority: number;
  tutorCode: string;
  displayName: string;
  status: InviteStatus;
  respondsBy: string;
};

export type InstantMatchView =
  | { mode: "off" }
  | { mode: "unavailable" }
  | { mode: "suggest"; caseCode: string; tutors: InstantTutorCard[] }
  | {
      mode: "status";
      caseCode: string;
      state: string;
      invites: ParentInviteView[];
      matchedTutorName: string | null;
    };

function toCard(r: Scored): InstantTutorCard {
  return {
    id: r.id,
    tutorCode: r.tutor_code,
    displayName: r.display_name,
    headline: r.headline,
    subjects: r.subjects ?? [],
    district: r.district,
    hourlyRate: r.hourly_rate,
    photoUrl: r.photo_url,
    experienceYears: r.experience_years,
    languages: r.languages ?? [],
    why: parentWhyTokens(r.why),
  };
}

async function tutorNames(db: Db, ids: string[]) {
  if (ids.length === 0)
    return new Map<string, { code: string; name: string; userId: string | null }>();
  const rows = await selectRows<{
    id: string;
    tutor_code: string | null;
    display_name: string | null;
    user_id: string | null;
  }>(db, "tutors", "id, tutor_code, display_name, user_id", [{ col: "id", op: "in", value: ids }]);
  return new Map(
    rows.map((r) => [
      r.id,
      { code: r.tutor_code ?? "", name: r.display_name ?? "", userId: r.user_id },
    ]),
  );
}

/**
 * Each tutor's WhatsApp number (digits with country code): the site profile
 * first, then the team's Google Sheet by tutor code (most tutors' numbers
 * only live there).
 */
async function tutorPhoneMap(db: Db, tutorIds: string[]): Promise<Map<string, string | null>> {
  const { normaliseWhatsAppNumber } = await import("@/features/cases/whatsapp-cloud.server");
  const names = await tutorNames(db, tutorIds);
  const userIds = [...names.values()].map((n) => n.userId).filter((v): v is string => !!v);
  const profilePhone = new Map<string, string | null>();
  if (userIds.length > 0) {
    const profiles = await selectRows<{ id: string; phone: string | null }>(
      db,
      "profiles",
      "id, phone",
      [{ col: "id", op: "in", value: userIds }],
    );
    for (const p of profiles) profilePhone.set(p.id, normaliseWhatsAppNumber(p.phone));
  }
  const out = new Map<string, string | null>();
  let sheet: Map<string, string> | null = null;
  for (const id of tutorIds) {
    const t = names.get(id);
    let phone = t?.userId ? (profilePhone.get(t.userId) ?? null) : null;
    if (!phone && t?.code) {
      if (!sheet) {
        const { loadTutorSheetPhones } = await import("@/features/cases/tutor-sheet.server");
        sheet = await loadTutorSheetPhones(db);
      }
      phone = sheet.get(t.code.toUpperCase()) ?? null;
    }
    out.set(id, phone);
  }
  return out;
}

export const getInstantMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ caseId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }): Promise<InstantMatchView> => {
    const db = await adminDb();
    const c = await loadCase(db, data.caseId);
    if (c.parent_id !== context.userId)
      throw Object.assign(new Error("FORBIDDEN"), { statusCode: 403 });

    if (c.instant_match_state) {
      const invites = await loadInvites(db, c.id);
      const names = await tutorNames(db, [
        ...invites.map((i) => i.tutor_id),
        ...(c.matched_tutor_id ? [c.matched_tutor_id] : []),
      ]);
      const now = new Date();
      return {
        mode: "status",
        caseCode: c.case_code,
        state: c.instant_match_state,
        matchedTutorName:
          c.instant_match_state === "matched" && c.matched_tutor_id
            ? (names.get(c.matched_tutor_id)?.name ?? null)
            : null,
        invites: invites.map((i) => ({
          priority: i.priority,
          tutorCode: names.get(i.tutor_id)?.code ?? "",
          displayName: names.get(i.tutor_id)?.name ?? "",
          status: effectiveStatus(toResolverRow(i), now),
          respondsBy: i.responds_by,
        })),
      };
    }

    if (!(await instantMatchEnabled(db))) return { mode: "off" };
    if (!caseIsOpenForPicks(c)) return { mode: "unavailable" };

    const { ranked } = await scoreCase(
      db,
      context.supabase as unknown as UserClient,
      c,
      new Date(),
    );
    if (ranked.length === 0) return { mode: "unavailable" };
    return {
      mode: "suggest",
      caseCode: c.case_code,
      tutors: ranked.slice(0, SUGGESTION_COUNT).map(toCard),
    };
  });

export const submitTutorPicks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        caseId: z.string().uuid(),
        /** Highest priority first. */
        tutorIds: z.array(z.string().uuid()).min(1).max(SUGGESTION_COUNT),
      })
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<{ ok: true; invited: number }> => {
    const db = await adminDb();
    if (!(await instantMatchEnabled(db))) throw new Error("INSTANT_MATCH_OFF");
    const c = await loadCase(db, data.caseId);
    if (c.parent_id !== context.userId)
      throw Object.assign(new Error("FORBIDDEN"), { statusCode: 403 });
    if (!caseIsOpenForPicks(c)) throw new Error("CASE_NOT_OPEN");

    const now = new Date();
    const { ranked } = await scoreCase(db, context.supabase as unknown as UserClient, c, now);
    const pickable = ranked.slice(0, PICKABLE).map((r) => r.id);
    const verdict = validatePicks(data.tutorIds, pickable);
    if (verdict !== "ok") throw new Error(`PICKS_${verdict}`);

    await inviteTutors(db, c, data.tutorIds, context.userId, "parent ranked");
    return { ok: true, invited: data.tutorIds.length };
  });

/**
 * Claim the case, write the ranked invites (highest priority first) and
 * notify the tutors. Shared by the parent's pick and the WhatsApp intake.
 */
async function inviteTutors(
  db: Db,
  c: CaseRow,
  tutorIds: readonly string[],
  actorId: string | null,
  label: string,
): Promise<void> {
  const now = new Date();
  // Claim the case first so a double submit cannot send two rounds.
  const { error: claimError, count } = await db
    .from("tutoring_cases")
    .update({ instant_match_state: "awaiting_tutors" }, { count: "exact" })
    .eq("id", c.id)
    .or("instant_match_state.is.null");
  if (claimError) throw new Error(claimError.message);
  if (count === 0) throw new Error("CASE_NOT_OPEN");

  const respondsBy = replyDeadline(now);
  const rows = tutorIds.map((tutorId, index) => ({
    case_id: c.id,
    tutor_id: tutorId,
    priority: index + 1,
    status: "pending",
    response_token: crypto.randomUUID(),
    invited_at: now.toISOString(),
    responds_by: respondsBy,
    created_by: actorId,
  }));
  const { error: insertError } = await db.from("case_tutor_invites").insert(rows);
  if (insertError) {
    await db.from("tutoring_cases").update({ instant_match_state: null }).eq("id", c.id);
    throw new Error(insertError.message);
  }
  await insertAudit(
    db,
    c.id,
    actorId,
    c.status,
    `[instant match] ${label} ${tutorIds.length} tutor(s); replies due ${respondsBy}`,
  );
  await notifyInvitedTutors(db, c, rows);
}

/**
 * WhatsApp intake: no parent account to pick, so the top 3 by fit score are
 * invited in score order. Returns how many were invited (0 = hand to staff).
 */
export async function startAutoInstantMatch(
  db: Db,
  caseId: string,
): Promise<{ invited: number; tutorNames: string[] }> {
  const c = await loadCase(db, caseId);
  if (!caseIsOpenForPicks(c)) return { invited: 0, tutorNames: [] };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { ranked } = await scoreCase(db, supabaseAdmin as unknown as UserClient, c, new Date());
  const picks = ranked.slice(0, SUGGESTION_COUNT);
  if (picks.length === 0) return { invited: 0, tutorNames: [] };
  await inviteTutors(
    db,
    c,
    picks.map((r) => r.id),
    null,
    "auto-ranked by fit score",
  );
  return {
    invited: picks.length,
    tutorNames: picks.map((r) => `${r.display_name} (${r.tutor_code}, ${r.fitScore}/100)`),
  };
}

/** Bell + email to each tutor, then the WhatsApp Cloud API when configured. */
async function notifyInvitedTutors(
  db: Db,
  c: CaseRow,
  rows: { tutor_id: string; priority: number; response_token: string }[],
): Promise<void> {
  const names = await tutorNames(
    db,
    rows.map((r) => r.tutor_id),
  );
  const phones = await tutorPhoneMap(
    db,
    rows.map((r) => r.tutor_id),
  );
  const { emitDirectAction } = await import("@/features/cases/action-required.functions");
  const { sendInviteTemplate } = await import("@/features/cases/whatsapp-cloud.server");
  const { logFunnelEvent } = await import("@/features/cases/funnel-events");

  for (const row of rows) {
    const tutor = names.get(row.tutor_id);
    const path = `/instant-invite/${row.response_token}`;
    if (tutor?.userId) {
      try {
        await emitDirectAction(db, "case.instant_invite", tutor.userId, {
          case_id: c.id,
          case_code: c.case_code,
          tutor_id: row.tutor_id,
          subject: (c.subjects ?? [])[0] ?? "",
          level: c.student_level ?? "",
          reply_hours: String(REPLY_WINDOW_HOURS),
          link: path,
          context: "teaching",
        });
      } catch (err) {
        console.warn("[instant-match] invite notification failed:", err);
      }
    }
    // WhatsApp even for tutors without a site account: the number may come
    // from the team's Google Sheet.
    const wa = await sendInviteTemplate({
      responseToken: row.response_token,
      phone: phones.get(row.tutor_id),
      tutorName: tutor?.name ?? "",
      caseCode: c.case_code,
      link: `${SITE}${path}`,
    });
    if (wa.status === "sent") {
      await db
        .from("case_tutor_invites")
        .update({ whatsapp_sent_at: new Date().toISOString(), whatsapp_channel: "cloud_api" })
        .eq("response_token", row.response_token);
    } else if (wa.status === "failed") {
      console.warn(`[instant-match] WhatsApp send failed: ${wa.error}`);
    }
    await logFunnelEvent(
      db,
      {
        case_id: c.id,
        tutor_id: row.tutor_id,
        event_type: "tutor_pinged",
        request_source: "parent_clicked_specific",
        rank_position: row.priority,
        metadata: { source: "instant_match" },
      },
      null,
    );
  }
}

/* ------------------------------------------------------------------ */
/* Tutor                                                               */
/* ------------------------------------------------------------------ */

export type TutorInviteView = {
  caseCode: string;
  subjects: string[];
  level: string | null;
  district: string | null;
  mode: string | null;
  status: InviteStatus;
  respondsBy: string;
  /** The case was matched or handed off; this invite can no longer win. */
  closed: boolean;
};

async function loadOwnInvite(db: Db, token: string, userId: string) {
  const rows = await selectRows<InviteDbRow>(db, "case_tutor_invites", INVITE_COLS, [
    { col: "response_token", op: "eq", value: token },
  ]);
  const invite = rows[0];
  if (!invite) throw new Error("INVITE_NOT_FOUND");
  const tutors = await selectRows<{ user_id: string | null }>(db, "tutors", "user_id", [
    { col: "id", op: "eq", value: invite.tutor_id },
  ]);
  if (tutors[0]?.user_id !== userId)
    throw Object.assign(new Error("FORBIDDEN"), { statusCode: 403 });
  return invite;
}

export const getInstantInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ token: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }): Promise<TutorInviteView> => {
    const db = await adminDb();
    const invite = await loadOwnInvite(db, data.token, context.userId);
    const c = await loadCase(db, invite.case_id);
    return {
      caseCode: c.case_code,
      subjects: c.subjects ?? [],
      level: c.student_level,
      district: c.district,
      mode: c.mode,
      status: effectiveStatus(toResolverRow(invite), new Date()),
      respondsBy: invite.responds_by,
      closed: c.instant_match_state !== "awaiting_tutors",
    };
  });

export const respondToInstantInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ token: z.string().uuid(), interested: z.boolean() }).parse(input),
  )
  .handler(async ({ context, data }): Promise<{ status: InviteStatus; matched: boolean }> => {
    const db = await adminDb();
    const invite = await loadOwnInvite(db, data.token, context.userId);
    return applyInviteReply(db, invite, data.interested, context.userId);
  });

export async function findInviteByToken(db: Db, token: string): Promise<InviteDbRow | null> {
  const rows = await selectRows<InviteDbRow>(db, "case_tutor_invites", INVITE_COLS, [
    { col: "response_token", op: "eq", value: token },
  ]);
  return rows[0] ?? null;
}

/** Pending invites, newest first, for the tutors behind one WhatsApp number. */
export async function pendingInvitesForPhone(db: Db, phone: string): Promise<InviteDbRow[]> {
  const { normaliseWhatsAppNumber } = await import("@/features/cases/whatsapp-cloud.server");
  const target = normaliseWhatsAppNumber(phone);
  if (!target) return [];
  const pending = await selectRows<InviteDbRow>(db, "case_tutor_invites", INVITE_COLS, [
    { col: "status", op: "eq", value: "pending" },
  ]);
  if (pending.length === 0) return [];
  const phones = await tutorPhoneMap(db, [...new Set(pending.map((p) => p.tutor_id))]);
  const now = new Date();
  return pending
    .filter((p) => phones.get(p.tutor_id) === target)
    .filter((p) => effectiveStatus(toResolverRow(p), now) === "pending")
    .sort((a, b) => Date.parse(b.invited_at) - Date.parse(a.invited_at));
}

/** Record a yes / no (site button or WhatsApp) and re-run the resolver. */
export async function applyInviteReply(
  db: Db,
  invite: InviteDbRow,
  interested: boolean,
  actorId: string | null,
): Promise<{ status: InviteStatus; matched: boolean }> {
  const now = new Date();
  if (effectiveStatus(toResolverRow(invite), now) !== "pending") throw new Error("INVITE_CLOSED");
  const c = await loadCase(db, invite.case_id);
  if (c.instant_match_state !== "awaiting_tutors") throw new Error("INVITE_CLOSED");

  const status: InviteStatus = interested ? "interested" : "declined";
  const { error, count } = await db
    .from("case_tutor_invites")
    .update({ status, responded_at: now.toISOString() }, { count: "exact" })
    .eq("id", invite.id)
    .eq("status", "pending");
  if (error) throw new Error(error.message);
  if (count === 0) throw new Error("INVITE_CLOSED");

  const { logFunnelEvent } = await import("@/features/cases/funnel-events");
  await logFunnelEvent(
    db,
    {
      case_id: c.id,
      tutor_id: invite.tutor_id,
      event_type: interested ? "tutor_replied_yes" : "tutor_replied_no",
      request_source: "parent_clicked_specific",
      rank_position: invite.priority,
      metadata: { source: "instant_match" },
    },
    actorId,
  );

  const outcome = await resolveCase(db, c.id, now);
  return { status, matched: outcome === "matched" && interested };
}

/* ------------------------------------------------------------------ */
/* Resolver (reply, sweep)                                             */
/* ------------------------------------------------------------------ */

type ResolveOutcome = "matched" | "handed_to_staff" | "waiting" | "skipped";

/**
 * Apply the parent's ranking to the replies so far. The state flip is a
 * compare-and-set on instant_match_state, so two tutors replying at the same
 * moment cannot both win.
 */
export async function resolveCase(db: Db, caseId: string, now: Date): Promise<ResolveOutcome> {
  const c = await loadCase(db, caseId);
  if (c.instant_match_state !== "awaiting_tutors") return "skipped";
  const invites = await loadInvites(db, caseId);

  const late = invites.filter(
    (i) => i.status === "pending" && effectiveStatus(toResolverRow(i), now) === "expired",
  );
  if (late.length > 0) {
    await db
      .from("case_tutor_invites")
      .update({ status: "expired" })
      .in(
        "id",
        late.map((i) => i.id),
      )
      .eq("status", "pending");
  }

  const resolution = resolveInvites(invites.map(toResolverRow), now);
  if (resolution.action === "wait") return "waiting";

  const nextState = resolution.action === "match" ? "matched" : "handed_to_staff";
  const { error, count } = await db
    .from("tutoring_cases")
    .update(
      {
        instant_match_state: nextState,
        instant_matched_at: nextState === "matched" ? now.toISOString() : null,
      },
      { count: "exact" },
    )
    .eq("id", caseId)
    .eq("instant_match_state", "awaiting_tutors");
  if (error) throw new Error(error.message);
  if (count === 0) return "skipped";

  // Nobody still waiting can win now.
  await db
    .from("case_tutor_invites")
    .update({ status: "cancelled" })
    .eq("case_id", caseId)
    .eq("status", "pending");

  if (resolution.action === "match") {
    try {
      const { performCaseMatch } = await import("@/features/cases/match-dispatch.functions");
      const result = await performCaseMatch(db, {
        caseId,
        tutorId: resolution.tutorId,
        actorId: null,
        rankPosition: resolution.priority,
        requestSource: "parent_clicked_specific",
      });
      if (result.outcome === "needs_ack") throw new Error(`#508 window: ${result.warning}`);
    } catch (err) {
      // A gate refused the match (compliance hold, eligibility, #508
      // window...). Staff decide instead; the parent hears it is in hand.
      const reason = err instanceof Error ? err.message : String(err);
      await db
        .from("tutoring_cases")
        .update({ instant_match_state: "handed_to_staff", instant_matched_at: null })
        .eq("id", caseId);
      await insertAudit(
        db,
        caseId,
        null,
        c.status,
        `[instant match] auto-match blocked: ${reason}`,
      );
      await notifyParent(db, c, "case.instant_handoff", null);
      return "handed_to_staff";
    }
    await insertAudit(
      db,
      caseId,
      null,
      "matched",
      `[instant match] matched to priority ${resolution.priority}; staff may undo for 24h`,
    );
    const names = await tutorNames(db, [resolution.tutorId]);
    await notifyParent(db, c, "case.instant_matched", names.get(resolution.tutorId)?.name ?? null);
    return "matched";
  }

  await insertAudit(
    db,
    caseId,
    null,
    c.status,
    "[instant match] no picked tutor accepted; handed to staff",
  );
  await notifyParent(db, c, "case.instant_handoff", null);
  return "handed_to_staff";
}

async function notifyParent(
  db: Db,
  c: CaseRow,
  eventType: "case.instant_matched" | "case.instant_handoff",
  tutorName: string | null,
): Promise<void> {
  if (c.source === "whatsapp_ai") {
    await notifyWhatsAppParent(db, c, eventType, tutorName);
    return;
  }
  if (!c.parent_id) return;
  try {
    const { emitDirectAction } = await import("@/features/cases/action-required.functions");
    await emitDirectAction(db, eventType, c.parent_id, {
      case_id: c.id,
      case_code: c.case_code,
      tutor_name: tutorName ?? "",
      context: "learning",
    });
  } catch (err) {
    console.warn("[instant-match] parent notification failed:", err);
  }
}

/**
 * WhatsApp-intake parents have no account: the update goes back on
 * WhatsApp when the parent switch is on, and always to the sheet and ops
 * so staff can confirm by hand when it is off.
 */
async function notifyWhatsAppParent(
  db: Db,
  c: CaseRow,
  eventType: "case.instant_matched" | "case.instant_handoff",
  tutorName: string | null,
): Promise<void> {
  try {
    const { PARENT_WHATSAPP_SETTING, parentReplies } =
      await import("@/features/cases/whatsapp-intake");
    const matched = eventType === "case.instant_matched";
    let sent = false;
    if ((await readSetting(db, PARENT_WHATSAPP_SETTING)) === true) {
      const { sendParentUpdate } = await import("@/features/cases/whatsapp-cloud.server");
      const body = matched
        ? parentReplies.matched(c.case_code, tutorName ?? "")
        : parentReplies.handedToStaff(c.case_code);
      sent = (await sendParentUpdate(c.contact_phone, body)).status === "sent";
    }
    // Staff-forwarded enquiry: tell the staff member who sent it.
    const intakes = await selectRows<{ forwarded_by: string | null }>(
      db,
      "whatsapp_intakes",
      "forwarded_by",
      [{ col: "case_id", op: "eq", value: c.id }],
    );
    const forwardedBy = intakes.find((i) => i.forwarded_by)?.forwarded_by ?? null;
    if (forwardedBy) {
      const { staffReplies } = await import("@/features/cases/whatsapp-intake");
      const { sendWhatsAppText } = await import("@/features/cases/whatsapp-cloud.server");
      await sendWhatsAppText(
        forwardedBy,
        matched
          ? staffReplies.matched(c.case_code, tutorName ?? "")
          : staffReplies.handedToStaff(c.case_code),
      );
    }
    const { appendIntakeLog } = await import("@/features/cases/google-sheet-log.server");
    await appendIntakeLog({
      event: matched ? "matched" : "handed_to_staff",
      caseCode: c.case_code,
      phone: c.contact_phone,
      detail: `${matched ? `tutor ${tutorName ?? ""}` : "no picked tutor accepted"}; parent ${sent ? "told on WhatsApp" : "to be told by staff"}`,
    });
    const { notifyOps } = await import("@/lib/ops-webhook.server");
    await notifyOps(matched ? "instant_match.matched" : "instant_match.handed_to_staff", {
      case_code: c.case_code,
      tutor: tutorName,
      parent_told_on_whatsapp: sent,
    });
  } catch (err) {
    console.warn("[instant-match] WhatsApp parent update failed:", err);
  }
}

/** Hourly: finish every case whose reply window has run out. */
export async function runInstantMatchSweep(
  db: Db,
  now: Date,
): Promise<{ checked: number; matched: number; handedOff: number }> {
  const cases = await selectRows<{ id: string }>(db, "tutoring_cases", "id", [
    { col: "instant_match_state", op: "eq", value: "awaiting_tutors" },
  ]);
  let matched = 0;
  let handedOff = 0;
  for (const c of cases) {
    try {
      const outcome = await resolveCase(db, c.id, now);
      if (outcome === "matched") matched += 1;
      if (outcome === "handed_to_staff") handedOff += 1;
    } catch (err) {
      console.error(`[instant-match] sweep failed for ${c.id}:`, err);
    }
  }
  return { checked: cases.length, matched, handedOff };
}

/* ------------------------------------------------------------------ */
/* Staff desk                                                          */
/* ------------------------------------------------------------------ */

export type DeskCandidate = {
  id: string;
  tutorCode: string;
  displayName: string;
  fitScore: number;
  hourlyRate: number | null;
  watchOuts: WatchOut[];
  /** 1-3 = shown to the parent; 4-5 = standby. */
  rank: number;
};

export type DeskInvite = {
  id: string;
  priority: number;
  tutorCode: string;
  displayName: string;
  status: InviteStatus;
  respondsBy: string;
  respondedAt: string | null;
  whatsappSentAt: string | null;
  whatsappChannel: string | null;
  /** wa.me link with the prefilled bilingual invite; null without a phone. */
  whatsappHref: string | null;
};

export type InstantMatchDesk = {
  enabled: boolean;
  state: string | null;
  matchedAt: string | null;
  canUndo: boolean;
  budgetMaxHkd: number | null;
  candidates: DeskCandidate[];
  excluded: { tutorCode: string; reason: ExcludeReason | "ineligible" }[];
  invites: DeskInvite[];
  /** WhatsApp AI intake: the parent's own words and what the AI read. */
  intake: { rawText: string } | null;
  /** wa.me link to the WhatsApp-intake parent, for staff confirmation. */
  parentWhatsAppHref: string | null;
};

export const getInstantMatchDesk = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ caseId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }): Promise<InstantMatchDesk> => {
    const db = await adminDb();
    await requireDeskStaff(db, context.userId);
    const c = await loadCase(db, data.caseId);
    const now = new Date();

    let candidates: DeskCandidate[] = [];
    let excluded: InstantMatchDesk["excluded"] = [];
    try {
      const scored = await scoreCase(db, context.supabase as unknown as UserClient, c, now);
      candidates = scored.ranked.slice(0, PICKABLE).map((r, index) => ({
        id: r.id,
        tutorCode: r.tutor_code,
        displayName: r.display_name,
        fitScore: r.fitScore,
        hourlyRate: r.hourly_rate,
        watchOuts: r.watchOuts,
        rank: index + 1,
      }));
      excluded = scored.excluded.map((e) => ({ tutorCode: e.code, reason: e.reason }));
    } catch (err) {
      console.warn("[instant-match] desk scoring failed:", err);
    }

    const invites = await loadInvites(db, c.id);
    const names = await tutorNames(
      db,
      invites.map((i) => i.tutor_id),
    );
    const phones = await tutorPhoneMap(
      db,
      invites.map((i) => i.tutor_id),
    );
    const { normaliseWhatsAppNumber } = await import("@/features/cases/whatsapp-cloud.server");

    let intake: InstantMatchDesk["intake"] = null;
    if (c.source === "whatsapp_ai") {
      const rows = await selectRows<{ raw_text: string }>(db, "whatsapp_intakes", "raw_text", [
        { col: "case_id", op: "eq", value: c.id },
      ]);
      if (rows[0]) intake = { rawText: rows[0].raw_text };
    }
    const parentPhone =
      c.source === "whatsapp_ai" ? normaliseWhatsAppNumber(c.contact_phone) : null;

    return {
      intake,
      parentWhatsAppHref: parentPhone ? `https://wa.me/${parentPhone}` : null,
      enabled: await instantMatchEnabled(db),
      state: c.instant_match_state,
      matchedAt: c.instant_matched_at,
      canUndo:
        c.instant_match_state === "matched" && canUndoInstantMatch(c.instant_matched_at, now),
      budgetMaxHkd: c.budget_max_hkd,
      candidates,
      excluded,
      invites: invites.map((i) => {
        const tutor = names.get(i.tutor_id);
        const phone = phones.get(i.tutor_id) ?? null;
        const text = inviteWhatsAppText({
          tutorName: tutor?.name ?? "",
          caseCode: c.case_code,
          subject: (c.subjects ?? [])[0] ?? "",
          level: c.student_level ?? "",
          district: c.district ?? "",
          link: `${SITE}/instant-invite/${i.response_token}`,
        });
        return {
          id: i.id,
          priority: i.priority,
          tutorCode: tutor?.code ?? "",
          displayName: tutor?.name ?? "",
          status: effectiveStatus(toResolverRow(i), now),
          respondsBy: i.responds_by,
          respondedAt: i.responded_at,
          whatsappSentAt: i.whatsapp_sent_at,
          whatsappChannel: i.whatsapp_channel,
          whatsappHref: phone ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : null,
        };
      }),
    };
  });

export const markInviteWhatsAppSent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ inviteId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const db = await adminDb();
    await requireDeskStaff(db, context.userId);
    const { error } = await db
      .from("case_tutor_invites")
      .update({ whatsapp_sent_at: new Date().toISOString(), whatsapp_channel: "staff_manual" })
      .eq("id", data.inviteId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const undoInstantMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ caseId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const db = await adminDb();
    await requireDeskStaff(db, context.userId);
    const c = await loadCase(db, data.caseId);
    if (
      c.instant_match_state !== "matched" ||
      !canUndoInstantMatch(c.instant_matched_at, new Date())
    ) {
      throw new Error("UNDO_WINDOW_CLOSED");
    }
    const names = await tutorNames(db, c.matched_tutor_id ? [c.matched_tutor_id] : []);
    const previous = c.matched_tutor_id ? names.get(c.matched_tutor_id) : null;
    const { error } = await db
      .from("tutoring_cases")
      .update({
        status: "new",
        matched_tutor_id: null,
        matched_at: null,
        instant_match_state: "undone",
      })
      .eq("id", c.id);
    if (error) throw new Error(error.message);
    await insertAudit(
      db,
      c.id,
      context.userId,
      "new",
      `[instant match] staff undid the automatic match${previous ? ` (${previous.name} · ${previous.code})` : ""}`,
    );
    return { ok: true };
  });
