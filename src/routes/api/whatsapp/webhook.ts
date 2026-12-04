import { createFileRoute } from "@tanstack/react-router";

import { parseMetaWebhook } from "@/features/cases/whatsapp-intake";
import { verifyIngestSignature } from "@/features/trust/wa-classifier";
import { getRuntimeEnv } from "@/lib/runtime-env";

/**
 * WhatsApp Business Cloud API webhook (Meta). Configure in Meta's app
 * dashboard: Callback URL https://matchmax.hk/api/whatsapp/webhook, Verify
 * token = WHATSAPP_WEBHOOK_VERIFY_TOKEN, subscribe to "messages".
 *
 * GET  answers Meta's verification challenge.
 * POST checks X-Hub-Signature-256 (HMAC-SHA256 of the raw body under the
 *      app secret WHATSAPP_APP_SECRET), then hands each message to the
 *      intake. Always 200 after a valid signature so Meta does not retry a
 *      message we already processed (the intake also dedupes by message id).
 */

const MAX_BODY_BYTES = 256_000;

export const Route = createFileRoute("/api/whatsapp/webhook")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const expected = getRuntimeEnv("WHATSAPP_WEBHOOK_VERIFY_TOKEN");
        if (
          expected &&
          url.searchParams.get("hub.mode") === "subscribe" &&
          url.searchParams.get("hub.verify_token") === expected
        ) {
          return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
        }
        return new Response("Forbidden", { status: 403 });
      },
      POST: async ({ request }) => {
        const secret = getRuntimeEnv("WHATSAPP_APP_SECRET");
        if (!secret) return Response.json({ error: "Not configured" }, { status: 503 });
        const raw = await request.text();
        if (raw.length > MAX_BODY_BYTES) {
          return Response.json({ error: "Payload too large" }, { status: 413 });
        }
        const ok = await verifyIngestSignature(
          raw,
          request.headers.get("x-hub-signature-256"),
          secret,
        );
        if (!ok) return Response.json({ error: "Invalid signature" }, { status: 401 });

        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          return Response.json({ ok: true });
        }
        const messages = parseMetaWebhook(body);
        if (messages.length === 0) return Response.json({ ok: true });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { asAdminDb } = await import("@/features/materials/storage-helpers");
        const { handleInboundWhatsApp } = await import("@/features/cases/whatsapp-intake.server");
        const db = asAdminDb(supabaseAdmin);
        for (const message of messages) await handleInboundWhatsApp(db, message);
        return Response.json({ ok: true });
      },
    },
  },
});
