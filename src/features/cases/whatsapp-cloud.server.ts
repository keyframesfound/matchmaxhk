/**
 * Instant match: the official WhatsApp Business Cloud API (Meta) sender.
 *
 * Only the official API is used. Unofficial automation (WhatsApp Web
 * scripting) risks the number being banned, so it is never an option.
 *
 * Off until the owner configures three Worker secrets:
 *   WHATSAPP_CLOUD_TOKEN       permanent system-user access token
 *   WHATSAPP_PHONE_NUMBER_ID   the sending number's id in WhatsApp Manager
 *   WHATSAPP_INVITE_TEMPLATE   an approved template with 3 body parameters:
 *                              {{1}} tutor name, {{2}} case code, {{3}} link
 * Optional: WHATSAPP_TEMPLATE_LANG (default "zh_HK").
 *
 * Without them the sender returns `not_configured` and staff send the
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
    getRuntimeEnv("WHATSAPP_CLOUD_TOKEN") &&
    getRuntimeEnv("WHATSAPP_PHONE_NUMBER_ID") &&
    getRuntimeEnv("WHATSAPP_INVITE_TEMPLATE"),
  );
}

export async function sendInviteTemplate(input: {
  phone: string | null | undefined;
  tutorName: string;
  caseCode: string;
  link: string;
}): Promise<WhatsAppSendResult> {
  const token = getRuntimeEnv("WHATSAPP_CLOUD_TOKEN");
  const phoneNumberId = getRuntimeEnv("WHATSAPP_PHONE_NUMBER_ID");
  const template = getRuntimeEnv("WHATSAPP_INVITE_TEMPLATE");
  if (!token || !phoneNumberId || !template) return { status: "not_configured" };

  const to = normaliseWhatsAppNumber(input.phone);
  if (!to) return { status: "no_phone" };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name: template,
            language: { code: getRuntimeEnv("WHATSAPP_TEMPLATE_LANG") ?? "zh_HK" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: input.tutorName || "Tutor" },
                  { type: "text", text: input.caseCode },
                  { type: "text", text: input.link },
                ],
              },
            ],
          },
        }),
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
