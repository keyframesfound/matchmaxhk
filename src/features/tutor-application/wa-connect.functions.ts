/**
 * #926: stamp tutor_applications.wa_connect_confirmed_at when the tutor
 * confirms the three WhatsApp steps at the end of signup.
 *
 * tutor_applications has no user_id and admin-only RLS, so the service-role
 * client checks the caller owns the row the same two ways the status panel
 * does (#477): the linked card belongs to the caller, or the application's
 * email is the caller's email. The first confirmation wins; repeats are a
 * no-op so the timestamp records when the tutor first said yes.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const confirmWhatsAppConnect = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ applicationId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }): Promise<{ saved: boolean }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // email_lower and wa_connect_confirmed_at are newer than the generated
    // types, so this one read and write go through the untyped client.
    const db = supabaseAdmin as unknown as SupabaseClient;
    const email = ((context.claims as { email?: string } | undefined)?.email ?? "")
      .trim()
      .toLowerCase();

    const { data: app, error } = await db
      .from("tutor_applications")
      .select("id, email_lower, linked_tutor_id, wa_connect_confirmed_at")
      .eq("id", data.applicationId)
      .maybeSingle<{
        id: string;
        email_lower: string | null;
        linked_tutor_id: string | null;
        wa_connect_confirmed_at: string | null;
      }>();
    if (error) throw new Error(error.message);
    if (!app) return { saved: false };

    let owns = Boolean(email) && app.email_lower === email;
    if (!owns && app.linked_tutor_id) {
      const { data: tutor } = await db
        .from("tutors")
        .select("user_id")
        .eq("id", app.linked_tutor_id)
        .maybeSingle<{ user_id: string | null }>();
      owns = tutor?.user_id === context.userId;
    }
    if (!owns) throw Object.assign(new Error("FORBIDDEN"), { statusCode: 403 });

    if (app.wa_connect_confirmed_at) return { saved: true };
    const { error: updateError } = await db
      .from("tutor_applications")
      .update({ wa_connect_confirmed_at: new Date().toISOString() })
      .eq("id", app.id)
      .is("wa_connect_confirmed_at", null);
    if (updateError) throw new Error(updateError.message);
    return { saved: true };
  });
