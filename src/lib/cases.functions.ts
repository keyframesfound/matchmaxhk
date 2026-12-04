import { parentTrustByCase, type ParentTrust, type TrustDb } from "@/features/cases/parent-trust";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { scrcPreferenceApplies } from "@/features/trust/safety-attestation";

import { mergeCaseTags } from "@/features/tutors/profile-tags";
import { SEN_CATEGORY_OPTIONS } from "@/features/tutors/sen";
import {
  buildVerticalInsert,
  normalizeFunnelLevel,
  SECONDARY_BANDS,
  storedStudentLevel,
} from "@/features/cases/case-verticals";
import { FEE_TERMS_VERSION } from "@/features/legal/terms";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAccountActive } from "@/lib/account-status-enforcement";
import { ownedChildIdOrNull } from "@/features/children/children";
import { parseWhoFor, type WhoFor } from "@/features/cases/learner-context";
import { selectRows } from "@/features/cases/desk-db";
import { asAdminDb } from "@/features/materials/storage-helpers";
import {
  TARGET_PATHWAY_LABELS,
  TUTOR_BACKGROUND_LABELS,
  enforceCaseTierConsistency,
} from "@/features/cases/case-options";
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES } from "@/lib/money";
import { sanitizeCaseFreeText } from "@/lib/contact-filter";
import { screenCaseRequest } from "@/features/trust/safety-screen";
import { assessPrematchRisk } from "@/features/cases/prematch-risk";
import { buildCaseTitle as buildStructuredTitle } from "@/features/cases/case-title";
import { DUPLICATE_SUBJECT_ERROR_PREFIX } from "@/features/cases/trial-lock";
import type { TablesInsert } from "@/integrations/supabase/types";

/**
 * #412 E: parent B2C triage routing. Exported for the vitest suite. A
 * third-party engager (an organisation contracting through a parent form) or
 * any non-tutoring household/staff duty puts the request on compliance_hold
 * instead of the normal `new` desk queue.
 */
export function parentTriageStatus(triage: {
  engager: "myself_child" | "organisation_third_party";
  nonTutoringDuties: "no" | "yes";
}): "new" | "compliance_hold" {
  if (triage.engager === "organisation_third_party") return "compliance_hold";
  if (triage.nonTutoringDuties === "yes") return "compliance_hold";
  return "new";
}

const phoneRegex = /^[+(\d][\d\s()./+-]{4,19}\d$/;

const CaseRequestInput = z
  .object({
    requesterType: z.enum(["parent", "student"]),
    // Issue #437: demographics live on the case, never the account.
    whoFor: z.enum(["my_child", "myself", "someone_else"]),
    // Issue #459: the child sub-profile this request is for (my_child only).
    studentId: z.string().uuid().optional().nullable(),
    studentGender: z.enum(["female", "male", "prefer_not_to_say"]),
    // Case-level hard tutor gender preference (board dims Apply on mismatch).
    tutorGenderPreference: z.enum(["any", "male", "female"]).default("any"),
    // #782 §2.2: soft SCRC preference (re-checked server-side below).
    preferScrcTutor: z.boolean().default(false),
    parentName: z.string().trim().min(1, "Name is required.").max(80),
    contactPhone: z.string().trim().regex(phoneRegex, "Please enter a valid phone number."),
    supportType: z.enum(["subject_tutoring", "admissions"]),
    // Issue #190: the level-first funnel. The academic level drives the
    // vertical columns (academic_tier + uni/K fields) at save time.
    academicLevel: z.enum(["Kindergarten", "Primary", "Secondary", "University"]),
    secondaryBand: z.enum(SECONDARY_BANDS).optional().nullable(),
    uniField: z.string().trim().max(80).optional().nullable(),
    uniName: z.string().trim().max(120).optional().nullable(),
    uniProgram: z.string().trim().max(120).optional().nullable(),
    uniCourseCodes: z.string().trim().max(2000).optional().nullable(),
    kindergartenTopics: z.array(z.string().trim().min(1).max(80)).max(20).optional().nullable(),
    // "Admissions" for the admissions path; the chosen curriculum otherwise.
    curriculum: z.string().trim().max(40).optional().nullable(),
    subjects: z.array(z.string().trim().min(1).max(120)).max(4),
    // Issue #311: parent-picked preset tags, max five (the preset
    // allowlist + dedupe/contact gating runs in mergeCaseTags at save
    // time, one tag table shared with tutor profile tags; non-preset
    // input from a crafted payload is dropped, never published).
    tags: z.array(z.string().trim().min(1).max(30)).max(5).optional().nullable(),
    specificComponent: z.string().trim().max(80).optional().nullable(),
    instructionLanguage: z
      .array(z.enum(["english_only", "cantonese", "mandarin", "any"]))
      .max(5)
      .optional()
      .nullable(),
    schoolType: z.string().trim().max(80).optional().nullable(),
    // Path B: admissions (null for subject tutoring)
    targetPathway: z.enum(["ucas_uk", "us_admissions", "hk_jupas", "tests"]).optional().nullable(),
    targetSchool: z.string().trim().max(120).optional().nullable(),
    interviewTest: z
      .enum(["Medicine MMI", "Oxbridge", "IELTS", "SAT", "UCAT", "ISAT"])
      .optional()
      .nullable(),
    // Shared
    year: z.string().trim().max(40).optional().nullable(),
    schoolName: z.string().trim().max(120).optional().nullable(),
    mode: z.enum(["online", "offline", "both", "no_pref"]),
    district: z.string().trim().max(80).optional().nullable(),
    budgetMin: z.number().int().min(0).max(100000).optional().nullable(),
    budgetMax: z.number().int().min(0).max(100000).optional().nullable(),
    // Issue #112: native budget currency. The public form stays HKD-only
    // until #114 ships the selector; the API already accepts the field.
    budgetCurrency: z.enum(SUPPORTED_CURRENCIES).optional(),
    tutorBackground: z.enum(["uni_student", "official_examiner", "any"]),
    // Issue #199: SEN support requirements. Categories use the shared
    // HK-common vocabulary; details stay off the public board (see
    // PUBLIC_CASE_COLUMNS) and are only used for matching.
    senRequired: z.boolean().default(false),
    senCategories: z
      .array(z.enum(SEN_CATEGORY_OPTIONS))
      .max(SEN_CATEGORY_OPTIONS.length)
      .default([]),
    senDetails: z.string().trim().max(2000).optional().nullable(),
    // Issue #423 (sections 2+3): structured package fields, hard dropdowns
    // on the form, rendered on the board card (fee pill / students / rate
    // unit suffix). Defaults match the DB column defaults.
    packageType: z.enum(["ongoing_1_5", "short_20", "pro_bono"]).default("ongoing_1_5"),
    // #548: private pro-bono / reduced-rate request. Visible ONLY to the
    // matched tutor + staff; never rendered on public surfaces.
    proBonoRequest: z.boolean().default(false),
    proBonoNote: z.string().trim().max(500).optional().nullable(),
    studentCount: z.number().int().min(1).max(5).default(1),
    rateUnit: z.enum(["hr", "lesson", "month"]).default("hr"),
    // Issue #391: class format preference (1-on-1 only / open to group /
    // either). Nullable on the column; legacy clients omit it.
    classFormat: z.enum(["one_on_one_only", "open_to_group", "either"]).optional().nullable(),
    // Issue #423: the public client note is capped at 500 chars and piped
    // through stripContactDetails (sanitizeCaseFreeText) at save time.
    notes: z.string().trim().max(500).optional().nullable(),
    // #656 intake restore (all optional; older clients keep the defaults).
    sessionsPerWeek: z.number().int().min(1).max(7).optional(),
    sessionLengthMinutes: z.number().int().min(30).max(240).optional(),
    startTiming: z.enum(["asap", "two_weeks", "one_month", "flexible"]).optional().nullable(),
    scheduleMode: z.enum(["flexible", "specific"]).optional().nullable(),
    scheduleSlots: z
      .array(
        z.object({
          day: z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]),
          period: z.enum(["morning", "afternoon", "evening"]),
        }),
      )
      .max(21)
      .optional(),
    scheduleNote: z.string().trim().max(200).optional().nullable(),
    locationEstate: z.string().trim().max(80).optional().nullable(),
    learnerNickname: z.string().trim().max(40).optional().nullable(),
    // Issue #412 E: parent B2C compliance triage, a third-party engager or
    // non-tutoring/staff duties drops the request into compliance_hold.
    triage: z.object({
      engager: z.enum(["myself_child", "organisation_third_party"]),
      nonTutoringDuties: z.enum(["no", "yes"]),
    }),
    // #815 §2.11 lane B: an organisation referral slug on a normal B2C case.
    // Resolved server-side; an unknown or inactive slug is ignored.
    referredByOrgSlug: z.string().trim().max(80).optional(),
    termsAck: z.literal(true),
    // Issue #253 (F2): the matching-fee agreement (fee-2026-10) is a
    // separate, mandatory checkbox; the version is recorded server-side.
    feeTermsAck: z.literal(true),
    website: z.string().max(0).optional().nullable(),
    elapsedMs: z.number().int(),
    // #891: the tutor card the parent came from (?tutor=MM-T###), so the
    // funnel can record tutor_requested. Never shown to anyone else.
    tutorCode: z
      .string()
      .trim()
      .regex(/^MM-T\d{1,6}$/i)
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    if (!data.curriculum) {
      ctx.addIssue({ code: "custom", path: ["curriculum"], message: "Curriculum is required." });
    }
    if (data.supportType === "subject_tutoring") {
      if (data.subjects.length === 0) {
        ctx.addIssue({ code: "custom", path: ["subject1"], message: "Subject is required." });
      }
      if (!data.instructionLanguage || data.instructionLanguage.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["instructionLanguage"],
          message: "Instruction language is required.",
        });
      }
    } else {
      if (!data.targetPathway) {
        ctx.addIssue({
          code: "custom",
          path: ["targetPathway"],
          message: "Target pathway is required.",
        });
      }
      if (!data.interviewTest) {
        ctx.addIssue({
          code: "custom",
          path: ["interviewTest"],
          message: "Interview / test is required.",
        });
      }
    }
    if (data.mode !== "online" && !data.district) {
      ctx.addIssue({ code: "custom", path: ["district"], message: "MTR station is required." });
    }
    if (
      data.budgetMin !== null &&
      data.budgetMin !== undefined &&
      data.budgetMax !== null &&
      data.budgetMax !== undefined &&
      data.budgetMin > data.budgetMax
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["budgetMax"],
        message: "Min budget cannot exceed max budget.",
      });
    }
  });

export type CaseRequestPayload = z.infer<typeof CaseRequestInput>;

export type PublicCaseBoardItem = {
  /** #552: aggregated, threshold-gated; never carries the parent's identity. */
  parentTrust?: ParentTrust | null;
  id: string;
  caseCode: string;
  title: string;
  description: string | null;
  subjects: string[];
  studentLevel: string;
  // Issue #190: vertical columns (safe subset, no contact data).
  academicTier: string | null;
  uniField: string | null;
  uniName: string | null;
  uniProgram: string | null;
  uniCourseCodes: string | null;
  kindergartenFocus: string[];
  examSystem: string | null;
  district: string | null;
  mode: "online" | "in_person" | "either";
  sessionsPerWeek: number;
  sessionLengthMinutes: number;
  languageOfInstruction: string | null;
  tutorBackground: string | null;
  specificComponent: string | null;
  targetSchool: string | null;
  tags: string[];
  senRequired: boolean;
  senCategories: string[];
  preferredGender: "any" | "male" | "female";
  // Issue #459 §E: parent-managed vs independent-student booking. Display
  // only; never identifies the student.
  whoFor: WhoFor | null;
  startTiming: string | null;
  /** #656: coarse estate / building and soft schedule prefs. */
  locationEstate: string | null;
  scheduleMode: "flexible" | "specific" | null;
  scheduleSlots: { day: string; period: string }[];
  // Issue #423 (sections 2+3): structured package fields, display only,
  // never contact data.
  packageType: "ongoing_1_5" | "short_20" | "pro_bono";
  // #552: raw column; read it through resolveCaseType().
  caseType: string | null;
  studentCount: number;
  rateUnit: "hr" | "lesson" | "month";
  // Issue #443: display-safe short-package inputs — power the package-total
  // payout block. short_case_fee / short_case_confirmed_by are INTERNAL and
  // deliberately NOT whitelisted here.
  isShortCase: boolean;
  scheduledLessonCount: number | null;
  hoursPerLesson: number | null;
  budgetCurrency: string;
  budgetMin: number | null;
  budgetMax: number | null;
  budgetMinHkd: number | null;
  budgetMaxHkd: number | null;
  boardPublishedAt: string | null;
  createdAt: string;
  /**
   * #815 §2.11 lane A: the case is a centre's own overflow student — the org
   * pays the educator a net rate off-platform and never pays a matching fee.
   */
  b2b: boolean;
  // The off-platform net rate is negotiated payroll data (centre-case.functions
  // .ts: "Never published") and is deliberately absent from this payload;
  // tutor-facing reads go through getCaseNetRateHkd.
  // Issues #412 / #423 B2B slice: verified centre identity on centre cases
  // (null on parent cases). verified = org status "active" post BR review.
  // #582 3-stage reveal: the full name only leaves the server once the
  // viewer has accepted the lead (applied / matched); pre-accept responses
  // carry name: null unless the centre opted into a light public name —
  // the UI renders "Verified Centre Partner" instead.
  centre: {
    name: string | null;
    slug: string | null;
    verified: boolean;
    orgType: string | null;
  } | null;
  // #412 E: read-only screening summary shown to tutors on centre cases —
  // contracting entity, service nature, zero-admin-duty verification and the
  // proposed rate/split. Never exposed for parent cases.
  screening: {
    contractingEntity: string | null;
    feeStructure: string | null;
    feeAmount: string | null;
    feeOpenToCounter: boolean;
    premisesProvider: string | null;
    scopeDescription: string | null;
    adminDutiesVerified: boolean;
    methodologyOwner: string | null;
    otherClientsAllowed: string | null;
    substitutionAllowed: string | null;
  } | null;
};

const PUBLIC_CASE_COLUMNS =
  "id, case_code, title, description, subjects, student_level, academic_tier, uni_field, uni_name, uni_program, uni_course_codes, kindergarten_focus, exam_system, district, location_estate, schedule_mode, schedule_slots, mode, sessions_per_week, session_length_minutes, language_of_instruction, tutor_background, specific_component, target_school, tags, sen_required, sen_categories, preferred_gender, who_for, start_timing, package_type, student_count, rate_unit, is_short_case, scheduled_lesson_count, budget_currency, budget_min, budget_max, budget_min_hkd, budget_max_hkd, board_published_at, created_at, case_type, overflow_lane, compliance_triage, organizations!organisation_id(name, slug, status, org_type, show_public_name)";

// Never contact_name / contact_phone / student_school / student_grade_current.
// sen_details is also withheld: the board is public and the free-text needs
// details can identify the student, matching reads it via admin surfaces.
function mapPublicCaseRow(
  row: Record<string, unknown>,
  opts: { centreReveal?: boolean } = {},
): PublicCaseBoardItem {
  return {
    id: row.id as string,
    caseCode: row.case_code as string,
    title: row.title as string,
    description: (row.description as string | null) ?? null,
    subjects: (row.subjects as string[] | null) ?? [],
    studentLevel: row.student_level as string,
    // Issue #190: tolerant reads, legacy rows have nulls here and derive
    // the tier client-side via caseAcademicTier(studentLevel).
    academicTier: (row.academic_tier as string | null) ?? null,
    uniField: (row.uni_field as string | null) ?? null,
    uniName: (row.uni_name as string | null) ?? null,
    uniProgram: (row.uni_program as string | null) ?? null,
    uniCourseCodes: (row.uni_course_codes as string | null) ?? null,
    kindergartenFocus: Array.isArray(row.kindergarten_focus)
      ? (row.kindergarten_focus as unknown[]).filter(
          (value): value is string => typeof value === "string",
        )
      : [],
    examSystem: (row.exam_system as string | null) ?? null,
    district: (row.district as string | null) ?? null,
    locationEstate: (row.location_estate as string | null) ?? null,
    scheduleMode:
      row.schedule_mode === "specific" || row.schedule_mode === "flexible"
        ? (row.schedule_mode as "flexible" | "specific")
        : null,
    scheduleSlots: Array.isArray(row.schedule_slots)
      ? (row.schedule_slots as { day?: unknown; period?: unknown }[])
          .filter((x) => typeof x?.day === "string" && typeof x?.period === "string")
          .map((x) => ({ day: x.day as string, period: x.period as string }))
      : [],
    mode: row.mode as "online" | "in_person" | "either",
    sessionsPerWeek: (row.sessions_per_week as number | null) ?? 1,
    sessionLengthMinutes: (row.session_length_minutes as number | null) ?? 60,
    languageOfInstruction: (row.language_of_instruction as string | null) ?? null,
    tutorBackground: (row.tutor_background as string | null) ?? null,
    specificComponent: (row.specific_component as string | null) ?? null,
    targetSchool: (row.target_school as string | null) ?? null,
    tags: (row.tags as string[] | null) ?? [],
    senRequired: row.sen_required === true,
    senCategories: Array.isArray(row.sen_categories)
      ? (row.sen_categories as string[]).filter(
          (value): value is string => typeof value === "string",
        )
      : [],
    preferredGender: (row.preferred_gender as "any" | "male" | "female") ?? "any",
    whoFor: parseWhoFor(row.who_for),
    startTiming: (row.start_timing as string | null) ?? null,
    // Issue #423: tolerant reads, every legacy row predating the migration
    // carries the same defaults the DB columns were added with.
    caseType: (row.case_type as string | null) ?? null,
    // #815 §2.11: lane A overflow flag. Tolerant read — every legacy row has
    // no lane. The net rate is payroll data and never maps onto this payload.
    b2b: row.overflow_lane === "centre_overflow",
    packageType:
      row.package_type === "short_20" || row.package_type === "pro_bono"
        ? row.package_type
        : "ongoing_1_5",
    studentCount:
      typeof row.student_count === "number" &&
      Number.isInteger(row.student_count) &&
      row.student_count >= 1
        ? row.student_count
        : 1,
    rateUnit: row.rate_unit === "lesson" || row.rate_unit === "month" ? row.rate_unit : "hr",
    // Issue #443: tolerant reads — legacy rows predate the columns. The
    // display inputs are the ONLY short-case fields on the public whitelist;
    // the fee snapshot + confirmation source stay internal.
    isShortCase: row.is_short_case === true,
    scheduledLessonCount:
      typeof row.scheduled_lesson_count === "number" &&
      Number.isInteger(row.scheduled_lesson_count) &&
      row.scheduled_lesson_count >= 1 &&
      row.scheduled_lesson_count <= 5
        ? row.scheduled_lesson_count
        : null,
    // #443 duration lock: hours derive from the EXISTING session_length_minutes
    // (selected above) — never a stored hours column. Only meaningful while the
    // row is a flagged short package with a legal count.
    hoursPerLesson:
      row.is_short_case === true &&
      typeof row.session_length_minutes === "number" &&
      Number(row.session_length_minutes) > 0
        ? Number(row.session_length_minutes) / 60
        : null,
    budgetCurrency: (row.budget_currency as string) ?? "HKD",
    budgetMin: (row.budget_min as number | null) ?? null,
    budgetMax: (row.budget_max as number | null) ?? null,
    budgetMinHkd: (row.budget_min_hkd as number | null) ?? null,
    budgetMaxHkd: (row.budget_max_hkd as number | null) ?? null,
    boardPublishedAt: (row.board_published_at as string | null) ?? null,
    createdAt: row.created_at as string,
    // Issues #412 / #423: centre identity via the organisations embed —
    // parent rows have no organisation link and map to null.
    centre: (() => {
      const org = row.organizations as
        | {
            name?: string;
            slug?: string;
            status?: string;
            org_type?: string;
            show_public_name?: boolean;
          }
        | null
        | undefined;
      if (!org?.name) return null;
      // #582 3-stage reveal: pre-accept responses strip name + slug unless
      // the centre opted into a light public name; the UI renders the
      // "Verified Centre Partner" label instead. Contact fields never ship.
      const reveal = opts.centreReveal === true || org.show_public_name === true;
      return {
        name: reveal ? org.name : null,
        slug: reveal ? (org.slug ?? null) : null,
        verified: org.status === "active",
        orgType: org.org_type ?? null,
      };
    })(),
    // #412 E: the tutor-facing screening summary, centre triage answers
    // only, and only the fields the issue sanctions showing.
    screening: (() => {
      const triage = row.compliance_triage as Record<string, unknown> | null;
      if (!triage || triage.scope !== "centre") return null;
      return {
        contractingEntity: (triage.contractingEntity as string | null) ?? null,
        feeStructure: (triage.feeStructure as string | null) ?? null,
        feeAmount: (triage.feeAmount as string | null) ?? null,
        feeOpenToCounter: triage.feeOpenToCounter === true,
        premisesProvider: (triage.premisesProvider as string | null) ?? null,
        scopeDescription: (triage.scopeDescription as string | null) ?? null,
        adminDutiesVerified: triage.adminDutiesRequired === "no",
        methodologyOwner: (triage.methodologyOwner as string | null) ?? null,
        otherClientsAllowed: (triage.otherClientsAllowed as string | null) ?? null,
        substitutionAllowed: (triage.substitutionAllowed as string | null) ?? null,
      };
    })(),
  };
}

// Public board read: admin client + explicit safe columns only
// Also returns the MatchMax WhatsApp number so Apply links render server-side.
export const getPublicCaseBoard = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [casesResult, settingsResult] = await Promise.all([
    supabaseAdmin
      .from("tutoring_cases")
      .select(PUBLIC_CASE_COLUMNS)
      .not("board_published_at", "is", null)
      .not("status", "in", "(matched,closed,rejected,compliance_hold,released)")
      .order("board_published_at", { ascending: false })
      .limit(60),
    supabaseAdmin.from("app_settings").select("value").eq("key", "whatsapp_number").maybeSingle(),
  ]);
  if (casesResult.error) throw new Error(casesResult.error.message);
  // The mapper reads untrusted JSONB columns (schedule_slots,
  // compliance_triage) defensively, so rows are widened before mapping.
  const rows = (casesResult.data ?? []) as unknown as Array<Record<string, unknown>>;
  const settingsValue = settingsResult.data?.value;
  const items = rows.map((r) => mapPublicCaseRow(r));
  const trust = await parentTrustByCase(
    supabaseAdmin as unknown as TrustDb,
    items.map((item) => item.id),
  ).catch((error: unknown) => {
    console.warn("[case-board] parent trust unavailable:", error);
    return new Map<string, ParentTrust>();
  });
  return {
    items: items.map((item) => ({ ...item, parentTrust: trust.get(item.id) ?? null })),
    whatsappNumber: typeof settingsValue === "string" ? settingsValue.trim() : "",
  };
});

// Single public case detail, same safe columns as the board.
// #582: viewer-aware centre reveal — Stage 1 (pre-accept) masks the centre
// name server-side; Stage 2+ (the viewer already applied to or matches the
// case) sees the full name. The caller is always signed in (the route is
// _authenticated), so the middleware resolves the viewer.
export const getPublicCaseByCode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ caseCode: z.string().trim().min(1).max(40) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [caseResult, settingsResult] = await Promise.all([
      supabaseAdmin
        .from("tutoring_cases")
        .select(`${PUBLIC_CASE_COLUMNS}, matched_tutor_id`)
        .eq("case_code", data.caseCode)
        .not("board_published_at", "is", null)
        .not("status", "in", "(matched,closed,rejected,compliance_hold,released)")
        .maybeSingle(),
      supabaseAdmin.from("app_settings").select("value").eq("key", "whatsapp_number").maybeSingle(),
    ]);
    if (caseResult.error) throw new Error(caseResult.error.message);
    const row = caseResult.data as Record<string, unknown> | null;
    if (!row) return null;
    const settingsValue = settingsResult.data?.value;

    // Stage 2+: reveal the full centre name once this viewer has accepted
    // the lead — any live application, or they ARE the matched tutor.
    let centreReveal = false;
    if (row.organizations) {
      // RLS-deny tables go through the service-role wrapper (case_applications
      // has no authenticated grant, matching applications.functions.ts).
      const db = asAdminDb(supabaseAdmin);
      const tutors = await selectRows<{ id: string }>(db, "tutors", "id", [
        { col: "user_id", op: "eq", value: context.userId },
      ]);
      const tutorId = tutors[0]?.id ?? null;
      const isMatched =
        typeof row.matched_tutor_id === "string" && row.matched_tutor_id === tutorId;
      let hasApplication = false;
      if (tutorId) {
        const apps = await selectRows<{ id: string }>(db, "case_applications", "id", [
          { col: "case_id", op: "eq", value: row.id as string },
          { col: "tutor_id", op: "eq", value: tutorId },
        ]);
        hasApplication = apps.length > 0;
      }
      centreReveal = isMatched || hasApplication;
    }

    const item = mapPublicCaseRow(row, { centreReveal });
    const trust = await parentTrustByCase(supabaseAdmin as unknown as TrustDb, [item.id]).catch(
      (error: unknown) => {
        console.warn("[case-detail] parent trust unavailable:", error);
        return new Map<string, ParentTrust>();
      },
    );
    return {
      item: { ...item, parentTrust: trust.get(item.id) ?? null },
      whatsappNumber: typeof settingsValue === "string" ? settingsValue.trim() : "",
    };
  });

/**
 * #815 §2.11 lane A: the centre's negotiated net rate is private payroll data
 * ("Never published", see centre-case.functions.ts) and must never ride along
 * on a board payload. This is its only reader: signed-in tutors only, resolved
 * server-side from tutors.user_id = the caller, so an anonymous or non-tutor
 * viewer gets null instead of another party's rate.
 */
export const getCaseNetRateHkd = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth, requireAccountActive])
  .inputValidator((data: unknown) =>
    z.object({ caseCode: z.string().trim().min(1).max(40) }).parse(data),
  )
  .handler(async ({ data, context }): Promise<{ netRateHkd: number | null }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tutors = await selectRows<{ id: string }>(asAdminDb(supabaseAdmin), "tutors", "id", [
      { col: "user_id", op: "eq", value: context.userId },
    ]);
    if (!tutors[0]?.id) return { netRateHkd: null };

    const { data: row, error } = await supabaseAdmin
      .from("tutoring_cases")
      .select("net_rate_hkd, overflow_lane")
      .eq("case_code", data.caseCode)
      .not("board_published_at", "is", null)
      .not("status", "in", "(matched,closed,rejected,compliance_hold,released)")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row || row.overflow_lane !== "centre_overflow") return { netRateHkd: null };
    return {
      netRateHkd:
        typeof row.net_rate_hkd === "number" && Number.isFinite(row.net_rate_hkd)
          ? row.net_rate_hkd
          : null,
    };
  });

function buildCaseTitle(data: CaseRequestPayload): string {
  const level = data.year?.trim() || "";
  const subjectPart = data.subjects.slice(0, 2).join(", ");
  const extra = data.subjects.length > 2 ? ` +${data.subjects.length - 2} more` : "";
  if (data.supportType === "admissions") {
    const bits = [
      TARGET_PATHWAY_LABELS[data.targetPathway ?? ""] ?? "",
      data.targetSchool?.trim() || data.interviewTest || "",
      subjectPart ? `${subjectPart}${extra}` : "",
    ].filter(Boolean);
    const label = bits.length ? bits.join(" · ") : "University admissions";
    return level ? `${level}: ${label}` : label;
  }
  if (!subjectPart) return level || "Tutor request";
  return level ? `${level}: ${subjectPart}${extra}` : `${subjectPart}${extra}`;
}

// Delivered-mode form values -> case_mode enum.
const MODE_TO_DB: Record<string, "online" | "in_person" | "either"> = {
  online: "online",
  offline: "in_person",
  both: "either",
  no_pref: "either",
};

// Instruction-language form tokens -> legacy tokens the tutor-matching
// function (match_tutors_for_case) already understands.
const LANGUAGE_TO_DB: Record<string, string> = {
  english_only: "en",
  cantonese: "zh-HK",
  mandarin: "zh-HK",
  any: "either",
};

// Multi-select tokens -> the single legacy DB token. One distinct language
// family wins; any mix (or empty) falls back to "either".
function instructionLanguageToDb(tokens: string[] | null | undefined): string {
  const langs = new Set<string>();
  for (const token of tokens ?? []) {
    const mapped = LANGUAGE_TO_DB[token];
    if (mapped) langs.add(mapped);
  }
  if (langs.size !== 1) return "either";
  return langs.values().next().value ?? "either";
}

// Standardized tags that map this request onto tutor-profile vocabulary
// ("Subjects Taught" and "Achievements and Experiences") for Case Cards.
function buildCaseTags(data: CaseRequestPayload): string[] {
  const tags = new Set<string>();
  for (const subject of data.subjects) tags.add(subject.trim());
  if (data.specificComponent && data.specificComponent !== "None") {
    tags.add(data.specificComponent.trim());
  }
  const backgroundLabel = TUTOR_BACKGROUND_LABELS[data.tutorBackground ?? ""];
  if (backgroundLabel && data.tutorBackground !== "any") tags.add(backgroundLabel);
  if (data.supportType === "admissions") {
    const pathwayLabel = TARGET_PATHWAY_LABELS[data.targetPathway ?? ""];
    if (pathwayLabel) tags.add(pathwayLabel);
    if (data.interviewTest) tags.add(data.interviewTest);
  }
  return Array.from(tags)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 8);
}

// Each phone number can create at most 5 case requests in total.
const MAX_REQUESTS_PER_PHONE = 5;

export const submitCaseRequest = createServerFn({ method: "POST" })
  // Issue #253 (F2): the fee acceptance row records the submitting account,
  // so the request form is a signed-in surface end to end.
  .middleware([requireSupabaseAuth, requireAccountActive])
  .inputValidator((data: unknown) => CaseRequestInput.parse(data))
  .handler(async ({ data, context }) => {
    if (data.website && data.website.length > 0) {
      throw new Error("Submission could not be accepted.");
    }
    if (data.elapsedMs < 3000) {
      throw new Error("Submission could not be accepted.");
    }

    // #529: +852 SMS OTP gate (off until app_settings.trust_phone_otp_required).
    const { assertPhoneGate } = await import("@/features/trust/phone-otp.functions");
    await assertPhoneGate(context.userId, data.contactPhone);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Every submission creates a new case, no duplicate collapsing by phone number.
    const { count: totalCount, error: countError } = await supabaseAdmin
      .from("tutoring_cases")
      .select("id", { count: "exact", head: true })
      .eq("contact_phone", data.contactPhone);
    if (countError) throw new Error(countError.message);
    if ((totalCount ?? 0) >= MAX_REQUESTS_PER_PHONE) {
      throw new Error(
        "This phone number has reached the maximum of 5 case requests. Our team will contact you on WhatsApp about your existing requests.",
      );
    }

    // Issue #410 (GLM round-2 blocker): the stored title interpolates
    // targetSchool verbatim on the admissions path and `title` is itself a
    // PUBLIC_CASE_COLUMNS column, so the sanitized value feeds BOTH the
    // title and the column. A null cleaned school falls through to the
    // enum-validated interviewTest inside buildCaseTitle.
    const cleanTargetSchool =
      data.supportType === "admissions" ? sanitizeCaseFreeText(data.targetSchool, 120) : null;

    // Issue #423 bug 3: tier/curriculum consistency, enforced server-side so
    // a tampered request can never store `Primary` + `IBDP Chemistry HL`
    // (the "Primary: Chem HL" title bug). DROP-not-reject (#396 precedent) —
    // inconsistent fields are discarded, never a 500.
    const tierConsistent = enforceCaseTierConsistency({
      supportType: data.supportType,
      academicLevel: data.academicLevel,
      curriculum: data.curriculum,
      subjects: data.subjects,
    });

    // Issue #423 (sections 2+3): the stored title IS the structured EN
    // auto-title now, the display rule renders the structured bilingual
    // title from the fields and only falls back to this column for legacy
    // rows, so new rows store the coherent locked-fields title.
    const storedTitle = buildStructuredTitle(
      {
        curriculum: tierConsistent.curriculum,
        subjects: tierConsistent.subjects,
        grade:
          storedStudentLevel(
            normalizeFunnelLevel(data.academicLevel),
            data.secondaryBand ?? null,
          ) ??
          data.year?.trim() ??
          null,
      },
      "en",
    );

    // Issue #529: rules-based safety screen on the RAW request (before the
    // contact filter strips text). HOLD hits reuse the #412 compliance_hold
    // desk state; every hit is persisted as a case_risk_flags row below.
    const safetyScreen = screenCaseRequest({
      notes: data.notes,
      district: data.district,
      targetSchool: data.targetSchool,
      whoFor: data.whoFor,
      preferredGender: data.tutorGenderPreference,
    });

    // #783 §2.6 item 8: rules-based venue / late-night holds (no LLM). A hit
    // routes the case to compliance_hold before it can reach the board.
    const prematchRisk = assessPrematchRisk({
      notes: data.notes,
      locationEstate: data.locationEstate,
      schoolType: data.schoolType,
      scheduleNote: data.scheduleNote,
      academicLevel: data.academicLevel,
      whoFor: data.whoFor,
      preferredGender: data.tutorGenderPreference,
    });

    // Issue #459: link the child sub-profile only if this parent owns it
    // (dropped, never rejected, if stale or tampered).
    let studentId: string | null = null;
    if (data.whoFor === "my_child" && data.studentId) {
      const owned = await selectRows<{ id: string; archived_at: string | null }>(
        asAdminDb(supabaseAdmin),
        "students",
        "id, archived_at",
        [{ col: "parent_user_id", op: "eq", value: context.userId }],
      );
      studentId = ownedChildIdOrNull(data.studentId, owned);
    }

    // #772 Part 1 (acceptance §1.7): a duplicate-subject submit must not
    // INSERT. The SAME shared signal #759's post-auth guard and #716 use
    // answers "active trial or confirmed case in this subject (and child, if
    // set)"; #759 owns the toast/redirect to the #735 workspace, so this only
    // refuses the row and hands back the subject + existing case code.
    const { activeTrialOrCaseSignal } = await import("@/features/cases/trial-lock.server");
    for (const subject of tierConsistent.subjects ?? []) {
      const signal = await activeTrialOrCaseSignal(asAdminDb(supabaseAdmin), {
        userId: context.userId,
        subject,
        childId: studentId,
      });
      if (signal.active) {
        // #759 Part 1: subject:caseCode:caseId — the client renders the locked
        // duplicate toast and redirects to the #735 workspace (/account/cases/$caseId).
        throw new Error(
          `${DUPLICATE_SUBJECT_ERROR_PREFIX}${signal.subject}:${signal.caseCode ?? ""}:${signal.caseId ?? ""}`,
        );
      }
    }

    // #815 §2.11 lane B: a referral slug records the referring organisation on
    // a normal B2C case. Never fails the submit — an unknown, inactive or
    // malformed slug is simply not recorded.
    let referredByOrgId: string | null = null;
    if (data.referredByOrgSlug) {
      const { data: referredOrg } = await supabaseAdmin
        .from("organizations")
        .select("id")
        .eq("slug", data.referredByOrgSlug)
        .eq("status", "active")
        .maybeSingle();
      referredByOrgId = (referredOrg as { id: string } | null)?.id ?? null;
    }

    const insertRow = {
      // Issue #459: website cases never set parent_id, so "My cases" and the
      // parent-side case actions (ownership-gated on it) never saw them.
      parent_id: context.userId,
      student_id: studentId,
      // Issue #423 (sections 2+3): structured auto-title when the structured
      // fields suffice; the legacy builder only covers rows it can't express.
      title:
        storedTitle ||
        buildCaseTitle({
          ...data,
          targetSchool: cleanTargetSchool,
          subjects: tierConsistent.subjects,
        }),
      // Issue #410: parent free text that reaches the public board runs
      // through the shared contact filter (strip, never reject, #396
      // precedent). Blank becomes null, so the old trim-then-null branch
      // collapses into the helper.
      description: sanitizeCaseFreeText(data.notes, 2000),
      subjects: tierConsistent.subjects,
      exam_system: tierConsistent.curriculum,
      // Issue #190: the funnel answer is the source of truth for the stored
      // level; the optional step-2 year select only fills legacy gaps.
      student_level:
        storedStudentLevel(normalizeFunnelLevel(data.academicLevel), data.secondaryBand ?? null) ??
        data.year?.trim() ??
        "Unspecified",
      // Issue #190: academic tier + Kindergarten/University vertical fields
      // (uni fields only survive on the university tier, K topics only on
      // the kindergarten tier, see buildVerticalInsert).
      ...buildVerticalInsert({
        academicLevel: normalizeFunnelLevel(data.academicLevel),
        uniField: data.uniField,
        uniName: data.uniName,
        uniProgram: data.uniProgram,
        uniCourseCodes: data.uniCourseCodes,
        kindergartenTopics: data.kindergartenTopics,
      }),
      requester_type: data.requesterType,
      // Issue #437: case-level student demographics + tutor gender
      // preference (replaces the hardcoded "any", the form now asks).
      who_for: data.whoFor,
      student_gender: data.studentGender,
      preferred_gender: data.tutorGenderPreference,
      prefer_scrc_tutor:
        data.preferScrcTutor &&
        scrcPreferenceApplies({ academicLevel: data.academicLevel, mode: data.mode }),
      support_type: data.supportType,
      specific_component:
        data.supportType === "subject_tutoring" ? (data.specificComponent ?? null) : null,
      target_pathway: data.supportType === "admissions" ? (data.targetPathway ?? null) : null,
      // Issue #410: target_school is parent free text on the public
      // whitelist, contact-filter it like description. cleanTargetSchool
      // is the same value the title was built from (GLM round-2 blocker).
      target_school: cleanTargetSchool,
      interview_test: data.supportType === "admissions" ? (data.interviewTest ?? null) : null,
      school_type: data.supportType === "subject_tutoring" ? data.schoolType || null : null,
      tutor_background: data.tutorBackground,
      language_of_instruction: instructionLanguageToDb(data.instructionLanguage),
      // Issue #311: parent-picked preset tags first; derived requirement
      // tags always survive (mergeCaseTags keeps them in full up to
      // MAX_CASE_TAGS), so five parent picks never drop the subjects.
      tags: mergeCaseTags(data.tags, buildCaseTags({ ...data, subjects: tierConsistent.subjects })),
      // Issue #199: SEN requirements (categories only when required).
      sen_required: data.senRequired,
      sen_categories: data.senRequired ? data.senCategories : [],
      sen_details: data.senRequired ? data.senDetails?.trim() || null : null,
      district: data.district || null,
      mode: MODE_TO_DB[data.mode] ?? "either",
      // #656: parent-set cadence / duration / start (defaults unchanged).
      sessions_per_week: data.sessionsPerWeek ?? 1,
      session_length_minutes: data.sessionLengthMinutes ?? 60,
      start_timing: data.startTiming ?? null,
      schedule_mode: data.scheduleMode ?? "flexible",
      schedule_slots: data.scheduleMode === "specific" ? (data.scheduleSlots ?? []) : [],
      schedule_note: sanitizeCaseFreeText(data.scheduleNote, 200),
      // Coarse estate / building only (no street / unit), not for online.
      location_estate:
        data.mode === "online" ? null : sanitizeCaseFreeText(data.locationEstate, 80),
      learner_nickname: sanitizeCaseFreeText(data.learnerNickname, 40),
      budget_min: data.budgetMin ?? null,
      budget_max: data.budgetMax ?? null,
      // Issue #423 (sections 2+3): the structured package fields.
      package_type: data.packageType,
      // #548: private pro-bono request flag + note (tutor/staff-only).
      pro_bono_request: data.proBonoRequest,
      pro_bono_note: data.proBonoNote?.trim() || null,
      student_count: data.studentCount,
      rate_unit: data.rateUnit,
      // Issue #391: class format preference.
      class_format_preference: data.classFormat ?? null,
      budget_currency: data.budgetCurrency ?? DEFAULT_CURRENCY,
      contact_name: data.parentName,
      contact_phone: data.contactPhone,
      source: "website",
      // Issue #412 E: triage routes to compliance_hold instead of `new` —
      // held requests are invisible to the public board and locked in the
      // admin desk until staff re-screen.
      status:
        safetyScreen.hold || prematchRisk.hold
          ? "compliance_hold"
          : parentTriageStatus(data.triage),
      compliance_triage: {
        scope: "parent",
        ...data.triage,
        ...(prematchRisk.hold ? { prematchRisk: prematchRisk.reasons } : {}),
      },
    };

    // #815 §2.11 lane B: `referred_by_organization_id` is absent from the
    // generated types until the migration's types are regenerated, so the
    // payload is cast to the real insert shape locally.
    const insertPayload = {
      ...insertRow,
      referred_by_organization_id: referredByOrgId,
    };
    const { data: row, error } = await supabaseAdmin
      .from("tutoring_cases")
      .insert(insertPayload as unknown as TablesInsert<"tutoring_cases">)
      .select("id,case_code")
      .single();
    if (error) throw new Error(error.message);

    // Issue #253 (F2): record the matching-fee acceptance (account, version,
    // time) against the created case. Fail-closed, a submit without the
    // checkbox never reaches this point (zod), and the acceptance write is
    // atomic with the case row via compensating delete: if the acceptance
    // insert throws, the just-created case is removed before rethrowing, so
    // no case ever exists without its fee agreement on file and a retry
    // cannot strand an orphan (review blocker, 2026-10-18).
    const { recordTermsAcceptance } = await import("@/features/legal/terms-acceptance.server");
    try {
      await recordTermsAcceptance({
        userId: context.userId,
        surface: "case_request",
        termsVersion: FEE_TERMS_VERSION,
        subjectId: row.id as string,
      });
    } catch (acceptanceError) {
      const { error: rollbackError } = await supabaseAdmin
        .from("tutoring_cases")
        .delete()
        .eq("id", row.id as string);
      if (rollbackError) {
        console.error(
          "[case-request] failed to roll back case after acceptance write failed:",
          rollbackError.message,
        );
      }
      throw acceptanceError;
    }

    // #891: a request started from a tutor card is a tutor_requested
    // milestone (request_source = parent_clicked_specific). Best-effort and
    // PII-free: case id + tutor id only.
    if (data.tutorCode) {
      try {
        const { data: tutorRow } = await supabaseAdmin
          .from("tutors")
          .select("id")
          .eq("tutor_code", data.tutorCode.toUpperCase())
          .eq("is_published", true)
          .maybeSingle();
        if (tutorRow?.id) {
          const { logFunnelEvent } = await import("@/features/cases/funnel-events");
          const { asAdminDb } = await import("@/features/materials/storage-helpers");
          await logFunnelEvent(
            asAdminDb(supabaseAdmin),
            {
              case_id: row.id as string,
              tutor_id: tutorRow.id as string,
              event_type: "tutor_requested",
              request_source: "parent_clicked_specific",
            },
            context.userId,
          );
        }
      } catch (funnelError) {
        console.warn("[case-request] tutor_requested not recorded:", funnelError);
      }
    }

    // Issues #535 / #529: blacklist match, serial-hopper history and the
    // safety-screen hits become case_risk_flags; a blacklisted household is
    // held (not rejected, no tip-off). Never throws, so trust bookkeeping
    // cannot fail the submit.
    const { runIntakeTrustChecks } = await import("@/features/trust/trust.functions");
    await runIntakeTrustChecks({
      caseId: row.id as string,
      parentId: context.userId,
      contactPhone: data.contactPhone,
      screenHits: safetyScreen.hits,
    });

    // Issue #55: nudge ops over the webhook (app_settings key
    // `ops_webhook_url`, see ops-webhook.server.ts). Fire-and-forget —
    // notifyOps never throws and must never fail the submit. Dynamic import:
    // this module is bundled isomorphically (client imports the types), and
    // only the handler body should touch server-only code.
    try {
      const { notifyOps } = await import("@/lib/ops-webhook.server");
      void notifyOps("case_request.created", {
        case_code: row.case_code,
        subjects: data.subjects,
        district: data.district ?? null,
      }).catch(() => {});
    } catch {
      // Webhook dispatch is best-effort by contract.
    }

    return { caseCode: row.case_code as string, caseId: row.id as string };
  });

async function assertAdmin(supabase: unknown, userId: string) {
  const roles: Array<"admin" | "super_admin" | "staff"> = ["admin", "super_admin", "staff"];
  const client = supabase as {
    rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown }>;
  };
  for (const r of roles) {
    const { data } = await client.rpc("has_role", { _user_id: userId, _role: r });
    if (data === true) return;
  }
  throw new Error("Forbidden");
}

// Account deletion (admin only)
export const deleteUserAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth, requireAccountActive])
  .inputValidator((data: unknown) => z.object({ userId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error: tutorError } = await supabaseAdmin
      .from("tutors")
      .delete()
      .eq("created_by", data.userId);
    if (tutorError) throw new Error(tutorError.message);

    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (deleteError) throw new Error(deleteError.message);

    return { ok: true };
  });
