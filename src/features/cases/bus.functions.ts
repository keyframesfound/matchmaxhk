/**
 * Issues #205 + #292, notification bus drain + bell.
 *
 * This repo has no cron (Workers Builds only), so the bus is drained lazily:
 * every bell fetch (getMyBell) and any authed /notifications load runs the
 * drain first. All steps are individually guarded, a failing email or a
 * transient query error must never crash the page that triggered the drain.
 *
 * Idempotence: deliveries are unique on (event_id, channel, recipient); event
 * generation is deduped on event_type:source_id keys.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asAdminDb } from "@/features/materials/storage-helpers";
import {
  bellLinkFor,
  canClaimDelivery,
  DELIVERY_MAX_ATTEMPTS,
  planDeliveriesForEvent,
  prefsKeyForEmail,
  redactBellPayload,
  resolveDeliveryContext,
  type BusChannel,
  type BusContext,
  type BusRole,
} from "@/features/cases/bus";
import { ACTION_PLAN, firstReminderAt } from "@/features/cases/action-required";
import {
  eventKey,
  debounceCutoffIso,
  shouldCreateConciergeDigest,
  shouldCreateContactNudge,
  shouldCreateParentFeeReminder,
  shouldCreateReminder,
  reviewCoversDoneLesson,
  shouldCreateReviewPrompt,
  type ContactNudgeLesson,
  type DoneEvent,
  type OpenFee,
  type ReminderLesson,
} from "@/features/cases/bus-pure";

type Row = Record<string, unknown>;

type Db = ReturnType<typeof asAdminDb>;

const EVENT_BATCH = 50;

async function selectRows<T extends Row>(
  db: Db,
  table: string,
  cols: string,
  match: { col: string; op: "eq" | "in"; value: unknown }[],
  order?: { col: string; asc?: boolean; limit?: number },
): Promise<T[]> {
  let q = db.from<T>(table).select(cols);
  for (const m of match) {
    if (m.op === "eq") q = q.eq(m.col, m.value);
    else q = q.in(m.col, m.value as unknown[]);
  }
  if (order) q = q.order(order.col, { ascending: order.asc ?? true });
  if (order?.limit) q = q.limit(order.limit);
  const { data } = await q;
  return (data ?? []) as T[];
}

async function insertEvent(
  db: Db,
  eventType: string,
  payload: Record<string, unknown>,
  sourceId: string | null,
): Promise<void> {
  // #671 burst debounce: the same (event_type, case) firing repeatedly in a
  // short window collapses to one bell row, so a burst of edits never floods
  // the inbox. Distinct cases / later windows still notify.
  if (sourceId && BUS_DEBOUNCE_MS > 0) {
    // #671: cutoff comes from the pure helper (bus-pure.ts) so the window is
    // unit-testable; selectRows only speaks eq/in, so the window filter runs
    // inline.
    const cutoff = debounceCutoffIso(new Date(), BUS_DEBOUNCE_MS);
    const { data: recent } = await db
      .from<{ id: string }>("case_events")
      .select("id")
      .eq("event_type", eventType)
      .eq("source_id", sourceId)
      .gte("created_at", cutoff)
      .limit(1);
    if ((recent ?? []).length > 0) return;
  }
  const { error } = await db
    .from<Row>("case_events")
    .insert({ event_type: eventType, payload, source_id: sourceId })
    .select("id")
    .single();
  if (error && !/duplicate|unique/i.test(error?.message ?? "")) {
    throw new Error(`insert event ${eventType}: ${error?.message ?? "unknown"}`);
  }
}

/** #671: burst window for identical (event_type, source) notifications. */
export const BUS_DEBOUNCE_MS = 60_000;

/**
 * #461 addendum Triggers 8-9: lesson lifecycle events (cancelled/scheduled,
 * actor-split so the counterparty is messaged, never the actor). Best-effort
 * from the caller's side: a failed insert must never fail the lesson action,
 * and duplicates are deduped on the (event_type, source_id) key.
 */
export async function insertLessonLifecycleEvent(
  db: Db,
  eventType: string,
  payload: Record<string, unknown>,
  lessonId: string,
): Promise<void> {
  try {
    await insertEvent(db, eventType, payload, lessonId);
  } catch (e) {
    console.warn(
      `[bus] lesson event ${eventType} not recorded:`,
      e instanceof Error ? e.message : e,
    );
  }
}

// ---------------------------------------------------------------------------
// Event generation (lazy, replaces the cron this repo does not have)
// ---------------------------------------------------------------------------

async function generateReminderEvents(db: Db, now: Date): Promise<void> {
  const horizon = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  const lessons = await selectRows<ReminderLesson & { case_id: string }>(
    db,
    "case_lessons",
    "id, case_id, starts_at, status",
    [{ col: "status", op: "in", value: ["planned", "confirmed"] }],
  );
  const due = lessons.filter((l) => {
    const t = Date.parse(l.starts_at);
    return t >= now.getTime() && t <= horizon.getTime();
  });
  if (due.length === 0) return;

  const existing = await selectRows<{ source_id: string | null }>(db, "case_events", "source_id", [
    { col: "event_type", op: "eq", value: "lesson.reminder_due" },
  ]);
  const keys = new Set(existing.map((e) => eventKey("lesson.reminder_due", e.source_id)));

  for (const l of due) {
    if (!shouldCreateReminder(l, now, keys)) continue;
    await insertEvent(
      db,
      "lesson.reminder_due",
      { case_id: l.case_id, lesson_id: l.id, starts_at: l.starts_at },
      l.id,
    );
    keys.add(eventKey("lesson.reminder_due", l.id));
  }
}

/** #783 §2.6: one T-16h nudge per unconfirmed Lesson 1 (tutor bell). */
async function generateContactNudges(db: Db, now: Date): Promise<void> {
  const lessons = await selectRows<ContactNudgeLesson & { case_id: string }>(
    db,
    "case_lessons",
    "id, case_id, starts_at, status, sequence, confirmed_by_tutor_at",
    [
      { col: "status", op: "in", value: ["planned", "confirmed"] },
      { col: "sequence", op: "eq", value: 1 },
    ],
  );
  const candidates = lessons.filter((l) => shouldCreateContactNudge(l, now, new Set()));
  if (candidates.length === 0) return;

  const existing = await selectRows<{ source_id: string | null }>(db, "case_events", "source_id", [
    { col: "event_type", op: "eq", value: "lesson.contact_nudge" },
    { col: "source_id", op: "in", value: candidates.map((l) => l.id) },
  ]);
  const keys = new Set(existing.map((e) => eventKey("lesson.contact_nudge", e.source_id)));
  for (const l of candidates) {
    if (!shouldCreateContactNudge(l, now, keys)) continue;
    await insertEvent(
      db,
      "lesson.contact_nudge",
      { case_id: l.case_id, lesson_id: l.id, starts_at: l.starts_at },
      l.id,
    );
    keys.add(eventKey("lesson.contact_nudge", l.id));
  }
}

async function generateReviewPrompts(db: Db, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - 2 * 60 * 60 * 1000);
  const doneEvents = await selectRows<{
    id: string;
    payload: Record<string, unknown>;
    created_at: string;
  }>(
    db,
    "case_events",
    "id, payload, created_at",
    [{ col: "event_type", op: "eq", value: "lesson.done" }],
    { col: "created_at", asc: true, limit: EVENT_BATCH },
  );
  const pending = doneEvents.filter((e) => Date.parse(e.created_at) <= cutoff.getTime());
  if (pending.length === 0) return;

  // The parent's review is one row per case, so "already reviewed" is judged on
  // the case and the review's timestamp, never on case_reviews.lesson_id (which
  // is always null for exactly that reason).
  const caseIds = [...new Set(pending.map((e) => String(e.payload?.case_id)).filter(Boolean))];
  const reviews = caseIds.length
    ? await selectRows<{ case_id: string; updated_at: string | null }>(
        db,
        "case_reviews",
        "case_id, updated_at",
        [
          { col: "case_id", op: "in", value: caseIds },
          { col: "direction", op: "eq", value: "parent_to_tutor" },
        ],
      )
    : [];
  const reviewedAtByCase = new Map<string, string | null>();
  for (const r of reviews) reviewedAtByCase.set(r.case_id, r.updated_at);

  const existing = await selectRows<{ source_id: string | null }>(db, "case_events", "source_id", [
    { col: "event_type", op: "eq", value: "lesson.review_prompt" },
  ]);
  const keys = new Set(existing.map((e) => eventKey("lesson.review_prompt", e.source_id)));

  for (const e of pending) {
    const done: DoneEvent = { id: e.id, payload: e.payload ?? {}, created_at: e.created_at };
    const lessonId = String(done.payload.lesson_id);
    const covers = reviewCoversDoneLesson(
      reviewedAtByCase.get(String(done.payload.case_id)) ?? null,
      done.created_at,
    );
    if (!shouldCreateReviewPrompt(done, now, covers, keys)) continue;
    await insertEvent(
      db,
      "lesson.review_prompt",
      {
        case_id: done.payload.case_id,
        lesson_id: lessonId,
        starts_at: done.payload.starts_at ?? null,
        tutor_id: done.payload.tutor_id ?? null,
      },
      lessonId,
    );
    keys.add(eventKey("lesson.review_prompt", lessonId));
  }
}

async function generateFeeEvents(db: Db, now: Date): Promise<void> {
  const fees = await selectRows<
    OpenFee & { case_id: string; amount_hkd: number; rate_hkd: number }
  >(db, "case_fees", "id, case_id, due_at, status, amount_hkd, rate_hkd", [
    { col: "status", op: "eq", value: "invoiced" },
  ]);
  const pastDue = fees.filter((f) => f.due_at && Date.parse(f.due_at) <= now.getTime());

  if (pastDue.length > 0) {
    const feeIds = pastDue.map((f) => f.id);
    const existing = await selectRows<{
      source_id: string | null;
      payload: Record<string, unknown>;
    }>(db, "case_events", "source_id, payload", [
      { col: "event_type", op: "eq", value: "admin_fee.unpaid" },
    ]);
    const lastDayByFee = new Map<string, number>();
    for (const e of existing) {
      if (e.source_id == null) continue;
      const day = Number(e.payload?.day ?? 0);
      if (Number.isFinite(day) && day > (lastDayByFee.get(e.source_id) ?? 0)) {
        lastDayByFee.set(e.source_id, day);
      }
    }

    for (const f of pastDue) {
      const reminder = shouldCreateParentFeeReminder(f, now, lastDayByFee.get(f.id) ?? null);
      if (!reminder) continue;
      await insertEvent(
        db,
        "admin_fee.unpaid",
        { case_id: f.case_id, fee_id: f.id, amount_hkd: f.amount_hkd, day: reminder.day },
        f.id,
      );
    }

    const lastDigest = await selectRows<{ created_at: string }>(
      db,
      "case_events",
      "created_at",
      [{ col: "event_type", op: "eq", value: "admin_fee.digest" }],
      { col: "created_at", asc: false, limit: 1 },
    );
    const lastDigestAt = lastDigest[0] ? new Date(lastDigest[0].created_at) : null;
    const totalHkd = pastDue.reduce((sum, f) => sum + Number(f.amount_hkd ?? 0), 0);
    if (shouldCreateConciergeDigest(pastDue.length, lastDigestAt, now)) {
      // The digest email mirrors the admin unpaid queue (#201/#205): parent,
      // tutor, amount, and the admin-only WhatsApp link, oldest first.
      const caseIds = [...new Set(pastDue.map((f) => f.case_id))];
      const cases = await selectRows<{
        id: string;
        case_code: string;
        contact_name: string;
        whatsapp_group_url: string | null;
        matched_tutor_id: string | null;
      }>(
        db,
        "tutoring_cases",
        "id, case_code, contact_name, whatsapp_group_url, matched_tutor_id",
        [{ col: "id", op: "in", value: caseIds }],
      );
      const tutorIds = [
        ...new Set(cases.map((c) => c.matched_tutor_id).filter(Boolean)),
      ] as string[];
      const tutors = tutorIds.length
        ? await selectRows<{ id: string; display_name: string; tutor_code: string }>(
            db,
            "tutors",
            "id, display_name, tutor_code",
            [{ col: "id", op: "in", value: tutorIds }],
          )
        : [];
      const caseById = new Map(cases.map((c) => [c.id, c]));
      const tutorById = new Map(tutors.map((t) => [t.id, t]));

      const withDue = pastDue
        .filter((f) => f.due_at)
        .sort((a, b) => Date.parse(a.due_at ?? "") - Date.parse(b.due_at ?? ""));
      const lines = withDue.map((f) => {
        const c = caseById.get(f.case_id);
        const t = c?.matched_tutor_id ? tutorById.get(c.matched_tutor_id) : undefined;
        const daysOverdue = Math.max(
          0,
          Math.floor((now.getTime() - Date.parse(f.due_at ?? "")) / 86400000),
        );
        return [
          c?.case_code ?? "case",
          c?.contact_name ?? "parent",
          t ? `${t.display_name} (${t.tutor_code})` : "tutor",
          `HK$${Number(f.amount_hkd ?? 0).toFixed(2)}`,
          `${daysOverdue}d overdue`,
          c?.whatsapp_group_url ?? "",
        ].join(" | ");
      });

      await insertEvent(
        db,
        "admin_fee.digest",
        { count: pastDue.length, total_hkd: Math.round(totalHkd * 100) / 100, lines },
        null,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Event processing: plan deliveries, resolve recipients, send
// ---------------------------------------------------------------------------

type CaseCtx = {
  parent_id: string | null;
  concierge_id: string | null;
  matched_tutor_id: string | null;
};

async function resolveRecipients(
  db: Db,
  eventType: string,
  payload: Record<string, unknown>,
  roles: readonly BusRole[],
): Promise<{ role: BusRole; accountId: string }[]> {
  const needCase = roles.some((r) => r === "parent" || r === "concierge");
  const needTutorUser = roles.includes("tutor");

  let caseCtx: CaseCtx | null = null;
  const caseId = typeof payload.case_id === "string" ? payload.case_id : null;
  if (needCase && caseId) {
    const rows = await selectRows<CaseCtx>(
      db,
      "tutoring_cases",
      "parent_id, concierge_id, matched_tutor_id",
      [{ col: "id", op: "eq", value: caseId }],
    );
    caseCtx = rows[0] ?? null;
  }

  let tutorAccountId: string | null = null;
  const tutorId =
    typeof payload.tutor_id === "string" ? payload.tutor_id : (caseCtx?.matched_tutor_id ?? null);
  if (needTutorUser && tutorId) {
    const rows = await selectRows<{ user_id: string | null }>(db, "tutors", "user_id", [
      { col: "id", op: "eq", value: tutorId },
    ]);
    tutorAccountId = rows[0]?.user_id ?? null;
  }

  // note_order.delivered carries the buyer directly.
  const buyerId = typeof payload.buyer_account_id === "string" ? payload.buyer_account_id : null;

  let conciergeId: string | null = caseCtx?.concierge_id ?? null;
  if (roles.includes("concierge") && !conciergeId) {
    // Fallback: any admin/super_admin account (user_roles.user_id = profiles.id).
    const admins = await selectRows<{ user_id: string }>(
      db,
      "user_roles",
      "user_id",
      [{ col: "role", op: "in", value: ["admin", "super_admin"] }],
      { col: "created_at", asc: true, limit: 1 },
    );
    conciergeId = admins[0]?.user_id ?? null;
  }

  // #542/#561: payload-addressed events (reports, content rejections, admin
  // tasks, profile scans) name their single recipient directly.
  const directId =
    typeof payload.recipient_account_id === "string" ? payload.recipient_account_id : null;

  const byRole: Partial<Record<BusRole, string | null>> = {
    parent: buyerId ?? caseCtx?.parent_id ?? null,
    tutor: tutorAccountId,
    concierge: conciergeId,
    recipient: directId,
  };
  const out: { role: BusRole; accountId: string }[] = [];
  for (const role of roles) {
    const accountId = byRole[role];
    if (accountId) out.push({ role, accountId });
  }
  return out;
}

const EMAIL_TEMPLATE_BY_EVENT: Record<string, string> = {
  "admin_fee.unpaid": "fee-reminder",
  "note_order.delivered": "order-delivered",
  "admin_fee.digest": "concierge-unpaid-digest",
  // #461 addendum Triggers 8-9 share one template; the heading/body come
  // from the event payload the emitting server fn built.
  "lesson.cancelled_by_parent": "lesson-update",
  "lesson.cancelled_by_tutor": "lesson-update",
  "lesson.scheduled_by_parent": "lesson-update",
  "lesson.scheduled_by_tutor": "lesson-update",
  "billing.notice_by_parent": "lesson-update",
  "billing.notice_by_tutor": "lesson-update",
  // #542 triggers + #561 action items share the flexible action template;
  // the bilingual strings come from action-email.server.ts.
  "case.lead_new": "action-required",
  "case.match_alert": "action-required",
  "case.already_taken": "action-required",
  "case.instant_invite": "action-required",
  "case.instant_matched": "action-required",
  "case.instant_handoff": "action-required",
  "intro.shared_parent": "action-required",
  "intro.shared_tutor": "action-required",
  "verification.approved": "action-required",
  "verification.rejected": "action-required",
  "material.rejected": "action-required",
  "content.rejected": "action-required",
  "report.filed": "action-required",
  "action.profile_fields": "action-required",
  "action.onboarding": "action-required",
  "action.admin_task": "action-required",
};

function fmtHkd(n: unknown): string {
  const v = Number(n ?? 0);
  return `HK$${(Number.isFinite(v) ? v : 0).toFixed(2)}`;
}

/** Resolve the display data each email template expects from event payloads. */
async function buildEmailTemplateData(
  db: Db,
  eventType: string,
  payload: Record<string, unknown>,
  recipientAccountId: string,
): Promise<Record<string, unknown>> {
  if (eventType === "admin_fee.unpaid") {
    const caseId = typeof payload.case_id === "string" ? payload.case_id : null;
    const feeId = typeof payload.fee_id === "string" ? payload.fee_id : null;
    const cases = caseId
      ? await selectRows<{ case_code: string }>(db, "tutoring_cases", "case_code", [
          { col: "id", op: "eq", value: caseId },
        ])
      : [];
    const fees = feeId
      ? await selectRows<{ due_at: string | null }>(db, "case_fees", "due_at", [
          { col: "id", op: "eq", value: feeId },
        ])
      : [];
    const dueAt = fees[0]?.due_at ? new Date(fees[0].due_at) : null;
    return {
      case_code: cases[0]?.case_code ?? "",
      caseCode: cases[0]?.case_code ?? "",
      amountHkd: fmtHkd(payload.amount_hkd),
      dueDate: dueAt ? dueAt.toISOString().slice(0, 10) : "",
    };
  }

  if (eventType === "note_order.delivered") {
    const materialId = typeof payload.material_id === "string" ? payload.material_id : null;
    const materials = materialId
      ? await selectRows<{ title: string }>(db, "digital_materials", "title", [
          { col: "id", op: "eq", value: materialId },
        ])
      : [];
    const title = materials[0]?.title ?? "your note";
    const buyerId = typeof payload.buyer_account_id === "string" ? payload.buyer_account_id : null;
    if (recipientAccountId === buyerId) {
      return { title, variant: "buyer" };
    }
    return {
      title,
      variant: "tutor",
      grossHkd: fmtHkd(payload.gross_hkd),
      netHkd: fmtHkd(payload.tutor_net_hkd),
    };
  }

  if (eventType === "admin_fee.digest") {
    return {
      count: Number(payload.count ?? 0),
      totalHkd: fmtHkd(payload.total_hkd),
      lines: Array.isArray(payload.lines) ? (payload.lines as string[]) : [],
    };
  }

  return { ...payload };
}

async function deliverOne(
  db: Db,
  eventId: string,
  channel: BusChannel,
  role: BusRole,
  accountId: string,
  eventType: string,
  payload: Record<string, unknown>,
): Promise<void> {
  // #542 mode tag + #561 action metadata, computed once per delivery.
  const context: BusContext = resolveDeliveryContext(eventType, role, payload);
  const plan = ACTION_PLAN[eventType];

  // Insert-if-absent (the unique index backstops races).
  const existing = await selectRows<{
    id: string;
    status: string;
    attempts: number;
    claimed_at: string | null;
  }>(db, "event_deliveries", "id, status, attempts, claimed_at", [
    { col: "event_id", op: "eq", value: eventId },
    { col: "channel", op: "eq", value: channel },
    { col: "recipient_account_id", op: "eq", value: accountId },
  ]);
  let deliveryId: string | undefined = existing[0]?.id;
  if (!deliveryId) {
    const insert: Record<string, unknown> = {
      event_id: eventId,
      channel,
      recipient_account_id: accountId,
      status: "pending",
      target_context: context,
    };
    if (channel === "in_app" && plan) {
      const entityId =
        plan.entity_from === "case_id"
          ? payload.case_id
          : plan.entity_from === "tutor_id"
            ? payload.tutor_id
            : plan.entity_from === "material_id"
              ? payload.material_id
              : plan.entity_from === "recipient"
                ? accountId
                : null;
      insert.action_required = true;
      insert.action_type = plan.action_type;
      insert.action_urgency = plan.urgency;
      insert.action_status = "open";
      insert.action_next_reminder_at = firstReminderAt(plan.urgency, new Date()).toISOString();
      if (payload.expires_at) insert.action_expires_at = payload.expires_at;
      insert.action_meta = {
        entity_id: typeof entityId === "string" ? entityId : accountId,
        user_dismissable: plan.user_dismissable,
        user_completable: plan.user_completable,
      };
    }
    const { data, error } = await db
      .from<Row>("event_deliveries")
      .insert(insert)
      .select("id")
      .single();
    if (error) return; // unique race or FK issue, another drain owns it
    const inserted = data as { id: string } | null;
    deliveryId = inserted?.id;
    if (!deliveryId) return;
  } else if (existing[0].status === "sent") {
    return; // idempotent: already delivered
  }

  if (channel === "email") {
    const template = EMAIL_TEMPLATE_BY_EVENT[eventType];
    if (!template) return;
    // Claim BEFORE the send (customer report 2026-11-27 — repeated "order
    // delivered" emails). Previously the status write happened after the
    // send, so a worker dying mid-drain left the row pending and every later
    // drain re-sent the email. Now the drain must win a DB claim first; a
    // fresh in-flight claim is skipped and a stale one (dead worker, older
    // than CLAIM_WINDOW_MS) may be retaken. attempts is incremented at claim
    // time so retries stay capped even when the post-send write is lost.
    if (
      !canClaimDelivery(
        existing[0]?.status ?? "pending",
        existing[0]?.claimed_at ?? null,
        Date.now(),
      )
    ) {
      return;
    }
    const attempts = (existing[0]?.attempts ?? 0) + 1;
    const { error: claimError } = await db
      .from<Row>("event_deliveries")
      .update({
        status: "sending",
        attempts,
        claimed_at: new Date().toISOString(),
      })
      .eq("id", deliveryId);
    if (claimError) return;
    // Confirm the claim persisted before spending a send on it: if the write
    // was lost, no email goes out and the next drain retries cleanly.
    const claimed = await selectRows<{ status: string; attempts: number }>(
      db,
      "event_deliveries",
      "status, attempts",
      [{ col: "id", op: "eq", value: deliveryId }],
    );
    if (claimed[0]?.status !== "sending" || claimed[0]?.attempts !== attempts) return;
    const profiles = await selectRows<{
      email: string | null;
      locale: string | null;
      notification_preferences: unknown;
    }>(db, "profiles", "email, locale, notification_preferences", [
      { col: "id", op: "eq", value: accountId },
    ]);
    const email = profiles[0]?.email;
    if (!email) return;

    // #542 opt-out rule: in-app is always created; email (and WA) skip when
    // the mapped preference key is off. `moderation` is always-on by default.
    const prefs = (profiles[0]?.notification_preferences ?? {}) as Record<string, unknown>;
    if (prefs[prefsKeyForEmail(eventType, payload, accountId)] === false) return;

    let templateData: Record<string, unknown>;
    if (template === "action-required") {
      const { actionEmailCopy } = await import("@/features/cases/action-email.server");
      templateData = actionEmailCopy(eventType, payload, profiles[0]?.locale ?? "en");
    } else {
      try {
        templateData = await buildEmailTemplateData(db, eventType, payload, accountId);
      } catch {
        templateData = { ...payload };
      }
    }

    let ok = false;
    let errMsg: string | null = null;
    try {
      const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
      const res = await sendTemplateEmail(template, email, {
        templateData,
        idempotencyKey: `bus:${deliveryId}`,
      });
      ok = res.sent === true || (res as { sent?: boolean }).sent !== false;
    } catch (err) {
      errMsg = err instanceof Error ? err.message : String(err);
      ok = false;
    }
    const status = ok ? "sent" : attempts >= DELIVERY_MAX_ATTEMPTS ? "failed" : "pending";
    await db
      .from<Row>("event_deliveries")
      .update({
        status,
        attempts,
        sent_at: ok ? new Date().toISOString() : null,
        error: ok ? null : (errMsg ?? "send failed"),
      })
      .eq("id", deliveryId);
    return;
  }

  // in_app: delivered the moment the row exists and is marked sent.
  await db
    .from<Row>("event_deliveries")
    .update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("id", deliveryId);
}

async function processPendingEvents(db: Db, now: Date): Promise<void> {
  const events = await selectRows<{
    id: string;
    event_type: string;
    payload: Record<string, unknown>;
    process_attempts: number | null;
    created_at: string;
  }>(
    db,
    "case_events",
    "id, event_type, payload, process_attempts, created_at",
    [{ col: "status", op: "eq", value: "pending" }],
    // Bounded work per drain: every event fans out to up to 4 deliveries x
    // several subrequests, and a burst can exhaust the worker's subrequest
    // budget — the exact mid-drain death that caused the resend loop.
    { col: "created_at", asc: true, limit: 5 },
  );

  for (const ev of events) {
    // Don't race the emitter: give brand-new events a moment to settle.
    if (Date.now() - Date.parse(ev.created_at) < 10_000) continue;
    const attempts = (ev.process_attempts ?? 0) + 1;
    if (attempts > DELIVERY_MAX_ATTEMPTS) {
      await db
        .from<Row>("case_events")
        .update({
          status: "failed",
          last_error: "retry cap reached",
          processed_at: now.toISOString(),
        })
        .eq("id", ev.id);
      continue;
    }
    // Count the attempt BEFORE doing the work, so a mid-process death cannot
    // leave the event retrying forever.
    await db.from<Row>("case_events").update({ process_attempts: attempts }).eq("id", ev.id);
    try {
      const plan = planDeliveriesForEvent(ev.event_type);
      if (plan.kind === "skip") {
        await db
          .from<Row>("case_events")
          .update({ status: "processed", processed_at: now.toISOString() })
          .eq("id", ev.id);
        continue;
      }
      if (plan.kind === "unknown") {
        await db
          .from<Row>("case_events")
          .update({
            status: "failed",
            last_error: "unknown event type",
            processed_at: now.toISOString(),
          })
          .eq("id", ev.id);
        continue;
      }

      const recipients = await resolveRecipients(db, ev.event_type, ev.payload ?? {}, [
        ...new Set(plan.deliveries.map((d) => d.role)),
      ]);
      const byRole = new Map(recipients.map((r) => [r.role, r.accountId]));

      let anySent = false;
      let allFailed = plan.deliveries.length > 0;
      for (const d of plan.deliveries) {
        const accountId = byRole.get(d.role);
        if (!accountId) {
          allFailed = false; // no recipient for that role: nothing to deliver
          continue;
        }
        try {
          await deliverOne(
            db,
            ev.id,
            d.channel,
            d.role,
            accountId,
            ev.event_type,
            ev.payload ?? {},
          );
          anySent = true;
        } catch {
          // delivery failure recorded on the row; fall through to the event update
        }
      }

      await db
        .from<Row>("case_events")
        .update({
          status: allFailed && !anySent ? "failed" : "processed",
          last_error: allFailed && !anySent ? "all deliveries failed" : null,
          process_attempts: attempts,
          processed_at: now.toISOString(),
        })
        .eq("id", ev.id);
    } catch (err) {
      // Leave the event pending for the next drain; record the reason.
      await db
        .from<Row>("case_events")
        .update({ last_error: err instanceof Error ? err.message : String(err) })
        .eq("id", ev.id)
        .catch(() => undefined);
    }
  }
}

export async function drainInternal(db: Db, now: Date = new Date()): Promise<void> {
  try {
    await generateReminderEvents(db, now);
  } catch (err) {
    console.error("[bus] reminder generation failed", err);
  }
  try {
    await generateContactNudges(db, now);
  } catch (err) {
    console.error("[bus] contact nudge generation failed", err);
  }
  try {
    await generateReviewPrompts(db, now);
  } catch (err) {
    console.error("[bus] review prompt generation failed", err);
  }
  try {
    await generateFeeEvents(db, now);
  } catch (err) {
    console.error("[bus] fee event generation failed", err);
  }
  // #657: start or advance ranked match waves (idempotent).
  try {
    const { tickCaseMatchWaves } = await import("@/features/cases/case-match-waves.functions");
    await tickCaseMatchWaves(db, now);
  } catch (err) {
    console.error("[bus] match wave tick failed", err);
  }
  // #561 AR-4/AR-10: open/resolve profile-gap actions (idempotent).
  try {
    const { scanProfileGaps } = await import("@/features/cases/action-required.functions");
    await scanProfileGaps(db, now);
  } catch (err) {
    console.error("[bus] profile gap scan failed", err);
  }
  // #725: saved-search new-match alerts (throttled per search, deduped).
  try {
    const { tickSavedSearchAlerts } = await import("@/features/search/saved-searches.functions");
    await tickSavedSearchAlerts(db, now);
  } catch (err) {
    console.error("[bus] saved search alerts failed", err);
  }
  try {
    await processPendingEvents(db, now);
  } catch (err) {
    console.error("[bus] event processing failed", err);
  }
}

// ---------------------------------------------------------------------------
// Public server fns
// ---------------------------------------------------------------------------

/** JSON-safe event payload (server-fn boundaries reject unknown index signatures). */
export type EventPayload = { [key: string]: string | number | boolean | null | string[] };

export type BellItem = {
  id: string;
  event_type: string;
  payload: EventPayload;
  created_at: string;
  read: boolean;
  link: string | null;
  /** Which side of the event the recipient is on, drives the label (#292). */
  role_hint: "tutor" | "parent" | "concierge" | "unknown";
  /** #542 mode tag; the bell filters by the active mode, `system` always shows. */
  target_context: BusContext;
  /** #561 Action Required surface. */
  action_required: boolean;
  action_status: "open" | "resolved" | "dismissed" | null;
  action_urgency: "high" | "medium" | "low" | null;
  cta_key: string | null;
  user_dismissable: boolean;
  user_completable: boolean;
};

export const getMyBell = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({ context }): Promise<{ unread: number; openActions: number; items: BellItem[] }> => {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = asAdminDb(supabaseAdmin);
      await drainInternal(db);

      // #542: the active mode decides which mode-tagged rows are visible.
      // parent → Learning, tutor → Teaching; system/moderation always shows.
      const profileRows = await selectRows<{ active_role: string | null }>(
        db,
        "profiles",
        "active_role",
        [{ col: "id", op: "eq", value: context.userId }],
      );
      const activeRole = profileRows[0]?.active_role ?? null;
      const modeContext: BusContext | null =
        activeRole === "tutor" ? "teaching" : activeRole === "parent" ? "learning" : null;

      const baseCols =
        "id, read_at, created_at, target_context, action_required, action_status, action_urgency, action_meta, case_events(event_type, payload)";
      const inboxMatch: { col: string; op: "eq" | "in"; value: unknown }[] = [
        { col: "recipient_account_id", op: "eq", value: context.userId },
        { col: "channel", op: "eq", value: "in_app" },
        { col: "status", op: "eq", value: "sent" },
      ];

      // Recent rows feed the list; open actions always ride along even when
      // buried under newer informational items (they are pinned, never lost).
      const rows = await selectRows<{
        id: string;
        read_at: string | null;
        created_at: string;
        target_context: string | null;
        action_required: boolean;
        action_status: string | null;
        action_urgency: string | null;
        action_meta: Record<string, unknown> | null;
        case_events: { event_type: string; payload: Record<string, unknown> } | null;
      }>(db, "event_deliveries", baseCols, inboxMatch, {
        col: "created_at",
        asc: false,
        limit: 15,
      });

      const openRows = await selectRows<{
        id: string;
        read_at: string | null;
        created_at: string;
        target_context: string | null;
        action_required: boolean;
        action_status: string | null;
        action_urgency: string | null;
        action_meta: Record<string, unknown> | null;
        case_events: { event_type: string; payload: Record<string, unknown> } | null;
      }>(
        db,
        "event_deliveries",
        baseCols,
        [...inboxMatch, { col: "action_status", op: "eq", value: "open" }],
        { col: "created_at", asc: false, limit: 50 },
      );
      const seen = new Set<string>();
      const merged = [...openRows, ...rows].filter((r) =>
        seen.has(r.id) ? false : (seen.add(r.id), true),
      );

      // lesson.reminder_due reaches both sides of a case; the delivery row carries
      // no role, so derive it from the case owner (one batched query, only when a
      // reminder is actually in the inbox).
      const reminderCaseIds = [
        ...new Set(
          merged
            .filter((r) => r.case_events?.event_type === "lesson.reminder_due")
            .map((r) => r.case_events?.payload?.case_id)
            .filter((v): v is string => typeof v === "string"),
        ),
      ];
      const reminderOwnerByCase = new Map<string, string>();
      if (reminderCaseIds.length > 0) {
        const reminderCases = await selectRows<{ id: string; parent_id: string | null }>(
          db,
          "tutoring_cases",
          "id, parent_id",
          [{ col: "id", op: "in", value: reminderCaseIds }],
        );
        for (const c of reminderCases) {
          if (c.parent_id) reminderOwnerByCase.set(c.id, c.parent_id);
        }
      }

      const items: BellItem[] = merged
        .map((r) => {
          const eventType = r.case_events?.event_type ?? "unknown";
          const payload = r.case_events?.payload ?? {};
          const itemContext: BusContext =
            r.target_context === "learning" || r.target_context === "teaching"
              ? r.target_context
              : resolveDeliveryContext(eventType, "recipient", payload);
          let roleHint: BellItem["role_hint"] = "unknown";
          if (itemContext === "teaching") roleHint = "tutor";
          else if (itemContext === "learning") roleHint = "parent";
          if (eventType === "note_order.delivered") {
            roleHint = payload.buyer_account_id === context.userId ? "parent" : "tutor";
          } else if (eventType.startsWith("admin_fee")) {
            roleHint = eventType === "admin_fee.digest" ? "concierge" : "tutor";
          } else if (eventType === "review.published" || eventType === "lesson.review_prompt") {
            roleHint = eventType === "review.published" ? "tutor" : "parent";
          } else if (eventType === "experience.session_logged") {
            // The log is parent-facing by design (#387): only the parent gets the
            // delivery, so the hint is statically theirs.
            roleHint = "parent";
          } else if (eventType === "case.end_requested_by_parent") {
            // #503 soft prompt: the event type names the ACTOR, the delivery goes
            // to the other party only, so the hint is statically the recipient's.
            roleHint = "tutor";
          } else if (eventType === "case.end_requested_by_tutor") {
            roleHint = "parent";
          } else if (eventType === "lesson.contact_nudge") {
            roleHint = "tutor";
          } else if (eventType === "lesson.reminder_due") {
            const caseId = typeof payload.case_id === "string" ? payload.case_id : null;
            roleHint =
              caseId && reminderOwnerByCase.get(caseId) === context.userId ? "parent" : "tutor";
          }
          const actionRequired = r.action_required === true;
          const meta = (r.action_meta ?? {}) as Record<string, unknown>;
          const actionStatus: BellItem["action_status"] =
            r.action_status === "open"
              ? "open"
              : r.action_status === "resolved"
                ? "resolved"
                : r.action_status === "dismissed"
                  ? "dismissed"
                  : null;
          const actionUrgency: BellItem["action_urgency"] =
            r.action_urgency === "high"
              ? "high"
              : r.action_urgency === "medium"
                ? "medium"
                : r.action_urgency === "low"
                  ? "low"
                  : null;
          return {
            id: r.id,
            event_type: eventType,
            payload: redactBellPayload(eventType, payload ?? {}, roleHint) as EventPayload,
            created_at: r.created_at,
            read: r.read_at !== null,
            link: bellLinkFor(eventType, payload ?? {}, roleHint),
            role_hint: roleHint,
            target_context: itemContext,
            action_required: actionRequired,
            action_status: actionStatus,
            action_urgency: actionUrgency,
            cta_key: actionRequired ? (ACTION_PLAN[eventType]?.cta_key ?? null) : null,
            user_dismissable: meta.user_dismissable === true,
            user_completable: meta.user_completable === true,
          };
        })
        // #542: the bell filters by the active mode; system items always show.
        .filter(
          (i) => !modeContext || i.target_context === "system" || i.target_context === modeContext,
        )
        // #561: open actions pin to the top, newest first within each group.
        .sort((a, b) => {
          const aOpen = a.action_required && a.action_status === "open" ? 1 : 0;
          const bOpen = b.action_required && b.action_status === "open" ? 1 : 0;
          if (aOpen !== bOpen) return bOpen - aOpen;
          return Date.parse(b.created_at) - Date.parse(a.created_at);
        });
      const unread = items.filter((i) => !i.read).length;
      const openActions = items.filter((i) => i.action_status === "open").length;
      // Unread count may exceed the 15 shown; count precisely (mode-filtered).
      if (rows.length === 15) {
        const all = await selectRows<{
          id: string;
          read_at: string | null;
          target_context: string | null;
        }>(db, "event_deliveries", "id, read_at, target_context", [
          { col: "recipient_account_id", op: "eq", value: context.userId },
          { col: "channel", op: "eq", value: "in_app" },
          { col: "status", op: "eq", value: "sent" },
        ]);
        const visible = all.filter((r) => {
          if (!modeContext) return true;
          return r.target_context === "system" || r.target_context === modeContext;
        });
        return {
          unread: visible.filter((r) => r.read_at === null).length,
          openActions,
          items,
        };
      }
      return { unread, openActions, items };
    },
  );

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => {
    const parsed = z
      .object({ ids: z.array(z.string()).optional() })
      .optional()
      .parse(input);
    return parsed ?? {};
  })
  .handler(async ({ context, data }): Promise<{ ok: boolean; cleared: number }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = asAdminDb(supabaseAdmin);
    const patch = { read_at: new Date().toISOString() };
    const requestedIds = data?.ids;

    let ids: string[];
    if (requestedIds && requestedIds.length > 0) {
      ids = requestedIds;
    } else {
      // "all": clear every unread in-app row (red dot clears when list opened, #292).
      const unread = await selectRows<{ id: string }>(db, "event_deliveries", "id", [
        { col: "recipient_account_id", op: "eq", value: context.userId },
        { col: "channel", op: "eq", value: "in_app" },
        { col: "status", op: "eq", value: "sent" },
      ]);
      ids = unread.map((r) => r.id);
    }

    let cleared = 0;
    for (const id of ids) {
      // Only rows owned by the caller can match; scope by recipient as well.
      const owned = await selectRows<{ id: string }>(db, "event_deliveries", "id", [
        { col: "id", op: "eq", value: id },
        { col: "recipient_account_id", op: "eq", value: context.userId },
      ]);
      if (owned.length === 0) continue;
      const { error } = await db.from<Row>("event_deliveries").update(patch).eq("id", id);
      if (error) throw new Error(error.message);
      cleared += 1;
    }
    return { ok: true, cleared };
  });
