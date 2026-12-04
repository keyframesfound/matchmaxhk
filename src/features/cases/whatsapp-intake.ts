/**
 * WhatsApp AI intake (Denise, 4 Dec 2026), pure rules.
 *
 * A parent messages the official WhatsApp Business number in free text.
 * Workers AI turns it into case fields; this module owns the prompt, the
 * validation of what the model returned (every value must be one the
 * matcher understands), what is still missing, the per-phone cap and the
 * bilingual replies. Nothing here touches the network.
 */

export const INTAKE_SETTING = "whatsapp_ai_intake_enabled";
export const PARENT_WHATSAPP_SETTING = "instant_match_parent_whatsapp_enabled";
/** At most this many auto-opened cases per WhatsApp number per week. */
export const MAX_CASES_PER_PHONE_PER_WEEK = 3;
/** A follow-up message within this window completes the same request. */
export const FOLLOW_UP_WINDOW_HOURS = 24;
export const MAX_INTAKE_TEXT = 2_000;

export const INTAKE_LEVELS = [
  "Kindergarten",
  "Primary",
  "Junior secondary",
  "Senior secondary",
  "University",
  "Other",
] as const;
export const INTAKE_EXAMS = ["IB", "DSE", "IGCSE", "AP", "A-Level"] as const;
export const INTAKE_MODES = ["online", "in_person", "either"] as const;

export type IntakeMode = (typeof INTAKE_MODES)[number];

export type IntakeFields = {
  subjects: string[];
  level: string | null;
  examSystem: string | null;
  district: string | null;
  mode: IntakeMode | null;
  budgetMaxHkd: number | null;
};

export type MissingField = "subjects" | "level" | "mode" | "district";

export function buildIntakePrompt(
  subjects: readonly string[],
  stations: readonly string[],
): string {
  return [
    "You read a parent's WhatsApp message to a Hong Kong tutoring agency and return ONLY a JSON object.",
    "The message may be in Cantonese, Traditional Chinese, English or a mix.",
    "Keys:",
    '  "subjects": array of subjects, each copied EXACTLY from the allowed subject list (max 4). Empty if unclear.',
    `  "level": one of ${INTAKE_LEVELS.map((l) => `"${l}"`).join(", ")} or null. Primary = P1-P6; Junior secondary = S1-S3 / Year 7-9; Senior secondary = S4-S6 / Year 10-13 / IB / DSE.`,
    `  "exam_system": one of ${INTAKE_EXAMS.map((e) => `"${e}"`).join(", ")} or null.`,
    '  "mode": "online", "in_person" (home or face-to-face tutoring) or "either"; null if not said.',
    '  "district": the nearest MTR station copied EXACTLY from the allowed station list, or null.',
    '  "budget_max_hkd": the highest hourly budget in HKD as a number, or null.',
    "Never invent values the parent did not give. Ignore names, phone numbers and addresses.",
    `Allowed subjects: ${subjects.join(" | ")}`,
    `Allowed stations: ${stations.join(" | ")}`,
  ].join("\n");
}

function pickExact(value: unknown, allowed: readonly string[]): string | null {
  if (typeof value !== "string") return null;
  const wanted = value.trim().toLowerCase();
  return allowed.find((a) => a.toLowerCase() === wanted) ?? null;
}

/** The first {...} block in the model output, or null. */
function firstJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Keep only values the matcher can use: subjects and stations must exist
 * in the live lists, enums must be known, the budget must be plausible.
 */
export function sanitiseExtraction(
  aiText: string | null,
  subjects: readonly string[],
  stations: readonly string[],
): IntakeFields | null {
  if (!aiText) return null;
  const raw = firstJsonObject(aiText);
  if (!raw) return null;
  const subjectList = Array.isArray(raw.subjects) ? raw.subjects : [];
  const cleanSubjects = [
    ...new Set(subjectList.map((s) => pickExact(s, subjects)).filter((s): s is string => !!s)),
  ].slice(0, 4);
  const budget =
    typeof raw.budget_max_hkd === "number" ? raw.budget_max_hkd : Number(raw.budget_max_hkd);
  return {
    subjects: cleanSubjects,
    level: pickExact(raw.level, INTAKE_LEVELS),
    examSystem: pickExact(raw.exam_system, INTAKE_EXAMS),
    district: pickExact(raw.district, stations),
    mode: pickExact(raw.mode, INTAKE_MODES) as IntakeMode | null,
    budgetMaxHkd:
      Number.isFinite(budget) && budget >= 50 && budget <= 5_000 ? Math.round(budget) : null,
  };
}

/** What still has to be asked before a case can be opened. */
export function missingFields(fields: IntakeFields): MissingField[] {
  const missing: MissingField[] = [];
  if (fields.subjects.length === 0) missing.push("subjects");
  if (!fields.level) missing.push("level");
  if (!fields.mode) missing.push("mode");
  if (fields.mode && fields.mode !== "online" && !fields.district) missing.push("district");
  return missing;
}

/** Tutor quick-reply payloads: im:yes:<token> / im:no:<token>. */
export function parseInviteButton(
  payload: string | null | undefined,
): { token: string; interested: boolean } | null {
  const m = /^im:(yes|no):([0-9a-f-]{36})$/i.exec((payload ?? "").trim());
  if (!m) return null;
  return { token: m[2].toLowerCase(), interested: m[1].toLowerCase() === "yes" };
}

/** A tutor who types instead of tapping a button. null = not a yes/no. */
export function parseYesNoText(text: string): boolean | null {
  const t = text
    .trim()
    .toLowerCase()
    .replace(/[!.。！\s]+$/u, "");
  if (/^(yes|y|ok|okay|interested|可以|有興趣|有兴趣|得|好|好呀|冇問題|沒問題)$/u.test(t))
    return true;
  if (/^(no|n|not this time|唔得|不便|今次不便|唔方便|冇興趣|沒有興趣|没兴趣)$/u.test(t))
    return false;
  return null;
}

export function caseTitle(fields: IntakeFields): string {
  return [fields.examSystem, fields.subjects.join(" / "), fields.level ? `(${fields.level})` : null]
    .filter(Boolean)
    .join(" ")
    .slice(0, 120);
}

const MISSING_ZH: Record<MissingField, string> = {
  subjects: "科目",
  level: "年級",
  mode: "上課模式（網上／面授）",
  district: "上課地區（最近的港鐵站）",
};
const MISSING_EN: Record<MissingField, string> = {
  subjects: "subject",
  level: "school year",
  mode: "lesson mode (online or in person)",
  district: "area (nearest MTR station)",
};

/** Automatic replies to the parent (sent only when the parent switch is on). */
export const parentReplies = {
  needMore: (missing: readonly MissingField[]) =>
    [
      `多謝你聯絡 MatchMax！為了即時為你配對導師，請補充：${missing.map((m) => MISSING_ZH[m]).join("、")}。`,
      `Thanks for contacting MatchMax! To match a tutor right away, please tell us your ${missing.map((m) => MISSING_EN[m]).join(", ")}.`,
    ].join("\n\n"),
  invited: (caseCode: string, count: number, hours: number) =>
    [
      `收到！你的個案編號是 ${caseCode}。我們已邀請 ${count} 位最合適的導師，${hours} 小時內會有結果，屆時再通知你。`,
      `Got it! Your case is ${caseCode}. We have asked the ${count} best-fit tutors and will update you within ${hours} hours.`,
    ].join("\n\n"),
  handedToStaff: (caseCode: string) =>
    [
      `收到！你的個案編號是 ${caseCode}。我們的團隊會親自為你物色導師，並盡快聯絡你。`,
      `Got it! Your case is ${caseCode}. Our team will find a tutor for you and be in touch soon.`,
    ].join("\n\n"),
  matched: (caseCode: string, tutorName: string) =>
    [
      `好消息！${tutorName} 已接受你的個案 ${caseCode}。我們會盡快聯絡你安排第一堂。`,
      `Good news! ${tutorName} accepted your case ${caseCode}. We will be in touch shortly to arrange the first lesson.`,
    ].join("\n\n"),
};

export const tutorReplies = {
  thanksYes:
    "多謝！如家長排前的導師未能接手，你便會配對，我們會再通知你。\nThanks! If the parent's higher choices cannot take it, you are matched and we will let you know.",
  thanksNo: "收到，多謝通知。\nNoted, thank you for letting us know.",
  closed: "這個個案已不再開放，多謝。\nThis case is no longer open. Thank you.",
};

export type ParsedInbound = {
  messageId: string;
  from: string;
  name: string | null;
  text: string | null;
  buttonPayload: string | null;
};

/**
 * Meta's webhook envelope → the inbound messages we act on (text, template
 * quick-reply buttons, interactive button replies). Status callbacks and
 * media are ignored.
 */
export function parseMetaWebhook(body: unknown): ParsedInbound[] {
  const out: ParsedInbound[] = [];
  const entries = (body as { entry?: unknown[] } | null)?.entry;
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> }).value ?? {};
      const contacts = Array.isArray(value.contacts)
        ? (value.contacts as { wa_id?: string; profile?: { name?: string } }[])
        : [];
      const messages = Array.isArray(value.messages)
        ? (value.messages as Record<string, unknown>[])
        : [];
      for (const m of messages) {
        const from = typeof m.from === "string" ? m.from : null;
        const id = typeof m.id === "string" ? m.id : null;
        if (!from || !id) continue;
        const name = contacts.find((c) => c.wa_id === from)?.profile?.name ?? null;
        let text: string | null = null;
        let buttonPayload: string | null = null;
        if (m.type === "text") {
          text = (m.text as { body?: string } | undefined)?.body ?? null;
        } else if (m.type === "button") {
          const b = m.button as { payload?: string; text?: string } | undefined;
          buttonPayload = b?.payload ?? null;
          text = b?.text ?? null;
        } else if (m.type === "interactive") {
          const reply = (
            m.interactive as { button_reply?: { id?: string; title?: string } } | undefined
          )?.button_reply;
          buttonPayload = reply?.id ?? null;
          text = reply?.title ?? null;
        } else {
          continue;
        }
        out.push({ messageId: id, from, name, text, buttonPayload });
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Staff forwarding                                                    */
/* ------------------------------------------------------------------ */

/** app_settings key: staff WhatsApp numbers (digits with country code). */
export const STAFF_NUMBERS_SETTING = "whatsapp_staff_numbers";

/** Digits only, with 852 added to a bare 8-digit Hong Kong number. */
export function phoneDigits(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 8) return `852${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

export function staffNumberList(setting: unknown): string[] {
  if (!Array.isArray(setting)) return [];
  return setting
    .map((v) => phoneDigits(typeof v === "string" ? v : String(v)))
    .filter((v): v is string => !!v);
}

/**
 * The parent's phone inside a forwarded enquiry: the first Hong Kong mobile
 * or landline (8 digits starting 2-9, optional +852 / spaces / dashes), or a
 * +country number. Never the staff member's own number.
 */
export function extractParentPhone(text: string, staffNumber: string): string | null {
  const candidates = text.match(/\+?\d[\d\s-]{6,18}\d/g) ?? [];
  for (const raw of candidates) {
    const hasPlus = raw.trim().startsWith("+");
    const digits = raw.replace(/\D/g, "");
    let phone: string | null = null;
    if (digits.length === 8 && /^[2-9]/.test(digits)) phone = `852${digits}`;
    else if (digits.length === 11 && digits.startsWith("852") && /^[2-9]/.test(digits.slice(3)))
      phone = digits;
    else if (hasPlus && digits.length >= 10 && digits.length <= 15) phone = digits;
    if (phone && phone !== staffNumber) return phone;
  }
  return null;
}

/** Replies to the staff member who forwarded the enquiry (internal, bilingual). */
export const staffReplies = {
  needPhone:
    "未能開單：訊息內找不到家長電話。請連同家長電話（例如 9123 4567）再轉發一次。\nCould not open a case: no parent phone found. Please forward again with the parent's number.",
  needMore: (missing: readonly MissingField[]) =>
    `未能開單，還缺：${missing.map((m) => MISSING_ZH[m]).join("、")}。請補充後把整個查詢再轉發一次。\nMissing: ${missing.map((m) => MISSING_EN[m]).join(", ")}. Please forward the full enquiry again with these added.`,
  aiFailed:
    "AI 暫時未能閱讀這個查詢，請在後台人手開單。\nThe AI could not read this enquiry right now. Please open the case by hand on the desk.",
  opened: (caseCode: string, tutors: readonly string[], hours: number) =>
    tutors.length > 0
      ? `已開單 ${caseCode}，並按分數邀請：${tutors.map((t, i) => `${i + 1}. ${t}`).join("；")}。${hours} 小時內有結果會通知你。\nOpened ${caseCode} and invited, by fit score: ${tutors.join(", ")}.`
      : `已開單 ${caseCode}，但暫時沒有合適導師，請在後台人手配對。\nOpened ${caseCode}, but no eligible tutor was found. Please match by hand.`,
  matched: (caseCode: string, tutorName: string) =>
    `${caseCode}：${tutorName} 已答應並自動配對。請聯絡家長確認。\n${caseCode}: ${tutorName} accepted and is matched. Please confirm with the parent.`,
  handedToStaff: (caseCode: string) =>
    `${caseCode}：被邀請的導師都未能接手，請人手配對。\n${caseCode}: none of the invited tutors could take it. Please match by hand.`,
};
