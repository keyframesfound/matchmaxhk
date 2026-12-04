/**
 * Instant match: the official WhatsApp Business Cloud API (Meta) sender.
 *
 * Only the official API is used. Unofficial automation (WhatsApp Web
 * scripting) risks the number being banned, so it is never an option.
 *
 * Off until the owner configures the Worker secrets:
 *   WHATSAPP_CLOUD_TOKEN       permanent system-user access token
 *   WHATSAPP_PHONE_NUMBER_ID   the sending number's id in WhatsApp Manager
 *   WHATSAPP_INVITE_TEMPLATE   approved tutor invite template, 3 body
 *                              parameters: {{1}} tutor name, {{2}} case
 *                              code, {{3}} link
 * Optional:
 *   WHATSAPP_INVITE_HAS_BUTTONS  "true" when the invite template has two
 *                                quick-reply buttons (Yes / Not this time);
 *                                the tap comes back to the webhook
 *   WHATSAPP_PARENT_TEMPLATE     approved parent update template, 1 body
 *                                parameter (the update text), used outside
 *                                the 24-hour reply window
 *   WHATSAPP_TEMPLATE_LANG       default "zh_HK"
 *
 * Without them every sender returns `not_configured` and staff send the
 * prefilled wa.me message from the desk instead.
 */

import { getRuntimeEnv } from "@/lib/runtime-env";

export type WhatsAppSendResult =
  | { status: "sent"; messageId: string | null }
  | { status: "not_configured" }
  | { status: "no_phone" }
  | { status: "failed"; error: string };

const GRAPH_VERSION = "v21.0";

/** E.164 digits without "+". A bare 8-digit number is taken as Hong Kong. */
export function normaliseWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 8) return `852${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return digits;
  return null;
}

export function whatsAppCloudConfigured(): boolean {
  return Boolean(
    getRuntimeEnv("WHATSAPP_CLOUD_TOKEN") && getRuntimeEnv("WHATSAPP_PHONE_NUMBER_ID"),
  );
}

async function post(to: string, message: Record<string, unknown>): Promise<WhatsAppSendResult> {
  const token = getRuntimeEnv("WHATSAPP_CLOUD_TOKEN");
  const phoneNumberId = getRuntimeEnv("WHATSAPP_PHONE_NUMBER_ID");
  if (!token || !phoneNumberId) return { status: "not_configured" };
  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to, ...message }),
      },
    );
    const body = (await res.json().catch(() => null)) as {
      messages?: { id?: string }[];
      error?: { message?: string };
    } | null;
    if (!res.ok) {
      return { status: "failed", error: body?.error?.message ?? `HTTP ${res.status}` };
    }
    return { status: "sent", messageId: body?.messages?.[0]?.id ?? null };
  } catch (err) {
    return { status: "failed", error: err instanceof Error ? err.message : String(err) };
  }
}

const lang = () => ({ code: getRuntimeEnv("WHATSAPP_TEMPLATE_LANG") ?? "zh_HK" });

export async function sendInviteTemplate(input: {
  phone: string | null | undefined;
  tutorName: string;
  caseCode: string;
  link: string;
  /** Quick-reply payload tokens; only used when the template has buttons. */
  responseToken?: string;
}): Promise<WhatsAppSendResult> {
  const template = getRuntimeEnv("WHATSAPP_INVITE_TEMPLATE");
  if (!whatsAppCloudConfigured() || !template) return { status: "not_configured" };
  const to = normaliseWhatsAppNumber(input.phone);
  if (!to) return { status: "no_phone" };

  const components: Record<string, unknown>[] = [
    {
      type: "body",
      parameters: [
        { type: "text", text: input.tutorName || "Tutor" },
        { type: "text", text: input.caseCode },
        { type: "text", text: input.link },
      ],
    },
  ];
  if (getRuntimeEnv("WHATSAPP_INVITE_HAS_BUTTONS") === "true" && input.responseToken) {
    components.push(
      {
        type: "button",
        sub_type: "quick_reply",
        index: "0",
        parameters: [{ type: "payload", payload: `im:yes:${input.responseToken}` }],
      },
      {
        type: "button",
        sub_type: "quick_reply",
        index: "1",
        parameters: [{ type: "payload", payload: `im:no:${input.responseToken}` }],
      },
    );
  }
  return post(to, { type: "template", template: { name: template, language: lang(), components } });
}

/** Free text. Meta only delivers it inside the 24-hour reply window. */
export async function sendWhatsAppText(
  phone: string | null | undefined,
  body: string,
): Promise<WhatsAppSendResult> {
  const to = normaliseWhatsAppNumber(phone);
  if (!to) return { status: "no_phone" };
  return post(to, { type: "text", text: { body: body.slice(0, 4000), preview_url: false } });
}

/**
 * A parent update: the approved template when one is configured (works at
 * any time), otherwise free text (works within 24 hours of their message).
 */
export async function sendParentUpdate(
  phone: string | null | undefined,
  body: string,
): Promise<WhatsAppSendResult> {
  const template = getRuntimeEnv("WHATSAPP_PARENT_TEMPLATE");
  if (!template) return sendWhatsAppText(phone, body);
  const to = normaliseWhatsAppNumber(phone);
  if (!to) return { status: "no_phone" };
  return post(to, {
    type: "template",
    template: {
      name: template,
      language: lang(),
      components: [{ type: "body", parameters: [{ type: "text", text: body.slice(0, 1000) }] }],
    },
  });
}
