import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { selectRows } from "@/features/cases/desk-db";
import { asAdminDb } from "@/features/materials/storage-helpers";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { referralSurfaceFor } from "@/features/legal/referral-surface";
import { normalizeTutorRateRows } from "@/features/tutors/rates";
import { buildTutorCardInsert, mappedCardContactError } from "@/lib/tutor-card-mapping";
import { tutorApplicationSchema } from "@/lib/tutor-application.schema";
import type { TutorApplication } from "./tutor-application.schema";
import { phoneIsValid } from "@/features/tutor-application/activation";
import { localityPatch } from "@/features/tutor-application/locality";
import {
  FIT_OPTIONS,
  MAX_FIT,
  MAX_STYLES,
  MAX_TAGS,
  STYLE_OPTIONS,
  TAG_OPTIONS,
  sanitizeChips,
} from "@/features/tutor-application/matching-chips";
import type { Json } from "@/integrations/supabase/types";
import { getRuntimeEnv } from "./runtime-env";

const PUBLIC_SITE_URL = "https://matchmax.hk";

/**
 * Issue #214: the join form's terms gate. The checkbox must arrive true or
 * the application is rejected before anything is stored; the acceptance row
 * itself is written after the application insert succeeds (see handler).
 */
const TermsGateInput = z.object({ legalAgreed: z.literal(true) });

/**
 * Issue #798 (AC-8 / AC-9 storage half): city / locality and the IANA time
 * zone the tutor confirmed. They are not part of the card-mapping schema, so
 * `tutorApplicationSchema` strips them; this parse keeps them explicit before
 * they are written onto the published tutors row.
 */
/**
 * #798 AC-8 / AC-9: city and a confirmed IANA time zone are part of a complete
 * join, so the publish gate enforces them, not just the form. The message is
 * bilingual because a stale tab is the realistic way to hit it.
 */
const LocalityInput = z.object({
  city: z.string().trim().min(1, "Add your city / 請填寫城市").max(80),
  timeZone: z.string().trim().min(1, "Confirm your time zone / 請確認時區").max(64),
});

const publishResultSchema = z.object({
  tutor_id: z.string().uuid(),
  tutor_code: z.string().min(1),
  reused: z.boolean(),
  // Issue #358: false when the reused card has been unpublished by staff —
  // the caller must not claim a live card or send the card-live email.
  published: z.boolean(),
});

/**
 * Issue #310, go live on submit.
 * Issue #357 / #359, one card per normalized email, and no contact text on it.
 *
 * Reads the just-stored application row with the service-role client,
 * deterministically maps its jsonb `data` to a tutors payload, then asks
 * `publish_tutor_from_application` to insert the card and link it in one
 * transaction (status=accepted + linked_tutor_id). A second submit for the
 * same email reuses that card instead of publishing another one.
 */
async function publishTutorCardFromApplication(applicationId: string): Promise<{
  tutorId: string;
  tutorCode: string;
  /** True when the RPC reused an existing card for this email. */
  reused: boolean;
  email: string;
  name: string;
  /** Issue #358: false when a reused card has been unpublished by staff. */
  published: boolean;
}> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: row, error: rowError } = await supabaseAdmin
    .from("tutor_applications")
    .select("data, attachment_files")
    .eq("id", applicationId)
    .single();
  if (rowError || !row) {
    throw new Error(`Could not load the stored application: ${rowError?.message ?? "not found"}`);
  }
  const record = row as {
    data: unknown;
    attachment_files: unknown;
  };
  const application = record.data as Omit<TutorApplication, "turnstileToken">;
  const files = Array.isArray(record.attachment_files)
    ? (record.attachment_files as { source?: string; url?: string }[])
    : [];

  const applicationEmail =
    typeof application.email === "string" ? application.email.trim().toLowerCase() : "";

  // Tutor code is allocated inside the RPC under the email lock. The placeholder
  // is only so the mapper can build the rest of the payload; the RPC overwrites it.
  const payload = buildTutorCardInsert(application, "MM-T000", files);
  // Issue #357 / #359: service-role INSERT bypasses the owner UPDATE contact
  // guard. Refuse to publish if any mapped free-text field still has a
  // phone, email, link, or off-platform channel.
  const contactError = mappedCardContactError(payload);
  if (contactError) {
    throw new Error(contactError);
  }

  const { data: published, error: publishError } = await supabaseAdmin.rpc(
    "publish_tutor_from_application",
    {
      p_application_id: applicationId,
      p_card: payload as unknown as Json,
    },
  );
  if (publishError || published == null) {
    throw new Error(`Could not publish your tutor card: ${publishError?.message ?? "unknown"}`);
  }
  const parsed = publishResultSchema.safeParse(published);
  if (!parsed.success) {
    throw new Error("Could not publish your tutor card: unexpected result");
  }

  return {
    tutorId: parsed.data.tutor_id,
    tutorCode: parsed.data.tutor_code,
    // #358-adjacent: true when the RPC reused a card that already existed for
    // this email (that card belongs to whoever owns it today).
    reused: parsed.data.reused,
    email: applicationEmail || application.email,
    name: application.name ?? "",
    // Issue #358: false when a reused card has been unpublished by staff.
    published: parsed.data.published,
  };
}

/** Best-effort "your card is live" email, never fails the submission. */
async function sendCardLiveEmail(params: {
  email: string;
  name: string;
  tutorCode: string;
}): Promise<void> {
  try {
    const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
    await sendTemplateEmail("tutor-card-live", params.email, {
      templateData: {
        tutorName: params.name,
        tutorCode: params.tutorCode,
        cardUrl: `${PUBLIC_SITE_URL}/tutors/${params.tutorCode}`,
      },
    });
  } catch (err) {
    // Degrade gracefully: unset RESEND_API_KEY or a Resend outage must not
    // fail the submission.
    console.error(
      `[tutor-application] card-live email not sent to ${params.email}:`,
      err instanceof Error ? err.message : err,
    );
  }
}

type ExistingCard = { id: string; tutor_code: string; is_published: boolean | null };

async function findExistingCard(userId: string, email: string): Promise<ExistingCard | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const columns = "id, tutor_code, is_published";
  const { data: owned } = await supabaseAdmin
    .from("tutors")
    .select(columns)
    .eq("user_id", userId)
    .maybeSingle();
  if (owned) return owned as ExistingCard;
  // Not in the generated types; read through the untyped admin helpers.
  const [link] = await selectRows<{ tutor_id: string }>(
    asAdminDb(supabaseAdmin),
    "tutor_live_card_emails",
    "tutor_id",
    [{ col: "email", op: "eq", value: email.trim().toLowerCase() }],
  );
  if (!link) return null;
  const { data: card } = await supabaseAdmin
    .from("tutors")
    .select(columns)
    .eq("id", link.tutor_id)
    .maybeSingle();
  return (card as ExistingCard | null) ?? null;
}

async function assertTutorAge(userId: string): Promise<void> {
  // #522 age tier: under-16s are blocked from the tutor role (13-15 tier);
  // a missing DOB never blocks (legacy users). Defence in depth — the
  // complete_onboarding RPC enforces the same tier.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: dobRow } = await supabaseAdmin
    .from("profiles")
    .select("date_of_birth")
    .eq("id", userId)
    .maybeSingle();
  const dob = (dobRow as { date_of_birth: string | null } | null)?.date_of_birth ?? null;
  if (!dob) return;
  const age = Math.floor((Date.now() - Date.parse(`${dob}T00:00:00Z`)) / (365.2425 * 86400_000));
  if (age < 16) throw new Error("AGE_RESTRICTED");
}

export async function verifyTurnstile(token: string): Promise<void> {
  const secret = getRuntimeEnv("TURNSTILE_SECRET");
  const expectedHostnames = new Set(
    (getRuntimeEnv("TURNSTILE_HOSTNAMES") ?? "")
      .split(",")
      .map((hostname) => hostname.trim())
      .filter(Boolean),
  );
  if (!secret || expectedHostnames.size === 0) {
    throw new Error("Application verification is unavailable.");
  }
  let result: { success?: boolean; action?: string; hostname?: string };
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret, response: token }),
    });
    if (!response.ok) throw new Error(`siteverify ${response.status}`);
    result = await response.json();
  } catch {
    throw new Error("Application verification failed.");
  }
  if (
    !result.success ||
    result.action !== "tutor_application" ||
    !result.hostname ||
    !expectedHostnames.has(result.hostname)
  ) {
    throw new Error("Application verification failed.");
  }
}

/**
 * Issue #718: the full single-page intake is back as the tutor path at
 * /join. One submission stores the whole application (matching data,
 * grades, bio, availability answers) and publishes the card straight away
 * through the SAME #310 path the 60-second sheet used, so the contact
 * scans, the join-request archive and the post-submit verification flow
 * all keep working unchanged. Availability answers ride along in the
 * client after publish (owner-scoped RPCs) — see ApplicationForm.
 */
export const submitTutorApplication = createServerFn({ method: "POST" })
  // #214: the acceptance row references auth.users(id), so the submit must
  // carry the applicant's session (the /join page sits behind the
  // _authenticated layout, so this never blocks a legitimate applicant).
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    // #214: validate the terms gate FIRST so a missing/unchecked checkbox is
    // rejected before any application field is even parsed.
    TermsGateInput.parse(input);
    const parsed = tutorApplicationSchema.parse(input);
    const locality = LocalityInput.parse(input);
    return { ...parsed, city: locality.city, timeZone: locality.timeZone };
  })
  .handler(async ({ data, context }) => {
    const { turnstileToken, ...application } = data;

    // #522 age tier (defence in depth with complete_onboarding).
    await assertTutorAge(context.userId);
    await verifyTurnstile(turnstileToken);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userResult, error: userError } = await supabaseAdmin.auth.admin.getUserById(
      context.userId,
    );
    const accountEmail = userResult?.user?.email;
    if (userError || !accountEmail) throw new Error("Your account has no email address.");
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("display_name, handle, phone")
      .eq("id", context.userId)
      .maybeSingle();

    // The publish RPC keys the card's email lock on the STORED application
    // email, and the tutor types that address (the field used to be pinned to
    // the account email, which locked anyone whose contact address differs
    // from their sign-in address out of their own card). The typed value wins;
    // the account email is only the fallback when it arrives blank.
    const submittedEmail =
      typeof application.email === "string" ? application.email.trim().toLowerCase() : "";
    const email = submittedEmail || accountEmail.trim().toLowerCase();

    // Issue #319: build the stored payload. The application row keeps the
    // whole application as jsonb (`data`), so this mapping is what downstream
    // readers (admin join-requests, staff desk) see:
    // - hourlyRate (legacy, NOT NULL, still read by legacy surfaces) becomes
    //   the card floor: Math.min of the two base rates (schema guarantees at
    //   least one is set per the format rules).
    // - onlineRate/inpersonRate are blanked when the format excludes them.
    // - rateRows are stored as the normalized output (empty rows dropped,
    //   half-filled rows already rejected by the schema).
    // - travelNote is blanked unless the in-person rate is set.
    const baseRates = [application.onlineRate, application.inpersonRate].filter(
      (rate): rate is number => typeof rate === "number",
    );
    const normalizedRateRows = normalizeTutorRateRows(application.rateRows);
    const storedApplication = {
      ...application,
      email,
      hourlyRate: baseRates.length > 0 ? String(Math.min(...baseRates)) : "",
      onlineRate: application.format === "Face to face" ? null : application.onlineRate,
      inpersonRate: application.format === "Online" ? null : application.inpersonRate,
      rateRows: normalizedRateRows.ok ? normalizedRateRows.rows : [],
      travelNote: application.format === "Online" ? "" : application.travelNote,
    };
    const { storeTutorApplication } = await import("./tutor-application.server");
    const { id } = await storeTutorApplication(storedApplication);

    // Issue #214: record WHICH terms version the applicant accepted, tagged
    // by how they arrived, through a referrer link (?ref=) the surface is
    // referral_signup, otherwise plain signup. Recorded AFTER the application
    // insert succeeds (subject_id = application id) and BEFORE the card is
    // published; the insert is fail-closed, so an acceptance that was never
    // recorded can never let a card go live.
    const { recordTermsAcceptance } = await import("@/features/legal/terms-acceptance.server");
    await recordTermsAcceptance({
      userId: context.userId,
      surface: referralSurfaceFor(application.referralCode),
      subjectId: id,
    });

    // Issue #310: publish the card immediately. Everything above this line
    // (zod schema incl. the server-side contact filter on every field that
    // maps onto the live card, Turnstile) has already gated the submission
    // BEFORE the row was stored, so a card is only ever published from a
    // fully valid application. publishTutorCardFromApplication scans the
    // mapped text again and publishes inside one transaction; a second
    // submit for the same email reuses (and refreshes) that card.
    const published = await publishTutorCardFromApplication(id);

    // Ownership: confirm_tutor_claim only links a card when the application
    // email equals the caller's ACCOUNT email. With a typed email that check
    // can legitimately fail, and a tutor whose contact address differs from
    // their sign-in address would end up with a live card they cannot manage.
    // A card this very request CREATED has no other owner (reused === false),
    // so linking it to the submitting account is unambiguous — the content is
    // this account's own application. A REUSED card belongs to whoever owns it
    // today, so it keeps the claim / staff-review path untouched.
    const { error: claimError } = await context.supabase.rpc("confirm_tutor_claim", {
      p_tutor_id: published.tutorId,
    });
    if (claimError) {
      if (published.reused) {
        console.warn("[submit-tutor-application] claim failed:", claimError.message);
      } else {
        const { data: owned, error: linkError } = await supabaseAdmin
          .from("tutors")
          .update({ user_id: context.userId, claimed_at: new Date().toISOString() })
          .eq("id", published.tutorId)
          .is("user_id", null)
          .select("id")
          .maybeSingle();
        if (linkError || !owned) {
          console.warn(
            "[submit-tutor-application] card link failed:",
            linkError?.message ?? claimError.message,
          );
        } else {
          const { error: roleError } = await supabaseAdmin
            .from("user_roles")
            .upsert(
              { user_id: context.userId, role: "tutor" },
              { onConflict: "user_id,role", ignoreDuplicates: true },
            );
          if (roleError) {
            console.warn("[submit-tutor-application] tutor role failed:", roleError.message);
          }
        }
      }
    }

    // Issue #718: gender re-attached from the quick sheet; the card mapper
    // has no gender column, so it lands directly on the card row.
    if (application.gender !== "prefer_not_to_say") {
      const { error: genderError } = await supabaseAdmin
        .from("tutors")
        .update({ gender: application.gender })
        .eq("id", published.tutorId);
      if (genderError)
        console.warn("[submit-tutor-application] gender failed:", genderError.message);
    }

    // Issue #798: city / locality and the confirmed IANA time zone land
    // directly on the tutor row (the card mapper has no locality columns).
    // Only the fields the application actually carried are written.
    // #798 AC-9: write the canonical `timezone` column, not the legacy
    // `time_zone` the intake used to target — scheduling, the settings picker
    // and the CHECK constraint all read `timezone`, so the old target silently
    // dropped a confirmed zone.
    // Issue #798 AC-2: the optional matching chips ride in the SAME update as
    // locality. Each selection is re-sanitized against the canonical option
    // lists (zod only checked the shape), and an empty selection is omitted
    // rather than written: re-submitting the join form must never clear chips
    // the settings editor already stored.
    const tutoringStyles = sanitizeChips(application.tutoringStyles, STYLE_OPTIONS, MAX_STYLES);
    const studentFit = sanitizeChips(application.studentFit, FIT_OPTIONS, MAX_FIT);
    const syllabusTags = sanitizeChips(application.syllabusTags, TAG_OPTIONS, MAX_TAGS);
    const chipsUpdate: {
      tutoring_styles?: string[];
      student_fit?: string[];
      syllabus_tags?: string[];
    } = {};
    if (tutoringStyles.length > 0) chipsUpdate.tutoring_styles = tutoringStyles;
    if (studentFit.length > 0) chipsUpdate.student_fit = studentFit;
    if (syllabusTags.length > 0) chipsUpdate.syllabus_tags = syllabusTags;

    const localityUpdate = localityPatch({
      city: application.city,
      timeZone: application.timeZone,
    });
    const tutorUpdate = { ...localityUpdate, ...chipsUpdate };
    if (Object.keys(tutorUpdate).length > 0) {
      const { error: localityError } = await asAdminDb(supabaseAdmin)
        .from<{ id: string }>("tutors")
        .update(tutorUpdate)
        .eq("id", published.tutorId);
      if (localityError) {
        console.warn("[submit-tutor-application] locality/chips failed:", localityError.message);
      }
    }

    // Backfill the account phone from the intake answer (same as the quick
    // sheet did); the onboarding gate normally collects it first.
    const phone = profile?.phone?.trim() || application.phone;
    if (phone && phoneIsValid(phone) && !profile?.phone) {
      const { error: phoneError } = await supabaseAdmin
        .from("profiles")
        .update({ phone })
        .eq("id", context.userId);
      if (phoneError) console.warn("[submit-tutor-application] phone failed:", phoneError.message);
    }

    // Issue #358: a reused card that staff have since unpublished is NOT
    // live, skip the "your card is live" email and say so in the result.
    if (published.published) {
      await sendCardLiveEmail({
        email: published.email,
        name: published.name,
        tutorCode: published.tutorCode,
      });
    }

    // Issue #189: the WhatsApp activation message names this reference so the
    // team can match the chat thread to the stored application row.
    return {
      ok: true as const,
      applicationId: id,
      tutorCode: published.tutorCode,
      tutorId: published.tutorId,
      published: published.published,
      handle: profile?.handle ?? null,
    };
  });
