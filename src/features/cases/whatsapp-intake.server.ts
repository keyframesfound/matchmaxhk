/**
 * WhatsApp AI intake (Denise, 4 Dec 2026), server half. Called by the Meta
 * webhook for every inbound message on the official Business number.
 *
 *   tutor taps Yes / Not this time (or types yes / no)
 *     → applyInviteReply → resolver (match the highest-ranked yes)
 *   anyone else writes
 *     → Workers AI reads the request → missing fields asked back, or a case
 *       opened (source whatsapp_ai) → trust checks → top 3 tutors by fit
 *       score invited → parent told (when the parent switch is on)
 *
 * The AI runs on Cloudflare Workers AI only (no third-party AI provider).
 * Off until app_settings.whatsapp_ai_intake_enabled is true: with the
 * switch off nothing is stored and nothing is sent.
 */

import { readSetting, selectRows, type Db } from "@/features/cases/desk-db";
import { REPLY_WINDOW_HOURS } from "@/features/cases/instant-match";
import {
  FOLLOW_UP_WINDOW_HOURS,
  INTAKE_SETTING,
  MAX_CASES_PER_PHONE_PER_WEEK,
  MAX_INTAKE_TEXT,
  PARENT_WHATSAPP_SETTING,
  buildIntakePrompt,
  caseTitle,
  missingFields,
  parseInviteButton,
  parseYesNoText,
  parentReplies,
  sanitiseExtraction,
  STAFF_NUMBERS_SETTING,
  extractParentPhone,
  phoneDigits,
  staffNumberList,
  staffReplies,
  tutorReplies,
  type IntakeFields,
} from "@/features/cases/whatsapp-intake";
import type { IntakeLogRow } from "@/features/cases/google-sheet-log.server";
import { getRuntimeBinding } from "@/lib/runtime-env";

const AI_MODELS = [
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
];
const HOUR_MS = 3_600_000;

type AiBinding = { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };

export type InboundMessage = {
  messageId: string;
  from: string;
  name: string | null;
  text: string | null;
  /** Quick-reply button payload, when the message is a button tap. */
  buttonPayload: string | null;
};

type IntakeRow = {
  id: string;
  wa_phone: string;
  raw_text: string;
  status: string;
  created_at: string;
};

async function sendText(phone: string, body: string): Promise<void> {
  const { sendWhatsAppText } = await import("@/features/cases/whatsapp-cloud.server");
  const result = await sendWhatsAppText(phone, body);
  if (result.status === "failed") console.warn(`[wa-intake] reply failed: ${result.error}`);
}

async function log(row: IntakeLogRow) {
  const { appendIntakeLog } = await import("@/features/cases/google-sheet-log.server");
  await appendIntakeLog(row);
}

async function ops(event: string, payload: Record<string, unknown>) {
  try {
    const { notifyOps } = await import("@/lib/ops-webhook.server");
    await notifyOps(event, payload);
  } catch {
    // best-effort
  }
}

/** Entry point for one inbound WhatsApp message. Never throws. */
export async function handleInboundWhatsApp(db: Db, msg: InboundMessage): Promise<void> {
  try {
    if ((await readSetting(db, INTAKE_SETTING)) !== true) return;
    if (await handleTutorReply(db, msg)) return;
    if (!msg.text) return;
    const staff = staffNumberList(await readSetting(db, STAFF_NUMBERS_SETTING));
    const from = phoneDigits(msg.from);
    await handleParentText(db, msg, from && staff.includes(from) ? from : null);
  } catch (err) {
    console.error("[wa-intake] failed:", err);
  }
}

/** true when the message was a tutor answering an invite. */
async function handleTutorReply(db: Db, msg: InboundMessage): Promise<boolean> {
  const { applyInviteReply, findInviteByToken, pendingInvitesForPhone } =
    await import("@/features/cases/instant-match.functions");

  const button = parseInviteButton(msg.buttonPayload);
  let invite: Awaited<ReturnType<typeof findInviteByToken>> = null;
  let interested: boolean | null = null;
  if (button) {
    invite = await findInviteByToken(db, button.token);
    interested = button.interested;
    // The tap must come from the invited tutor's own number.
    if (invite) {
      const mine = await pendingInvitesForPhone(db, msg.from);
      if (!mine.some((i) => i.id === invite?.id)) {
        await sendText(msg.from, tutorReplies.closed);
        return true;
      }
    }
  } else if (msg.text) {
    const yesNo = parseYesNoText(msg.text);
    if (yesNo === null) return false;
    const mine = await pendingInvitesForPhone(db, msg.from);
    if (mine.length === 0) return false;
    invite = mine[0];
    interested = yesNo;
  } else {
    return false;
  }

  if (!invite || interested === null) {
    await sendText(msg.from, tutorReplies.closed);
    return true;
  }
  try {
    await applyInviteReply(db, invite, interested, null);
    await sendText(msg.from, interested ? tutorReplies.thanksYes : tutorReplies.thanksNo);
  } catch {
    await sendText(msg.from, tutorReplies.closed);
  }
  return true;
}

/** Live subject and station vocabularies the matcher understands. */
async function vocabularies(db: Db): Promise<{ subjects: string[]; stations: string[] }> {
  const tutors = await selectRows<{ subjects: string[] | null }>(db, "tutors", "subjects", [
    { col: "is_published", op: "eq", value: true },
  ]);
  const counts = new Map<string, number>();
  for (const t of tutors) for (const s of t.subjects ?? []) counts.set(s, (counts.get(s) ?? 0) + 1);
  const subjects = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 250)
    .map(([s]) => s);
  const { MTR_STATION_OPTIONS } = await import("@/features/tutor-application/mtr");
  return { subjects, stations: MTR_STATION_OPTIONS };
}

async function extractWithAi(
  text: string,
  subjects: string[],
  stations: string[],
): Promise<string | null> {
  const ai = getRuntimeBinding<AiBinding>("AI");
  if (!ai || typeof ai.run !== "function") return null;
  for (const model of AI_MODELS) {
    try {
      const result = (await ai.run(model, {
        messages: [
          { role: "system", content: buildIntakePrompt(subjects, stations) },
          { role: "user", content: text.slice(0, MAX_INTAKE_TEXT) },
        ],
        max_tokens: 300,
        temperature: 0,
      })) as { response?: unknown } | null;
      const reply = result?.response;
      if (typeof reply === "string" && reply) return reply;
      if (reply && typeof reply === "object") return JSON.stringify(reply);
    } catch (err) {
      console.error(`[wa-intake] workers-ai ${model}:`, err);
    }
  }
  return null;
}

/**
 * `staffNumber` set = a staff member forwarded a parent's enquiry: the
 * parent's phone comes from the text, replies go to the staff member, and
 * the weekly cap and follow-up merging do not apply (staff resend the full
 * enquiry instead).
 */
async function handleParentText(
  db: Db,
  msg: InboundMessage,
  staffNumber: string | null,
): Promise<void> {
  const parentSwitch = (await readSetting(db, PARENT_WHATSAPP_SETTING)) === true;
  const now = Date.now();
  const recent = await selectRows<IntakeRow>(
    db,
    "whatsapp_intakes",
    "id, wa_phone, raw_text, status, created_at",
    [{ col: "wa_phone", op: "eq", value: msg.from }],
  );

  // Retried webhook: Meta re-sends until it gets a 200.
  const { data: dup } = await db
    .from<{ id: string }>("whatsapp_intakes")
    .select("id")
    .eq("wa_message_id", msg.messageId)
    .maybeSingle();
  if (dup) return;

  const weekAgo = now - 7 * 24 * HOUR_MS;
  const casesThisWeek = staffNumber
    ? 0
    : recent.filter((r) => r.status === "case_created" && Date.parse(r.created_at) >= weekAgo)
        .length;
  const followUp = staffNumber
    ? undefined
    : recent
        .filter(
          (r) =>
            r.status === "needs_more" &&
            now - Date.parse(r.created_at) <= FOLLOW_UP_WINDOW_HOURS * HOUR_MS,
        )
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];

  const text = (followUp ? `${followUp.raw_text}\n${msg.text}` : (msg.text ?? "")).slice(
    0,
    MAX_INTAKE_TEXT,
  );

  let intakeId: string;
  if (followUp) {
    intakeId = followUp.id;
    await db
      .from("whatsapp_intakes")
      .update({ raw_text: text, updated_at: new Date().toISOString() })
      .eq("id", intakeId);
    // Remember this message id too, so its retry is ignored.
    await db.from("whatsapp_intakes").insert({
      wa_message_id: msg.messageId,
      wa_phone: msg.from,
      wa_name: msg.name,
      raw_text: msg.text ?? "",
      status: "ignored",
    });
  } else {
    const { data: inserted, error } = await db
      .from<{ id: string }>("whatsapp_intakes")
      .insert({
        wa_message_id: msg.messageId,
        wa_phone: msg.from,
        wa_name: msg.name,
        raw_text: text,
        forwarded_by: staffNumber,
        status: casesThisWeek >= MAX_CASES_PER_PHONE_PER_WEEK ? "rate_limited" : "received",
      })
      .select("id")
      .single();
    if (error || !inserted) return; // unique(wa_message_id) race: already handled
    intakeId = inserted.id;
  }

  if (casesThisWeek >= MAX_CASES_PER_PHONE_PER_WEEK) {
    await ops("whatsapp_intake.rate_limited", { phone: msg.from });
    await log({
      event: "rate_limited",
      phone: msg.from,
      detail: "weekly cap reached; staff to reply",
    });
    return;
  }

  const parentPhone = staffNumber ? extractParentPhone(text, staffNumber) : msg.from;
  if (!parentPhone) {
    await db
      .from("whatsapp_intakes")
      .update({ status: "needs_staff", updated_at: new Date().toISOString() })
      .eq("id", intakeId);
    await sendText(msg.from, staffReplies.needPhone);
    return;
  }

  const { subjects, stations } = await vocabularies(db);
  const fields = sanitiseExtraction(
    await extractWithAi(text, subjects, stations),
    subjects,
    stations,
  );
  if (!fields) {
    await db
      .from("whatsapp_intakes")
      .update({ status: "needs_staff", updated_at: new Date().toISOString() })
      .eq("id", intakeId);
    if (staffNumber) await sendText(msg.from, staffReplies.aiFailed);
    await ops("whatsapp_intake.needs_staff", { phone: msg.from, reason: "ai_unavailable" });
    await log({ event: "needs_staff", phone: msg.from, detail: "AI could not read the message" });
    return;
  }

  const missing = missingFields(fields);
  if (missing.length > 0) {
    await db
      .from("whatsapp_intakes")
      .update({
        status: "needs_more",
        extracted: fields,
        missing,
        updated_at: new Date().toISOString(),
      })
      .eq("id", intakeId);
    if (staffNumber) await sendText(msg.from, staffReplies.needMore(missing));
    else if (parentSwitch) await sendText(msg.from, parentReplies.needMore(missing));
    else await ops("whatsapp_intake.needs_staff", { phone: msg.from, missing });
    await log({
      event: "needs_more",
      phone: msg.from,
      ...logFields(fields),
      detail: `missing: ${missing.join(", ")}${staffNumber ? " (asked forwarding staff)" : parentSwitch ? " (asked parent)" : " (staff to ask)"}`,
    });
    return;
  }

  await openCase(db, intakeId, msg, fields, parentSwitch, parentPhone, staffNumber);
}

function logFields(f: IntakeFields) {
  return {
    subjects: f.subjects,
    level: f.level,
    mode: f.mode,
    district: f.district,
    budgetMaxHkd: f.budgetMaxHkd,
  };
}

async function openCase(
  db: Db,
  intakeId: string,
  msg: InboundMessage,
  fields: IntakeFields,
  parentSwitch: boolean,
  parentPhone: string,
  staffNumber: string | null,
): Promise<void> {
  const { data: created, error } = await db
    .from<{ id: string; case_code: string; status: string }>("tutoring_cases")
    .insert({
      title: caseTitle(fields) || "WhatsApp request",
      // The raw message stays in whatsapp_intakes (staff only): it may hold
      // names or addresses, and description can reach tutors.
      description: null,
      subjects: fields.subjects,
      student_level: fields.level,
      exam_system: fields.examSystem,
      district: fields.district,
      mode: fields.mode,
      budget_max_hkd: fields.budgetMaxHkd,
      budget_max: fields.budgetMaxHkd,
      contact_name: staffNumber
        ? "WhatsApp parent (forwarded by staff)"
        : msg.name?.slice(0, 80) || "WhatsApp parent",
      contact_phone: parentPhone,
      source: "whatsapp_ai",
      parent_id: null,
    })
    .select("id, case_code, status")
    .single();
  if (error || !created) {
    await db
      .from("whatsapp_intakes")
      .update({ status: "needs_staff", extracted: fields, updated_at: new Date().toISOString() })
      .eq("id", intakeId);
    await ops("whatsapp_intake.needs_staff", {
      phone: msg.from,
      reason: error?.message ?? "insert",
    });
    return;
  }

  await db
    .from("whatsapp_intakes")
    .update({
      status: "case_created",
      case_id: created.id,
      extracted: fields,
      missing: [],
      updated_at: new Date().toISOString(),
    })
    .eq("id", intakeId);

  // Same blacklist / serial-hopper screen as a website request. A held case
  // is not auto-matched.
  const { runIntakeTrustChecks } = await import("@/features/trust/trust.functions");
  await runIntakeTrustChecks({
    caseId: created.id,
    parentId: null,
    contactPhone: parentPhone,
    screenHits: [],
  });

  let invited = 0;
  let tutorNames: string[] = [];
  try {
    const { startAutoInstantMatch } = await import("@/features/cases/instant-match.functions");
    ({ invited, tutorNames } = await startAutoInstantMatch(db, created.id));
  } catch (err) {
    console.error("[wa-intake] auto match failed:", err);
  }

  if (invited === 0) {
    await db
      .from("tutoring_cases")
      .update({ instant_match_state: "handed_to_staff" })
      .eq("id", created.id)
      .or("instant_match_state.is.null");
  }
  if (staffNumber) {
    await sendText(
      msg.from,
      staffReplies.opened(created.case_code, tutorNames, REPLY_WINDOW_HOURS),
    );
  } else if (parentSwitch) {
    await sendText(
      msg.from,
      invited > 0
        ? parentReplies.invited(created.case_code, invited, REPLY_WINDOW_HOURS)
        : parentReplies.handedToStaff(created.case_code),
    );
  }
  await ops("whatsapp_intake.case_created", {
    case_code: created.case_code,
    invited,
    parent_told_on_whatsapp: parentSwitch,
  });
  await log({
    event: invited > 0 ? "case_opened_tutors_invited" : "case_opened_to_staff",
    caseCode: created.case_code,
    phone: parentPhone,
    ...logFields(fields),
    detail:
      (staffNumber ? `forwarded by ${staffNumber}; ` : "") +
      (invited > 0
        ? `${invited} tutor(s) invited by fit score`
        : "no eligible tutor; staff to match"),
  });
}
