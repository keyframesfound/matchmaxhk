import { useEffect, useMemo, useRef, useState } from "react";
import { trackSiteEvent } from "@/features/tracking/engagement-client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Hash,
  Plus,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

import { useDisplayCurrency } from "@/features/currency/display-currency-context";
import { FEE_TERMS_VERSION } from "@/features/legal/terms";
import { approxHkdText } from "@/features/currency/convert";
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES, toCurrencyCode } from "@/lib/money";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { GoogleGIcon } from "@/components/brand/GoogleGIcon";
import { NeedVerificationModal } from "@/features/impact/need-verification-modal";
import { getMyNeedVerification } from "@/features/impact/need-verification.functions";
import { Checkbox } from "@/components/ui/checkbox";
import { scrcPreferenceApplies } from "@/features/trust/safety-attestation";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { MtrStationSelect } from "@/components/ui/mtr-station-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { submitCaseRequest } from "@/lib/cases.functions";
import { InstantMatchPicker } from "@/features/cases/parent/instant-match-picker";
import { ScheduleLegend } from "@/features/cases/case-manager/schedule-legend";
import { findClashes, type ClashLine } from "@/features/cases/schedule-fit";
import {
  ScheduleClashDialog,
  slotStateClass,
  slotStateLabelKey,
} from "@/features/cases/schedule-fit-ui";
import { useFitSchedule } from "@/features/cases/use-schedule-fit";
import { PhoneVerifyCard } from "@/features/trust/phone-verify-card";
import { ChildPicker } from "@/features/children/child-picker";
import {
  ADMISSIONS_CATEGORY_OPTIONS,
  ADMISSIONS_CURRICULUM,
  ADMISSIONS_CURRICULUM_LABEL,
  DELIVERY_MODE_OPTIONS,
  INSTRUCTION_LANGUAGE_OPTIONS,
  INTERVIEW_TEST_OPTIONS,
  LEVEL_OPTIONS,
  REQUESTER_TYPE_OPTIONS,
  SCHOOL_TYPE_OPTIONS,
  SUPPORT_TYPE_OPTIONS,
  TARGET_PATHWAY_OPTIONS,
  TARGET_SCHOOL_OPTIONS,
  TUTOR_BACKGROUND_OPTIONS,
  COMPONENT_SENTINEL,
  CLASS_FORMAT_OPTIONS,
  PACKAGE_TYPE_OPTIONS,
  RATE_UNIT_OPTIONS,
  STUDENT_COUNT_OPTIONS,
  getComponentOptionsForCurriculum,
  getCurriculumOptionsForLevel,
  getSubjectOptionsForCurriculum,
} from "@/features/cases/case-options";
import { getSubjectOptionsForCategory } from "@/features/tutors/subjects";
import { MatchStatusCard } from "@/features/cases/parent/match-status-card";
import {
  MAX_PROFILE_TAG_LENGTH,
  MAX_PROFILE_TAGS,
  PRESET_PROFILE_TAGS,
  normalizeProfileTag,
} from "@/features/tutors/profile-tags";
import { hasContactDetails } from "@/lib/contact-filter";
import { courseworkPreCheck } from "@/features/cases/coursework-precheck";
import { SEN_CATEGORY_OPTIONS } from "@/features/tutors/sen";
import { useSenCategoryLabels } from "@/features/tutors/sen-labels";
import {
  FIELDS_OF_STUDY,
  KINDERGARTEN_TOPICS,
  UNIVERSITY_SUGGESTIONS,
} from "@/features/tutors/verticals";
import { kindergartenTopicLabel } from "@/features/tutors/verticals-labels";
import {
  FUNNEL_LEVELS,
  SECONDARY_BANDS,
  storedStudentLevel,
} from "@/features/cases/case-verticals";
import { useFormDraft } from "@/lib/use-form-draft";
import { useWhatsAppNumber } from "@/lib/use-whatsapp-number";
import { useAuth } from "@/features/auth/useAuth";
import { useGateOverlayPending } from "@/features/auth/gate-overlay";
import {
  clearPendingSubmission,
  readPendingSubmission,
  startPendingSubmission,
  stripPendingCompleteParam,
  type PendingSourceIssue,
} from "@/lib/pending-submit";
import { parseDuplicateSubjectError } from "@/features/cases/trial-lock";
import { buildCaseTitle } from "@/features/cases/case-title";
import { cn } from "@/lib/utils";
import {
  learnerSummary,
  normalizeLearnerCurriculum,
  setLearnerContext,
  useLearnerContext,
} from "@/features/children/learner-context";
import {
  applyLearnerPrefill,
  learnerPrefill,
  type LearnerPrefill,
} from "@/features/cases/learner-prefill";

const PHONE_REGEX = /^[+(\d][\d\s()./+-]{4,19}\d$/;

const labelClassName =
  "mb-1.5 block text-sm font-bold text-[color:var(--ink)] after:ml-0.5 after:text-[color:var(--muted-foreground)]";
const controlClassName = "h-11 w-full rounded-sm";
const invalidInputClassName =
  "border-destructive hover:border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30";

function RequiredFlag() {
  const { t } = useTranslation();
  // QA 2026-12-01: this sits inside the <label>, so without aria-hidden it
  // became part of the field's NAME ("Full name Required") on every visit —
  // including for screen-reader users who then hear a state instead of a label.
  return (
    <span aria-hidden="true" className="ml-2 align-middle text-xs font-medium text-destructive">
      {t("case_form.required")}
    </span>
  );
}

type ValidationIssue = { path?: unknown[]; message: string };

/** #898: stable i18n key segment for an option value. */
function optionKey(value: string | number): string {
  return (
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "") || "blank"
  );
}

function parseValidationIssues(message: string): ValidationIssue[] | null {
  if (!message.startsWith("[")) return null;
  try {
    const parsed: unknown = JSON.parse(message);
    if (
      Array.isArray(parsed) &&
      parsed.length > 0 &&
      typeof (parsed[0] as ValidationIssue)?.message === "string"
    ) {
      return parsed as ValidationIssue[];
    }
  } catch {
    // Not a validation issue payload
  }
  return null;
}

type FormState = {
  // Page 1: Contact
  requesterType: string;
  // Issue #437: "Who is this for?", demographics live on the case, never
  // the account (no account-level gender/role/photo for clients).
  whoFor: string;
  /** Issue #459: child sub-profile id when whoFor is my_child ("" = none). */
  studentId: string;
  parentName: string;
  contactPhone: string;
  supportType: string;
  // Issue #190: the level-first funnel question (step 1) and its cascades.
  academicLevel: string;
  secondaryBand: string;
  uniField: string;
  uniName: string;
  uniProgram: string;
  uniCourseCodes: string;
  kindergartenTopics: string[];
  // Page 2, Path A: Subject tutoring
  curriculum: string;
  subject1: string;
  subject2: string;
  subject3: string;
  subject4: string;
  specificComponent: string;
  instructionLanguage: string[];
  year: string;
  schoolName: string;
  schoolType: string;
  // Issue #437: case-level student demographics (never on the account).
  studentGender: string;
  // Page 2, Path B: Admissions
  admissionsCategory: string;
  targetPathway: string;
  targetSchool: string;
  interviewTest: string;
  // Page 3: Logistics
  deliveryMode: string;
  district: string;
  budgetMin: string;
  budgetMax: string;
  // Issue #423 (sections 2+3): structured package fields (hard dropdowns).
  packageType: string;
  proBonoRequest: boolean;
  proBonoNote: string;
  studentCount: string;
  rateUnit: string;
  // Issue #391: 1-on-1 only | open to small group (lower rate) | either.
  classFormat: string;
  // Issue #114: the parent's native budget currency (HKD fallback).
  budgetCurrency: string;
  tutorBackground: string;
  // Issue #437: tutor gender preference is a case-level hard preference
  // (No preference / Male / Female), the board dims Apply on hard mismatch.
  tutorGenderPreference: string;
  /** #782 §2.2: soft "prefer an SCRC Ready tutor" (face-to-face K-12 only). */
  preferScrcTutor: boolean;
  notes: string;
  // Issue #199: SEN support requirements (step 3).
  senRequired: boolean;
  senCategories: string[];
  senDetails: string;
  // Issue #311: parent-picked preset tags (max MAX_PROFILE_TAGS), merged
  // with the derived requirement tags server-side by mergeCaseTags, which
  // always keeps the derived tags regardless of how many presets are picked.
  tags: string[];
  // #656 intake restore.
  sessionsPerWeek: string;
  sessionLengthMinutes: string;
  startTiming: string;
  scheduleMode: "flexible" | "specific";
  scheduleSlots: string[]; // "mon-evening"
  scheduleNote: string;
  locationEstate: string;
  learnerNickname: string;
  termsAgreed: boolean;
  // Issue #253 (F2) + #444 + #508: matching-fee agreement, version fee-2026-10-v3
  // (v2 = payer is the self-employed tutor).
  feeAgreed: boolean;
  // #673: academic-integrity & prep pre-check for TOK/EE/IA/SBA/one-off asks.
  integrityAgreed: boolean;
  // Issue #412 E: parent B2C triage (compliance screening).
  engager: string;
  nonTutoringDuties: string;
};

const SUBJECT_KEYS = ["subject1", "subject2", "subject3", "subject4"] as const;
// #898: subject names stay English (the stored vocabulary); the "e.g."
// wrapper is translated via case_form.subject_placeholder.
const SUBJECT_PLACEHOLDERS = ["Math AA HL", "Chemistry", "Physics", "Economics"];
const WEEK_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAY_PERIODS = ["morning", "afternoon", "evening"] as const;
const LESSON_LENGTHS = ["45", "60", "90", "120", "150", "180"];

const INITIAL_FORM: FormState = {
  requesterType: "",
  whoFor: "",
  studentId: "",
  parentName: "",
  contactPhone: "",
  supportType: "",
  academicLevel: "",
  secondaryBand: "",
  uniField: "",
  uniName: "",
  uniProgram: "",
  uniCourseCodes: "",
  kindergartenTopics: [],
  curriculum: "",
  subject1: "",
  subject2: "",
  subject3: "",
  subject4: "",
  specificComponent: "",
  instructionLanguage: [],
  year: "",
  schoolName: "",
  schoolType: "",
  studentGender: "",
  admissionsCategory: "",
  targetPathway: "",
  targetSchool: "",
  interviewTest: "",
  deliveryMode: "",
  district: "",
  budgetMin: "",
  budgetMax: "",
  packageType: "ongoing_1_5",
  proBonoRequest: false,
  proBonoNote: "",
  studentCount: "1",
  rateUnit: "hr",
  classFormat: "either",
  budgetCurrency: DEFAULT_CURRENCY,
  tutorBackground: "any",
  tutorGenderPreference: "any",
  preferScrcTutor: false,
  notes: "",
  senRequired: false,
  senCategories: [],
  senDetails: "",
  tags: [],
  sessionsPerWeek: "1",
  sessionLengthMinutes: "60",
  startTiming: "",
  scheduleMode: "flexible",
  scheduleSlots: [],
  scheduleNote: "",
  locationEstate: "",
  learnerNickname: "",
  termsAgreed: false,
  feeAgreed: false,
  integrityAgreed: false,
  engager: "",
  nonTutoringDuties: "no",
};

/** Issue #311: the preset tag seeds shown as one-tap chips on the case form
 * (same vocabulary as tutor profile tags). */
const CASE_TAG_OPTIONS: string[] = [...PRESET_PROFILE_TAGS];

/** Issue #412 E: parent B2C triage options. A third-party engager or
 * non-tutoring duties drops the request into compliance_hold server-side. */
const PARENT_ENGAGER_OPTIONS = [
  { value: "myself_child", label: "Myself / my child" },
  { value: "organisation_third_party", label: "An organisation or third party" },
];
const PARENT_DUTIES_OPTIONS = [
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
];
// Issue #437: case-level demographics, these live on the Case Intake Form
// only (never on account signup / Account settings).
const WHO_FOR_OPTIONS = [
  { value: "my_child", label: "My child" },
  { value: "myself", label: "Myself" },
  { value: "someone_else", label: "Someone else" },
];
const STUDENT_GENDER_OPTIONS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];
const TUTOR_GENDER_OPTIONS = [
  { value: "any", label: "No preference" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
];

type CaseRequestFormProps = {
  idPrefix?: string;
  onSubmitted?: (result: { caseCode: string }) => void;
  /** #709: seeds the notes field when the visitor has no saved draft — the
   * Notes-surface trial CTA passes the author's tutor code here. */
  prefillNote?: string;
  /** #731: curriculum / subject carried from a Marketplace note. */
  prefillStudy?: { curriculum: string | null; subjects: string[] };
  /** #751: the lesson mode the parent already filtered on, carried into the
   * web form the same way the WhatsApp request already carries it. */
  prefillMode?: "online" | "in_person" | "both" | null;
  /** #731/#759: the public tutor code this request pre-filled, when any —
   * drives the concierge success copy. */
  tutorCode?: string | null;
  /** #759 Part 1: which surface triggered the submit (the end-of-flow
   * Google handoff envelope's source_issue). */
  sourceIssue?: PendingSourceIssue;
  /** #759 Part 1: true when the URL carries ?complete_pending_submit=1 —
   * the OAuth callback landed back on this form and a validated draft is
   * waiting to auto-commit. */
  completePending?: boolean;
  /** #815 §2.11 lane B: the referring Partner Centre's public slug from a
   * referral link. Recorded on the case server-side; never shown to the
   * parent and never a payout. */
  referredByOrgSlug?: string | null;
};

export function CaseRequestForm({
  idPrefix = "cr",
  onSubmitted,
  prefillNote,
  prefillStudy,
  prefillMode = null,
  tutorCode,
  sourceIssue = "#049",
  completePending = false,
  referredByOrgSlug = null,
}: CaseRequestFormProps) {
  const { t } = useTranslation();
  // #898: option lists render in the active locale; stored values stay English.
  const loc = <O extends { value: string | number; label: string }>(
    list: readonly O[],
    ns: string,
  ): O[] =>
    list.map((option) => ({
      ...option,
      label: t(`case_form.opt.${ns}.${optionKey(option.value)}`, { defaultValue: option.label }),
    }));
  const senCategoryLabels = useSenCategoryLabels();
  // #759 Part 1: guests fill the whole form; Google OAuth runs on Submit.
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const gatePending = useGateOverlayPending();
  // #794 §2.3: Verified Need is optional and never gates the request. The
  // chip only appears for a live pass; no row at all is Self-Declared.
  const [verifyOpen, setVerifyOpen] = useState(false);
  const { data: needVerification } = useQuery({
    queryKey: ["my-need-verification"],
    queryFn: () => getMyNeedVerification(),
    enabled: Boolean(user),
    staleTime: 30_000,
  });
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [result, setResult] = useState<{ caseCode: string; caseId?: string } | null>(null);
  // #659: the parent's Case Manager schedule greys cells and drives the soft
  // clash reminder; overriding a cell only changes this draft.
  const { schedule: fitSchedule } = useFitSchedule("parent");
  const [clashLines, setClashLines] = useState<ClashLine[]>([]);
  // Issue #114: pre-fill the budget currency from the visitor's active
  // display currency, but ONLY until the visitor (or a restored draft)
  // has made their own choice. #380 review: re-syncing on every
  // displayCurrency change clobbered an intentional HKD pick, so a
  // touched flag freezes the field once the select is edited or a draft
  // restores its own value.
  const { currency: displayCurrency, rates: fxRates } = useDisplayCurrency();
  const budgetCurrencyTouched = useRef(false);
  useEffect(() => {
    if (budgetCurrencyTouched.current) return;
    setForm((prev) =>
      prev.budgetCurrency === DEFAULT_CURRENCY
        ? { ...prev, budgetCurrency: displayCurrency }
        : prev,
    );
  }, [displayCurrency]);
  const honeypot = useRef<HTMLInputElement>(null);
  const startedAt = useRef(Date.now());
  // Issue #114: "≈ HK$350 – HK$450 / hr" baseline under the budget inputs.
  const budgetApproxNote = useMemo(() => {
    const currency = toCurrencyCode(form.budgetCurrency);
    const min = Number(form.budgetMin);
    const max = Number(form.budgetMax);
    if (!Number.isFinite(min) || !Number.isFinite(max) || (min <= 0 && max <= 0)) return null;
    const parts = [
      approxHkdText(min, currency, fxRates),
      approxHkdText(max, currency, fxRates),
    ].filter((part): part is string => part !== null);
    if (parts.length === 0) return null;
    return parts.join(" – ");
  }, [form.budgetMin, form.budgetMax, form.budgetCurrency, fxRates]);
  const { restored, saveDraft, flushDraft, clearDraft } =
    useFormDraft<FormState>("case-request-v6");
  // #759 Part 1: end-of-flow Google sign-in state. The draft-restore pass
  // must land before the auto-commit fires, so its completion is tracked.
  const [draftApplied, setDraftApplied] = useState(false);
  const [pendingNotice, setPendingNotice] = useState<"cancelled" | null>(null);
  const [autoSubmitStage, setAutoSubmitStage] = useState<"idle" | "fire" | "done">("idle");
  // Issue #186: deep link to the MatchMax hotline with a summary of the
  // request once the case code exists (enabled only after a successful
  // submit so the message can include it).
  const whatsappDigits = useWhatsAppNumber(Boolean(result));
  // #656 §4b: one pasteable block with every field the parent set.
  const dash = "—";
  const subjectList = SUBJECT_KEYS.map((k) => form[k].trim()).filter(Boolean);
  // #673: the integrity pre-check lights up when the request touches
  // TOK / EE / IA / SBA coursework or one-off review wording.
  const integrity = courseworkPreCheck({
    subjects: subjectList,
    specificComponent: form.specificComponent,
    notes: form.notes,
  });
  const slotText =
    form.scheduleMode === "specific" && form.scheduleSlots.length > 0
      ? form.scheduleSlots
          .map((slot) => {
            const [day, period] = slot.split("-");
            return `${t(`case_intake.day_${day}`)} ${t(`case_intake.period_${period}`)}`;
          })
          .join(", ")
      : dash;
  const whatsappSummary = result
    ? [
        `Hi MatchMax! I just submitted a Case Request.`,
        `Case code: ${result.caseCode}`,
        `Who for: ${form.whoFor || dash} · Nickname: ${form.learnerNickname.trim() || dash}`,
        `Student: ${form.studentGender || dash} · ${form.year || form.academicLevel || dash} · ${form.curriculum || dash}`,
        `Subjects: ${subjectList.join(", ") || dash}`,
        `Mode: ${form.deliveryMode || dash} · Location: ${form.district || dash} · Estate: ${form.locationEstate.trim() || dash}`,
        `Lessons/week: ${form.sessionsPerWeek} · Hours/lesson: ${Number(form.sessionLengthMinutes) / 60}`,
        `Start: ${form.startTiming ? t(`case_intake.start_${form.startTiming}`) : dash} · Schedule: ${t(`case_intake.schedule_${form.scheduleMode}`)} · Preferred times: ${slotText}${form.scheduleNote.trim() ? ` (${form.scheduleNote.trim()})` : ""}`,
        `Tutor prefs: ${form.tutorBackground || dash} · ${form.tutorGenderPreference || dash}`,
        `Duties (Cap.57): ${form.nonTutoringDuties || dash}`,
        `Tags: ${form.tags.join(", ") || dash}`,
        form.budgetMin || form.budgetMax
          ? `Budget: ${form.budgetMin ? `${form.budgetCurrency} ${form.budgetMin}` : ""}${form.budgetMax ? `–${form.budgetCurrency} ${form.budgetMax}` : ""}${budgetApproxNote ? ` (≈ ${budgetApproxNote}/hr)` : ""}`
          : null,
        `Notes: ${form.notes.trim() || dash}`,
        `Contact: ${form.parentName || dash} · ${form.contactPhone || dash}`,
      ]
        .filter(Boolean)
        .join("\n")
    : "";
  const whatsappHref =
    result && whatsappDigits
      ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(whatsappSummary)}`
      : "";

  useEffect(() => {
    if (!restored) return;
    // Drop stale option values (e.g. the removed "bilingual" token) from
    // older drafts so submit-time validation can't reject them.
    const languages = Array.isArray(restored.instructionLanguage)
      ? restored.instructionLanguage.filter((v) =>
          INSTRUCTION_LANGUAGE_OPTIONS.some((o) => o.value === v),
        )
      : [];
    // Issue #311: drafts saved before tags existed have no tags array.
    const tags = Array.isArray(restored.tags) ? restored.tags : [];
    // Issue #190: sanitize pre-vertical drafts (or tampered localStorage) —
    // only canonical funnel levels and K topics survive a restore.
    const academicLevel = FUNNEL_LEVELS.includes(
      restored.academicLevel as (typeof FUNNEL_LEVELS)[number],
    )
      ? restored.academicLevel
      : "";
    const secondaryBand = SECONDARY_BANDS.includes(
      restored.secondaryBand as (typeof SECONDARY_BANDS)[number],
    )
      ? restored.secondaryBand
      : "";
    const kindergartenTopics = Array.isArray(restored.kindergartenTopics)
      ? restored.kindergartenTopics.filter((topic) =>
          (KINDERGARTEN_TOPICS as readonly string[]).includes(topic),
        )
      : [];
    // Issue #423 bug 3: a stale draft can carry a curriculum outside the
    // restored level's lock, drop it so step 2 re-asks coherently.
    const allowedCurricula = getCurriculumOptionsForLevel(academicLevel).map((o) => o.value);
    const curriculum = allowedCurricula.includes(restored.curriculum) ? restored.curriculum : "";
    // Issue #423: sanitize the package dropdowns against tampered drafts.
    const packageType = PACKAGE_TYPE_OPTIONS.some((o) => o.value === restored.packageType)
      ? restored.packageType
      : "ongoing_1_5";
    const studentCount = STUDENT_COUNT_OPTIONS.some((o) => o.value === restored.studentCount)
      ? restored.studentCount
      : "1";
    const rateUnit = RATE_UNIT_OPTIONS.some((o) => o.value === restored.rateUnit)
      ? restored.rateUnit
      : "hr";
    const classFormat = CLASS_FORMAT_OPTIONS.some((o) => o.value === restored.classFormat)
      ? restored.classFormat
      : "either";
    // #380 review: a restored draft's budget currency (even an explicit
    // HKD) is the visitor's own choice, never re-sync it afterwards.
    budgetCurrencyTouched.current = true;
    // GLM review 2026-10-23: drafts saved under the old 2000-char cap restore
    // over-length notes, maxLength only blocks NEW typing, and the server
    // zod .max(500) would reject submit. Truncate to the live cap here.
    const notes = typeof restored.notes === "string" ? restored.notes.slice(0, 500) : "";
    // Issue #412 E: sanitize the triage answers against tampered drafts.
    const engager = PARENT_ENGAGER_OPTIONS.some((o) => o.value === restored.engager)
      ? restored.engager
      : "";
    const nonTutoringDuties = PARENT_DUTIES_OPTIONS.some(
      (o) => o.value === restored.nonTutoringDuties,
    )
      ? restored.nonTutoringDuties
      : "no";
    // Issue #437: sanitize the demographics answers against tampered drafts.
    const whoFor = WHO_FOR_OPTIONS.some((o) => o.value === restored.whoFor) ? restored.whoFor : "";
    const studentGender = STUDENT_GENDER_OPTIONS.some((o) => o.value === restored.studentGender)
      ? restored.studentGender
      : "";
    const tutorGenderPreference = TUTOR_GENDER_OPTIONS.some(
      (o) => o.value === restored.tutorGenderPreference,
    )
      ? restored.tutorGenderPreference
      : "any";
    // #656: drafts saved before the intake restore lack these fields;
    // sanitize them (and tampered values) back to the defaults.
    const slotKeys = new Set(
      WEEK_DAYS.flatMap((day) => DAY_PERIODS.map((period) => `${day}-${period}`)),
    );
    const scheduleSlots = Array.isArray(restored.scheduleSlots)
      ? restored.scheduleSlots.filter((v) => typeof v === "string" && slotKeys.has(v))
      : [];
    const scheduleMode = restored.scheduleMode === "specific" ? "specific" : "flexible";
    const startTiming = ["asap", "two_weeks", "one_month", "flexible"].includes(
      restored.startTiming,
    )
      ? restored.startTiming
      : "";
    const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
    setForm((prev) => ({
      ...prev,
      ...restored,
      academicLevel,
      secondaryBand,
      kindergartenTopics,
      curriculum,
      packageType,
      studentCount,
      rateUnit,
      classFormat,
      notes,
      engager,
      nonTutoringDuties,
      whoFor,
      studentGender,
      tutorGenderPreference,
      instructionLanguage: languages,
      tags,
      scheduleSlots,
      scheduleMode,
      startTiming,
      sessionsPerWeek: str(restored.sessionsPerWeek, 1) || "1",
      sessionLengthMinutes: str(restored.sessionLengthMinutes, 3) || "60",
      scheduleNote: str(restored.scheduleNote, 200),
      locationEstate: str(restored.locationEstate, 80),
      learnerNickname: str(restored.learnerNickname, 40),
    }));
    // #759 Part 1: the auto-commit waits for this restore pass to land.
    setDraftApplied(true);
  }, [restored]);

  // #759 Part 1 (was #732): end-of-flow Google sign-in on submit.
  // The OAuth callback re-enters this form with ?complete_pending_submit=1
  // and a valid session. Block until the account gates (onboarding / ToS)
  // clear, consume the pending envelope, then auto-commit the restored draft.
  useEffect(() => {
    if (!completePending) return;
    if (authLoading || gatePending) return;
    if (!user) {
      // Google came back without a session — the visitor closed or cancelled
      // the consent screen. Keep the draft, show the non-destructive banner.
      clearPendingSubmission();
      stripPendingCompleteParam();
      setPendingNotice("cancelled");
      return;
    }
    if (autoSubmitStage !== "idle") return;
    const envelope = readPendingSubmission();
    if (!envelope || envelope.form_type !== "case_request") {
      // Stale (30-min TTL) or foreign payload — silently purged per ticket.
      clearPendingSubmission();
      stripPendingCompleteParam();
      setAutoSubmitStage("done");
      return;
    }
    // Ticket hard rule: clear the envelope BEFORE any RPC runs so a refresh
    // of the callback URL can never double-submit, and strip the marker.
    clearPendingSubmission();
    stripPendingCompleteParam();
    setStep(3);
    setAutoSubmitStage("fire");
  }, [completePending, authLoading, user, gatePending, autoSubmitStage]);

  // #759 Part 1: run the same validation + submit path a manual press would,
  // once the restored draft is in state and the blocking gates are gone.
  useEffect(() => {
    if (autoSubmitStage !== "fire") return;
    if (restored && !draftApplied) return;
    setAutoSubmitStage("done");
    const merged = {
      ...validateStep(1),
      ...validateStep(2),
      ...validateStep(3),
    };
    setErrors(merged);
    if (Object.keys(merged).length > 0) {
      toast.info(t("pending_submit.restored_invalid"));
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const clashes =
      fitSchedule && form.scheduleMode === "specific"
        ? findClashes(
            form.scheduleSlots.map((slot) => {
              const [day, period] = slot.split("-");
              return { day, period };
            }),
            fitSchedule,
          )
        : [];
    if (clashes.length > 0) {
      setClashLines(clashes);
      return;
    }
    submitMutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot fire after hydration
  }, [autoSubmitStage, restored, draftApplied]);

  // #698: pre-fill from the learner picked in search ("Who is learning?").
  // Runs after the draft restore; only empty or still-pre-filled fields
  // change, so switching child mid-form never clobbers a manual edit.
  const learner = useLearnerContext();
  const lastPrefill = useRef<LearnerPrefill>({});
  const learnerKey = learner
    ? [learner.childId, learner.level, learner.curriculum, learner.subjects.join("|")].join("~")
    : "";
  useEffect(() => {
    const next = learnerPrefill(learner);
    const previous = lastPrefill.current;
    lastPrefill.current = next;
    if (Object.keys(next).length === 0 && Object.keys(previous).length === 0) return;
    setForm((prev) => applyLearnerPrefill(prev, next, previous));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the learner's values
  }, [learnerKey]);

  // #709: a Notes-surface trial CTA pre-attaches the author's tutor code.
  // Runs once, only when the visitor has NO saved draft — a restored draft
  // (their own content) always wins over the URL prefill.
  const prefillApplied = useRef(false);
  useEffect(() => {
    if (prefillApplied.current) return;
    if (restored) {
      prefillApplied.current = true;
      return;
    }
    if (!prefillNote) return;
    prefillApplied.current = true;
    setForm((prev) => (prev.notes.trim() ? prev : { ...prev, notes: prefillNote.slice(0, 500) }));
  }, [restored, prefillNote]);

  // #751: the browse filter's lesson mode fills the field only when the
  // visitor has not chosen one, once, and never over a restored draft. The
  // WhatsApp request path already carries mode; this is the web equivalent.
  const modeApplied = useRef(false);
  useEffect(() => {
    if (modeApplied.current) return;
    modeApplied.current = true;
    if (restored || !prefillMode) return;
    setForm((prev) => (prev.deliveryMode ? prev : { ...prev, deliveryMode: prefillMode }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- apply once on mount
  }, []);

  // #731: a note's curriculum / subject fill only empty fields, once.
  const studyApplied = useRef(false);
  useEffect(() => {
    if (studyApplied.current || !prefillStudy) return;
    studyApplied.current = true;
    const patch = learnerPrefill({
      source: "guest",
      level: null,
      curriculum: normalizeLearnerCurriculum(prefillStudy.curriculum),
      subjects: prefillStudy.subjects,
    });
    setForm((prev) => applyLearnerPrefill(prev, patch, {}));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- apply once on mount
  }, []);

  const isBlankDraft = (value: FormState) =>
    Object.entries(value).every(
      ([key, v]) =>
        v === "" ||
        (Array.isArray(v) && v.length === 0) ||
        (typeof v === "boolean" && !v) ||
        (key === "tutorBackground" && v === "any") ||
        // Issue #423: the package defaults are the blank state.
        (key === "packageType" && v === "ongoing_1_5") ||
        (key === "studentCount" && v === "1") ||
        (key === "rateUnit" && v === "hr") ||
        (key === "classFormat" && v === "either") ||
        // Issue #412 E: triage defaults are the blank state.
        (key === "engager" && v === "") ||
        (key === "nonTutoringDuties" && v === "no") ||
        // Issue #437: demographics defaults are the blank state.
        (key === "whoFor" && v === "") ||
        (key === "studentGender" && v === "") ||
        (key === "tutorGenderPreference" && v === "any") ||
        // #656: intake defaults are the blank state.
        (key === "sessionsPerWeek" && v === "1") ||
        (key === "sessionLengthMinutes" && v === "60") ||
        (key === "scheduleMode" && v === "flexible"),
    );

  const startedTracked = useRef(false);
  const update = (patch: Partial<FormState>) => {
    // #895: first edit of the form = case_request_started (once per mount).
    if (!startedTracked.current) {
      startedTracked.current = true;
      trackSiteEvent("case_request_started");
    }
    const next = { ...form, ...patch };
    if (isBlankDraft(next)) clearDraft();
    else saveDraft(next);
    setForm((prev) => ({ ...prev, ...patch }));
    setErrors((prev) => {
      const keys = Object.keys(patch) as (keyof FormState)[];
      if (!keys.some((key) => prev[key])) return prev;
      const nextErrors = { ...prev };
      keys.forEach((key) => delete nextErrors[key]);
      return nextErrors;
    });
  };

  const isAdmissions = form.supportType === "admissions";
  // Issue #423 (sections 2+3): the title is no longer typed, it is this
  // live preview, generated from the structured fields in the #411
  // dual-language pattern. Parents never type a title for new cases.
  const titlePreview = useMemo(() => {
    const subjects = [form.subject1, form.subject2].map((s) => s.trim()).filter(Boolean);
    const fields = {
      curriculum: form.curriculum || null,
      subjects,
      grade: form.secondaryBand || form.year || form.academicLevel || null,
    };
    return {
      en: buildCaseTitle(fields, "en"),
      zh: buildCaseTitle(fields, "zh-HK"),
    };
  }, [
    form.curriculum,
    form.subject1,
    form.subject2,
    form.secondaryBand,
    form.year,
    form.academicLevel,
  ]);
  const subjectOptions = getSubjectOptionsForCurriculum(form.curriculum);
  // Issue #423 bug 3: curricula locked to the chosen academic tier, a
  // Primary case can only pick "Primary School", never IBDP.
  const curriculumOptions = getCurriculumOptionsForLevel(form.academicLevel);
  // Admissions sub-category ("Standardized Testing & Language" vs
  // "Application & Admissions Support") narrows the umbrella's subject pool.
  const admissionsSubjectOptions = form.admissionsCategory
    ? getSubjectOptionsForCategory(form.admissionsCategory)
    : subjectOptions;
  const componentOptions = getComponentOptionsForCurriculum(form.curriculum);
  const showMtr = form.deliveryMode !== "" && form.deliveryMode !== "online";
  // #656 §4f: subject slots (✕ clears and shifts up, + adds the next one).
  const [extraSubjectSlots, setExtraSubjectSlots] = useState(0);
  const filledSubjects = SUBJECT_KEYS.filter((k) => form[k].trim()).length;
  const visibleSubjectSlots = Math.min(
    SUBJECT_KEYS.length,
    Math.max(1, filledSubjects + extraSubjectSlots, filledSubjects),
  );
  const removeSubject = (index: number) => {
    const values = SUBJECT_KEYS.map((k) => form[k]);
    values.splice(index, 1);
    values.push("");
    update({ subject1: values[0], subject2: values[1], subject3: values[2], subject4: values[3] });
    setExtraSubjectSlots(0);
  };
  const toggleSlot = (slot: string) =>
    update({
      scheduleSlots: form.scheduleSlots.includes(slot)
        ? form.scheduleSlots.filter((s) => s !== slot)
        : [...form.scheduleSlots, slot],
    });

  // #656: free-custom tag input next to the preset chips (normalize + dedupe
  // + contact-filter, same vocabulary as tutor profile tags).
  const [customTag, setCustomTag] = useState("");
  const addCustomTag = () => {
    const tag = normalizeProfileTag(customTag);
    if (!tag) return;
    if (form.tags.includes(tag) || form.tags.length >= MAX_PROFILE_TAGS) {
      setCustomTag("");
      return;
    }
    if (hasContactDetails(tag) || tag.startsWith("@")) {
      setCustomTag("");
      return;
    }
    update({ tags: [...form.tags, tag] });
    setCustomTag("");
  };

  // Curriculum locking: subjects/components only populate for the active
  // curriculum; changing it instantly resets them to blank.
  const handleCurriculumChange = (value: string) => {
    update({
      curriculum: value,
      subject1: "",
      subject2: "",
      subject3: "",
      subject4: "",
      specificComponent: "",
    });
  };

  // Admissions auto-locks the curriculum to "University Admissions & Test
  // Prep", its subjects (IELTS, SAT, ACT, TOEFL, UCAT, ISAT, Personal
  // Statement…) come from that pool; the tutoring curriculum resets when
  // switching back.
  const handleSupportTypeChange = (value: string) => {
    update(
      value === "admissions"
        ? {
            supportType: value,
            curriculum: ADMISSIONS_CURRICULUM,
            admissionsCategory: "",
            subject1: "",
            subject2: "",
            subject3: "",
            subject4: "",
            specificComponent: "",
          }
        : {
            supportType: value,
            curriculum: form.curriculum === ADMISSIONS_CURRICULUM ? "" : form.curriculum,
            admissionsCategory: "",
            subject1: "",
            subject2: "",
            subject3: "",
            subject4: "",
            specificComponent: "",
          },
    );
  };

  // Switching the admissions sub-category narrows the subject pool and
  // clears any subject that may no longer belong.
  const handleAdmissionsCategoryChange = (value: string) => {
    update({ admissionsCategory: value, subject1: "", subject2: "", subject3: "", subject4: "" });
  };

  // MTR is hidden for online-only requests, clear any stale selection.
  const handleDeliveryModeChange = (value: string) => {
    update(value === "online" ? { deliveryMode: value, district: "" } : { deliveryMode: value });
  };

  // Issue #190: the level-first funnel. Picking a level reveals its
  // slide-down region and resets the other verticals' fields; the stored
  // student level (form.year) follows the funnel answer directly.
  // Issue #423 bug 3: the level also locks the curriculum, a Primary case
  // can never carry the IB curriculum, so the step-2 selection (and its
  // subjects) resets whenever the level changes; a level with exactly one
  // coherent curriculum (Kindergarten/Primary/University) pre-selects it.
  const handleAcademicLevelChange = (value: string) => {
    const patch: Partial<FormState> = {
      academicLevel: value,
      secondaryBand: "",
      uniField: "",
      uniName: "",
      uniProgram: "",
      uniCourseCodes: "",
      kindergartenTopics: [],
      curriculum: "",
      subject1: "",
      subject2: "",
      subject3: "",
      subject4: "",
      specificComponent: "",
    };
    const levelOptions = getCurriculumOptionsForLevel(value);
    if (levelOptions.length === 1) patch.curriculum = levelOptions[0].value;
    const level = storedStudentLevel(
      FUNNEL_LEVELS.includes(value as (typeof FUNNEL_LEVELS)[number])
        ? (value as (typeof FUNNEL_LEVELS)[number])
        : null,
    );
    if (level) patch.year = level;
    update(patch);
  };

  const handleSecondaryBandChange = (value: string) => {
    update({ secondaryBand: value, year: value });
  };

  // Kindergarten focus multi-toggle: picking one topic never collapses the
  // others (same anatomy as the SEN category multi-select).
  const handleKindergartenTopicToggle = (topic: string, checked: boolean) => {
    update({
      kindergartenTopics: checked
        ? [...form.kindergartenTopics, topic]
        : form.kindergartenTopics.filter((item) => item !== topic),
    });
  };

  // Multi-select language chips. "No preference" is exclusive: picking it
  // clears the others; picking a real language deselects "No preference".
  const handleLanguageToggle = (values: string[]) => {
    const next = values.includes("any") ? ["any"] : values.filter((v) => v !== "any");
    update({ instructionLanguage: next });
  };

  const validateStep = (target: number): Partial<Record<keyof FormState, string>> => {
    const nextErrors: Partial<Record<keyof FormState, string>> = {};
    if (target === 1) {
      if (!form.academicLevel) nextErrors.academicLevel = "Required";
      if (form.academicLevel === "Secondary" && !form.secondaryBand) {
        nextErrors.secondaryBand = "Required";
      }
      if (!form.requesterType) nextErrors.requesterType = "Required";
      // Issue #437: "Who is this for?" is a required case-level field.
      if (!form.whoFor) nextErrors.whoFor = "Required";
      if (!form.parentName.trim()) nextErrors.parentName = "Required";
      if (!form.contactPhone.trim()) {
        nextErrors.contactPhone = "Required";
      } else if (!PHONE_REGEX.test(form.contactPhone.trim())) {
        nextErrors.contactPhone = t("case_form.invalid_phone");
      }
      if (!form.supportType) nextErrors.supportType = "Required";
    }
    if (target === 2) {
      // Issue #437: student gender is captured at case level on both paths.
      if (!form.studentGender) nextErrors.studentGender = "Required";
      if (form.supportType === "admissions") {
        if (!form.targetPathway) nextErrors.targetPathway = "Required";
        if (!form.interviewTest) nextErrors.interviewTest = "Required";
        if (!form.subject1) nextErrors.subject1 = "Required";
      } else {
        if (!form.curriculum) nextErrors.curriculum = "Required";
        if (!form.subject1) nextErrors.subject1 = "Required";
        if (!form.instructionLanguage.length) nextErrors.instructionLanguage = "Required";
      }
    }
    if (target === 3) {
      if (!form.deliveryMode) nextErrors.deliveryMode = "Required";
      // Issue #412 E: the engager question is a hard gate.
      if (!form.engager) nextErrors.engager = "Required";
      if (form.deliveryMode !== "online" && !form.district) nextErrors.district = "Required";
      if (!form.budgetMax.trim()) nextErrors.budgetMax = "Required";
      if (!form.termsAgreed) nextErrors.termsAgreed = "Required";
      if (!form.feeAgreed) nextErrors.feeAgreed = "Required";
      // #673: coursework / one-off requests confirm the integrity pre-check.
      if (integrity.required && !form.integrityAgreed) nextErrors.integrityAgreed = "Required";
    }
    return nextErrors;
  };

  /**
   * QA 2026-12-01: a failed step used to answer with a toast and nothing else —
   * the highlighted fields were on screen but focus stayed on Next, so a
   * screen-reader user heard "Please complete the highlighted fields" and had
   * to hunt for which ones. Hop focus to the first flagged control: its own
   * label plus the invalid state is then announced.
   */
  const focusFirstInvalid = () => {
    requestAnimationFrame(() => {
      const scope = document.querySelector("[data-case-form]");
      const invalid = scope?.querySelector<HTMLElement>("[aria-invalid='true']");
      if (!invalid) return;
      // A choice group flags its option buttons; focusing one announces
      // "Primary, button" without the question it belongs to. Prefer the
      // labelled group wrapper (tabindex -1 makes it focusable once).
      const group = invalid.closest<HTMLElement>('[role="radiogroup"], [role="group"]');
      const target = group ?? invalid;
      if (target === group && !target.hasAttribute("tabindex")) {
        target.setAttribute("tabindex", "-1");
      }
      target.focus({ preventScroll: false });
    });
  };

  const goToStep = (target: number) => {
    if (target > step) {
      const nextErrors = validateStep(step);
      setErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        toast.error(t("case_form.fill_highlighted"));
        focusFirstInvalid();
        return;
      }
    }
    setStep(target);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const submitMutation = useMutation({
    mutationFn: async () => {
      const admissions = isAdmissionsPath(form.supportType);
      const subjects = [form.subject1, form.subject2, form.subject3, form.subject4]
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4);
      return submitCaseRequest({
        data: {
          // #891: carries the tutor card the parent came from, if any.
          tutorCode: tutorCode ?? null,
          requesterType: form.requesterType as "parent" | "student",
          // Issue #437: demographics live on the case, not the account.
          whoFor: form.whoFor as "my_child" | "myself" | "someone_else",
          studentId: form.whoFor === "my_child" ? form.studentId || null : null,
          studentGender: form.studentGender as "female" | "male" | "prefer_not_to_say",
          tutorGenderPreference: (form.tutorGenderPreference || "any") as "any" | "male" | "female",
          preferScrcTutor:
            form.preferScrcTutor &&
            scrcPreferenceApplies({ academicLevel: form.academicLevel, mode: form.deliveryMode }),
          parentName: form.parentName,
          contactPhone: form.contactPhone,
          supportType: form.supportType as "subject_tutoring" | "admissions",
          // Issue #190: the level-first funnel answer drives the vertical
          // columns server-side (academic_tier + uni/K fields).
          academicLevel: form.academicLevel as
            "Kindergarten" | "Primary" | "Secondary" | "University",
          secondaryBand: form.secondaryBand || null,
          uniField: form.academicLevel === "University" ? form.uniField.trim() || null : null,
          uniName: form.academicLevel === "University" ? form.uniName.trim() || null : null,
          uniProgram: form.academicLevel === "University" ? form.uniProgram.trim() || null : null,
          uniCourseCodes:
            form.academicLevel === "University" ? form.uniCourseCodes.trim() || null : null,
          kindergartenTopics: form.academicLevel === "Kindergarten" ? form.kindergartenTopics : [],
          curriculum: admissions ? form.curriculum || ADMISSIONS_CURRICULUM : form.curriculum,
          subjects,
          specificComponent:
            !admissions && form.specificComponent !== COMPONENT_SENTINEL
              ? form.specificComponent || null
              : null,
          instructionLanguage: admissions ? [] : form.instructionLanguage,
          year: form.year || null,
          schoolName: form.schoolName.trim() || null,
          schoolType: admissions ? null : form.schoolType || null,
          targetPathway: admissions ? form.targetPathway : null,
          targetSchool: admissions ? form.targetSchool.trim() || null : null,
          interviewTest: admissions ? form.interviewTest : null,
          mode: (form.deliveryMode === "both" ? "no_pref" : form.deliveryMode) as
            "online" | "offline" | "both" | "no_pref",
          district: form.deliveryMode !== "online" ? form.district || null : null,
          budgetMin: form.budgetMin ? Number(form.budgetMin) : null,
          budgetMax: form.budgetMax ? Number(form.budgetMax) : null,
          // Issue #423 (sections 2+3): the structured package fields.
          proBonoRequest: form.proBonoRequest,
          proBonoNote: form.proBonoNote.trim() || null,
          packageType: (form.packageType || "ongoing_1_5") as
            "ongoing_1_5" | "short_20" | "pro_bono",
          studentCount: Number(form.studentCount) || 1,
          rateUnit: (form.rateUnit || "hr") as "hr" | "lesson" | "month",
          // Issue #391: class format preference (defaults to either).
          classFormat: (form.classFormat || "either") as
            "one_on_one_only" | "open_to_group" | "either",
          // Issue #114: the parent's native budget currency; the DB trigger
          // snapshots the HKD-equivalent bounds server-side.
          budgetCurrency: toCurrencyCode(form.budgetCurrency),
          tutorBackground: (form.tutorBackground || "any") as
            "uni_student" | "official_examiner" | "any",
          notes: form.notes.trim() || null,
          senRequired: form.senRequired,
          senCategories: form.senRequired ? form.senCategories : [],
          senDetails: form.senRequired ? form.senDetails.trim() || null : null,
          tags: form.tags,
          // #656 intake restore.
          sessionsPerWeek: Number(form.sessionsPerWeek) || 1,
          sessionLengthMinutes: Number(form.sessionLengthMinutes) || 60,
          startTiming: (form.startTiming || null) as
            "asap" | "two_weeks" | "one_month" | "flexible" | null,
          scheduleMode: form.scheduleMode,
          scheduleSlots:
            form.scheduleMode === "specific"
              ? form.scheduleSlots.map((slot) => {
                  const [day, period] = slot.split("-");
                  return {
                    day: day as (typeof WEEK_DAYS)[number],
                    period: period as (typeof DAY_PERIODS)[number],
                  };
                })
              : [],
          scheduleNote: form.scheduleNote.trim() || null,
          locationEstate: showMtr ? form.locationEstate.trim() || null : null,
          learnerNickname: form.learnerNickname.trim() || null,
          // Issue #412 E: parent B2C compliance triage.
          triage: {
            engager: form.engager as "myself_child" | "organisation_third_party",
            nonTutoringDuties: form.nonTutoringDuties as "no" | "yes",
          },
          termsAck: form.termsAgreed,
          feeTermsAck: form.feeAgreed,
          website: honeypot.current?.value || null,
          elapsedMs: Date.now() - startedAt.current,
          // #815 §2.11 lane B: org referral tag (slug only, resolved server-side).
          referredByOrgSlug: referredByOrgSlug || undefined,
        },
      });
    },
    onSuccess: (data) => {
      trackSiteEvent("case_request_submitted");
      clearDraft();
      setResult(data);
      onSubmitted?.(data);
    },
    onError: (e: Error) => {
      // #759 Part 1 (server guard from #772 Part 1): the parent already has
      // an active trial (#711) or confirmed case (#615) in this subject —
      // the row was refused, so clear the draft + pending envelope, toast
      // the locked copy, and take them to their Case Workspace (#735).
      const duplicate = parseDuplicateSubjectError(e.message);
      if (duplicate) {
        clearDraft();
        clearPendingSubmission();
        setResult(null);
        toast.error(t("pending_submit.duplicate_toast", { subject: duplicate.subject }), {
          duration: 4000,
        });
        if (duplicate.caseId) {
          void navigate({
            to: "/account/cases/$caseId",
            params: { caseId: duplicate.caseId },
            replace: true,
          });
        } else {
          void navigate({ to: "/account/cases", replace: true });
        }
        return;
      }
      const issues = parseValidationIssues(e.message);
      if (issues) {
        const first = issues[0];
        const field =
          typeof first?.path?.[0] === "string" && first.path[0] in form
            ? (first.path[0] as keyof FormState)
            : null;
        if (field) {
          setErrors({ [field]: first.message });
          const fieldStep = fieldStepOf(field);
          if (fieldStep < step) setStep(fieldStep);
        }
        toast.error(first?.message ?? t("case_form.check_highlighted"));
        return;
      }
      // #529: OTP gate codes map to locked copy.
      toast.error(e.message.startsWith("PHONE_") ? t(`phone_otp.err_${e.message}`) : e.message);
    },
  });

  // #759 Part 1: the shared final-submit entry (used by the button and the
  // schedule-clash proceed). A guest gets the Google OAuth handoff instead
  // of an anonymous insert (#081: rows always get a verified owner).
  const runFinalSubmit = () => {
    if (!user) {
      // Validation has passed. Flush the debounced draft synchronously so
      // the last keystrokes survive the full-page OAuth redirect, store the
      // trigger envelope, then leave for Google. The OAuth redirectTo lands
      // on /case-request?complete_pending_submit=1, which auto-commits.
      flushDraft(form);
      const returnPath =
        typeof window !== "undefined" && window.location.pathname === "/case-request"
          ? `${window.location.pathname}${window.location.search}`
          : "/case-request";
      startPendingSubmission("case_request", sourceIssue, returnPath).catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : t("pending_submit.oauth_error"));
      });
      return;
    }
    submitMutation.mutate();
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (step < 3) {
      goToStep(step + 1);
      return;
    }
    const nextErrors = validateStep(3);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error(t("case_form.fill_highlighted"));
      focusFirstInvalid();
      return;
    }
    if (submitMutation.isPending) return;
    const clashes =
      fitSchedule && form.scheduleMode === "specific"
        ? findClashes(
            form.scheduleSlots.map((slot) => {
              const [day, period] = slot.split("-");
              return { day, period };
            }),
            fitSchedule,
          )
        : [];
    if (clashes.length > 0) {
      setClashLines(clashes);
      return;
    }
    runFinalSubmit();
  };

  const resetForm = () => {
    setForm(INITIAL_FORM);
    setErrors({});
    setStep(1);
    setResult(null);
    clearDraft();
    startedAt.current = Date.now();
  };

  if (result) {
    return (
      <div className="rounded-[var(--radius-panel)] border border-border bg-[color:var(--surface)] p-8 text-center sm:p-12">
        <CheckCircle2
          className="mx-auto h-12 w-12 text-[color:var(--muted-foreground)]"
          aria-hidden="true"
        />
        <h2 className="mt-4 text-3xl font-bold text-[color:var(--ink)]">
          {t("case_form.received_title")}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          {t("case_form.keep_reference")}
        </p>
        <p className="mt-4 font-mono text-2xl font-bold tracking-tight text-[color:var(--ink)]">
          {result.caseCode}
        </p>
        {/* #759 Part 4 (was #751): the concierge line for tutor-prefilled
            (#731) requests. */}
        {tutorCode ? (
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
            {t("pending_submit.success_tutor_line", { tutor: tutorCode })}
          </p>
        ) : null}
        {/* Instant match: the 3 best-fit tutors, ranked by the parent (off
            until app_settings.instant_match_enabled). */}
        {result.caseId ? (
          <div className="mx-auto mt-6 max-w-xl">
            <InstantMatchPicker caseId={result.caseId} />
          </div>
        ) : null}
        {/* #466: match-status card at the RECEIVED stage */}
        <div className="mx-auto mt-6 max-w-md">
          <MatchStatusCard status="new" matchedTutorId={null} sorStatus={null} />
        </div>
        <p className="mx-auto mt-3 max-w-md text-xs leading-relaxed text-muted-foreground">
          Our team reviews every request, once approved, your case appears on this board so
          qualified tutors can apply.
        </p>
        {whatsappHref ? (
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              asChild
              className="h-11 rounded-sm bg-[#25D366] px-6 font-bold text-white hover:bg-[#1ebe5b]"
            >
              <a href={whatsappHref} target="_blank" rel="noreferrer">
                {t("case_form.continue_whatsapp")}
              </a>
            </Button>
            <Button
              variant="outline"
              className="h-11 rounded-sm px-6 font-bold"
              onClick={resetForm}
            >
              {t("case_form.submit_another")}
            </Button>
          </div>
        ) : (
          <div className="mt-8 flex justify-center">
            <Button
              variant="outline"
              className="h-11 rounded-sm px-6 font-bold"
              onClick={resetForm}
            >
              {t("case_form.submit_another")}
            </Button>
          </div>
        )}
      </div>
    );
  }

  const stepLabels = [
    t("case_request.step_contact"),
    isAdmissions ? t("case_request.step_admissions") : t("case_request.step_tutoring"),
    t("case_request.step_logistics"),
  ];

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[var(--radius-panel)] border border-border bg-[color:var(--surface)] p-5 sm:p-8"
    >
      {/* #815 §2.11 lane B: arriving from a Partner Centre referral link.
          The slug is deliberately never rendered. */}
      {referredByOrgSlug ? (
        <p className="mb-5 text-sm leading-relaxed text-muted-foreground">
          {t("case_request.referred_by_org")}
        </p>
      ) : null}
      {/* #698: which learner this request was pre-filled for. */}
      {learner ? (
        <p className="mb-5 inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[color:var(--brand-link)]/40 bg-[color:var(--brand-link)]/[0.07] px-3 py-1.5 text-sm font-semibold text-[color:var(--ink)]">
          {t("learner.form_pill", {
            name: learner.name || t("learner.guest_label"),
            value: learnerSummary(learner, t) || t("learner.any_level"),
          })}
          <button
            type="button"
            onClick={() => setLearnerContext(null)}
            className="ml-1 text-[color:var(--brand-link)] underline-offset-4 hover:underline"
          >
            {t("learner.clear")}
          </button>
        </p>
      ) : null}
      {/* #759 Part 1: OAuth came back without a session (cancelled consent)
          — non-destructive, the draft is still in sessionStorage. */}
      {pendingNotice === "cancelled" ? (
        <div className="mb-5 flex items-start gap-2 rounded-sm border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{t("pending_submit.cancelled_banner")}</span>
        </div>
      ) : null}
      {autoSubmitStage === "fire" ? (
        <div className="mb-5 flex items-start gap-2 rounded-sm border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 animate-pulse" aria-hidden />
          <span>{t("pending_submit.hydrating")}</span>
        </div>
      ) : null}
      {/* Progress header */}
      <ol
        className="mb-8 flex items-center gap-2 sm:gap-3"
        aria-label={t("case_form.form_progress")}
      >
        {stepLabels.map((label, index) => {
          const stepNumber = index + 1;
          const isComplete = stepNumber < step;
          const isCurrent = stepNumber === step;
          return (
            <li key={label} className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <button
                type="button"
                disabled={stepNumber >= step}
                onClick={() => setStep(stepNumber)}
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold transition-colors",
                  isComplete &&
                    "cursor-pointer border-[color:var(--ink)] bg-[color:var(--ink)] text-white",
                  isCurrent &&
                    "border-[color:var(--ink)] bg-[color:var(--ink)]/[0.06] text-[color:var(--ink)]",
                  !isComplete && !isCurrent && "border-border text-muted-foreground",
                )}
                aria-current={isCurrent ? "step" : undefined}
              >
                {isComplete ? <Check className="h-4 w-4" aria-hidden="true" /> : stepNumber}
              </button>
              <span
                className={cn(
                  "truncate text-xs font-bold sm:text-sm",
                  isCurrent || isComplete ? "text-[color:var(--ink)]" : "text-muted-foreground",
                )}
              >
                {label}
              </span>
              {stepNumber < stepLabels.length ? (
                <span
                  className={cn(
                    "h-px flex-1",
                    stepNumber < step ? "bg-[color:var(--ink)]" : "bg-border",
                  )}
                  aria-hidden="true"
                />
              ) : null}
            </li>
          );
        })}
      </ol>

      {/* Issue #423: live auto-title preview, replaces manual title typing.
          Shown from step 2 on, once the structured fields exist. */}
      {step >= 2 ? (
        <div className="mb-8 rounded-sm border border-border bg-muted/40 p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {t("case_board.title_preview")}
          </p>
          <p className="mt-1.5 text-lg font-bold tracking-tight text-[color:var(--ink)]">
            {titlePreview.en || t("case_board.title_preview_empty")}
          </p>
          {titlePreview.zh && titlePreview.zh !== titlePreview.en ? (
            <p className="mt-0.5 text-sm text-muted-foreground">{titlePreview.zh}</p>
          ) : null}
          {/* #656: live summary rail of what the parent has set so far. */}
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label={t("case_intake.summary_aria")}>
            {[
              subjectList.join(" · "),
              form.year || form.academicLevel,
              form.deliveryMode
                ? t(`case_intake.mode_${form.deliveryMode}`, { defaultValue: form.deliveryMode })
                : "",
              [form.district, form.locationEstate.trim()].filter(Boolean).join(" · "),
              t("case_intake.summary_cadence", {
                count: Number(form.sessionsPerWeek) || 1,
                hours: (Number(form.sessionLengthMinutes) || 60) / 60,
              }),
              form.startTiming ? t(`case_intake.start_${form.startTiming}`) : "",
              form.scheduleMode === "specific" && form.scheduleSlots.length > 0
                ? t("case_intake.summary_slots", { count: form.scheduleSlots.length })
                : t("case_intake.schedule_flexible"),
              ...form.tags.map((tag) => `#${tag}`),
            ]
              .filter(Boolean)
              .map((chip, index) => (
                <span
                  key={`${chip}-${index}`}
                  className="rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-[color:var(--ink)]"
                >
                  {chip}
                </span>
              ))}
          </div>
        </div>
      ) : null}

      {/* QA 2026-12-01: data-case-form scopes the "focus the first invalid
          field" hop below to this form, so a header control that happens to be
          aria-invalid can never steal it. */}
      <div className="grid gap-4 sm:grid-cols-2" data-case-form>
        {step === 1 ? (
          <>
            {/* Issue #190: the funnel is level-first, the academic level
                question leads step 1 and its slide-down cascade sits
                directly beneath the chosen option. */}
            <div className="sm:col-span-2">
              <span className={labelClassName}>
                {t("case_request.funnel_level_label")}
                {errors.academicLevel === "Required" ? <RequiredFlag /> : null}
              </span>
              <div
                role="radiogroup"
                aria-label={t("case_request.funnel_level_label")}
                className="mt-2 flex flex-wrap gap-2"
              >
                {FUNNEL_LEVELS.map((level) => {
                  const active = form.academicLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleAcademicLevelChange(level)}
                      className={cn(
                        "inline-flex h-10 items-center rounded-full border px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
                        active
                          ? "border-[color:var(--brand-link)] bg-[color:var(--brand-link)]/10 text-[color:var(--ink)]"
                          : "border-border text-muted-foreground hover:border-[color:var(--brand-link)] hover:text-[color:var(--ink)]",
                      )}
                    >
                      {t(
                        level === "Kindergarten"
                          ? "case_request.funnel_level_kindergarten"
                          : level === "Primary"
                            ? "case_request.funnel_level_primary"
                            : level === "Secondary"
                              ? "case_request.funnel_level_secondary"
                              : "case_request.funnel_level_university",
                      )}
                    </button>
                  );
                })}
              </div>
              {errors.academicLevel && errors.academicLevel !== "Required" ? (
                <p className="mt-1 text-xs font-medium text-destructive">{errors.academicLevel}</p>
              ) : null}
            </div>

            {/* Slide-down region beneath the chosen level. */}
            {form.academicLevel === "Secondary" ? (
              <div>
                <label className={labelClassName} htmlFor={`${idPrefix}-secondary-band`}>
                  {t("case_request.funnel_secondary_band_label")}
                  {errors.secondaryBand === "Required" ? <RequiredFlag /> : null}
                </label>
                <SearchableSelect
                  value={form.secondaryBand}
                  onChange={handleSecondaryBandChange}
                  options={SECONDARY_BANDS.map((band) => ({
                    value: band,
                    label: t(
                      band === "Junior secondary"
                        ? "case_request.funnel_band_junior"
                        : "case_request.funnel_band_senior",
                    ),
                  }))}
                  placeholder={t("case_request.funnel_secondary_band_label")}
                  searchPlaceholder={t("case_request.funnel_secondary_band_label")}
                  className={controlClassName}
                  invalid={Boolean(errors.secondaryBand)}
                />
                {errors.secondaryBand && errors.secondaryBand !== "Required" ? (
                  <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                    {errors.secondaryBand}
                  </p>
                ) : null}
              </div>
            ) : null}
            {form.academicLevel === "University" ? (
              <>
                <div>
                  <label className={labelClassName} htmlFor={`${idPrefix}-uni-field`}>
                    {t("case_request.uni_field_label")}
                  </label>
                  <SearchableSelect
                    value={form.uniField}
                    onChange={(v) => update({ uniField: v })}
                    options={FIELDS_OF_STUDY.map((field) => ({ value: field, label: field }))}
                    placeholder={t("case_request.uni_field_placeholder")}
                    searchPlaceholder={t("case_request.uni_field_placeholder")}
                    className={controlClassName}
                  />
                </div>
                <div>
                  <label className={labelClassName} htmlFor={`${idPrefix}-uni-name`}>
                    {t("case_request.uni_name_label")}
                  </label>
                  <SearchableSelect
                    value={form.uniName}
                    onChange={(v) => update({ uniName: v })}
                    options={UNIVERSITY_SUGGESTIONS.map((name) => ({ value: name, label: name }))}
                    allowCustom
                    placeholder={t("case_request.uni_name_placeholder")}
                    searchPlaceholder={t("case_request.uni_name_placeholder")}
                    emptyText={t("case_request.uni_name_custom")}
                    className={controlClassName}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClassName} htmlFor={`${idPrefix}-uni-program`}>
                    {t("case_request.uni_program_label")}
                  </label>
                  <Input
                    id={`${idPrefix}-uni-program`}
                    className={controlClassName}
                    maxLength={120}
                    placeholder={t("case_request.uni_program_placeholder")}
                    value={form.uniProgram}
                    onChange={(e) => update({ uniProgram: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClassName} htmlFor={`${idPrefix}-uni-courses`}>
                    {t("case_request.uni_courses_label")}
                  </label>
                  <Textarea
                    id={`${idPrefix}-uni-courses`}
                    rows={4}
                    maxLength={2000}
                    className="w-full rounded-sm"
                    placeholder={t("case_request.uni_courses_placeholder")}
                    value={form.uniCourseCodes}
                    onChange={(e) => update({ uniCourseCodes: e.target.value })}
                  />
                </div>
              </>
            ) : null}
            {form.academicLevel === "Kindergarten" ? (
              <div className="sm:col-span-2">
                <span className={labelClassName}>{t("case_request.k_focus_label")}</span>
                <div
                  role="group"
                  aria-label={t("case_request.k_focus_aria")}
                  className="mt-2 space-y-1 rounded-sm border border-border p-3"
                >
                  {KINDERGARTEN_TOPICS.map((topic) => {
                    const active = form.kindergartenTopics.includes(topic);
                    return (
                      <label
                        key={topic}
                        className="flex cursor-pointer items-center gap-3 rounded-sm px-2 py-1.5 text-sm text-[color:var(--ink)] transition-colors hover:bg-[color:var(--foreground)]/[0.04]"
                      >
                        <Checkbox
                          checked={active}
                          onCheckedChange={(checked) =>
                            handleKindergartenTopicToggle(topic, checked === true)
                          }
                        />
                        <span className="font-medium">{kindergartenTopicLabel(topic)}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {t("case_request.k_focus_hint")}
                </p>
              </div>
            ) : null}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-requester-type`}>
                {t("case_form.i_am_a")}
                {errors.requesterType === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.requesterType}
                onChange={(v) => update({ requesterType: v })}
                options={loc(REQUESTER_TYPE_OPTIONS, "requester")}
                placeholder={t("case_form.select_user_type")}
                searchPlaceholder={t("case_form.search_user_type")}
                className={controlClassName}
                invalid={Boolean(errors.requesterType)}
              />
              {errors.requesterType && errors.requesterType !== "Required" ? (
                <p className="mt-1 text-xs font-medium text-destructive">{errors.requesterType}</p>
              ) : null}
            </div>
            {/* Issue #437: required case-level "Who is this for?", when
                Myself is selected, the case-level student fields below ARE
                the student (there are no account demographics). */}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-who-for`}>
                {t("case_form.who_for")}
                {errors.whoFor === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.whoFor}
                onChange={(v) =>
                  update(v === "my_child" ? { whoFor: v } : { whoFor: v, studentId: "" })
                }
                options={loc(WHO_FOR_OPTIONS, "who_for")}
                placeholder={t("case_form.who_for")}
                searchPlaceholder={t("case_form.search_generic")}
                className={controlClassName}
                invalid={Boolean(errors.whoFor)}
              />
              {errors.whoFor && errors.whoFor !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.whoFor}
                </p>
              ) : null}
            </div>
            {form.whoFor === "my_child" ? (
              <ChildPicker
                value={form.studentId}
                onSelect={(child) =>
                  update({
                    studentId: child?.id ?? "",
                    // Prefill the school from the child's profile, never overwrite.
                    ...(child?.school && !form.schoolName.trim()
                      ? { schoolName: child.school }
                      : {}),
                  })
                }
              />
            ) : null}
            {/* #656: how to call the learner when not a linked child. */}
            {form.whoFor === "someone_else" || (form.whoFor === "my_child" && !form.studentId) ? (
              <div>
                <label className={labelClassName} htmlFor={`${idPrefix}-nickname`}>
                  {t("case_intake.nickname_label")}
                </label>
                <Input
                  id={`${idPrefix}-nickname`}
                  className={controlClassName}
                  maxLength={40}
                  placeholder={t("case_intake.nickname_placeholder")}
                  value={form.learnerNickname}
                  onChange={(e) => update({ learnerNickname: e.target.value })}
                />
              </div>
            ) : null}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-support-type`}>
                {t("case_form.support_type")}
                {errors.supportType === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.supportType}
                onChange={handleSupportTypeChange}
                options={loc(SUPPORT_TYPE_OPTIONS, "support")}
                placeholder={t("case_form.select_support_type")}
                searchPlaceholder={t("case_form.search_support_type")}
                className={controlClassName}
                invalid={Boolean(errors.supportType)}
              />
              {errors.supportType && errors.supportType !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.supportType}
                </p>
              ) : null}
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-name`}>
                {t("case_form.full_name")}
                {errors.parentName === "Required" ? <RequiredFlag /> : null}
              </label>
              <Input
                id={`${idPrefix}-name`}
                className={cn(controlClassName, errors.parentName && invalidInputClassName)}
                aria-invalid={errors.parentName ? true : undefined}
                placeholder={t("case_form.name_placeholder")}
                value={form.parentName}
                onChange={(e) => update({ parentName: e.target.value })}
              />
              {errors.parentName && errors.parentName !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.parentName}
                </p>
              ) : null}
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-phone`}>
                {t("case_form.whatsapp_number")}
                {errors.contactPhone === "Required" ? <RequiredFlag /> : null}
              </label>
              <Input
                id={`${idPrefix}-phone`}
                className={cn(controlClassName, errors.contactPhone && invalidInputClassName)}
                aria-invalid={errors.contactPhone ? true : undefined}
                placeholder={t("case_form.phone_placeholder")}
                inputMode="tel"
                value={form.contactPhone}
                onChange={(e) => update({ contactPhone: e.target.value })}
              />
              {errors.contactPhone && errors.contactPhone !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.contactPhone}
                </p>
              ) : null}
            </div>
          </>
        ) : null}

        {step === 2 && !isAdmissions ? (
          <>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-curriculum`}>
                {t("case_form.curriculum")}
                {errors.curriculum === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.curriculum}
                onChange={handleCurriculumChange}
                options={loc(curriculumOptions, "curriculum")}
                placeholder={t("case_form.select_curriculum")}
                searchPlaceholder={t("case_form.search_curriculum")}
                className={controlClassName}
                invalid={Boolean(errors.curriculum)}
              />
              {errors.curriculum && errors.curriculum !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.curriculum}
                </p>
              ) : null}
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-component`}>
                {t("case_form.component_optional")}
              </label>
              <SearchableSelect
                value={form.specificComponent}
                onChange={(v) => update({ specificComponent: v })}
                options={componentOptions}
                disabled={!form.curriculum}
                placeholder={
                  form.curriculum ? t("case_form.optional") : t("case_form.select_curriculum_first")
                }
                searchPlaceholder={t("case_form.search_component")}
                className={controlClassName}
              />
            </div>
            {/* #656 §4f: every filled subject slot has a ✕ to clear it (later
                slots move up), and a + adds the next slot, up to four. */}
            <div className="space-y-3 sm:col-span-2">
              <label className={labelClassName} htmlFor={`${idPrefix}-subject1`}>
                {t("case_form.subjects_needed")}
                {errors.subject1 === "Required" ? <RequiredFlag /> : null}
              </label>
              {SUBJECT_KEYS.slice(0, visibleSubjectSlots).map((key, index) => (
                <div key={key} className="flex items-center gap-2">
                  <SearchableSelect
                    value={form[key]}
                    onChange={(v) => update({ [key]: v } as Partial<FormState>)}
                    options={subjectOptions}
                    allowCustom
                    disabled={!form.curriculum}
                    placeholder={
                      form.curriculum
                        ? t("case_form.subject_placeholder", {
                            example: SUBJECT_PLACEHOLDERS[index],
                          })
                        : t("case_form.select_curriculum_first")
                    }
                    searchPlaceholder={t("case_form.search_subject")}
                    emptyText={t("case_form.subject_custom")}
                    className={cn(controlClassName, "min-w-0 flex-1")}
                    invalid={index === 0 && Boolean(errors.subject1)}
                  />
                  {form[key] ? (
                    <button
                      type="button"
                      onClick={() => removeSubject(index)}
                      aria-label={t("case_intake.remove_subject")}
                      title={t("case_intake.remove_subject")}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground hover:text-[color:var(--ink)]"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  ) : null}
                  {index === visibleSubjectSlots - 1 &&
                  visibleSubjectSlots < SUBJECT_KEYS.length &&
                  form[key] ? (
                    <button
                      type="button"
                      onClick={() => setExtraSubjectSlots((n) => n + 1)}
                      aria-label={t("case_intake.add_subject")}
                      title={t("case_intake.add_subject")}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[color:var(--brand-link)] text-[color:var(--brand-link)]"
                    >
                      <Plus className="h-4 w-4" aria-hidden />
                    </button>
                  ) : null}
                </div>
              ))}
              {errors.subject1 && errors.subject1 !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.subject1}
                </p>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label className={labelClassName} htmlFor={`${idPrefix}-language`}>
                {t("case_form.instruction_language")}
                {errors.instructionLanguage === "Required" ? <RequiredFlag /> : null}
              </label>
              <ToggleGroup
                type="multiple"
                variant="outline"
                className="flex-wrap justify-start gap-2"
                value={form.instructionLanguage}
                onValueChange={handleLanguageToggle}
                aria-label={t("case_form.instruction_language")}
              >
                {loc(INSTRUCTION_LANGUAGE_OPTIONS, "instruction_language").map((option) => (
                  <ToggleGroupItem
                    key={option.value}
                    value={option.value}
                    className={cn(
                      "rounded-full border px-4",
                      errors.instructionLanguage && invalidInputClassName,
                    )}
                  >
                    {option.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {t("case_form.select_multiple")}
              </p>
              {errors.instructionLanguage && errors.instructionLanguage !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.instructionLanguage}
                </p>
              ) : null}
            </div>
            <p className="text-xs font-medium text-muted-foreground sm:col-span-2">
              {t("case_form.student_info")}
            </p>
            {/* Issue #437: case-level student gender (both tutoring and
                admissions paths), never an account field. */}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-student-gender`}>
                {t("case_form.student_gender")}
                {errors.studentGender === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.studentGender}
                onChange={(v) => update({ studentGender: v })}
                options={loc(STUDENT_GENDER_OPTIONS, "student_gender")}
                placeholder={t("case_form.select_gender")}
                searchPlaceholder={t("case_form.search_gender")}
                className={controlClassName}
                invalid={Boolean(errors.studentGender)}
              />
              {errors.studentGender && errors.studentGender !== "Required" ? (
                <p className="mt-1 text-xs font-medium text-destructive">{errors.studentGender}</p>
              ) : null}
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-year`}>
                {t("case_form.year_optional")}
              </label>
              <SearchableSelect
                value={form.year}
                onChange={(v) => update({ year: v })}
                options={loc(LEVEL_OPTIONS, "level")}
                placeholder={t("case_form.select_year")}
                searchPlaceholder={t("case_form.search_year")}
                className={controlClassName}
              />
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-school-type`}>
                {t("case_form.school_type_optional")}
              </label>
              <SearchableSelect
                value={form.schoolType}
                onChange={(v) => update({ schoolType: v })}
                options={loc(SCHOOL_TYPE_OPTIONS, "school_type")}
                placeholder={t("case_form.optional")}
                searchPlaceholder={t("case_form.search_school_type")}
                className={controlClassName}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClassName} htmlFor={`${idPrefix}-school-name`}>
                {t("case_form.school_name_optional")}
              </label>
              <Input
                id={`${idPrefix}-school-name`}
                className={controlClassName}
                placeholder={t("case_form.school_placeholder")}
                value={form.schoolName}
                onChange={(e) => update({ schoolName: e.target.value })}
              />
            </div>
          </>
        ) : null}

        {step === 2 && isAdmissions ? (
          <>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-admissions-curriculum`}>
                {t("case_form.curriculum")}
              </label>
              <SearchableSelect
                value={form.curriculum || ADMISSIONS_CURRICULUM}
                onChange={() => {}}
                options={[
                  {
                    value: ADMISSIONS_CURRICULUM,
                    label: ADMISSIONS_CURRICULUM_LABEL,
                  },
                ]}
                disabled
                placeholder={ADMISSIONS_CURRICULUM_LABEL}
                searchPlaceholder={t("case_form.search_curriculum")}
                className={controlClassName}
              />
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                {t("case_form.admissions_locked")}
              </p>
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-admissions-category`}>
                {t("case_form.category_optional")}
              </label>
              <SearchableSelect
                value={form.admissionsCategory}
                onChange={handleAdmissionsCategoryChange}
                options={loc(ADMISSIONS_CATEGORY_OPTIONS, "admissions_category")}
                placeholder={t("case_form.all_admissions")}
                searchPlaceholder={t("case_form.search_category")}
                className={controlClassName}
              />
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Standardized Testing &amp; Language (SAT, ACT, IELTS, TOEFL, UCAT, ISAT) or
                Application &amp; Admissions Support (interviews, personal statement, portfolio).
              </p>
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-admissions-subject1`}>
                {t("case_form.subjects_needed")}
                {errors.subject1 === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.subject1}
                onChange={(v) => update({ subject1: v })}
                options={admissionsSubjectOptions}
                allowCustom
                placeholder={t("case_form.admissions_subject_placeholder")}
                searchPlaceholder={t("case_form.search_subject")}
                emptyText={t("case_form.subject_custom")}
                className={controlClassName}
                invalid={Boolean(errors.subject1)}
              />
              {errors.subject1 && errors.subject1 !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.subject1}
                </p>
              ) : null}
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-admissions-subject2`}>
                {t("case_form.second_subject_optional")}
              </label>
              <SearchableSelect
                value={form.subject2}
                onChange={(v) => update({ subject2: v })}
                options={admissionsSubjectOptions}
                allowCustom
                placeholder={t("case_form.eg_ucat")}
                searchPlaceholder={t("case_form.search_subject")}
                emptyText={t("case_form.subject_custom")}
                className={controlClassName}
              />
            </div>
            {/* Issue #183: 3rd/4th subjects for the admissions path too. */}
            {form.subject2 ? (
              <div>
                <label className={labelClassName} htmlFor={`${idPrefix}-admissions-subject3`}>
                  {t("case_form.third_subject_optional")}
                </label>
                <SearchableSelect
                  value={form.subject3}
                  onChange={(v) => update({ subject3: v })}
                  options={admissionsSubjectOptions}
                  allowCustom
                  placeholder={t("case_form.eg_sat")}
                  searchPlaceholder={t("case_form.search_subject")}
                  emptyText={t("case_form.subject_custom")}
                  className={controlClassName}
                />
              </div>
            ) : null}
            {form.subject3 ? (
              <div>
                <label className={labelClassName} htmlFor={`${idPrefix}-admissions-subject4`}>
                  {t("case_form.fourth_subject_optional")}
                </label>
                <SearchableSelect
                  value={form.subject4}
                  onChange={(v) => update({ subject4: v })}
                  options={admissionsSubjectOptions}
                  allowCustom
                  placeholder={t("case_form.eg_ielts")}
                  searchPlaceholder={t("case_form.search_subject")}
                  emptyText={t("case_form.subject_custom")}
                  className={controlClassName}
                />
              </div>
            ) : null}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-pathway`}>
                {t("case_form.target_pathway")}
                {errors.targetPathway === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.targetPathway}
                onChange={(v) => update({ targetPathway: v })}
                options={loc(TARGET_PATHWAY_OPTIONS, "pathway")}
                placeholder={t("case_form.select_pathway")}
                searchPlaceholder={t("case_form.search_pathway")}
                className={controlClassName}
                invalid={Boolean(errors.targetPathway)}
              />
              {errors.targetPathway && errors.targetPathway !== "Required" ? (
                <p className="mt-1 text-xs font-medium text-destructive">{errors.targetPathway}</p>
              ) : null}
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-test`}>
                {t("case_form.interview_test")}
                {errors.interviewTest === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.interviewTest}
                onChange={(v) => update({ interviewTest: v })}
                options={INTERVIEW_TEST_OPTIONS}
                placeholder={t("case_form.select_interview_test")}
                searchPlaceholder={t("case_form.search_test")}
                className={controlClassName}
                invalid={Boolean(errors.interviewTest)}
              />
              {errors.interviewTest && errors.interviewTest !== "Required" ? (
                <p className="mt-1 text-xs font-medium text-destructive">{errors.interviewTest}</p>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label className={labelClassName} htmlFor={`${idPrefix}-target-school`}>
                {t("case_form.target_school_optional")}
              </label>
              <SearchableSelect
                value={form.targetSchool}
                onChange={(v) => update({ targetSchool: v })}
                options={TARGET_SCHOOL_OPTIONS}
                allowCustom
                placeholder={t("case_form.search_target_school")}
                searchPlaceholder={t("case_form.search_school")}
                emptyText={t("case_form.school_custom")}
                className={controlClassName}
              />
            </div>
            <p className="text-xs font-medium text-muted-foreground sm:col-span-2">
              {t("case_form.student_info")}
            </p>
            {/* Issue #437: case-level student gender (both tutoring and
                admissions paths), never an account field. */}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-student-gender`}>
                {t("case_form.student_gender")}
                {errors.studentGender === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.studentGender}
                onChange={(v) => update({ studentGender: v })}
                options={loc(STUDENT_GENDER_OPTIONS, "student_gender")}
                placeholder={t("case_form.select_gender")}
                searchPlaceholder={t("case_form.search_gender")}
                className={controlClassName}
                invalid={Boolean(errors.studentGender)}
              />
              {errors.studentGender && errors.studentGender !== "Required" ? (
                <p className="mt-1 text-xs font-medium text-destructive">{errors.studentGender}</p>
              ) : null}
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-year`}>
                {t("case_form.year_optional")}
              </label>
              <SearchableSelect
                value={form.year}
                onChange={(v) => update({ year: v })}
                options={loc(LEVEL_OPTIONS, "level")}
                placeholder={t("case_form.select_year")}
                searchPlaceholder={t("case_form.search_year")}
                className={controlClassName}
              />
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-school-name`}>
                {t("case_form.current_school_optional")}
              </label>
              <Input
                id={`${idPrefix}-school-name`}
                className={controlClassName}
                placeholder={t("case_form.current_school_placeholder")}
                value={form.schoolName}
                onChange={(e) => update({ schoolName: e.target.value })}
              />
            </div>
          </>
        ) : null}

        {step === 3 ? (
          <>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-delivery-mode`}>
                {t("case_form.delivery_mode")}
                {errors.deliveryMode === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.deliveryMode}
                onChange={handleDeliveryModeChange}
                options={loc(DELIVERY_MODE_OPTIONS, "delivery")}
                placeholder={t("case_form.select_delivery_mode")}
                searchPlaceholder={t("case_form.search_mode")}
                className={controlClassName}
                invalid={Boolean(errors.deliveryMode)}
              />
              {errors.deliveryMode && errors.deliveryMode !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.deliveryMode}
                </p>
              ) : null}
            </div>
            {showMtr ? (
              <div>
                <label className={labelClassName} htmlFor={`${idPrefix}-district`}>
                  {t("case_form.nearest_mtr")}
                  {errors.district === "Required" ? <RequiredFlag /> : null}
                </label>
                <MtrStationSelect
                  value={form.district}
                  onChange={(v) => update({ district: v })}
                  placeholder={t("case_form.select_station")}
                  className={controlClassName}
                  invalid={Boolean(errors.district)}
                />
                {errors.district && errors.district !== "Required" ? (
                  <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                    {errors.district}
                  </p>
                ) : null}
              </div>
            ) : null}
            {/* #656: coarse estate / building (optional, no street or unit). */}
            {showMtr ? (
              <div>
                <label className={labelClassName} htmlFor={`${idPrefix}-estate`}>
                  {t("case_intake.estate_label")}
                </label>
                <Input
                  id={`${idPrefix}-estate`}
                  className={controlClassName}
                  maxLength={80}
                  placeholder={t("case_intake.estate_placeholder")}
                  value={form.locationEstate}
                  onChange={(e) => update({ locationEstate: e.target.value })}
                />
              </div>
            ) : null}
            {/* #656: parent-set cadence, duration and start band. */}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-per-week`}>
                {t("case_intake.per_week_label")}
              </label>
              <Select
                value={form.sessionsPerWeek}
                onValueChange={(v) => update({ sessionsPerWeek: v })}
              >
                <SelectTrigger id={`${idPrefix}-per-week`} className={controlClassName}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["1", "2", "3", "4", "5", "6", "7"].map((n) => (
                    <SelectItem key={n} value={n}>
                      {t("case_intake.per_week_value", { count: Number(n) })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-length`}>
                {t("case_intake.length_label")}
              </label>
              <Select
                value={form.sessionLengthMinutes}
                onValueChange={(v) => update({ sessionLengthMinutes: v })}
              >
                <SelectTrigger id={`${idPrefix}-length`} className={controlClassName}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LESSON_LENGTHS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {t("case_intake.length_value", { hours: Number(m) / 60 })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="sm:col-span-2">
              <span className={labelClassName}>{t("case_intake.start_label")}</span>
              <div className="flex flex-wrap gap-2">
                {(["asap", "two_weeks", "one_month", "flexible"] as const).map((band) => (
                  <button
                    key={band}
                    type="button"
                    aria-pressed={form.startTiming === band}
                    onClick={() => update({ startTiming: form.startTiming === band ? "" : band })}
                    className={cn(
                      "rounded-full border px-3.5 py-1.5 text-sm font-semibold",
                      form.startTiming === band
                        ? "border-[color:var(--ink)] bg-[color:var(--ink)] text-[color:var(--surface-invert-fg)]"
                        : "border-border text-[color:var(--ink)]/75",
                    )}
                  >
                    {t(`case_intake.start_${band}`)}
                  </button>
                ))}
              </div>
            </div>
            {/* #656: preferred schedule is a soft preference, never a booking;
                the final schedule is set in Case Manager after a match. */}
            <div className="sm:col-span-2">
              <span className={labelClassName}>{t("case_intake.schedule_label")}</span>
              <div className="flex flex-wrap gap-2">
                {(["flexible", "specific"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={form.scheduleMode === mode}
                    onClick={() => update({ scheduleMode: mode })}
                    className={cn(
                      "rounded-full border px-3.5 py-1.5 text-sm font-semibold",
                      form.scheduleMode === mode
                        ? "border-[color:var(--ink)] bg-[color:var(--ink)] text-[color:var(--surface-invert-fg)]"
                        : "border-border text-[color:var(--ink)]/75",
                    )}
                  >
                    {t(`case_intake.schedule_${mode}`)}
                  </button>
                ))}
              </div>
              {form.scheduleMode === "specific" ? (
                <div className="mt-3 overflow-x-auto">
                  <table className="text-xs">
                    <thead>
                      <tr>
                        <th />
                        {WEEK_DAYS.map((day) => (
                          <th key={day} className="px-1 pb-1 font-semibold text-muted-foreground">
                            {t(`case_intake.day_${day}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {DAY_PERIODS.map((period) => (
                        <tr key={period}>
                          <th className="pr-2 text-left font-semibold text-muted-foreground">
                            {t(`case_intake.period_${period}`)}
                          </th>
                          {WEEK_DAYS.map((day) => {
                            const slot = `${day}-${period}`;
                            const on = form.scheduleSlots.includes(slot);
                            const stateKey = slotStateLabelKey(slot, fitSchedule);
                            return (
                              <td key={slot} className="p-0.5">
                                <button
                                  type="button"
                                  aria-pressed={on}
                                  aria-label={`${t(`case_intake.day_${day}`)} ${t(`case_intake.period_${period}`)}${stateKey ? ` ${t(stateKey)}` : ""}`}
                                  title={stateKey ? t(stateKey) : undefined}
                                  onClick={() => toggleSlot(slot)}
                                  className={cn(
                                    "h-8 w-9 rounded-md border",
                                    on
                                      ? "border-[color:var(--brand-link)] bg-[color:var(--brand-link)]/20"
                                      : (slotStateClass(slot, fitSchedule) ?? "border-border"),
                                  )}
                                >
                                  {on ? (
                                    <Check className="mx-auto h-3.5 w-3.5" aria-hidden />
                                  ) : null}
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {fitSchedule &&
                  (fitSchedule.occupied.length > 0 ||
                    fitSchedule.proposed.length > 0 ||
                    fitSchedule.blocked.size > 0) ? (
                    <div className="mt-2">
                      <ScheduleLegend />
                    </div>
                  ) : null}
                </div>
              ) : null}
              <Input
                className={cn(controlClassName, "mt-3")}
                maxLength={200}
                placeholder={t("case_intake.schedule_note_placeholder")}
                value={form.scheduleNote}
                onChange={(e) => update({ scheduleNote: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">{t("case_intake.schedule_hint")}</p>
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-budget-max`}>
                {t("case_form.hourly_budget")}
                {errors.budgetMax === "Required" ? <RequiredFlag /> : null}
              </label>
              <div className="flex items-center gap-2">
                <Select
                  value={form.budgetCurrency}
                  onValueChange={(v) => {
                    // #380 review: freeze the seed sync once the visitor
                    // picks a currency themselves.
                    budgetCurrencyTouched.current = true;
                    update({ budgetCurrency: v });
                  }}
                >
                  <SelectTrigger
                    aria-label={t("case_form.budget_currency")}
                    className="w-24 shrink-0 px-3"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_CURRENCIES.map((code) => (
                      <SelectItem key={code} value={code}>
                        {code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  id={`${idPrefix}-budget-min`}
                  aria-label={`Minimum hourly budget in ${form.budgetCurrency}`}
                  className={controlClassName}
                  placeholder={t("case_form.min_optional")}
                  inputMode="numeric"
                  value={form.budgetMin}
                  onChange={(e) => update({ budgetMin: e.target.value.replace(/[^\d]/g, "") })}
                />
                <span className="text-sm font-bold text-muted-foreground">&ndash;</span>
                <Input
                  id={`${idPrefix}-budget-max`}
                  className={cn(controlClassName, errors.budgetMax && invalidInputClassName)}
                  aria-invalid={errors.budgetMax ? true : undefined}
                  placeholder={t("case_form.max")}
                  inputMode="numeric"
                  value={form.budgetMax}
                  onChange={(e) => update({ budgetMax: e.target.value.replace(/[^\d]/g, "") })}
                />
              </div>
              {/* Issue #114: live HK$ baseline so parents see the equivalent
                  concierge works from, hidden for HKD (no conversion). */}
              {budgetApproxNote ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  &asymp; {budgetApproxNote} / hr
                </p>
              ) : null}
              {errors.budgetMax && errors.budgetMax !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.budgetMax}
                </p>
              ) : null}
            </div>
            {/* Issue #423 (sections 2+3): structured package dropdowns —
                no random input; these feed the card's fee pill, students
                row and rate suffix. */}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-package-type`}>
                {t("case_board.form_package_type")}
              </label>
              <SearchableSelect
                value={form.packageType}
                onChange={(v) => update({ packageType: v || "ongoing_1_5" })}
                options={loc(PACKAGE_TYPE_OPTIONS, "package")}
                placeholder={t("case_board.form_package_type")}
                searchPlaceholder={t("case_board.form_package_type")}
                className={controlClassName}
              />
            </div>
            {/* #548: private pro-bono / reduced-rate request. Strictly
                private to the matched tutor + staff; never public. */}
            <div className="sm:col-span-2 rounded-xl border border-border bg-[color:var(--foreground)]/[0.02] p-3">
              <label className="flex items-start gap-2 text-sm text-[color:var(--ink)]">
                <input
                  type="checkbox"
                  checked={form.proBonoRequest}
                  onChange={(e) => update({ proBonoRequest: e.target.checked })}
                  className="mt-0.5"
                />
                <span>
                  {t("case_board.form_probono_request")}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {t("case_board.form_probono_privacy")}
                  </span>
                </span>
              </label>
              {form.proBonoRequest && (
                <textarea
                  value={form.proBonoNote}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => update({ proBonoNote: e.target.value })}
                  placeholder={t("case_board.form_probono_note")}
                  className={`${controlClassName} mt-2`}
                />
              )}
              {/* #794 §2.3: optional proof upload, launched from the ask itself.
                  Uploading nothing keeps the request Self-Declared. */}
              {user ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 px-4 text-xs font-semibold"
                    onClick={() => setVerifyOpen(true)}
                  >
                    {t("need_verification.upload_title")}
                  </Button>
                  {needVerification?.state === "verified" ? (
                    <Badge variant="success">{t("need_verification.badge_verified")}</Badge>
                  ) : null}
                </div>
              ) : null}
              <NeedVerificationModal open={verifyOpen} onOpenChange={setVerifyOpen} />
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-student-count`}>
                {t("case_board.form_student_count")}
              </label>
              <SearchableSelect
                value={form.studentCount}
                onChange={(v) => update({ studentCount: v || "1" })}
                options={loc(STUDENT_COUNT_OPTIONS, "student_count")}
                placeholder={t("case_board.form_student_count")}
                searchPlaceholder={t("case_board.form_student_count")}
                className={controlClassName}
              />
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-rate-unit`}>
                {t("case_board.form_rate_unit")}
              </label>
              <SearchableSelect
                value={form.rateUnit}
                onChange={(v) => update({ rateUnit: v || "hr" })}
                options={loc(RATE_UNIT_OPTIONS, "rate_unit")}
                placeholder={t("case_board.form_rate_unit")}
                searchPlaceholder={t("case_board.form_rate_unit")}
                className={controlClassName}
              />
            </div>
            {/* Issue #391: class format preference, lets staff match the
                family into open small-group cohorts when they're open to it. */}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-class-format`}>
                {t("case_board.form_class_format")}
              </label>
              <SearchableSelect
                value={form.classFormat}
                onChange={(v) => update({ classFormat: v || "either" })}
                options={loc(CLASS_FORMAT_OPTIONS, "class_format")}
                placeholder={t("case_board.form_class_format")}
                searchPlaceholder={t("case_board.form_class_format")}
                className={controlClassName}
              />
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-tutor-background`}>
                {t("case_form.tutor_background_optional")}
              </label>
              <SearchableSelect
                value={form.tutorBackground}
                onChange={(v) => update({ tutorBackground: v || "any" })}
                options={loc(TUTOR_BACKGROUND_OPTIONS, "tutor_background")}
                placeholder={t("case_form.no_preference")}
                searchPlaceholder={t("case_form.search_background")}
                className={controlClassName}
              />
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                Note: Official Examiners typically command double the hourly rate of University
                Students
              </p>
            </div>
            {/* Issue #437: case-level tutor gender preference. Hard
                preference, the case board dims Apply on a mismatch. */}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-tutor-gender`}>
                {t("case_form.tutor_gender_pref")}
              </label>
              <SearchableSelect
                value={form.tutorGenderPreference}
                onChange={(v) => update({ tutorGenderPreference: v || "any" })}
                options={loc(TUTOR_GENDER_OPTIONS, "tutor_gender")}
                placeholder={t("case_form.no_preference")}
                searchPlaceholder={t("case_form.search_preference")}
                className={controlClassName}
              />
            </div>
            {/* #782 §2.2: soft SCRC preference, face-to-face K-12 only. */}
            {scrcPreferenceApplies({
              academicLevel: form.academicLevel,
              mode: form.deliveryMode,
            }) ? (
              <label
                htmlFor={`${idPrefix}-prefer-scrc`}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-[color:var(--ink)]/10 p-3 text-sm"
              >
                <Checkbox
                  id={`${idPrefix}-prefer-scrc`}
                  className="mt-0.5"
                  checked={form.preferScrcTutor}
                  onCheckedChange={(v) => update({ preferScrcTutor: v === true })}
                />
                <span>
                  <span className="block font-medium">{t("scrc.request_label")}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {t("scrc.request_hint")}
                  </span>
                </span>
              </label>
            ) : null}
            {/* Issue #412 E: parent B2C compliance triage. A third-party
                engager or non-tutoring duties puts the request on
                compliance_hold for staff re-screening before matching. */}
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-engager`}>
                {t("case_request.triage_engager_label")}
                {errors.engager === "Required" ? <RequiredFlag /> : null}
              </label>
              <SearchableSelect
                value={form.engager}
                onChange={(v) => update({ engager: v || "" })}
                options={loc(PARENT_ENGAGER_OPTIONS, "engager")}
                placeholder={t("case_request.triage_engager_label")}
                searchPlaceholder={t("case_request.triage_engager_label")}
                className={controlClassName}
                invalid={Boolean(errors.engager)}
              />
              {errors.engager && errors.engager !== "Required" ? (
                <p role="alert" className="mt-1 text-xs font-semibold text-destructive">
                  {errors.engager}
                </p>
              ) : null}
            </div>
            <div>
              <label className={labelClassName} htmlFor={`${idPrefix}-non-tutoring-duties`}>
                {t("case_request.triage_duties_label")}
              </label>
              <SearchableSelect
                value={form.nonTutoringDuties}
                onChange={(v) => update({ nonTutoringDuties: v || "no" })}
                options={loc(PARENT_DUTIES_OPTIONS, "duties")}
                placeholder={t("case_request.triage_duties_label")}
                searchPlaceholder={t("case_request.triage_duties_label")}
                className={controlClassName}
              />
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {t("case_request.triage_duties_hint")}
              </p>
            </div>
            {/* Issue #199: SEN support section, Yes/No toggle reveals the
                category multi-select and optional details. */}
            <div className="sm:col-span-2">
              <span className={labelClassName}>{t("sen.case_toggle")}</span>
              <div className="mt-2 flex gap-2">
                {[
                  { value: false, label: t("sen.no") },
                  { value: true, label: t("sen.yes") },
                ].map((option) => {
                  const active = form.senRequired === option.value;
                  return (
                    <button
                      key={String(option.value)}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        update({
                          senRequired: option.value,
                          ...(option.value ? {} : { senCategories: [], senDetails: "" }),
                        })
                      }
                      className={cn(
                        "inline-flex h-9 items-center rounded-full border px-5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
                        active
                          ? "border-[color:var(--brand-link)] bg-[color:var(--brand-link)]/10 text-[color:var(--ink)]"
                          : "border-border text-muted-foreground hover:border-[color:var(--brand-link)] hover:text-[color:var(--ink)]",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {form.senRequired ? (
                <div className="mt-4 space-y-4">
                  <div
                    role="group"
                    aria-label={t("sen.categories_aria")}
                    className="space-y-1 rounded-sm border border-border p-3"
                  >
                    {SEN_CATEGORY_OPTIONS.map((category) => {
                      const active = form.senCategories.includes(category);
                      return (
                        <label
                          key={category}
                          className="flex cursor-pointer items-center gap-3 rounded-sm px-2 py-1.5 text-sm text-[color:var(--ink)] transition-colors hover:bg-[color:var(--foreground)]/[0.04]"
                        >
                          <Checkbox
                            checked={active}
                            onCheckedChange={(checked) =>
                              update({
                                senCategories: checked
                                  ? [...form.senCategories, category]
                                  : form.senCategories.filter((item) => item !== category),
                              })
                            }
                          />
                          <span className="font-medium">{senCategoryLabels[category]}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div>
                    <label className={labelClassName} htmlFor={`${idPrefix}-sen-details`}>
                      {t("sen.case_details_label")}
                    </label>
                    <Textarea
                      id={`${idPrefix}-sen-details`}
                      rows={3}
                      maxLength={2000}
                      className="w-full rounded-sm"
                      placeholder={t("sen.case_details_placeholder")}
                      value={form.senDetails}
                      onChange={(e) => update({ senDetails: e.target.value })}
                    />
                  </div>
                </div>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label className={labelClassName} htmlFor={`${idPrefix}-notes`}>
                {t("case_form.additional_needs_optional")}
              </label>
              <Textarea
                id={`${idPrefix}-notes`}
                rows={4}
                maxLength={500}
                className="w-full rounded-sm"
                placeholder={t("case_board.notes_placeholder")}
                value={form.notes}
                onChange={(e) => update({ notes: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {t("case_board.notes_counter", { count: form.notes.length })}
              </p>
            </div>
            {/* Issue #311: preset tags as chips, one tap adds it, one tap on
                a saved chip removes it. Optional; typing stays on the notes
                field. Parent picks never displace the auto-derived subject
                tags (mergeCaseTags keeps those in full). Tutors search this
                vocabulary on /tutors. */}
            <div className="sm:col-span-2">
              <span className={labelClassName}>{t("case_form.tags_optional")}</span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CASE_TAG_OPTIONS.map((tag) => {
                  const active = form.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        update({
                          tags: active
                            ? form.tags.filter((item) => item !== tag)
                            : form.tags.length < MAX_PROFILE_TAGS
                              ? [...form.tags, tag]
                              : form.tags,
                        })
                      }
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
                        active
                          ? "border-[color:var(--brand-link)] bg-[color:var(--brand-link)]/10 text-[color:var(--ink)]"
                          : "border-border text-muted-foreground hover:border-[color:var(--brand-link)] hover:text-[color:var(--ink)]",
                      )}
                    >
                      <Hash className="h-3 w-3" aria-hidden="true" />
                      {tag}
                    </button>
                  );
                })}
              </div>
              {form.tags.length >= MAX_PROFILE_TAGS ? (
                <p className="mt-1.5 text-xs font-medium text-muted-foreground">
                  {t("case_form.max_tags", { count: MAX_PROFILE_TAGS })}
                </p>
              ) : (
                <div className="mt-2 flex items-center gap-1.5">
                  <input
                    value={customTag}
                    onChange={(e) => setCustomTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomTag();
                      }
                    }}
                    maxLength={MAX_PROFILE_TAG_LENGTH}
                    placeholder={t("case_intake.tag_custom_placeholder")}
                    aria-label={t("case_intake.tag_custom_label")}
                    className="h-9 flex-1 rounded-full border border-input bg-transparent px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addCustomTag}
                    className="inline-flex h-9 shrink-0 items-center rounded-full border border-border px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-[color:var(--brand-link)] hover:text-[color:var(--ink)]"
                  >
                    {t("case_intake.tag_custom_add")}
                  </button>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>

      {/* Honeypot: hidden from humans, filled by bots */}
      <input
        ref={honeypot}
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />

      {step === 3 ? (
        <div className="mt-6 grid gap-1.5">
          {/* Issue #253 (F2): the fee rule, shown before the payer agrees. */}
          <div className="rounded-sm border border-border bg-muted/50 p-4 text-sm">
            <p className="font-semibold">{t("case_request.fee_notice_title")}</p>
            <p className="mt-1 text-muted-foreground">{t("case_request.fee_notice")}</p>
          </div>
          <label className="flex gap-3 text-sm text-muted-foreground">
            <Checkbox
              checked={form.feeAgreed}
              onCheckedChange={(checked) => update({ feeAgreed: checked === true })}
              aria-invalid={errors.feeAgreed ? true : undefined}
              className={errors.feeAgreed ? "border-destructive" : undefined}
            />
            <span>
              {t("case_request.fee_agree_pre")}{" "}
              <Link
                className="font-semibold text-[color:var(--brand-link)] underline underline-offset-4"
                to="/tos"
                hash="tos-matching"
                target="_blank"
              >
                {t("case_request.fee_agree_link")}
              </Link>
              {t("case_request.fee_agree_post", { version: FEE_TERMS_VERSION })}
              {errors.feeAgreed ? (
                <span className="ml-2 align-middle text-xs font-medium text-destructive">
                  Required
                </span>
              ) : null}
            </span>
          </label>
          {integrity.required ? (
            <div className="rounded-sm border border-[color:var(--warning)]/40 bg-[color:var(--warning)]/[0.06] p-3">
              <label className="flex gap-3 text-sm text-muted-foreground">
                <Checkbox
                  checked={form.integrityAgreed}
                  onCheckedChange={(checked) => update({ integrityAgreed: checked === true })}
                  aria-invalid={errors.integrityAgreed ? true : undefined}
                  className={errors.integrityAgreed ? "border-destructive" : undefined}
                />
                <span>
                  {t("case_request.integrity_precheck")}
                  {errors.integrityAgreed ? (
                    <span className="ml-2 align-middle text-xs font-medium text-destructive">
                      Required
                    </span>
                  ) : null}
                </span>
              </label>
            </div>
          ) : null}
          <label className="flex gap-3 text-sm text-muted-foreground">
            <Checkbox
              checked={form.termsAgreed}
              onCheckedChange={(checked) => update({ termsAgreed: checked === true })}
              aria-invalid={errors.termsAgreed ? true : undefined}
              className={errors.termsAgreed ? "border-destructive" : undefined}
            />{" "}
            <span>
              {t("case_form.agree_prefix")}{" "}
              <Link
                className="font-semibold text-[color:var(--brand-link)] underline underline-offset-4"
                to="/tos"
                target="_blank"
              >
                {t("case_form.terms")}
              </Link>{" "}
              and confirm the details above are accurate.
              {errors.termsAgreed ? (
                <span className="ml-2 align-middle text-xs font-medium text-destructive">
                  Required
                </span>
              ) : null}
            </span>
          </label>
        </div>
      ) : null}

      {/* #529: +852 OTP on the final step (renders nothing while the gate is off). */}
      <ScheduleClashDialog
        open={clashLines.length > 0}
        flow="request"
        lines={clashLines}
        pending={submitMutation.isPending}
        onBack={() => setClashLines([])}
        onProceed={() => {
          setClashLines([]);
          runFinalSubmit();
        }}
      />
      {step === 3 && (
        <div className="mt-6">
          <PhoneVerifyCard defaultPhone={form.contactPhone} />
        </div>
      )}
      <div className="mt-6 flex flex-col gap-3 border-t border-border pt-6">
        {/* #759 Part 1: guests sign in with Google at the moment of submit. */}
        {!user && step === 3 ? (
          <p className="text-center text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {t("pending_submit.helper_notice")}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            className="h-12 rounded-sm px-6 font-bold"
            disabled={step === 1}
            onClick={() => {
              setStep((prev) => Math.max(1, prev - 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <ArrowLeft className="mr-2 h-5 w-5" /> {t("case_form.back")}
          </Button>
          <Button
            type="submit"
            disabled={submitMutation.isPending || autoSubmitStage === "fire"}
            loading={submitMutation.isPending}
            variant="solid"
            color="blue"
            className="h-12 w-full rounded-sm px-8 font-bold sm:w-auto"
          >
            {autoSubmitStage === "fire" ? (
              t("pending_submit.hydrating")
            ) : step < 3 ? (
              <>
                {t("case_form.next")} <ArrowRight className="ml-2 h-5 w-5" />
              </>
            ) : user ? (
              <>
                <Send className="mr-2 h-5 w-5" /> {t("case_form.submit")}
              </>
            ) : (
              <>
                <GoogleGIcon className="mr-2 h-4 w-4" />
                {t("pending_submit.guest_cta_case")}
              </>
            )}
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground sm:text-sm">
          {t("case_form.free_note")}
        </p>
      </div>
    </form>
  );
}

function isAdmissionsPath(supportType: string): boolean {
  return supportType === "admissions";
}

function fieldStepOf(field: keyof FormState): number {
  if (
    field === "academicLevel" ||
    field === "secondaryBand" ||
    field === "uniField" ||
    field === "uniName" ||
    field === "uniProgram" ||
    field === "uniCourseCodes" ||
    field === "kindergartenTopics" ||
    field === "requesterType" ||
    field === "whoFor" ||
    field === "parentName" ||
    field === "contactPhone" ||
    field === "supportType"
  ) {
    return 1;
  }
  if (
    field === "curriculum" ||
    field === "subject1" ||
    field === "instructionLanguage" ||
    field === "studentGender" ||
    field === "targetPathway" ||
    field === "interviewTest"
  ) {
    return 2;
  }
  return 3;
}
