import { cloneElement, isValidElement, useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { spring } from "@/lib/motion-tokens";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Gift,
  LocateFixed,
  Paperclip,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { WhatsAppIcon } from "@/components/layout/WhatsAppFloatButton";
import { Button } from "@/components/ui/button";
import { GoogleGIcon } from "@/components/brand/GoogleGIcon";
import { useAuth } from "@/features/auth/useAuth";
import { DatePicker, dateToIso, isoToDate } from "@/components/ui/date-picker";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { REFERRAL_CODE_PATTERN, readStoredReferralCode } from "@/lib/referral";
import { contactFilterError } from "@/lib/contact-filter";
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES, toCurrencyCode } from "@/lib/money";
import { approxHkdText } from "@/features/currency/convert";
import { useExchangeRates } from "@/features/currency/display-currency-context";
import {
  MAX_ACADEMIC_HEADLINE,
  academicHeadlineError,
  buildAcademicHeadline,
} from "@/lib/academic-headline";
import { useFormDraft } from "@/lib/use-form-draft";
import {
  clearPendingSubmission,
  readPendingSubmission,
  startPendingSubmission,
  type PendingSourceIssue,
} from "@/lib/pending-submit";
import { stashPendingFile, takePendingFile } from "@/lib/pending-files";
import { useGateOverlayPending } from "@/features/auth/gate-overlay";
import { useWhatsAppNumber } from "@/lib/use-whatsapp-number";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { ApplicationStatusPanel } from "@/features/tutor-application/application-status-card";
import { submitTutorApplication } from "@/lib/tutor-application.functions";
import { loadJoinResumeDraft, saveJoinResumeDraft } from "@/lib/join-resume.functions";
import { isInAppBrowser } from "@/features/tutor-application/in-app-browser";
// #718 + #768: the availability block reuses the SAME hourly editor as
// Dashboard → Availability, so intake and self-serve stay in lockstep. Values
// save to availability_grid_hourly / preferred_time_windows.
import { CapacityEditorFields } from "@/features/tutors/availability-editor-fields";
import { HourlyAvailabilityEditor } from "@/features/tutors/availability-hourly-editor";
import {
  emptyHourlyOpenHours,
  isHourlyGridEmpty,
  mapLegacyGridToHourly,
  parseHourlyOpenHours,
  type HourlyOpenHours,
} from "@/features/tutors/availability-grid-model";
// Legacy parser kept only to migrate drafts created before the hourly switch.
import { parseAvailabilityGrid } from "@/features/tutors/availability-grid-model";
import type { PreferredTimeWindow } from "@/features/tutors/queries";
import { PREFERRED_TIME_WINDOWS } from "@/features/tutors/queries";
import { ACTIVATION_GENDERS } from "@/features/tutor-application/activation";
import {
  FIT_OPTIONS,
  MAX_FIT,
  MAX_STYLES,
  MAX_TAGS,
  STYLE_OPTIONS,
  TAG_OPTIONS,
  chipLabel,
  sanitizeChips,
  toggleChip,
  type ChipOption,
} from "@/features/tutor-application/matching-chips";
import {
  COUNTRY_DEFAULT_TIME_ZONE,
  isValidIanaTimeZone,
  suggestTimeZone,
} from "@/features/tutor-application/time-zone";
import {
  COURSE_GRADE_OPTIONS,
  KINDERGARTEN_TOPICS,
  MAX_UNIVERSITY_COURSES,
  TARGET_TEACHING_LEVELS,
  UNIVERSITY_SUGGESTIONS,
  YEARS_OF_STUDY,
  normalizeCourseGrades,
  normalizeKindergartenTopics,
  normalizeTargetLevels,
  normalizeUniversityCourses,
  normalizeUniversityGpa,
  normalizeUniversityYear,
} from "@/features/tutors/verticals";
import { useVerticalLabels } from "@/features/tutors/verticals-labels";
import { TermsGateCheckbox } from "@/features/legal/TermsGateCheckbox";
import {
  ACCEPT_ATTRIBUTE,
  ACCEPTED_FILE_TYPES,
  ACCEPTED_PORTFOLIO_IMAGE_TYPES,
  CURRICULUM_OPTIONS,
  EMAIL_REGEX,
  EXAMINING_BOARD_OPTIONS,
  FORMAT_OPTIONS,
  MATERIALS_OPTIONS,
  MAX_FILES,
  MAX_FILE_BYTES,
  MAX_PORTFOLIO_FILES,
  PHONE_REGEX,
  PORTFOLIO_ACCEPT_ATTRIBUTE,
  PROFILE_PHOTO_ACCEPT_ATTRIBUTE,
  PROFESSIONAL_ROLE_OPTIONS,
  PROFESSIONAL_FORM_STATUSES,
  STATUS_FORM_OPTIONS,
  TEACHING_QUALIFICATION_OPTIONS,
  tutorApplicationSchema,
} from "@/lib/tutor-application.schema";
import {
  getJoinEducationPrefill,
  type AcademicRecord,
} from "@/features/account/academic-records.functions";
import {
  getNearestMtrStation,
  getReachableMtrStations,
  MTR_LINES,
  MTR_STATION_OPTIONS,
  toggleLineStations,
} from "./mtr";
import {
  getGradesForSelection,
  getSystem,
  IELTS_COMPONENT_LABELS,
  ISAT_COMPONENT_LABELS,
  UCAT_COMPONENT_LABELS,
} from "@/features/tutors/examSystems";
import {
  DEFAULT_SUBJECT_OPTIONS,
  TEACHING_CURRICULA,
  getSubjectOptionsForCategory,
} from "@/features/tutors/subjects";
import {
  MAX_RATE_ROWS,
  RATE_MAX,
  RATE_MIN,
  RATE_NOTE_MAX,
  RATE_ROW_LABEL_MAX,
  TRAVEL_NOTE_MAX,
  isValidTutorRate,
  normalizeTutorRateRows,
} from "@/features/tutors/rates";
import { SEN_CATEGORY_OPTIONS } from "@/features/tutors/sen";
import { useSenCategoryLabels } from "@/features/tutors/sen-labels";

type ScoreRow = {
  subject: string;
  grade: string;
  level: string;
  gradeSystem: string;
  papers: { label: string; score: string }[];
};
// Issue #309: no evidence at /join, qualifications are TEXT answers only;
// grade slips upload per-grade from the profile editor (tutor_grades).
type Qualification = {
  curriculum: string;
  overall: string;
  boards: string[];
  scores: ScoreRow[];
  best6: string;
};
type Achievement = {
  title: string;
  description: string;
};

const SYSTEM_IDS: Record<string, string> = {
  IBDP: "ib",
  "A-Level": "alevel",
  "IGCSE / GCSE": "igcse",
  HKDSE: "dse",
  AP: "ap",
  SAT: "sat",
  IELTS: "ielts",
  ISAT: "isat",
  "UCAT(3600)": "ucat",
  "UCAT(2700)": "ucat",
};
const IELTS_CURRICULUM = "IELTS";
const IELTS_OVERALL_SUBJECT = "IELTS Overall";
const ISAT_CURRICULUM = "ISAT";
const UCAT_3600_CURRICULUM = "UCAT(3600)";
const UCAT_2700_CURRICULUM = "UCAT(2700)";
const isUcatCurriculum = (curriculum: string) =>
  curriculum === UCAT_3600_CURRICULUM || curriculum === UCAT_2700_CURRICULUM;
const ucatTotalCap = (curriculum: string) => (curriculum === UCAT_2700_CURRICULUM ? 2700 : 3600);
const ISAT_OVERALL_SUBJECT = "ISAT Overall";
const UCAT_TOTAL_SUBJECT = "UCAT Total";
// Curricula whose score entry is one fixed subject row with a fixed set of
// component (paper) breakdowns.
const FIXED_SCORE_SUBJECTS: Record<string, string> = {
  [IELTS_CURRICULUM]: IELTS_OVERALL_SUBJECT,
  [ISAT_CURRICULUM]: ISAT_OVERALL_SUBJECT,
  [UCAT_3600_CURRICULUM]: UCAT_TOTAL_SUBJECT,
  [UCAT_2700_CURRICULUM]: UCAT_TOTAL_SUBJECT,
};
// From 2025 the UCAT withdrew Abstract Reasoning, so UCAT(2700) has four
// components while UCAT(3600) keeps all five.
const UCAT_2025_COMPONENT_LABELS = UCAT_COMPONENT_LABELS.filter(
  (label) => label !== "Abstract Reasoning",
);
const ucatComponentLabels = (curriculum: string): readonly string[] =>
  curriculum === UCAT_2700_CURRICULUM ? UCAT_2025_COMPONENT_LABELS : UCAT_COMPONENT_LABELS;
const LANGUAGES = ["English", "Cantonese", "Mandarin"];
const COUNTRY_OPTIONS = [
  "Hong Kong",
  "Mainland China",
  "Macau",
  "Singapore",
  "United Kingdom",
  "United States",
  "Canada",
  "Australia",
  "Other",
];
// Issue #798: datalist suggestions for the confirmed time zone input; the
// country default is prepended at render time. Never a closed list — the tutor
// can type any valid IANA zone.
const TIME_ZONE_OPTIONS = [
  "Asia/Hong_Kong",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "America/Toronto",
  "Australia/Sydney",
];
const COUNTRY_DIAL_CODES: Record<string, string> = {
  "Hong Kong": "+852",
  "Mainland China": "+86",
  Macau: "+853",
  Singapore: "+65",
  "United Kingdom": "+44",
  "United States": "+1",
  Canada: "+1",
  Australia: "+61",
};
const ACADEMIC_STEPS = [
  "join.form.heading_basic_info",
  "join.form.heading_academics",
  "join.form.heading_subjects",
  "join.form.heading_preferences",
  "join.form.heading_experience",
  "join.form.heading_logistics",
  "join.form.heading_acknowledgments",
];
const PROFESSIONAL_STEPS = [
  "Basic Details",
  "Academics",
  "Subjects Taught",
  "Preferences",
  "Experience",
  "Rate",
  "Acknowledgments",
];

const labelClassName =
  "mb-1.5 block text-sm font-bold text-[color:var(--ink)] after:ml-0.5 after:text-[color:var(--muted-foreground)]";
const labelTextClassName =
  "text-sm font-bold text-[color:var(--ink)] after:ml-0.5 after:text-[color:var(--muted-foreground)]";
const controlClassName = "h-11 w-full rounded-sm";
const invalidInputClassName =
  "border-destructive hover:border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30";
const focusableSelector = "input, select, textarea, button, [tabindex]";

// QA 2026-12-01: these flags used to sit INSIDE the <label>, so the accessible
// name of the input became "Full Name Required" — the state was baked into the
// field's name instead of being read as a hint. They now sit beside the label.
function RequiredFlag() {
  const { t } = useTranslation();
  return <span className="text-xs font-medium text-destructive">{t("join.form.required")}</span>;
}

function OptionalFlag() {
  const { t } = useTranslation();
  return (
    <span className="text-xs font-medium text-muted-foreground">{t("join.form.optional")}</span>
  );
}

type FieldProps = {
  label: string;
  required?: boolean;
  optional?: boolean;
  error?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
};

function Field({ label, error, optional, hint, className, children }: FieldProps) {
  // QA 2026-12-01: the label had no htmlFor and the control no id, so seven
  // first-step fields had NO programmatic label — a screen reader announced the
  // placeholder instead ("Chan Hau Yui Hauzton" for Full Name). useId gives the
  // pair a stable id, and the error/hint get describedby ids so the reason is
  // read with the field rather than floating on the page.
  const autoId = useId();
  const controlId = `tutor-field${autoId}`;
  const errorId = `${controlId}-error`;
  const hintId = `${controlId}-hint`;
  const isInput = isValidElement(children) && children.type === Input;
  const showInlineError = Boolean(error) && error !== "Required";
  const describedBy =
    [showInlineError ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;

  const control = isInput
    ? cloneElement(
        children as React.ReactElement<{
          id?: string;
          className?: string;
          "aria-invalid"?: boolean;
          "aria-describedby"?: string;
        }>,
        {
          id: controlId,
          className: cn(
            controlClassName,
            error && invalidInputClassName,
            (children.props as { className?: string }).className,
          ),
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy,
        },
      )
    : children;

  return (
    <div className={cn("min-w-0", className)} data-invalid={error ? "true" : undefined}>
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2">
        <label htmlFor={isInput ? controlId : undefined} className={labelTextClassName}>
          {label}
        </label>
        {error === "Required" ? <RequiredFlag /> : null}
        {error !== "Required" && optional ? <OptionalFlag /> : null}
      </div>
      {control}
      {showInlineError ? (
        <p id={errorId} role="alert" className="mt-1 text-xs font-semibold text-destructive">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-xs italic leading-relaxed text-muted-foreground">{children}</p>;
}

function readableFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// #798: values are i18n keys, resolved by describeFieldError at render time
// so the "missing field" list speaks the reader's language.
const FIELD_LABELS: Record<string, string> = {
  name: "join.form.full_name",
  phone: "join.form.phone_whatsapp",
  email: "join.form.email",
  profilePhoto: "join.form.profile_photo",
  country: "join.form.country_region",
  countryOther: "join.form.country_region_specify",
  status: "join.form.current_status",
  statusOther: "join.form.current_status_specify",
  portfolioConsent: "join.form.portfolio_consent",
  portfolioImages: "join.form.portfolio_images",
  university: "join.form.university",
  programme: "join.form.degree_programme",
  postgradUniversity: "join.form.postgrad_university",
  postgradDegree: "join.form.postgrad_degree",
  medium: "join.form.medium_of_instruction",
  roles: "join.form.professional_role",
  boards: "join.form.examining_board",
  credentials: "join.form.teaching_qualifications",
  highSchool: "join.form.secondary_school",
  subjectsTaught: "join.form.subjects_willing",
  format: "join.form.mode_of_lesson",
  stations: "join.form.teaching_locations",
  onlineRate: "join.form.online_rate",
  inpersonRate: "join.form.inperson_rate",
  rateRows: "join.form.rate_rows",
  travelNote: "join.form.travel_note",
  rateNote: "join.form.rate_note",
  materials: "join.form.teaching_materials",
  gender: "join.form.gender",
  availabilityGrid: "join.form.weekly_availability",
  commission: "join.form.ack_commission",
  privacy: "join.form.ack_privacy",
  terms: "join.form.ack_terms",
  termsGate: "join.form.ack_terms_gate",
  captcha: "join.form.ack_captcha",
};

function describeFieldError(
  key: string,
  t: (k: string, o?: Record<string, unknown>) => string,
): string {
  const labelKey = FIELD_LABELS[key];
  if (labelKey) return t(labelKey);
  let match = key.match(/^curriculum-(\d+)$/);
  if (match) return t("join.form.error_curriculum", { n: Number(match[1]) + 1 });
  match = key.match(/^overall-(\d+)$/);
  if (match) return t("join.form.error_overall", { n: Number(match[1]) + 1 });
  match = key.match(/^boards-(\d+)$/);
  if (match) return t("join.form.error_boards", { n: Number(match[1]) + 1 });
  match = key.match(/^subject-(\d+)-(\d+)$/);
  if (match)
    return t("join.form.error_subject_row", { q: Number(match[1]) + 1, r: Number(match[2]) + 1 });
  match = key.match(/^grade-(\d+)-(\d+)$/);
  if (match)
    return t("join.form.error_grade_row", { q: Number(match[1]) + 1, r: Number(match[2]) + 1 });
  match = key.match(/^achievement-title-(\d+)$/);
  if (match) return t("join.form.error_achievement_title", { n: Number(match[1]) + 1 });
  match = key.match(/^achievement-description-(\d+)$/);
  if (match) return t("join.form.error_achievement_description", { n: Number(match[1]) + 1 });
  return key;
}

function isProfilePhoto(file: File) {
  return ["image/jpeg", "image/png"].includes(file.type) || /\.(jpe?g|png)$/i.test(file.name);
}

// Issue #97: Trophy Cabinet images, JPG/PNG/WebP. `File.type` can be empty on
// some mobile pickers, so fall back to the extension.
function isPortfolioImage(file: File) {
  return (
    ACCEPTED_PORTFOLIO_IMAGE_TYPES.includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name)
  );
}

/**
 * Issue #97: Trophy Cabinet multi-file picker (max 6 photos, 5MB each,
 * JPG/PNG/WebP). Strictly optional, the whole section renders no files and
 * no consent checkbox until the tutor adds one.
 */
function TrophyCabinetUpload({
  files,
  onChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const full = files.length >= MAX_PORTFOLIO_FILES;
  const { t } = useTranslation();

  const addFiles = (candidates: FileList | null | undefined) => {
    if (!candidates || candidates.length === 0) return;
    const accepted: File[] = [];
    let rejectedType = false;
    let rejectedSize = false;
    for (const candidate of Array.from(candidates)) {
      if (files.length + accepted.length >= MAX_PORTFOLIO_FILES) break;
      if (!isPortfolioImage(candidate)) {
        rejectedType = true;
        continue;
      }
      if (candidate.size > MAX_FILE_BYTES) {
        rejectedSize = true;
        continue;
      }
      accepted.push(candidate);
    }
    if (rejectedType) {
      setError(t("join.form.portfolio_type_error"));
    } else if (rejectedSize) {
      setError(t("join.form.portfolio_size_error", { size: readableFileSize(MAX_FILE_BYTES) }));
    } else if (files.length + accepted.length >= MAX_PORTFOLIO_FILES) {
      setError(null);
    } else {
      setError(null);
    }
    if (accepted.length > 0) onChange([...files, ...accepted]);
  };

  const removeFile = (index: number) => {
    setError(null);
    onChange(files.filter((_, fileIndex) => fileIndex !== index));
  };

  return (
    <div className="grid gap-3">
      {!full ? (
        <label
          className={cn(
            "flex min-h-20 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-sm border border-dashed border-border bg-[color:var(--surface-subtle)] px-3 py-4 text-center text-sm text-muted-foreground transition-colors",
            dragging && "border-[color:var(--ring)] bg-[color:var(--ring)]/[0.05]",
          )}
          onDragEnter={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            addFiles(event.dataTransfer.files);
          }}
        >
          <Upload className="h-4 w-4 text-[color:var(--muted-foreground)]" />
          <span>
            {files.length === 0
              ? t("join.form.portfolio_drop")
              : t("join.form.portfolio_add_more", {
                  count: files.length,
                  max: MAX_PORTFOLIO_FILES,
                })}
          </span>
          <input
            type="file"
            className="sr-only"
            multiple
            accept={PORTFOLIO_ACCEPT_ATTRIBUTE}
            onChange={(event) => {
              addFiles(event.target.files);
              event.currentTarget.value = "";
            }}
          />
        </label>
      ) : (
        <p className="text-xs font-semibold text-muted-foreground">
          {t("join.form.portfolio_max_reached", { max: MAX_PORTFOLIO_FILES })}
        </p>
      )}
      {files.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="group relative overflow-hidden rounded-sm border border-border bg-[color:var(--surface-subtle)]"
            >
              <img
                src={URL.createObjectURL(file)}
                alt={file.name}
                className="h-24 w-full object-cover"
                onLoad={(event) => {
                  // Revoke after the first paint so previews don't leak memory.
                  const target = event.currentTarget;
                  window.setTimeout(() => URL.revokeObjectURL(target.src), 0);
                }}
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={t("join.form.remove_named", { name: file.name })}
                className="absolute right-1 top-1 h-7 w-7 bg-[color:var(--surface)]/85 text-[color:var(--ink)] hover:bg-[color:var(--surface)]"
                onClick={() => removeFile(index)}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
              <p className="truncate px-2 py-1.5 text-[11px] text-muted-foreground">{file.name}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <p className="text-xs font-semibold text-destructive">{error}</p> : null}
    </div>
  );
}

function ProfilePhotoUpload({
  file,
  onSelect,
  onRemove,
}: {
  file: File | null;
  onSelect: (file: File) => void;
  onRemove: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const { t } = useTranslation();

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const selectFile = (candidate: File | undefined) => {
    if (!candidate) return;
    if (!isProfilePhoto(candidate)) {
      setError(t("join.form.photo_type_error"));
      return;
    }
    if (candidate.size > MAX_FILE_BYTES) {
      setError(t("join.form.photo_size_error", { size: readableFileSize(MAX_FILE_BYTES) }));
      return;
    }
    setError(null);
    onSelect(candidate);
  };

  return (
    <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-4">
      <div className="flex items-center gap-4">
        <label
          className={cn(
            "relative grid h-20 w-20 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full border border-border bg-[color:var(--surface-subtle)] text-muted-foreground transition-colors focus-within:ring-2 focus-within:ring-[color:var(--ring)] focus-within:ring-offset-2",
            dragging && "border-[color:var(--ring)] bg-[color:var(--ring)]/[0.05]",
            error && "border-destructive",
          )}
          onDragEnter={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            selectFile(event.dataTransfer.files[0]);
          }}
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={t("join.form.photo_preview_alt")}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="grid justify-items-center gap-1">
              <User className="h-6 w-6" aria-hidden="true" />
              <span className="text-[11px] font-semibold leading-none">
                {t("join.form.add_photo")}
              </span>
            </span>
          )}
          <input
            type="file"
            className="sr-only"
            accept={PROFILE_PHOTO_ACCEPT_ATTRIBUTE}
            onChange={(event) => {
              selectFile(event.target.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </label>
        {file ? (
          <div className="grid min-w-0 gap-1.5">
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={() => {
                setError(null);
                onRemove();
              }}
            >
              <X className="h-3.5 w-3.5" />
              Remove photo
            </Button>
            <p className="break-all text-xs text-muted-foreground">
              {file.name} ({readableFileSize(file.size)})
            </p>
          </div>
        ) : null}
      </div>
      <div className="grid min-w-0 gap-1.5">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Optional, adding a photo makes your profile more personal, easier for parents to
          recognise, and helps build trust. A clear headshot works best.
        </p>
        <p className="text-xs text-muted-foreground">
          JPG or PNG, up to {readableFileSize(MAX_FILE_BYTES)}.
        </p>
        {error ? <p className="text-xs font-semibold text-destructive">{error}</p> : null}
      </div>
    </div>
  );
}

/** Issue #190: tag-list editor for university course codes/names (max 12). */
function CourseTagEditor({
  entries,
  onChange,
  placeholder,
}: {
  entries: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const value = draft.trim().slice(0, 40);
    if (!value) return;
    if (entries.some((entry) => entry.toLowerCase() === value.toLowerCase())) {
      setDraft("");
      return;
    }
    if (entries.length >= MAX_UNIVERSITY_COURSES) return;
    onChange([...entries, value]);
    setDraft("");
  };
  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
        />
        <Button
          type="button"
          variant="outline"
          onClick={add}
          disabled={entries.length >= MAX_UNIVERSITY_COURSES}
        >
          Add
        </Button>
      </div>
      {entries.length > 0 ? (
        <ul className="grid gap-1.5">
          {entries.map((entry, index) => (
            <li
              key={`${entry}-${index}`}
              className="flex items-center justify-between gap-2 rounded-sm border border-border px-3 py-1.5 text-sm"
            >
              <span>{entry}</span>
              <button
                type="button"
                onClick={() => onChange(entries.filter((_, i) => i !== index))}
                className="text-muted-foreground hover:text-destructive"
                aria-label={`Remove ${entry}`}
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Issue #190: course + grade pair editor for course-specific grades. */
function CourseGradeEditor({
  rows,
  onChange,
}: {
  rows: { course: string; grade: string }[];
  onChange: (next: { course: string; grade: string }[]) => void;
}) {
  const { t } = useTranslation();
  const update = (index: number, patch: Partial<{ course: string; grade: string }>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div className="grid gap-2">
      {rows.map((row, index) => (
        <div key={index} className="flex gap-2">
          <Input
            value={row.course}
            onChange={(event) => update(index, { course: event.target.value.slice(0, 40) })}
            placeholder="Course code, e.g. ECON1210"
          />
          <Select value={row.grade} onValueChange={(grade) => update(index, { grade })}>
            <SelectTrigger className="h-11 w-28">
              <SelectValue placeholder={t("join.form.course_grade")} />
            </SelectTrigger>
            <SelectContent>
              {COURSE_GRADE_OPTIONS.map((grade) => (
                <SelectItem key={grade} value={grade}>
                  {grade}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            type="button"
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            className="text-muted-foreground hover:text-destructive"
            aria-label={t("join.form.remove_course_grade")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      {rows.length < MAX_UNIVERSITY_COURSES ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange([...rows, { course: "", grade: "" }])}
        >
          Add a course grade
        </Button>
      ) : null}
    </div>
  );
}

function blankQualification(curriculum = "IBDP"): Qualification {
  return {
    curriculum,
    overall: "",
    boards: [],
    scores: [blankScoreRow(curriculum)],
    best6: "",
  };
}

function blankScoreRow(curriculum: string): ScoreRow {
  const fixedSubject = FIXED_SCORE_SUBJECTS[curriculum];
  if (fixedSubject) {
    const system = getSystem(SYSTEM_IDS[curriculum] ?? "other");
    const paperLabels = isUcatCurriculum(curriculum)
      ? ucatComponentLabels(curriculum)
      : (system?.paperLabels ?? []);
    return {
      subject: fixedSubject,
      grade: "",
      level: "",
      gradeSystem: "",
      papers: paperLabels.map((label) => ({ label, score: "" })),
    };
  }
  return { subject: "", grade: "", level: "", gradeSystem: "", papers: [] };
}

function paperOptions(curriculum: string) {
  if (curriculum === "IBDP")
    return ["Paper 1", "Paper 2", "Paper 3", "Internal Assessment (IA)", "Individual Oral (IO)"];
  if (curriculum === "HKDSE")
    return ["Paper 1", "Paper 2", "Paper 3", "Paper 4", "School-based Assessment (SBA)"];
  if (curriculum === "AP")
    return ["Multiple Choice", "Free Response", "Portfolio / Performance Task"];
  if (curriculum === "SAT") return ["Reading & Writing", "Math"];
  if (curriculum === IELTS_CURRICULUM) return [...IELTS_COMPONENT_LABELS];
  if (curriculum === ISAT_CURRICULUM) return [...ISAT_COMPONENT_LABELS];
  if (isUcatCurriculum(curriculum)) return [...ucatComponentLabels(curriculum)];
  return ["Paper 1", "Paper 2", "Paper 3", "Paper 4", "Coursework"];
}

function Choices({
  options,
  values,
  onToggle,
  hint = "You can choose more than one.",
  invalid,
}: {
  options: readonly string[];
  values: string[];
  onToggle: (value: string) => void;
  hint?: string;
  invalid?: boolean;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-x-5 gap-y-3">
        {options.map((option) => (
          <label
            key={option}
            className="flex min-h-11 cursor-pointer items-center gap-2 py-1 text-sm text-foreground"
          >
            <Checkbox
              checked={values.includes(option)}
              onCheckedChange={() => onToggle(option)}
              aria-invalid={invalid || undefined}
              className={invalid ? "border-destructive" : undefined}
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
      <Hint>{hint}</Hint>
    </div>
  );
}

function SingleChoice({
  options,
  value,
  onChange,
  invalid,
  // Issue #718: lets chip rows render localized labels (gender) while the
  // radio value stays the canonical stored string.
  labelFor,
}: {
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  labelFor?: (option: string) => React.ReactNode;
}) {
  return (
    <RadioGroup value={value} onValueChange={onChange} className="flex flex-wrap gap-x-5 gap-y-3">
      {options.map((option) => (
        <Label
          key={option}
          className="flex min-h-11 cursor-pointer items-center gap-2 py-1 text-sm font-normal text-foreground"
        >
          <RadioGroupItem
            value={option}
            aria-invalid={invalid || undefined}
            className={invalid ? "border-destructive" : undefined}
          />
          <span>{labelFor ? labelFor(option) : option}</span>
        </Label>
      ))}
    </RadioGroup>
  );
}

function updateArray(values: string[], value: string) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function SubjectPicker({
  studiedSubjects,
  addedSubjects,
  options,
  onToggle,
  invalid,
}: {
  studiedSubjects: string[];
  addedSubjects: string[];
  options: readonly string[];
  onToggle: (subject: string) => void;
  invalid?: boolean;
}) {
  const { t } = useTranslation();
  const selectedSubjects = new Set([...studiedSubjects, ...addedSubjects]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {[...selectedSubjects].map((subject) => (
          <span
            key={subject}
            className="inline-flex items-center gap-1 rounded-md bg-[color:var(--foreground)]/[0.08] px-2.5 py-1.5 text-xs font-semibold text-[color:var(--ink)]"
          >
            {subject}
            <button
              type="button"
              aria-label={`Remove ${subject}`}
              onClick={() => onToggle(subject)}
              className="rounded-full p-0.5 text-[color:var(--ink)]/60 hover:bg-[color:var(--ink)]/10 hover:text-destructive"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {selectedSubjects.size === 0 ? (
          <span className="text-sm text-muted-foreground">
            {t("join.form.no_subjects_selected")}
          </span>
        ) : null}
        <div className="w-56">
          <SearchableSelect
            value=""
            onChange={onToggle}
            options={options.filter((subject) => !selectedSubjects.has(subject))}
            placeholder={t("join.form.add_subject")}
            searchPlaceholder={t("join.form.search_subjects")}
            emptyText={t("join.form.no_more_subjects")}
            className={controlClassName}
            invalid={invalid}
          />
        </div>
      </div>
    </div>
  );
}

const MATCHING_COPY = {
  en: {
    sectionTitle: "How you tutor (helps us match better cases)",
    sectionHint: "Optional. These answers never block publishing.",
    styleLabel: "Teaching style",
    fitLabel: "Who you work best with",
    tagLabel: "Specialty syllabus topics (optional, up to 5)",
    hint: (selected: number, max: number) => `Pick up to ${max} (${selected} selected)`,
    showAll: "Show all",
    showLess: "Show less",
  },
  zh: {
    sectionTitle: "你的教學方式（有助我們更準確配對）",
    sectionHint: "可選填，不影響發佈。",
    styleLabel: "教學風格",
    fitLabel: "最適合指導的學生",
    tagLabel: "專長課程主題（可選，最多 5 項）",
    hint: (selected: number, max: number) => `最多選 ${max} 項（已選 ${selected} 項）`,
    showAll: "顯示全部",
    showLess: "收起",
  },
} as const;

/**
 * Issue #798 AC-2: one optional chip group. Buttons (not checkboxes) because
 * the selection reads as a set of toggles; aria-pressed carries the state and
 * a full group disables its unselected chips instead of silently ignoring the
 * click.
 */
function MatchingChips({
  groupLabel,
  options,
  selected,
  max,
  language,
  onToggle,
}: {
  groupLabel: string;
  options: readonly ChipOption[];
  selected: string[];
  max: number;
  language: "en" | "zh";
  onToggle: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={groupLabel} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = selected.includes(option.value);
        const atCap = !active && selected.length >= max;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={atCap}
            onClick={() => onToggle(option.value)}
            className={cn(
              "rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors",
              active
                ? "border-transparent bg-[color:var(--foreground)]/[0.08] text-[color:var(--ink)]"
                : "border-border text-muted-foreground hover:bg-[color:var(--foreground)]/[0.04] hover:text-[color:var(--ink)]",
              atCap && "cursor-not-allowed opacity-50",
            )}
          >
            {chipLabel(language, options, option.value)}
          </button>
        );
      })}
    </div>
  );
}

type ApplicationBaseState = {
  name: string;
  preferredName: string;
  phone: string;
  email: string;
  photo: File | null;
  country: string;
  countryOther: string;
  // Issue #798: city / locality + the tutor-confirmed IANA time zone, both
  // required at intake and persisted on the tutors row after publish.
  city: string;
  timeZone: string;
  graduationYear: string;
  startImmediately: boolean;
  startDate: string;
  status: string;
  statusOther: string;
  medium: string[];
  highSchool: string;
  university: string;
  programme: string;
  hasPostgrad: boolean;
  postgradUniversity: string;
  postgradDegree: string;
  year: string;
  subjectsTaught: string[];
  format: string;
  stations: string[];
  achievements: Achievement[];
  // Issue #97: Trophy Cabinet, local File objects until submit; the consent
  // flag is enforced server-side only when the array is non-empty.
  portfolioImages: File[];
  portfolioConsent: boolean;
  selfIntroduction: string;
  // Issue #199: SEN experience & qualifications (step 5).
  senEnabled: boolean;
  senCategories: string[];
  senExperience: string;
  // Issue #319: two base rates (whole dollars) replace the single
  // "Proposed Hourly Rate" input; rows/notes are profile-only extras.
  onlineRate: string;
  inpersonRate: string;
  // Issue #113: the currency the tutor quotes every pricing field in.
  currency: string;
  rateRows: { label: string; rate: string }[];
  travelNote: string;
  rateNote: string;
  // Issue #191: how many students the tutor can take on, surfaced on the
  // Logistics step and passed through to the admin application email.
  maxStudents: string;
  pricingStandardized: boolean;
  pricingTiers: { curriculum: string; rate: string }[];
  materials: string;
  certificatesLater: boolean;
  commission: boolean;
  privacy: boolean;
  terms: boolean;
  // Issue #214: the terms-gate checkbox (records WHICH ToS version was
  // accepted, server-side, on submit). Same checkbox serves signup and
  // referral_signup, the surface tag is decided server-side by whether the
  // submit arrived through a referrer link.
  termsGate: boolean;
  // Issue #798 AC-2: optional matching chips. Caps are enforced by the chip
  // group and re-enforced server-side; an empty selection must always submit.
  tutoringStyles: string[];
  studentFit: string[];
  syllabusTags: string[];
  // Issue #718: gender re-attached from the #576 quick sheet (a required
  // one-tap chip row; parents filter tutors by gender preference).
  gender: string;
};

type ApplicationDraft = {
  step: number;
  base: ApplicationBaseState;
  roles: string[];
  boards: string[];
  credentials: string[];
  qualifications: Qualification[];
  // Issue #323: smart headline + whether the tutor has manually edited it.
  academicHeadline: string;
  headlineDirty: boolean;
  // Issue #190: verticals survive the wizard (sanitized on restore).
  targetLevels: string[];
  universityYear: string;
  universityGpa: string;
  universityCourses: string[];
  courseGrades: { course: string; grade: string }[];
  kindergartenTopics: string[];
  // Issue #718: availability answers survive a refresh (draft restore
  // sanitizes them like the other restored blocks).
  availabilityGrid: HourlyOpenHours | null;
  acceptingStudents: boolean;
  openSlots: number;
  timeWindows: PreferredTimeWindow[];
};

/** #759 Part 1: IndexedDB key for the optional profile photo across OAuth. */
const PHOTO_PENDING_KEY = "tutor-application:photo";

const PENDING_SOURCE_ISSUE: PendingSourceIssue = "#718";

export function ApplicationForm({ completePending = false }: { completePending?: boolean }) {
  const { t, i18n } = useTranslation();
  // Issue #798 AC-2: the chip labels are copy-only additions, so they live in
  // MATCHING_COPY beside the chip group instead of the shared namespace.
  const chipLanguage: "en" | "zh" = i18n.language?.startsWith("zh") ? "zh" : "en";
  const matchingCopy = MATCHING_COPY[chipLanguage];
  const senCategoryLabels = useSenCategoryLabels();
  const submit = useServerFn(submitTutorApplication);
  const saveResumeDraft = useServerFn(saveJoinResumeDraft);
  const loadResumeDraft = useServerFn(loadJoinResumeDraft);
  // #798 AC-4: set when Submit is pressed inside an in-app browser, so the
  // resume card replaces the Google redirect.
  const [resumeLink, setResumeLink] = useState<string | null>(null);
  const { user, loading: authLoading } = useAuth();
  const gatePending = useGateOverlayPending();
  // #759 Part 1: OAuth-cancelled notice + auto-commit staging.
  const [pendingNotice, setPendingNotice] = useState<"cancelled" | null>(null);
  const [autoSubmitStage, setAutoSubmitStage] = useState<"idle" | "fire" | "done">("idle");
  // Issue #718 prefilled this from the account email and pinned it read-only;
  // 2026-12-01 that locked tutors out (a contact address that differs from the
  // sign-in address could not be entered, and the field silently discarded
  // typing). It is now a normal editable field: the account email is only a
  // default for a blank field, and the typed value is what gets stored.
  useEffect(() => {
    const email = user?.email?.trim();
    if (!email) return;
    setBase((current) => (current.email.trim() ? current : { ...current, email }));
  }, [user?.email]);
  // Referral attribution: an explicit ?ref= wins (last click); otherwise fall
  // back to a code captured earlier on the site (30-day window). The code
  // survives the multi-step wizard and is validated again in the submit payload.
  const [referralCode, setReferralCode] = useState("");
  // The initialiser used to read `window.location` during render, which throws
  // in SSR and knocked the whole intake off the server-rendered path (React
  // "#419: server could not finish this Suspense boundary" — the page tutors
  // land on from WhatsApp). Reading after mount keeps server and hydration
  // markup identical; the banner and the submit payload get the code a tick
  // later, long before anyone submits.
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("ref") ?? "";
    const match = REFERRAL_CODE_PATTERN.exec(raw.trim());
    setReferralCode(match ? match[0] : readStoredReferralCode());
  }, []);
  const [step, setStep] = useState(1);
  // #713 AC-FRM-1: +1 forward / -1 back, read by the step slide.
  const stepDirection = useRef<1 | -1>(1);
  const reduceMotion = useReducedMotion();
  const [done, setDone] = useState(false);
  // Remembered at submit time so the WhatsApp activation deep link can greet
  // the MatchMax team with the applicant's name.
  const [applicantName, setApplicantName] = useState("");
  // Issue #189: server-assigned application id, surfaced in the WhatsApp
  // activation message so the team can match the chat to the stored row.
  const [applicationRef, setApplicationRef] = useState("");
  // Issue #310: tutor code of the card published at submit (empty when the
  // server could not publish, the success screen hides the card link then).
  const [liveTutorCode, setLiveTutorCode] = useState("");
  // Issue #358: true when submit reused a card that staff have since
  // unpublished, the success screen must not claim the card is live.
  const [unpublishedReuse, setUnpublishedReuse] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaError, setCaptchaError] = useState<string | null>(null);
  const captchaRef = useRef<HTMLDivElement>(null);
  const captchaWidget = useRef<string | null>(null);
  const stepperRef = useRef<HTMLDivElement>(null);
  const shouldScrollToStepper = useRef(false);
  const [originStation, setOriginStation] = useState("");
  const [travelBudget, setTravelBudget] = useState("10");
  const [autoStations, setAutoStations] = useState<string[]>([]);
  const [excludedAutoStations, setExcludedAutoStations] = useState<string[]>([]);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [suggestionStatus, setSuggestionStatus] = useState<"idle" | "adding" | "done">("idle");
  // Issue #798: the browser zone is a HINT only. It seeds the suggestion when
  // the country has no unambiguous default, and timeZoneTouched freezes the
  // value the moment the tutor edits it, so no later re-derivation can
  // overwrite a confirmed zone.
  const [browserZone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return "";
    }
  });
  const [timeZoneTouched, setTimeZoneTouched] = useState(false);
  const [base, setBase] = useState<ApplicationBaseState>({
    name: "",
    preferredName: "",
    phone: "+852 ",
    email: "",
    photo: null,
    country: "Hong Kong",
    countryOther: "",
    // Issue #798: defaults follow the default country (Hong Kong); the zone is
    // re-derived from the country on change until the tutor confirms one.
    city: "Hong Kong",
    timeZone: "Asia/Hong_Kong",
    graduationYear: "",
    startImmediately: true,
    startDate: "",
    status: "",
    statusOther: "",
    medium: [] as string[],
    highSchool: "",
    university: "",
    programme: "",
    hasPostgrad: false,
    postgradUniversity: "",
    postgradDegree: "",
    year: "",
    subjectsTaught: [] as string[],
    format: "",
    stations: [] as string[],
    achievements: [] as Achievement[],
    portfolioImages: [] as File[],
    portfolioConsent: false,
    selfIntroduction: "",
    senEnabled: false,
    senCategories: [] as string[],
    senExperience: "",
    onlineRate: "",
    inpersonRate: "",
    currency: DEFAULT_CURRENCY,
    rateRows: [] as { label: string; rate: string }[],
    travelNote: "",
    rateNote: "",
    maxStudents: "",
    pricingStandardized: true,
    pricingTiers: [],
    materials: "",
    certificatesLater: false,
    commission: false,
    privacy: false,
    terms: false,
    termsGate: false,
    gender: "",
    // Issue #798 AC-2: optional matching chips, empty by default.
    tutoringStyles: [] as string[],
    studentFit: [] as string[],
    syllabusTags: [] as string[],
  });
  // Issue #798 AC-2: the tag row shows the first 6 chips and reveals the rest
  // behind one control, so the optional section stays short on a phone.
  const [showAllTags, setShowAllTags] = useState(false);
  // Issue #718: availability collected at intake — the same weekly grid and
  // capacity fields as Dashboard → Availability. Defaults match the
  // self-serve editor (accepting students, 2 open slots, no windows set).
  const [availabilityGrid, setAvailabilityGrid] = useState<HourlyOpenHours>(() =>
    emptyHourlyOpenHours(),
  );
  const [acceptingStudents, setAcceptingStudents] = useState(true);
  const [openSlots, setOpenSlots] = useState(2);
  const [timeWindows, setTimeWindows] = useState<PreferredTimeWindow[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [boards, setBoards] = useState<string[]>([]);
  const [credentials, setCredentials] = useState<string[]>([]);
  const [removedStudiedSubjects, setRemovedStudiedSubjects] = useState<string[]>([]);
  // Curriculum scope for the "Subjects Willing to Teach" picker, display
  // only; it narrows the suggestion list, never the submitted selection.
  // Customer request 2026-11-29: a tutor may teach several curricula (IB + DSE);
  // one dropdown forced them to "All curricula". Curricula are now a list and
  // the subject offer is the union of the curricula declared.
  const [taughtCurricula, setTaughtCurricula] = useState<string[]>([""]);
  const [qualifications, setQualifications] = useState<Qualification[]>([blankQualification()]);
  // #545: 1-click prefill from the user's Education CV (academic_records).
  const [cvPrefill, setCvPrefill] = useState<AcademicRecord[] | null>(null);
  const [cvPrefillBusy, setCvPrefillBusy] = useState(false);
  async function loadCvPrefill() {
    setCvPrefillBusy(true);
    try {
      const records = await getJoinEducationPrefill();
      setCvPrefill(records);
    } catch {
      setCvPrefill([]);
    } finally {
      setCvPrefillBusy(false);
    }
  }
  function applyCvPrefill() {
    if (!cvPrefill || cvPrefill.length === 0) return;
    const Known = ["IBDP", "A-Level", "IGCSE / GCSE", "HKDSE", "AP", "SAT", "IELTS"];
    const academic = cvPrefill.filter(
      (r) => r.category === "secondary" || r.category === "post_secondary",
    );
    const awards = cvPrefill.filter(
      (r) => r.category === "extracurricular_award" || r.category === "certification_language",
    );
    if (academic.length > 0) {
      setQualifications(
        academic.map((r) => {
          const curriculum =
            Known.find(
              (k) => k.toLowerCase() === (r.curriculum_or_body ?? "").trim().toLowerCase(),
            ) ?? blankQualification().curriculum;
          const q = blankQualification(curriculum);
          q.overall = (r.grades_or_results ?? "").split(/[;,\n]/)[0]?.trim() ?? "";
          const rows = (r.grades_or_results ?? "")
            .split(/\n|\r\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => {
              const m = line.match(/^(.+?)\s*[-–:\uFF1A]\s*(.+)$/);
              return m
                ? {
                    subject: m[1].trim(),
                    grade: m[2].trim(),
                    level: "",
                    gradeSystem: "",
                    papers: [],
                  }
                : { subject: line, grade: "", level: "", gradeSystem: "", papers: [] };
            });
          if (rows.length > 0) q.scores = rows.slice(0, 12);
          return q;
        }),
      );
    }
    if (awards.length > 0) {
      setBase((current) => ({
        ...current,
        achievements: [
          ...current.achievements,
          ...awards
            .filter((r) => !current.achievements.some((a) => a.title === r.title_or_program))
            .map((r) => ({
              title: r.title_or_program.slice(0, 80),
              description: [r.institution_or_issuer, r.grades_or_results, r.notes]
                .filter(Boolean)
                .join(" · ")
                .slice(0, 300),
            })),
        ].slice(0, 8),
      }));
    }
  }
  // Issue #323: smart headline + manual-edit (dirty) flag. Auto-filled from
  // the qualifications while pristine; a manual keystroke freezes it, and
  // clearing the field on blur unfreezes it (see the effect + input handlers).
  const [academicHeadline, setAcademicHeadline] = useState("");
  const [headlineDirty, setHeadlineDirty] = useState(false);
  // Issue #190: target teaching levels route the verticals. University-only
  // or Kindergarten-only tutors skip the school-exam qualification editor.
  const [targetLevels, setTargetLevels] = useState<string[]>([]);
  const [universityYear, setUniversityYear] = useState("");
  const [universityGpa, setUniversityGpa] = useState("");
  const [universityCourses, setUniversityCourses] = useState<string[]>([]);
  const [courseGrades, setCourseGrades] = useState<{ course: string; grade: string }[]>([]);
  const [kindergartenTopics, setKindergartenTopics] = useState<string[]>([]);
  const verticalOnlyUni =
    targetLevels.length > 0 && targetLevels.every((level) => level === "University");
  const verticalOnlyKind =
    targetLevels.length > 0 && targetLevels.every((level) => level === "Kindergarten");
  const verticalOnly = verticalOnlyUni || verticalOnlyKind;
  // Issue #190: vertical-only tutors skip the exam qualification editor —
  // sync the hidden qualification row to the vertical so the existing
  // payload logic (curricula, headline generator) keeps flowing unchanged.
  useEffect(() => {
    if (!verticalOnly) return;
    const wanted = verticalOnlyUni ? "University" : "Kindergarten";
    setQualifications((current) => {
      if (
        current.length === 1 &&
        current[0].curriculum === wanted &&
        current[0].scores.length === 0
      ) {
        return current;
      }
      const blank = blankQualification(wanted);
      return [{ ...blank, scores: [] }];
    });
  }, [verticalOnly, verticalOnlyUni]);
  // Issue #658: both #658 professional codes (Certified Teacher / Exam
  // Marker / Specialist) and the legacy combined string take the
  // professional path; the academic statuses take the academic one.
  const professional = (PROFESSIONAL_FORM_STATUSES as readonly string[]).includes(base.status);
  const stepTitles = professional ? PROFESSIONAL_STEPS : ACADEMIC_STEPS;
  const primary = qualifications[0];
  const verticalLabels = useVerticalLabels();
  // Hotline digits for the Step 2 activation link; fetched once the
  // application is submitted.
  const whatsappDigits = useWhatsAppNumber(done);
  // Issue #189: "Legal Full Name - Preferred Name" when a preferred name is
  // given, plus the application reference so the team can pull up the row.
  const whatsappGreeting = (() => {
    const preferred = base.preferredName.trim();
    const who =
      preferred && preferred.toLowerCase() !== applicantName.toLowerCase()
        ? `${applicantName} - ${preferred}`
        : applicantName;
    const ref = applicationRef ? ` My application reference is ${applicationRef}.` : "";
    return `Hi MatchMax! I have just completed my tutor application. My name is ${who}.${ref}`;
  })();
  const whatsappActivateHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(whatsappGreeting)}`
    : "";

  // Lowest filled base rate, used as the per-curriculum pricing placeholder.
  const filledBaseRates = [base.onlineRate, base.inpersonRate]
    .map((rate) => Number(rate))
    .filter((rate) => Number.isFinite(rate) && rate > 0);
  const rateFloor = filledBaseRates.length ? String(Math.min(...filledBaseRates)) : "";

  // Issue #798: the datalist suggests the country default plus common zones;
  // the input stays free-text so any valid IANA name is accepted. The browser
  // hint only shows while the value is still an unconfirmed suggestion.
  const countryDefaultZone: string | undefined = COUNTRY_DEFAULT_TIME_ZONE[base.country];
  const timeZoneOptions = countryDefaultZone
    ? Array.from(new Set([countryDefaultZone, ...TIME_ZONE_OPTIONS]))
    : TIME_ZONE_OPTIONS;
  const showBrowserZoneHint =
    !timeZoneTouched &&
    suggestTimeZone({ country: base.country, browserZone }).source === "browser";

  function updateRateRow(index: number, patch: Partial<{ label: string; rate: string }>) {
    setBaseField(
      "rateRows",
      base.rateRows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    );
  }
  function addRateRow() {
    if (base.rateRows.length >= MAX_RATE_ROWS) return;
    setBaseField("rateRows", [...base.rateRows, { label: "", rate: "" }]);
  }
  function removeRateRow(index: number) {
    setBaseField(
      "rateRows",
      base.rateRows.filter((_, rowIndex) => rowIndex !== index),
    );
  }

  const {
    restored: restoredDraft,
    savedAt: draftSavedAt,
    saveDraft,
    flushDraft,
    clearDraft,
  } = useFormDraft<ApplicationDraft>("tutor-application");
  const draftAppliedRef = useRef(false);
  // Issue #323 review: when a draft restores, the headline-autofill effect can
  // still fire in the SAME effect flush against pre-restore state (dirty flag
  // still false) and queue a setAcademicHeadline(build(oldQuals)) that lands
  // AFTER the restored value, freezing the wrong headline. Suppress that one
  // pass; the next pass runs against the restored state and honours the flag.
  const skipHeadlineAutofillRef = useRef(false);
  // #759 Part 1: guard timer for the auto-commit while Turnstile re-solves.
  const pendingFireTimer = useRef<number | null>(null);

  // #759 Part 1: the OAuth callback re-enters with ?complete_pending_submit=1.
  // Wait for the session + account gates (onboarding / ToS / commitment),
  // consume the pending envelope, restore the stashed photo, then auto-commit.
  useEffect(() => {
    if (!completePending) return;
    if (authLoading || gatePending) return;
    if (!user) {
      // Google came back without a session — consent cancelled or denied.
      // The draft keeps every typed answer; show the non-destructive banner.
      clearPendingSubmission();
      setPendingNotice("cancelled");
      return;
    }
    if (autoSubmitStage !== "idle") return;
    const envelope = readPendingSubmission();
    if (!envelope || envelope.form_type !== "tutor_intake") {
      // Stale (30-min TTL) or foreign payload — silently purged per ticket.
      clearPendingSubmission();
      setAutoSubmitStage("done");
      return;
    }
    // Ticket hard rule: clear BEFORE any RPC so refreshing the callback URL
    // can never double-submit (#357 / #359 guard).
    clearPendingSubmission();
    // Best-effort photo re-attach (10-minute TTL, optional field).
    void takePendingFile(PHOTO_PENDING_KEY).then((file) => {
      if (file) setBaseField("photo", file);
    });
    setAutoSubmitStage("fire");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot arm on the callback state
  }, [completePending, authLoading, user, gatePending, autoSubmitStage]);

  // #759 Part 1: fire the same submitForm a manual press would, once the
  // draft + account email are in state and Turnstile has re-solved. A
  // timeout drops to manual if the security check never returns a token.
  useEffect(() => {
    if (autoSubmitStage !== "fire") return;
    if (restoredDraft && !draftAppliedRef.current) return;
    if (!user?.email) return;
    if (!captcha) {
      if (pendingFireTimer.current) return;
      pendingFireTimer.current = window.setTimeout(() => {
        pendingFireTimer.current = null;
        setAutoSubmitStage((stage) => (stage === "fire" ? "done" : stage));
        toast.info(t("pending_submit.turnstile_slow"));
      }, 20_000);
      return;
    }
    if (pendingFireTimer.current) {
      window.clearTimeout(pendingFireTimer.current);
      pendingFireTimer.current = null;
    }
    setAutoSubmitStage("done");
    void submitForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot fire after hydration
  }, [autoSubmitStage, restoredDraft, user?.email, captcha]);

  useEffect(() => {
    if (!restoredDraft) return;
    draftAppliedRef.current = true;
    skipHeadlineAutofillRef.current = true;
    setBase((prev) => ({
      ...prev,
      ...restoredDraft.base,
      photo: null,
      // Issue #798 AC-2: restoredDraft.base is spread unvalidated, so the chip
      // arrays are re-sanitized here (unknown or renamed values drop, blanks
      // and duplicates collapse, the caps re-apply) instead of trusting
      // whatever localStorage or the resume payload carried.
      tutoringStyles: sanitizeChips(restoredDraft.base?.tutoringStyles, STYLE_OPTIONS, MAX_STYLES),
      studentFit: sanitizeChips(restoredDraft.base?.studentFit, FIT_OPTIONS, MAX_FIT),
      syllabusTags: sanitizeChips(restoredDraft.base?.syllabusTags, TAG_OPTIONS, MAX_TAGS),
    }));
    // Issue #798: a restored zone that differs from the automatic suggestion
    // was chosen by the tutor, so freeze it; a zone that still equals the
    // suggestion keeps tracking country changes. Drafts saved before this
    // change carry no zone and simply resolve on the next country change.
    const restoredZone =
      typeof restoredDraft.base?.timeZone === "string" ? restoredDraft.base.timeZone.trim() : "";
    if (restoredZone) {
      const automaticZone = suggestTimeZone({
        country: restoredDraft.base.country,
        browserZone,
      }).zone;
      if (restoredZone !== automaticZone) setTimeZoneTouched(true);
    }
    if (Array.isArray(restoredDraft.roles)) setRoles(restoredDraft.roles);
    if (Array.isArray(restoredDraft.boards)) setBoards(restoredDraft.boards);
    if (Array.isArray(restoredDraft.credentials)) setCredentials(restoredDraft.credentials);
    if (Array.isArray(restoredDraft.qualifications) && restoredDraft.qualifications.length > 0) {
      setQualifications(
        restoredDraft.qualifications.map((qualification) => ({
          ...qualification,
          scores: Array.isArray(qualification.scores) ? qualification.scores : [],
        })),
      );
    }
    if (typeof restoredDraft.academicHeadline === "string") {
      setAcademicHeadline(restoredDraft.academicHeadline);
      setHeadlineDirty(Boolean(restoredDraft.headlineDirty));
    }
    // Issue #190: vertical state survives a refresh; sanitize to canonical
    // vocab like the case funnel does (junk/renamed entries drop silently).
    const restoredLevels = normalizeTargetLevels(restoredDraft.targetLevels);
    if (restoredLevels.length > 0) setTargetLevels(restoredLevels);
    const restoredYear = normalizeUniversityYear(restoredDraft.universityYear);
    if (restoredYear) setUniversityYear(restoredYear);
    if (typeof restoredDraft.universityGpa === "string") {
      setUniversityGpa(restoredDraft.universityGpa);
    }
    const restoredCourses = normalizeUniversityCourses(restoredDraft.universityCourses);
    if (restoredCourses.length > 0) setUniversityCourses(restoredCourses);
    const restoredGrades = Object.entries(normalizeCourseGrades(restoredDraft.courseGrades)).map(
      ([course, grade]) => ({ course, grade }),
    );
    if (restoredGrades.length > 0) setCourseGrades(restoredGrades);
    const restoredTopics = normalizeKindergartenTopics(restoredDraft.kindergartenTopics);
    if (restoredTopics.length > 0) setKindergartenTopics(restoredTopics);
    // #718 + #768: availability answers survive a refresh. Drafts written
    // before the hourly switch still carry the legacy a/p/u grid, so map those
    // through the same auto-map the migration used ('a' → Open, 'p'/'u' →
    // closed) instead of dropping the tutor's work.
    if (restoredDraft.availabilityGrid) {
      const hourly = parseHourlyOpenHours(restoredDraft.availabilityGrid);
      setAvailabilityGrid(
        isHourlyGridEmpty(hourly)
          ? mapLegacyGridToHourly(parseAvailabilityGrid(restoredDraft.availabilityGrid))
          : hourly,
      );
    }
    if (typeof restoredDraft.acceptingStudents === "boolean") {
      setAcceptingStudents(restoredDraft.acceptingStudents);
    }
    if (typeof restoredDraft.openSlots === "number" && restoredDraft.openSlots >= 0) {
      setOpenSlots(Math.min(99, Math.trunc(restoredDraft.openSlots)));
    }
    if (Array.isArray(restoredDraft.timeWindows)) {
      setTimeWindows(
        restoredDraft.timeWindows.filter((window): window is PreferredTimeWindow =>
          (PREFERRED_TIME_WINDOWS as readonly string[]).includes(window),
        ),
      );
    }
    if (
      typeof restoredDraft.step === "number" &&
      restoredDraft.step >= 1 &&
      restoredDraft.step <= stepTitles.length
    ) {
      setStep(restoredDraft.step);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restoredDraft]);

  // #759 Part 1: one draft shape for the debounced auto-save and the
  // synchronous flush that precedes the end-of-flow Google redirect.
  function buildDraft(): ApplicationDraft {
    return {
      step,
      base: {
        // Issue #798 AC-2: tutoringStyles / studentFit / syllabusTags ride
        // along with the rest of the base state, so autosave, draft restore
        // and the in-app-browser resume link all keep the chip selection.
        ...base,
        photo: null,
      },
      roles,
      boards,
      credentials,
      qualifications,
      academicHeadline,
      headlineDirty,
      // Issue #190: verticals survive the wizard.
      targetLevels,
      universityYear,
      universityGpa,
      universityCourses,
      courseGrades,
      kindergartenTopics,
      // Issue #718: availability answers survive the wizard too.
      availabilityGrid,
      acceptingStudents,
      openSlots,
      timeWindows,
    };
  }

  // buildDraft() closes over exactly the states listed below; keeping the
  // dep list explicit (not the function) preserves the original semantics.
  useEffect(() => {
    if (restoredDraft && !draftAppliedRef.current) return;
    saveDraft(buildDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildDraft closes over the deps listed below
  }, [
    restoredDraft,
    saveDraft,
    step,
    base,
    roles,
    boards,
    credentials,
    qualifications,
    academicHeadline,
    headlineDirty,
    targetLevels,
    universityYear,
    universityGpa,
    universityCourses,
    courseGrades,
    kindergartenTopics,
    availabilityGrid,
    acceptingStudents,
    openSlots,
    timeWindows,
  ]);

  // #798 AC-4: a resume link opened in Safari or Chrome restores the guest's
  // answers into this browser, then the ordinary flow can finish. We write the
  // payload into the SAME sessionStorage draft and reload once, so there is a
  // single restore path rather than a second one that could drift.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get("resume");
    if (!token) return;
    params.delete("resume");
    const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
    void (async () => {
      try {
        const loaded = await loadResumeDraft({ data: { token } });
        if (loaded?.payload && typeof loaded.payload === "object") {
          flushDraft(loaded.payload as unknown as ApplicationDraft);
        }
      } catch {
        // Expired or unknown token: fall through to a fresh form.
      } finally {
        window.location.replace(next);
      }
    })();
  }, [flushDraft, loadResumeDraft]);

  // Issue #323: regenerate the smart headline whenever the qualifications
  // change, but only while the tutor has not manually edited it (dirty flag).
  useEffect(() => {
    // Skip the pass queued against pre-restore state (see the ref above).
    if (skipHeadlineAutofillRef.current) {
      skipHeadlineAutofillRef.current = false;
      return;
    }
    if (headlineDirty) return;
    setAcademicHeadline(
      buildAcademicHeadline(
        qualifications.map((qualification) => ({
          curriculum: qualification.curriculum,
          score: qualification.overall,
        })),
      ),
    );
  }, [qualifications, headlineDirty]);

  function changeStep(nextStep: number) {
    shouldScrollToStepper.current = true;
    stepDirection.current = nextStep >= step ? 1 : -1;
    setStep(nextStep);
  }

  function goToStep(target: number) {
    if (target > step && !validateCurrentStep()) return;
    changeStep(target);
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (step < stepTitles.length) {
      goToStep(step + 1);
      return;
    }
    void submitForm();
  }

  /**
   * #797 feedback: "if the tutor fills something wrong it does not clearly tell
   * them what is missing". Scrolling to the top of the step leaves them hunting,
   * so after a failed validation we go to the first control the form has marked
   * invalid and focus it; only when nothing is marked do we fall back to the
   * step header (where the summary list lives).
   */
  function scrollToFirstInvalid() {
    // React commits the invalid markers after the click handler returns, so a
    // single frame can look too early and find nothing. Trying twice keeps the
    // scroll on the field within the frame budget instead of a timer.
    const attempt = (framesLeft: number) => {
      window.requestAnimationFrame(() => {
        const invalid = document.querySelector<HTMLElement>(
          '[aria-invalid="true"], [data-invalid="true"]',
        );
        if (!invalid) {
          if (framesLeft > 0) {
            attempt(framesLeft - 1);
            return;
          }
          scrollToStepperTop();
          return;
        }
        const headerHeight = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
        window.scrollTo({
          top: window.scrollY + invalid.getBoundingClientRect().top - headerHeight - 24,
          behavior: "smooth",
        });
        if (invalid.matches(focusableSelector)) {
          invalid.focus({ preventScroll: true });
          return;
        }
        invalid.querySelector<HTMLElement>(focusableSelector)?.focus({ preventScroll: true });
      });
    };
    attempt(1);
  }

  function scrollToStepperTop() {
    window.requestAnimationFrame(() => {
      const stepperTop = stepperRef.current?.getBoundingClientRect().top;
      if (stepperTop === undefined) return;
      const headerHeight = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
      window.scrollTo({ top: window.scrollY + stepperTop - headerHeight, behavior: "smooth" });
    });
  }

  useEffect(() => {
    if (!shouldScrollToStepper.current) return;
    shouldScrollToStepper.current = false;
    scrollToStepperTop();
  }, [step]);

  async function addTravelSuggestions() {
    if (!originStation || suggestionStatus === "adding") return;
    const selectedOrigin = originStation;
    const selectedBudget = travelBudget;
    setSuggestionStatus("adding");
    const startedAt = Date.now();
    const suggestions = getReachableMtrStations(selectedOrigin, Number(selectedBudget)).filter(
      (station) => !excludedAutoStations.includes(station),
    );
    const remainingDelay = Math.max(0, 3000 - (Date.now() - startedAt));
    await new Promise((resolve) => window.setTimeout(resolve, remainingDelay));
    setBaseField("stations", [
      ...new Set([
        ...base.stations.filter((station) => !autoStations.includes(station)),
        ...suggestions,
      ]),
    ]);
    setAutoStations(suggestions);
    clearFieldError("stations");
    setSuggestionStatus("done");
  }

  function setOrigin(value: string) {
    setOriginStation(value);
    setSuggestionStatus("idle");
  }

  function toggleManualStation(station: string) {
    const isSelected = base.stations.includes(station);
    if (isSelected && autoStations.includes(station)) {
      setExcludedAutoStations((current) => [...new Set([...current, station])]);
    } else if (!isSelected) {
      setExcludedAutoStations((current) => current.filter((item) => item !== station));
    }
    setAutoStations((current) => current.filter((item) => item !== station));
    setBaseField("stations", updateArray(base.stations, station));
  }

  function toggleManualLine(line: (typeof MTR_LINES)[number]) {
    const selectedStations = line.stations.filter((station) => base.stations.includes(station));
    const excludedStations = selectedStations.filter((station) => autoStations.includes(station));
    if (excludedStations.length) {
      setExcludedAutoStations((current) => [...new Set([...current, ...excludedStations])]);
    } else {
      setExcludedAutoStations((current) =>
        current.filter((station) => !line.stations.includes(station)),
      );
    }
    setAutoStations((current) => current.filter((station) => !line.stations.includes(station)));
    setBaseField("stations", toggleLineStations(base.stations, line));
  }

  function locateOrigin() {
    if (!navigator.geolocation) {
      setLocationMessage("Location is not available in this browser. Choose a station manually.");
      return;
    }
    setLocating(true);
    setLocationMessage("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const station = getNearestMtrStation(position.coords.latitude, position.coords.longitude);
        setLocating(false);
        if (!station) {
          setLocationMessage("We could not find a nearby MTR station. Choose one manually.");
          return;
        }
        setOrigin(station);
        setLocationMessage(`Nearest station found: ${station}`);
      },
      () => {
        setLocating(false);
        setLocationMessage("Location permission was unavailable. Choose a station manually.");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  const allResultSubjects = useMemo(
    () => [
      ...new Set(
        qualifications
          .flatMap((qualification) =>
            qualification.scores.map((score) => score.subject.trim()).filter(Boolean),
          )
          .filter((subject) => subject !== IELTS_OVERALL_SUBJECT),
      ),
    ],
    [qualifications],
  );
  const selectedTeachingSubjects = useMemo(
    () => [
      ...new Set([
        ...allResultSubjects.filter((subject) => !removedStudiedSubjects.includes(subject)),
        ...base.subjectsTaught,
      ]),
    ],
    [allResultSubjects, base.subjectsTaught, removedStudiedSubjects],
  );
  const notice = professional
    ? "Please note: MatchMax's Professional tier is reserved for highly qualified tutors. Teaching credentials or official examiner letters are required for verification, and your identity, CV, and current employment are kept strictly confidential. For HKDSE, we generally accept candidates with a minimum overall achievement of 30 in Best 5."
    : null;

  useEffect(() => {
    const siteKey = import.meta.env.VITE_TURNSTILE_SITEKEY || "0x4AAAAAAEiLema3uiveM5pp";
    if (step !== stepTitles.length || !captchaRef.current || captchaWidget.current) return;
    const renderCaptcha = () => {
      if (!window.turnstile || !captchaRef.current || captchaWidget.current) return;
      captchaWidget.current = window.turnstile.render(captchaRef.current, {
        sitekey: siteKey,
        action: "tutor_application",
        callback: (token) => {
          setCaptchaError(null);
          setCaptcha(token);
        },
        "expired-callback": () => setCaptcha(null),
        "error-callback": (errorCode = "unknown") => {
          setCaptcha(null);
          setCaptchaError(`Security check unavailable (${errorCode}).`);
        },
      });
    };
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"]',
    );
    if (existing) {
      existing.addEventListener("load", renderCaptcha);
      renderCaptcha();
      return () => {
        existing.removeEventListener("load", renderCaptcha);
        if (captchaWidget.current && window.turnstile) {
          window.turnstile.remove(captchaWidget.current);
        }
        captchaWidget.current = null;
      };
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.addEventListener("load", renderCaptcha);
    script.addEventListener("error", () => setCaptchaError("Security check could not be loaded."));
    document.head.appendChild(script);
    return () => {
      script.removeEventListener("load", renderCaptcha);
      if (captchaWidget.current && window.turnstile) {
        window.turnstile.remove(captchaWidget.current);
      }
      captchaWidget.current = null;
    };
  }, [step, stepTitles.length]);

  function setBaseField<Key extends keyof typeof base>(key: Key, value: (typeof base)[Key]) {
    setBase((previous) => ({ ...previous, [key]: value }));
    clearFieldError(key);
  }
  // Issue #113: live ≈HK$ equivalents under each base-rate input (hidden for
  // HKD quoting or before rates load, the note never blocks submission).
  const fxRates = useExchangeRates();
  const onlineRateApprox = approxHkdText(
    Number(base.onlineRate),
    toCurrencyCode(base.currency),
    fxRates,
  );
  const inpersonRateApprox = approxHkdText(
    Number(base.inpersonRate),
    toCurrencyCode(base.currency),
    fxRates,
  );
  function clearFieldError(key: string) {
    setFieldErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }
  function updateQualification(index: number, patch: Partial<Qualification>) {
    setQualifications((previous) =>
      previous.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    );
    Object.keys(patch).forEach((patchKey) => clearFieldError(`${patchKey}-${index}`));
  }
  function updateScore(qualificationIndex: number, scoreIndex: number, patch: Partial<ScoreRow>) {
    setQualifications((previous) =>
      previous.map((qualification, index) =>
        index === qualificationIndex
          ? {
              ...qualification,
              scores: qualification.scores.map((score, scoreRowIndex) =>
                scoreRowIndex === scoreIndex ? { ...score, ...patch } : score,
              ),
            }
          : qualification,
      ),
    );
    if (patch.subject !== undefined) clearFieldError(`subject-${qualificationIndex}-${scoreIndex}`);
    if (patch.grade !== undefined) clearFieldError(`grade-${qualificationIndex}-${scoreIndex}`);
  }
  function updateAchievement(index: number, patch: Partial<Achievement>) {
    setBaseField(
      "achievements",
      base.achievements.map((achievement, achievementIndex) =>
        achievementIndex === index ? { ...achievement, ...patch } : achievement,
      ),
    );
    Object.keys(patch).forEach((patchKey) => clearFieldError(`achievement-${patchKey}-${index}`));
  }
  function setCountry(country: string) {
    const dialCode = COUNTRY_DIAL_CODES[country];
    const phoneWithoutDialCode = base.phone.replace(/^\+(?:852|853|86|65|44|61|1)\s*/, "");
    // Issue #798: re-derive the time zone from the new country (or the browser
    // hint) ONLY while the tutor has not confirmed a value. An edit sets
    // timeZoneTouched, so this branch can never clobber it.
    const suggestion = timeZoneTouched ? null : suggestTimeZone({ country, browserZone });
    setBase((previous) => ({
      ...previous,
      country,
      phone: dialCode ? `${dialCode} ${phoneWithoutDialCode}`.trimEnd() : phoneWithoutDialCode,
      // A country with no unambiguous default and no usable browser hint
      // leaves the field empty rather than keeping another country's zone.
      ...(suggestion ? { timeZone: suggestion.zone ?? "" } : {}),
    }));
    clearFieldError("country");
    clearFieldError("timeZone");
  }

  function validateCurrentStep() {
    const next: Record<string, string> = {};
    const required = (key: string, value: unknown) => {
      if (!value || (Array.isArray(value) && value.length === 0)) next[key] = "Required";
    };
    const rejectContact = (key: string, value: string) => {
      if (next[key]) return;
      const error = contactFilterError(value);
      if (error) next[key] = error;
    };
    if (step === 1) {
      required("name", base.name.trim());
      rejectContact("name", base.name);
      // Issue #502: the preferred name becomes the public display name, so
      // the same step-level contact filter runs here that the server schema
      // applies at submit, mirroring the medium field pattern.
      rejectContact("preferredName", base.preferredName);
      rejectContact("graduationYear", base.graduationYear);
      required("phone", base.phone.trim());
      // The email is typed by the tutor (guest or signed-in), so it is
      // required and format-checked on this step for everyone.
      required("email", base.email.trim());
      required("country", base.country.trim());
      if (base.country === "Other") required("countryOther", base.countryOther.trim());
      // Issue #798: city / locality is required, and the time zone must be a
      // valid IANA name the tutor can confirm or correct.
      required("city", base.city.trim());
      required("timeZone", base.timeZone.trim());
      if (!next.timeZone && !isValidIanaTimeZone(base.timeZone.trim())) {
        next.timeZone = t("join.time_zone_invalid");
      }
      required("status", base.status);
      required("medium", base.medium);
      // Issue #718: gender is required (one tap, matching data).
      required("gender", base.gender);
      // Issue #361: medium feeds the public languages column, run the same
      // step-level contact filter here that the server schema applies at
      // submit, so the tutor sees the error on the step that caused it.
      const mediumError = contactFilterError(base.medium.join(", "));
      if (mediumError && !next.medium) next.medium = mediumError;
      if (base.status === "Other") required("statusOther", base.statusOther.trim());
      if (!base.startImmediately) {
        required("startDate", base.startDate.trim());
        if (
          !next.startDate &&
          base.startDate.trim() &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(base.startDate.trim()) ||
            base.startDate.trim() < new Date().toISOString().slice(0, 10))
        ) {
          next.startDate = "Pick today or a later date";
        }
      }
      if (!next.phone && base.phone.trim() && !PHONE_REGEX.test(base.phone.trim()))
        next.phone = "Enter a valid phone / WhatsApp number (e.g. +852 9123 4567)";
      if (!next.email && base.email.trim() && !EMAIL_REGEX.test(base.email.trim()))
        next.email = "Enter a valid email address";
      if (professional) {
        // Customer report 2026-11-29: selecting "Certified Teacher" blocked
        // Next forever — it set roles=[] while this check required a roles
        // pick, and the form has NO roles control (only the examiner lane
        // auto-fills it). The roles pick only exists to gate the examining
        // boards, so require it for the examiner statuses alone; a Certified
        // Teacher's role is implied by the status itself.
        const needsExaminerRole =
          base.status === "Exam Marker / Specialist" ||
          base.status === "Professional Teacher/ Public Exam Examiner";
        if (needsExaminerRole) {
          required("roles", roles);
          if (roles.includes("Official examiner / moderator")) required("boards", boards);
        }
      }
    }
    if (step === 2) {
      // Issue #190: teaching levels route the whole form.
      required("targetLevels", targetLevels);
      if (professional) required("credentials", credentials);
      else {
        required("highSchool", base.highSchool.trim());
        rejectContact("highSchool", base.highSchool);
        required("year", base.year.trim());
        required("university", base.university.trim());
        required("programme", base.programme.trim());
        if (base.hasPostgrad) {
          required("postgradUniversity", base.postgradUniversity.trim());
          required("postgradDegree", base.postgradDegree.trim());
        }
        // Issue #190: vertical-only tutors skip the exam qualification editor;
        // their capability signal is the course list / K topics instead.
        if (verticalOnlyUni && universityCourses.length === 0) {
          next.universityCourses =
            "Add at least one university course you can tutor (course code or name).";
        }
        if (verticalOnlyKind && kindergartenTopics.length === 0) {
          next.kindergartenTopics = "Select at least one Kindergarten topic you teach.";
        }
        if (universityGpa.trim() !== "" && normalizeUniversityGpa(universityGpa) === null) {
          next.universityGpa = "Enter a GPA between 0 and 4.3";
        }
        const verticalCoursesError = contactFilterError(universityCourses.join(", "));
        if (verticalCoursesError && !next.universityCourses) {
          next.universityCourses = verticalCoursesError;
        }
        // #190 review: the grade-map course keys also render on the public
        // card, the DB insert guard now scans them, so name the field here.
        const gradeKeysError = contactFilterError(courseGrades.map((row) => row.course).join(", "));
        if (gradeKeysError && !next.courseGrades) {
          next.courseGrades = gradeKeysError;
        }
        if (!verticalOnly)
          qualifications.forEach((qualification, index) => {
            required(`curriculum-${index}`, qualification.curriculum);
            // Issue #323: overall score is optional, never block on a blank.
            if (["A-Level", "IGCSE / GCSE"].includes(qualification.curriculum))
              required(`boards-${index}`, qualification.boards);
          });
      }
      // University / programme are on this step for both paths and are copied
      // onto the public card. Contact text fails here, before submit.
      rejectContact("university", base.university);
      rejectContact("programme", base.programme);
      if (base.hasPostgrad) {
        rejectContact("postgradUniversity", base.postgradUniversity);
        rejectContact("postgradDegree", base.postgradDegree);
      }
      // Issue #323: the headline is required for every path; the shared helper
      // enforces required + max 40 + contact filter in one place (mirrored
      // server-side in the submit schema), per review FE note.
      const headlineError = academicHeadlineError(academicHeadline);
      if (headlineError) next.academicHeadline = headlineError;
    }
    const subjectStep = professional ? 3 : 2;
    if (step === subjectStep) {
      if (professional) required("subjectsTaught", selectedTeachingSubjects);
      else
        qualifications.forEach((qualification, qualificationIndex) =>
          qualification.scores.forEach((score, scoreIndex) => {
            required(`subject-${qualificationIndex}-${scoreIndex}`, score.subject);
            // Issue #323: the grade is optional, only the subject is required.
          }),
        );
    }
    const taughtStep = professional ? 3 : 3;
    if (step === taughtStep) {
      // Issue #190: vertical-only tutors list courses / K topics instead of
      // standard subjects at this step.
      if (verticalOnlyUni) required("subjectsTaught", universityCourses);
      else if (verticalOnlyKind) required("subjectsTaught", kindergartenTopics);
      else required("subjectsTaught", selectedTeachingSubjects);
      // Issue #361: subjects feed the public card, filter them on-step too.
      const taughtError = contactFilterError(
        verticalOnlyUni
          ? universityCourses.join(", ")
          : verticalOnlyKind
            ? kindergartenTopics.join(", ")
            : selectedTeachingSubjects.join(", "),
      );
      if (taughtError && !next.subjectsTaught) next.subjectsTaught = taughtError;
    }
    const lessonStep = professional ? 4 : 4;
    if (step === lessonStep) {
      required("format", base.format);
      if (base.format !== "Online") required("stations", base.stations);
      // Issue #361: stations feed the public card, filter them on-step too.
      const stationsError = contactFilterError(base.stations.join(", "));
      if (stationsError && !next.stations) next.stations = stationsError;
      // Issue #718: mark at least one weekly slot so the card is matchable
      // from day one; the answer saves to availability_grid on publish.
      if (isHourlyGridEmpty(availabilityGrid)) {
        next.availabilityGrid = t("join.error_availability");
      }
    }
    const experienceStep = professional ? 5 : 5;
    if (step === experienceStep) {
      base.achievements.forEach((achievement, index) => {
        required(`achievement-title-${index}`, achievement.title.trim());
        rejectContact(`achievement-title-${index}`, achievement.title);
        required(`achievement-description-${index}`, achievement.description.trim());
        rejectContact(`achievement-description-${index}`, achievement.description);
      });
      // Issue #215: no contact details in the public self-introduction.
      const introError = contactFilterError(base.selfIntroduction);
      if (introError) next.selfIntroduction = introError;
      // Issue #199: at least one SEN category once the SEN toggle is on.
      if (base.senEnabled && base.senCategories.length === 0) {
        next.senCategories = "Select at least one SEN category";
      }
      const senExperienceError = contactFilterError(base.senExperience);
      if (senExperienceError) next.senExperience = senExperienceError;
    }
    const logisticsStep = professional ? 6 : 6;
    if (step === logisticsStep) {
      // Issue #319: two base rates replace the single proposed rate. Which
      // fields are required follows the lesson format; every entered rate
      // must be a whole dollar amount between RATE_MIN and RATE_MAX.
      const checkRate = (key: string, raw: string) => {
        if (!raw) {
          next[key] = "Required";
        } else if (!isValidTutorRate(Number(raw))) {
          next[key] = t("join.rates.invalid");
        }
      };
      if (base.format !== "Face to face") checkRate("onlineRate", base.onlineRate.trim());
      if (base.format !== "Online") checkRate("inpersonRate", base.inpersonRate.trim());
      // Extra rate rows: same shared rules as the server (a row saves only
      // when BOTH label and rate are filled; empty rows are dropped).
      const rateRowCheck = normalizeTutorRateRows(base.rateRows);
      if (!rateRowCheck.ok) next.rateRows = rateRowCheck.errors.join(" ");
      // Travel note only exists when the in-person rate is set.
      if (base.inpersonRate.trim() !== "") {
        const travelError = contactFilterError(base.travelNote);
        if (travelError) next.travelNote = travelError;
      }
      const rateNoteError = contactFilterError(base.rateNote);
      if (rateNoteError) next.rateNote = rateNoteError;
      // Issue #108: with Standardize off, at least one curriculum rate must be
      // filled in and every rate entered must be a positive number.
      if (!base.pricingStandardized) {
        if (base.pricingTiers.length === 0) {
          next.pricingTiers = "Add a rate for at least one curriculum, or turn Standardize on.";
        } else {
          const badTier = base.pricingTiers.some(
            (tier) => !Number.isFinite(Number(tier.rate)) || Number(tier.rate) <= 0,
          );
          if (badTier) next.pricingTiers = "Every curriculum rate must be a positive number.";
        }
      }
      required("materials", base.materials);
    }
    if (step === stepTitles.length) {
      required("commission", base.commission);
      required("privacy", base.privacy);
      required("terms", base.terms);
      // Issue #214: the terms gate must be checked before submit; the server
      // fn independently validates and records the acceptance row.
      required("termsGate", base.termsGate);
      if (!captcha) next.captcha = "Complete the security check.";
    }
    setFieldErrors(next);
    const failed = Object.keys(next).length > 0;
    if (!failed) setError(null);
    if (failed) scrollToFirstInvalid();
    return !failed;
  }

  async function fileData(file: File) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }
  /**
   * Issue #718: persist the intake availability answers to the card. Both
   * RPCs are owner-scoped (user_id = auth.uid()) and already power the
   * Dashboard → Availability editor, so no new columns or server paths.
   * Returns true when at least one save failed (caller shows a soft warning).
   */
  async function saveIntakeAvailability(): Promise<boolean> {
    const [gridResult, capacityResult] = await Promise.all([
      supabase.rpc("update_my_availability_grid_hourly", { _grid: availabilityGrid }),
      supabase.rpc("update_my_capacity", {
        _remaining_student_slots: openSlots,
        _is_accepting_students: acceptingStudents,
        _preferred_time_windows: timeWindows,
      }),
    ]);
    return Boolean(gridResult.error || capacityResult.error);
  }

  async function submitForm() {
    if (!validateCurrentStep()) return;
    // #759 Part 1 (was #732): a guest gets the end-of-flow Google handoff —
    // the validated answers flush into the sessionStorage draft, the
    // optional photo parks in IndexedDB (10-minute TTL), and the browser
    // leaves for Google OAuth. The callback lands back on
    // /join?path=tutor&complete_pending_submit=1 and auto-commits.
    if (!user) {
      setSubmitting(true);
      try {
        flushDraft(buildDraft());
        // #798 AC-4: Google refuses OAuth inside WhatsApp / Instagram / FB /
        // Threads / Line / WeChat webviews, so intercept BEFORE the redirect
        // and hand the applicant a link they can open in a real browser.
        if (isInAppBrowser(navigator.userAgent)) {
          try {
            const { token } = await saveResumeDraft({
              data: { payload: buildDraft(), turnstileToken: captcha ?? "" },
            });
            const origin = window.location.origin;
            setResumeLink(`${origin}/join?path=tutor&resume=${encodeURIComponent(token)}`);
          } catch {
            toast.error(t("join.form.resume_save_failed"));
          } finally {
            setSubmitting(false);
          }
          return;
        }
        if (base.photo) await stashPendingFile(PHOTO_PENDING_KEY, base.photo);
        await startPendingSubmission("tutor_intake", PENDING_SOURCE_ISSUE, "/join?path=tutor");
      } catch (reason) {
        setError(
          reason instanceof Error ? reason.message : "Google sign-in failed. Please try again.",
        );
        scrollToStepperTop();
      } finally {
        setSubmitting(false);
      }
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const subjectResults = qualifications
        .map(
          (qualification) =>
            `${qualification.curriculum}${qualification.overall ? ` (${qualification.overall})` : ""}\n${qualification.scores
              .map((score) => {
                const papers = score.papers.filter((paper) => paper.label && paper.score.trim());
                const paperText = papers.length
                  ? ` (${papers.map((paper) => `${paper.label}: ${paper.score.trim()}`).join(", ")})`
                  : "";
                // Issue #323: grade is optional, render "[Subject] - [Grade]"
                // when filled, just "[Subject]" otherwise.
                return `${score.subject}${score.grade ? ` - ${score.grade}` : ""}${paperText}`;
              })
              .join("\n")}`,
        )
        .join("\n\n");
      const parsed = tutorApplicationSchema.safeParse({
        turnstileToken: captcha,
        name: base.name,
        preferredName: base.preferredName.trim(),
        phone: base.phone,
        email: base.email,
        profilePhoto: base.photo
          ? {
              filename: base.photo.name,
              contentType: base.photo.type,
              size: base.photo.size,
              content: await fileData(base.photo),
            }
          : undefined,
        country: base.country === "Other" ? base.countryOther : base.country,
        graduationYear: base.graduationYear,
        startImmediately: base.startImmediately,
        startDate: base.startImmediately ? "" : base.startDate,
        status: base.status,
        statusOther: base.statusOther,
        professionalRoles: roles,
        examiningBoards: boards,
        teachingQualifications: credentials,
        university: base.university,
        programme: base.programme,
        hasPostgrad: base.hasPostgrad,
        postgradUniversity: base.hasPostgrad ? base.postgradUniversity : "",
        postgradDegree: base.hasPostgrad ? base.postgradDegree : "",
        highSchool: professional ? base.highSchool || "Not provided" : base.highSchool,
        year: base.year.trim(),
        curriculum: primary.curriculum,
        curricula: qualifications.map((qualification) => qualification.curriculum),
        overallScore: professional ? "Not applicable - professional pathway" : primary.overall,
        academicHeadline: academicHeadline.trim(),
        // Issue #190: vertical routing + self-reported vertical fields.
        targetLevels,
        universityYearOfStudy: universityYear,
        universityGpa: universityGpa.trim(),
        universityCourses,
        courseGrades: courseGrades.filter((row) => row.course.trim() !== "" && row.grade !== ""),
        kindergartenTopics: targetLevels.includes("Kindergarten") ? kindergartenTopics : [],
        subjectsConfident: verticalOnlyUni
          ? universityCourses.join(", ")
          : verticalOnlyKind
            ? kindergartenTopics.join(", ")
            : selectedTeachingSubjects.join(", "),
        subjectResults: professional
          ? `Professional subjects: ${selectedTeachingSubjects.join(", ")}\n${base.achievements.map((achievement) => achievement.description).join("\n")}`
          : verticalOnlyUni
            ? courseGrades
                .filter((row) => row.course.trim() && row.grade)
                .map((row) => `${row.course.trim()} - ${row.grade}`)
                .join("\n")
            : verticalOnlyKind
              ? `Kindergarten topics: ${kindergartenTopics.join(", ")}`
              : subjectResults,
        awards: "",
        // Issue #309: achievements are TEXT answers only, no evidence files
        // at join time; slips upload per-grade from the profile editor.
        achievements: base.achievements.map((achievement) => ({
          title: achievement.title,
          description: achievement.description,
        })),
        // Issue #97: Trophy Cabinet, files + publication consent (zod enforces
        // consent only when at least one photo is attached).
        portfolioImages: await Promise.all(
          base.portfolioImages.map(async (image) => ({
            filename: image.name,
            contentType: image.type,
            size: image.size,
            content: await fileData(image),
          })),
        ),
        portfolioConsent: base.portfolioConsent,
        // Issue #199: SEN experience & qualifications.
        senEnabled: base.senEnabled,
        senCategories: base.senEnabled ? base.senCategories : [],
        senExperience: base.senEnabled ? base.senExperience.trim() : "",
        experience: base.achievements
          .map((achievement) => `${achievement.title}: ${achievement.description}`)
          .join("\n"),
        selfIntroduction: base.selfIntroduction,
        // Issue #798 AC-2: optional matching chips; the server re-sanitizes
        // them and never blocks on an empty selection.
        tutoringStyles: base.tutoringStyles,
        studentFit: base.studentFit,
        syllabusTags: base.syllabusTags,
        // Issue #319: two base rates + profile-only extras. hourlyRate is no
        // longer collected, tutor-application.functions.ts derives it from
        // the min of the two base rates before the row is stored.
        onlineRate:
          base.format !== "Face to face" && base.onlineRate.trim() !== ""
            ? Number(base.onlineRate)
            : null,
        inpersonRate:
          base.format !== "Online" && base.inpersonRate.trim() !== ""
            ? Number(base.inpersonRate)
            : null,
        // Issue #113: the quoting currency travels with the stored rates.
        currency: toCurrencyCode(base.currency),
        rateRows: base.rateRows
          .filter((row) => row.label.trim() !== "" && row.rate.trim() !== "")
          .map((row) => ({ label: row.label.trim(), rate: Number(row.rate) })),
        travelNote: base.inpersonRate.trim() !== "" ? base.travelNote.trim() : "",
        rateNote: base.rateNote.trim(),
        // Issue #108: per-curriculum pricing. Standardized (default) sends no
        // tiers; otherwise each row must name a distinct curriculum with a
        // positive integer rate (deduped here so the zod enum + DB stay clean).
        pricingStandardized: base.pricingStandardized,
        pricingTiers: base.pricingStandardized
          ? []
          : [
              ...new Map(
                base.pricingTiers
                  .filter((tier) => tier.curriculum && Number(tier.rate) > 0)
                  .map((tier) => [
                    tier.curriculum,
                    {
                      curriculum: tier.curriculum,
                      rate: Math.round(Number(tier.rate)),
                    },
                  ]),
              ).values(),
            ],
        materials: base.materials,
        format: base.format,
        maxStudents: base.maxStudents,
        // Issue #718: gender re-attached from the quick sheet (required chip).
        gender: base.gender as (typeof ACTIVATION_GENDERS)[number],
        locations: base.stations.join(", "),
        medium: base.medium.join(", "),
        notes: "",
        referralCode,
        certificatesLater: base.certificatesLater,
        commissionAck: base.commission,
        privacyAck: base.privacy,
        termsAck: base.terms,
      });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Please check your application.");
        scrollToStepperTop();
        return;
      }
      // Issue #214: the client gate above (validateCurrentStep) only reaches
      // this line with the terms gate checked, so legalAgreed: true is the
      // contract the server fn re-validates before storing anything.
      const submitResult = await submit({
        data: {
          ...parsed.data,
          // Issue #798: locality + the confirmed IANA zone ride along with the
          // validated application (they are not part of the card mapper).
          city: base.city.trim(),
          timeZone: base.timeZone.trim(),
          legalAgreed: true,
        },
      });
      setApplicationRef(submitResult?.applicationId ?? "");
      // Issue #310: the card is published at submit, keep its public path
      // so the success screen can link straight to the live card.
      // Issue #358: a reused card that staff have since unpublished is not
      // live, hide the "View live card" button and swap the success copy
      // to a received-not-live variant (no published-success claim).
      const reusedUnpublished = submitResult?.published === false;
      setUnpublishedReuse(reusedUnpublished);
      setLiveTutorCode(reusedUnpublished ? "" : (submitResult?.tutorCode ?? ""));
      // Issue #718: the card now exists and is linked to this account, so the
      // intake availability answers save through the SAME owner-scoped RPCs
      // the Dashboard → Availability editor uses. Best-effort: a failure here
      // never fails the application, the tutor can always edit availability
      // from the dashboard afterwards.
      const availabilityErrors = await saveIntakeAvailability();
      if (availabilityErrors) {
        toast.warning(t("join.availability_save_failed"));
      }
      clearDraft();
      setApplicantName(base.name.trim());
      setDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Something went wrong. Please try again.",
      );
      scrollToStepperTop();
    } finally {
      setSubmitting(false);
    }
  }

  if (done)
    return (
      <div className="grid gap-6">
        <div className="rounded-[var(--radius-panel)] border border-border bg-[color:var(--surface)] p-8 text-center sm:p-12">
          <CheckCircle2
            className="mx-auto h-12 w-12 text-[color:var(--muted-foreground)]"
            aria-hidden="true"
          />
          <h1 className="mt-4 text-2xl font-bold text-[color:var(--ink)] sm:text-3xl">
            {unpublishedReuse ? t("join.success_unpublished_title") : t("join.success_title")}
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
            {unpublishedReuse ? t("join.success_unpublished_message") : t("join.success_message")}
          </p>
          {liveTutorCode ? (
            <Button
              asChild
              variant="solid"
              size="lg"
              className="mt-6 h-12 rounded-sm bg-[color:var(--ink)] px-8 font-bold text-[color:var(--surface)] hover:opacity-90"
            >
              <Link to="/tutors/$tutorCode" params={{ tutorCode: liveTutorCode }}>
                {t("join.view_live_card")}
              </Link>
            </Button>
          ) : null}
          <p className="mx-auto mt-4 max-w-lg text-xs text-muted-foreground">
            {t("join.manage_hint")}
          </p>
        </div>
        {/* Issue #477: read-only applicant status panel, live from the
            application row (SUBMITTED → UNDER_REVIEW → APPROVED | REJECTED;
            NEEDS_INFO lists exact items only when the live data has them). */}
        <ApplicationStatusPanel />
        {/* Issue #718: post-submit next steps — verification only, never a
            claim that the intake form itself was incomplete. */}
        <div className="rounded-[var(--radius-panel)] border border-border bg-[color:var(--surface)] p-8 sm:p-12">
          <h2 className="text-2xl font-bold text-[color:var(--ink)] sm:text-3xl">
            {t("join.next_steps_title")}
          </h2>
          <ol className="mt-5 grid gap-4">
            {([1, 2, 3] as const).map((step) => (
              <li key={step} className="flex items-start gap-3">
                <span
                  aria-hidden
                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[color:var(--ink)] text-sm font-bold text-[color:var(--ink)]"
                >
                  {step}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[color:var(--ink)]">
                    {t(`join.next_step_${step}_title`)}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {t(`join.next_step_${step}_body`)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-[var(--radius-panel)] border border-border bg-[color:var(--surface)] p-8 text-center sm:p-12">
          <WhatsAppIcon
            className="mx-auto h-12 w-12 text-[color:var(--brand-whatsapp)]"
            aria-hidden="true"
          />
          <h2 className="mt-4 text-2xl font-bold text-[color:var(--ink)] sm:text-3xl">
            {t("join.whatsapp_title")}
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">
            {t("join.whatsapp_message")}
          </p>
          {whatsappActivateHref ? (
            <Button
              asChild
              variant="solid"
              size="lg"
              className="mt-6 h-12 rounded-sm bg-[color:var(--brand-whatsapp)] px-8 font-bold text-white hover:bg-[color:var(--brand-whatsapp-hover)]"
            >
              <a href={whatsappActivateHref} target="_blank" rel="noreferrer">
                <WhatsAppIcon className="mr-2 h-5 w-5" aria-hidden="true" />
                Open WhatsApp
              </a>
            </Button>
          ) : (
            <Button
              variant="solid"
              size="lg"
              disabled
              className="mt-6 h-12 rounded-sm bg-[color:var(--brand-whatsapp)] px-8 font-bold text-white hover:bg-[color:var(--brand-whatsapp-hover)]"
            >
              <WhatsAppIcon className="mr-2 h-5 w-5" aria-hidden="true" />
              Open WhatsApp
            </Button>
          )}
          {applicantName ? (
            <p className="mx-auto mt-5 max-w-md rounded-sm border border-border bg-[color:var(--surface-subtle)] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              Your message will say: “{whatsappGreeting}”
            </p>
          ) : null}
        </div>
      </div>
    );

  const scoreEditor = (qualification: Qualification, qualificationIndex: number) => {
    const system = getSystem(SYSTEM_IDS[qualification.curriculum] ?? "other");
    const paperScoreOptions = system?.paperScoreOptions;
    return (
      <div key={qualificationIndex} className="grid gap-4">
        <div className="flex items-center justify-between">
          <p className="font-bold text-foreground">{qualification.curriculum} subject scores</p>
          {qualifications.length > 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() =>
                setQualifications((previous) =>
                  previous.filter((_, index) => index !== qualificationIndex),
                )
              }
            >
              <Trash2 />
            </Button>
          ) : null}
        </div>
        {qualification.scores.map((score, scoreIndex) => {
          const gradeOptions =
            qualification.curriculum === "IBDP" && ["TOK", "Extended Essay"].includes(score.subject)
              ? ["A", "B", "C", "D", "E"]
              : qualification.curriculum === "IGCSE / GCSE" && score.gradeSystem === "A*-G"
                ? ["A*", "A", "B", "C", "D", "E", "F", "G", "U"]
                : qualification.curriculum === "IGCSE / GCSE" && score.gradeSystem === "9-1"
                  ? ["9", "8", "7", "6", "5", "4", "3", "2", "1", "U"]
                  : isUcatCurriculum(qualification.curriculum) &&
                      score.subject === UCAT_TOTAL_SUBJECT
                    ? getGradesForSelection(system?.id ?? "other", score.subject).filter(
                        (grade) => Number(grade) <= ucatTotalCap(qualification.curriculum),
                      )
                    : getGradesForSelection(system?.id ?? "other", score.subject);
          const availableSubjects = system?.subjects;
          const isFreeformQualification = qualification.curriculum === "Foundation / other";
          return (
            <div
              key={scoreIndex}
              className="grid gap-3 rounded-sm border border-border/70 p-3 sm:grid-cols-2"
            >
              <div className="grid gap-1.5">
                {isFreeformQualification ? (
                  <Input
                    className={cn(
                      controlClassName,
                      fieldErrors[`subject-${qualificationIndex}-${scoreIndex}`] &&
                        invalidInputClassName,
                    )}
                    aria-invalid={
                      fieldErrors[`subject-${qualificationIndex}-${scoreIndex}`] ? true : undefined
                    }
                    value={score.subject}
                    onChange={(event) =>
                      updateScore(qualificationIndex, scoreIndex, {
                        subject: event.target.value,
                      })
                    }
                    placeholder={t("join.form.subject_name")}
                  />
                ) : (
                  <SearchableSelect
                    value={score.subject}
                    onChange={(subject) =>
                      updateScore(qualificationIndex, scoreIndex, { subject, grade: "" })
                    }
                    options={availableSubjects ?? []}
                    placeholder={t("join.form.choose_subject")}
                    searchPlaceholder={t("join.form.search_subjects")}
                    emptyText={t("join.form.no_matching_subjects")}
                    className={controlClassName}
                    invalid={Boolean(fieldErrors[`subject-${qualificationIndex}-${scoreIndex}`])}
                  />
                )}
                {fieldErrors[`subject-${qualificationIndex}-${scoreIndex}`] ? (
                  <p className="text-xs font-semibold text-destructive">
                    {fieldErrors[`subject-${qualificationIndex}-${scoreIndex}`]}
                  </p>
                ) : null}
              </div>
              {qualification.curriculum === "A-Level" ? (
                <SingleChoice
                  options={["A-Level", "AS-Level"]}
                  value={score.level}
                  onChange={(level) => updateScore(qualificationIndex, scoreIndex, { level })}
                />
              ) : qualification.curriculum === "IGCSE / GCSE" ? (
                <SingleChoice
                  options={["A*-G", "9-1"]}
                  value={score.gradeSystem}
                  onChange={(gradeSystem) =>
                    updateScore(qualificationIndex, scoreIndex, { gradeSystem, grade: "" })
                  }
                />
              ) : null}
              <div className="grid gap-1.5">
                {isFreeformQualification ? (
                  <Input
                    className={cn(
                      controlClassName,
                      fieldErrors[`grade-${qualificationIndex}-${scoreIndex}`] &&
                        invalidInputClassName,
                    )}
                    aria-invalid={
                      fieldErrors[`grade-${qualificationIndex}-${scoreIndex}`] ? true : undefined
                    }
                    value={score.grade}
                    onChange={(event) =>
                      updateScore(qualificationIndex, scoreIndex, { grade: event.target.value })
                    }
                    placeholder={t("join.form.grade_result")}
                  />
                ) : (
                  <Select
                    value={score.grade}
                    onValueChange={(grade) => {
                      updateScore(qualificationIndex, scoreIndex, { grade });
                      if (FIXED_SCORE_SUBJECTS[qualification.curriculum] === score.subject) {
                        updateQualification(qualificationIndex, { overall: grade });
                      }
                    }}
                    disabled={!score.subject}
                  >
                    <SelectTrigger
                      aria-label={t("join.form.overall_grade")}
                      aria-invalid={
                        fieldErrors[`grade-${qualificationIndex}-${scoreIndex}`] ? true : undefined
                      }
                      className={cn(
                        controlClassName,
                        fieldErrors[`grade-${qualificationIndex}-${scoreIndex}`] &&
                          "border-destructive hover:border-destructive focus:border-destructive focus:ring-destructive/30",
                      )}
                    >
                      <SelectValue placeholder={t("join.form.choose_grade")} />
                    </SelectTrigger>
                    <SelectContent>
                      {gradeOptions.map((grade) => (
                        <SelectItem key={grade} value={grade}>
                          {grade}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {fieldErrors[`grade-${qualificationIndex}-${scoreIndex}`] ? (
                  <p className="text-xs font-semibold text-destructive">
                    {fieldErrors[`grade-${qualificationIndex}-${scoreIndex}`]}
                  </p>
                ) : null}
              </div>
              <div className="grid gap-2 sm:col-span-2">
                {score.papers.map((paper, paperIndex) => {
                  const componentScoreOptions =
                    system?.paperScoreOptionsFor?.(paper.label) ?? paperScoreOptions;
                  return (
                    <div
                      key={`${paper.label}-${paperIndex}`}
                      className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                    >
                      <div className="col-span-2 sm:col-span-1">
                        <Select
                          value={paper.label}
                          onValueChange={(label) =>
                            updateScore(qualificationIndex, scoreIndex, {
                              papers: score.papers.map((item, itemIndex) =>
                                itemIndex === paperIndex ? { ...item, label } : item,
                              ),
                            })
                          }
                        >
                          <SelectTrigger
                            aria-label={t("join.form.assessment_component")}
                            className={controlClassName}
                          >
                            <SelectValue placeholder={t("join.form.choose_paper")} />
                          </SelectTrigger>
                          <SelectContent>
                            {paperOptions(qualification.curriculum).map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {componentScoreOptions ? (
                        <Select
                          value={paper.score}
                          onValueChange={(value) =>
                            updateScore(qualificationIndex, scoreIndex, {
                              papers: score.papers.map((item, itemIndex) =>
                                itemIndex === paperIndex ? { ...item, score: value } : item,
                              ),
                            })
                          }
                        >
                          <SelectTrigger
                            aria-label={t("join.form.component_score")}
                            className={controlClassName}
                          >
                            <SelectValue
                              placeholder={
                                qualification.curriculum === IELTS_CURRICULUM ? "Band" : "Score"
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {componentScoreOptions.map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Input
                          className={controlClassName}
                          value={paper.score}
                          onChange={(event) =>
                            updateScore(qualificationIndex, scoreIndex, {
                              papers: score.papers.map((item, itemIndex) =>
                                itemIndex === paperIndex
                                  ? { ...item, score: event.target.value }
                                  : item,
                              ),
                            })
                          }
                          placeholder={
                            qualification.curriculum === IELTS_CURRICULUM
                              ? "Band (8.0)"
                              : "Specific score (18/25)"
                          }
                        />
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={t("join.form.remove_assessment_component")}
                        onClick={() =>
                          updateScore(qualificationIndex, scoreIndex, {
                            papers: score.papers.filter((_, itemIndex) => itemIndex !== paperIndex),
                          })
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit rounded-sm"
                  onClick={() =>
                    updateScore(qualificationIndex, scoreIndex, {
                      papers: [...score.papers, { label: "", score: "" }],
                    })
                  }
                >
                  <Plus /> Add component score
                </Button>
              </div>
              {qualification.scores.length > 1 &&
              !FIXED_SCORE_SUBJECTS[qualification.curriculum] ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit rounded-sm"
                  onClick={() =>
                    updateQualification(qualificationIndex, {
                      scores: qualification.scores.filter((_, index) => index !== scoreIndex),
                    })
                  }
                >
                  Remove subject
                </Button>
              ) : null}
            </div>
          );
        })}
        {!FIXED_SCORE_SUBJECTS[qualification.curriculum] ? (
          <Button
            type="button"
            variant="outline"
            className="w-fit rounded-sm"
            onClick={() =>
              updateQualification(qualificationIndex, {
                scores: [
                  ...qualification.scores,
                  { subject: "", grade: "", level: "", gradeSystem: "", papers: [] },
                ],
              })
            }
          >
            <Plus /> Add another subject
          </Button>
        ) : null}
      </div>
    );
  };

  return (
    <form onSubmit={handleSubmit}>
      {notice ? (
        <aside className="mb-8 rounded-lg border border-[color:var(--foreground)]/10 bg-[color:var(--muted)] px-4 py-3 text-sm leading-relaxed text-foreground">
          {notice}
        </aside>
      ) : null}
      <div className="rounded-[var(--radius-panel)] border border-border bg-[color:var(--surface)] p-5 sm:p-8">
        <ol
          className="mb-8 flex items-center gap-2 sm:gap-3"
          aria-label={t("join.form.form_progress")}
        >
          {stepTitles.map((label, index) => {
            const stepNumber = index + 1;
            const isComplete = stepNumber < step;
            const isCurrent = stepNumber === step;
            return (
              <li key={label} className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  disabled={stepNumber >= step}
                  onClick={() => changeStep(stepNumber)}
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold transition-colors",
                    isComplete &&
                      "cursor-pointer border-[color:var(--ink)] bg-[color:var(--ink)] text-white",
                    isCurrent &&
                      "border-[color:var(--ink)] bg-[color:var(--ink)]/[0.06] text-[color:var(--ink)]",
                    !isComplete && !isCurrent && "border-border text-muted-foreground",
                  )}
                  aria-current={isCurrent ? "step" : undefined}
                  aria-label={t(label)}
                >
                  {isComplete ? <Check className="h-4 w-4" aria-hidden="true" /> : stepNumber}
                </button>
                {stepNumber < stepTitles.length ? (
                  // #713 AC-FRM-1: the connector fills on spring.smooth.
                  <span
                    className="relative h-px flex-1 overflow-hidden bg-border"
                    aria-hidden="true"
                  >
                    <motion.span
                      className="absolute inset-0 origin-left bg-[color:var(--ink)]"
                      initial={false}
                      animate={{ scaleX: stepNumber < step ? 1 : 0 }}
                      transition={reduceMotion ? { duration: 0 } : spring.smooth}
                    />
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>

        <div ref={stepperRef}>
          {/* #713 AC-FRM-1: the step slides in from the side it was entered
              (forward from the right, back from the left) on spring.smooth.
              It starts partly visible, so there is never a blank white frame;
              reduced motion swaps instantly. */}
          <motion.div
            key={step}
            initial={reduceMotion ? false : { opacity: 0.35, x: stepDirection.current * 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reduceMotion ? { duration: 0 } : spring.smooth}
          >
            {draftSavedAt ? (
              <p className="mb-3 text-xs font-medium text-muted-foreground" aria-live="polite">
                {t("common.draft_saved")}
              </p>
            ) : null}
            {referralCode ? (
              <div className="mb-6 flex items-start gap-2.5 rounded-sm border border-border bg-[color:var(--surface)] px-4 py-3 text-sm leading-relaxed text-muted-foreground">
                <Gift className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {t("join.form.referral_prefix")}{" "}
                  <span className="font-medium text-[color:var(--ink)]">{referralCode}</span>
                  {t("join.form.referral_suffix")}
                </span>
              </div>
            ) : null}
            {(error || Object.keys(fieldErrors).length > 0) && (
              <div
                role="alert"
                className="mb-6 flex items-start gap-2.5 rounded-sm border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium leading-relaxed text-destructive"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  {error ? <span>{error}</span> : null}
                  {Object.keys(fieldErrors).length > 0 ? (
                    <>
                      <span className={error ? "mt-1.5 block" : undefined}>
                        {t("join.form.error_summary")}
                      </span>
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs font-semibold">
                        {Object.keys(fieldErrors).map((key) => (
                          <li key={key}>{describeFieldError(key, t)}</li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </div>
              </div>
            )}
            {step === 1 ? (
              <>
                <Heading
                  step={1}
                  titleKey={
                    professional
                      ? "join.form.heading_basic_professional"
                      : "join.form.heading_basic_info"
                  }
                />
                <Field label={t("join.form.profile_photo")} optional className="sm:col-span-2">
                  <ProfilePhotoUpload
                    file={base.photo}
                    onSelect={(photo) => setBaseField("photo", photo)}
                    onRemove={() => setBaseField("photo", null)}
                  />
                  {/* Issue #215: warning only, a photo never blocks the form
                    in v1; contact-in-photo reports go through staff review. */}
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Face or teaching photo only. No contact details in the photo, no phone number,
                    handle, or QR code. Reports are reviewed.
                  </p>
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid content-start gap-4">
                    <Field label={t("join.form.full_name")} required error={fieldErrors.name}>
                      <Input
                        value={base.name}
                        onChange={(event) => setBaseField("name", event.target.value)}
                        placeholder="Chan Hau Yui Hauzton"
                      />
                    </Field>
                    <Field
                      label={t("join.display_name_label")}
                      optional
                      hint={t("join.display_name_hint")}
                      error={fieldErrors.preferredName}
                    >
                      <Input
                        value={base.preferredName}
                        onChange={(event) => setBaseField("preferredName", event.target.value)}
                        placeholder="Dr Chan"
                        maxLength={80}
                      />
                    </Field>
                    <Field
                      label={t("join.form.email")}
                      required
                      error={fieldErrors.email}
                      hint={
                        user ? t("join.account_email_hint") : t("pending_submit.guest_email_hint")
                      }
                    >
                      {/* The tutor types this: it is the contact address for the
                        application and the card's email key, so a tutor whose
                        sign-in address differs must be able to override the
                        prefill (a read-only field blocked registration). */}
                      <Input
                        type="email"
                        value={base.email}
                        onChange={(event) => setBaseField("email", event.target.value)}
                        placeholder="you@example.com"
                      />
                    </Field>
                    <Field
                      label={t("join.form.country_region")}
                      required
                      error={fieldErrors.country}
                    >
                      <SearchableSelect
                        value={base.country}
                        onChange={setCountry}
                        options={COUNTRY_OPTIONS}
                        placeholder={t("join.form.choose_country")}
                        searchPlaceholder={t("join.form.search_countries")}
                        emptyText={t("join.form.no_country_match")}
                        className={controlClassName}
                        invalid={Boolean(fieldErrors.country)}
                      />
                      {base.country === "Other" ? (
                        <div className="mt-2">
                          <Input
                            className={cn(
                              controlClassName,
                              fieldErrors.countryOther && invalidInputClassName,
                            )}
                            aria-invalid={fieldErrors.countryOther ? true : undefined}
                            value={base.countryOther}
                            onChange={(event) => setBaseField("countryOther", event.target.value)}
                            placeholder={t("join.form.enter_country")}
                          />
                          {fieldErrors.countryOther ? (
                            <p className="mt-1 text-xs font-semibold text-destructive">
                              {fieldErrors.countryOther}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </Field>
                    {/* Issue #798: City / locality sits directly under Country. */}
                    <Field
                      label={t("join.city")}
                      required
                      error={fieldErrors.city}
                      hint={t("join.city_hint")}
                    >
                      <Input
                        value={base.city}
                        onChange={(event) => setBaseField("city", event.target.value)}
                        autoComplete="address-level2"
                        maxLength={80}
                      />
                    </Field>
                    {/* Issue #798: the confirmed IANA zone. The datalist is a
                      suggestion list only; the field accepts any valid zone. */}
                    <Field
                      label={t("join.time_zone")}
                      required
                      error={fieldErrors.timeZone}
                      hint={
                        <>
                          <span className="block">{t("join.time_zone_hint")}</span>
                          {showBrowserZoneHint ? (
                            <span className="block">{t("join.time_zone_hint_browser")}</span>
                          ) : null}
                        </>
                      }
                    >
                      <Input
                        list="tutor-time-zone-options"
                        value={base.timeZone}
                        onChange={(event) => {
                          // A manual edit confirms the value; suggestions never
                          // overwrite it again (see setCountry).
                          setTimeZoneTouched(true);
                          setBaseField("timeZone", event.target.value);
                        }}
                        autoComplete="off"
                        spellCheck={false}
                        maxLength={64}
                      />
                    </Field>
                    <datalist id="tutor-time-zone-options">
                      {timeZoneOptions.map((zone) => (
                        <option key={zone} value={zone} />
                      ))}
                    </datalist>
                  </div>
                  <div className="grid content-start gap-4">
                    <Field label={t("join.form.phone_whatsapp")} required error={fieldErrors.phone}>
                      <Input
                        inputMode="tel"
                        value={base.phone}
                        onChange={(event) => setBaseField("phone", event.target.value)}
                        placeholder="+852 9123 4567"
                      />
                    </Field>
                    <Field
                      label={t("join.form.medium_of_instruction")}
                      required
                      error={fieldErrors.medium}
                    >
                      <Choices
                        options={LANGUAGES}
                        values={base.medium}
                        onToggle={(language) =>
                          setBaseField("medium", updateArray(base.medium, language))
                        }
                        invalid={Boolean(fieldErrors.medium)}
                      />
                    </Field>
                    {/* Issue #718: gender re-attached from the #576 quick sheet —
                      parents filter by gender preference, one tap to answer. */}
                    <Field label={t("join_flow.gender_label")} required error={fieldErrors.gender}>
                      <SingleChoice
                        options={ACTIVATION_GENDERS}
                        value={base.gender}
                        onChange={(gender) => {
                          setBaseField("gender", gender);
                          clearFieldError("gender");
                        }}
                        invalid={Boolean(fieldErrors.gender)}
                        labelFor={(gender) => t(`join_flow.gender_${gender}`)}
                      />
                    </Field>
                    <Field
                      label={t("join.form.graduation_year")}
                      error={fieldErrors.graduationYear}
                    >
                      <Input
                        value={base.graduationYear}
                        onChange={(event) => setBaseField("graduationYear", event.target.value)}
                        placeholder="2023"
                      />
                    </Field>
                    <Field
                      label={t("join.form.earliest_availability")}
                      required
                      error={fieldErrors.startDate}
                      hint="Parents see this on your profile, pick when you can truly start."
                    >
                      <SingleChoice
                        options={["Immediately", "From a specific date"]}
                        value={base.startImmediately ? "Immediately" : "From a specific date"}
                        onChange={(value) => {
                          const immediate = value === "Immediately";
                          setBaseField("startImmediately", immediate);
                          if (immediate) setBaseField("startDate", "");
                        }}
                        invalid={Boolean(fieldErrors.startDate)}
                      />
                      {!base.startImmediately ? (
                        <div className="mt-2">
                          <DatePicker
                            label={t("join.form.earliest_availability")}
                            className={controlClassName}
                            invalid={Boolean(fieldErrors.startDate)}
                            value={isoToDate(base.startDate)}
                            min={new Date()}
                            onChange={(date) => setBaseField("startDate", dateToIso(date))}
                          />
                          {fieldErrors.startDate ? (
                            <p className="mt-1 text-xs font-semibold text-destructive">
                              {fieldErrors.startDate}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </Field>
                  </div>
                  <Field
                    label={t("join.form.current_status")}
                    required
                    error={fieldErrors.status}
                    className="sm:col-span-2"
                  >
                    {/* Issue #658: the SoT taxonomy chip set — 6 primaries + the
                      2 "More" codes; FT and PT are separate lanes. */}
                    <SingleChoice
                      options={STATUS_FORM_OPTIONS}
                      value={base.status}
                      onChange={(status) => {
                        setBaseField("status", status);
                        setRoles(
                          status === "Exam Marker / Specialist"
                            ? ["Official examiner / moderator"]
                            : [],
                        );
                      }}
                      invalid={Boolean(fieldErrors.status)}
                    />
                    {base.status === "Other" ? (
                      <div className="mt-2">
                        <Input
                          className={cn(
                            controlClassName,
                            fieldErrors.statusOther && invalidInputClassName,
                          )}
                          aria-invalid={fieldErrors.statusOther ? true : undefined}
                          value={base.statusOther}
                          onChange={(event) => setBaseField("statusOther", event.target.value)}
                          placeholder={t("join.form.please_specify")}
                        />
                        {fieldErrors.statusOther ? (
                          <p className="mt-1 text-xs font-semibold text-destructive">
                            {fieldErrors.statusOther}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {(PROFESSIONAL_FORM_STATUSES as readonly string[]).includes(base.status) ||
                    roles.includes("Official examiner / moderator") ? (
                      <div className="mt-4">
                        <label className={labelClassName}>
                          Examining Board(s)
                          {fieldErrors.boards ? <RequiredFlag /> : null}
                        </label>
                        <div className="mt-1.5">
                          <Choices
                            options={EXAMINING_BOARD_OPTIONS}
                            values={boards}
                            onToggle={(board) => {
                              setBoards(updateArray(boards, board));
                              clearFieldError("boards");
                            }}
                            invalid={Boolean(fieldErrors.boards)}
                          />
                        </div>
                      </div>
                    ) : null}
                  </Field>
                </div>
              </>
            ) : null}

            {step === 2 ? (
              <>
                <Heading
                  step={2}
                  titleKey={
                    professional
                      ? "join.form.heading_academics_professional"
                      : "join.form.heading_academics"
                  }
                />
                {/* #545: one-click prefill from the user's Education CV. */}
                <div className="sm:col-span-2 rounded-xl border border-border bg-[color:var(--foreground)]/[0.02] p-4">
                  <p className="text-sm text-muted-foreground">
                    {cvPrefill === null
                      ? "Have an Education CV on your MatchMax account? Import it to skip re-typing your academic history."
                      : cvPrefill.length === 0
                        ? "No Education CV records found on your account."
                        : `${cvPrefill.length} record${cvPrefill.length === 1 ? "" : "s"} found on your Education CV.`}
                  </p>
                  <div className="mt-2 flex gap-2">
                    {cvPrefill === null ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={cvPrefillBusy}
                        loading={cvPrefillBusy}
                        onClick={loadCvPrefill}
                      >
                        Check my Education CV
                      </Button>
                    ) : (
                      cvPrefill.length > 0 && (
                        <Button type="button" variant="outline" size="sm" onClick={applyCvPrefill}>
                          Import into this form
                        </Button>
                      )
                    )}
                  </div>
                </div>
                {/* Issue #190: target teaching levels route the verticals. */}
                <Field
                  label={t("join.form.target_teaching_level")}
                  required
                  error={fieldErrors.targetLevels}
                >
                  <Choices
                    options={TARGET_TEACHING_LEVELS}
                    values={targetLevels}
                    onToggle={(level) => {
                      setTargetLevels((current) =>
                        current.includes(level)
                          ? current.filter((item) => item !== level)
                          : [...current, level],
                      );
                      clearFieldError("targetLevels");
                    }}
                    invalid={Boolean(fieldErrors.targetLevels)}
                  />
                </Field>
                {targetLevels.includes("University") ? (
                  <div className="grid gap-4 rounded-sm border border-border p-4 sm:grid-cols-2">
                    <Field
                      label={t("join.form.current_year_of_study")}
                      error={fieldErrors.universityYear}
                    >
                      <Select
                        value={universityYear}
                        onValueChange={(value) => {
                          setUniversityYear(value);
                          clearFieldError("universityYear");
                        }}
                      >
                        <SelectTrigger className={controlClassName}>
                          <SelectValue placeholder={t("join.form.select_year")} />
                        </SelectTrigger>
                        <SelectContent>
                          {YEARS_OF_STUDY.map((year) => (
                            <SelectItem key={year} value={year}>
                              {verticalLabels.years[year]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label={t("join.form.cumulative_gpa")} error={fieldErrors.universityGpa}>
                      <Input
                        value={universityGpa}
                        onChange={(event) => {
                          setUniversityGpa(event.target.value);
                          clearFieldError("universityGpa");
                        }}
                        inputMode="decimal"
                        placeholder="e.g. 3.85"
                      />
                      <Hint>{t("join.form.gpa_hint")}</Hint>
                    </Field>
                    <div className="sm:col-span-2">
                      <Field
                        label={t("join.form.university_courses")}
                        required={verticalOnlyUni}
                        error={fieldErrors.universityCourses}
                      >
                        <CourseTagEditor
                          entries={universityCourses}
                          onChange={(next) => {
                            setUniversityCourses(next);
                            clearFieldError("universityCourses");
                          }}
                          placeholder="Type a course code or name, e.g. ECON1210"
                        />
                        <Hint>
                          Course codes are searchable, students looking for ECON1210 will find you.
                        </Hint>
                      </Field>
                    </div>
                    <div className="sm:col-span-2">
                      <Field
                        label={t("join.form.course_specific_grades")}
                        error={fieldErrors.courseGrades}
                      >
                        <CourseGradeEditor
                          rows={courseGrades}
                          onChange={(next) => {
                            setCourseGrades(next);
                            clearFieldError("courseGrades");
                          }}
                        />
                        <Hint>{t("join.form.course_grades_hint")}</Hint>
                      </Field>
                    </div>
                  </div>
                ) : null}
                {targetLevels.includes("Kindergarten") ? (
                  <div className="rounded-sm border border-border p-4">
                    <Field
                      label={t("join.form.kindergarten_topics")}
                      required={verticalOnlyKind}
                      error={fieldErrors.kindergartenTopics}
                    >
                      <Choices
                        options={[...KINDERGARTEN_TOPICS]}
                        values={kindergartenTopics}
                        onToggle={(topic) => {
                          setKindergartenTopics((current) =>
                            current.includes(topic)
                              ? current.filter((item) => item !== topic)
                              : [...current, topic],
                          );
                          clearFieldError("kindergartenTopics");
                        }}
                        invalid={Boolean(fieldErrors.kindergartenTopics)}
                      />
                    </Field>
                  </div>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  {professional ? (
                    <Field
                      label={t("join.form.teaching_qualifications")}
                      required
                      error={fieldErrors.credentials}
                    >
                      <Choices
                        options={TEACHING_QUALIFICATION_OPTIONS}
                        values={credentials}
                        onToggle={(credential) => {
                          setCredentials(updateArray(credentials, credential));
                          clearFieldError("credentials");
                        }}
                        invalid={Boolean(fieldErrors.credentials)}
                      />
                    </Field>
                  ) : (
                    <>
                      <Field
                        label={t("join.form.secondary_school")}
                        required
                        error={fieldErrors.highSchool}
                      >
                        <Input
                          value={base.highSchool}
                          onChange={(event) => setBaseField("highSchool", event.target.value)}
                          placeholder="Diocesan Boys' School, 2023"
                        />
                      </Field>
                      <Field
                        label={t("join.form.current_year_of_study")}
                        required
                        error={fieldErrors.year}
                      >
                        <Input
                          value={base.year}
                          onChange={(event) => setBaseField("year", event.target.value)}
                          placeholder="Year 1, Year 2, Graduate"
                        />
                      </Field>
                    </>
                  )}
                  <Field label={t("join.form.university")} required error={fieldErrors.university}>
                    <Input
                      value={base.university}
                      onChange={(event) => setBaseField("university", event.target.value)}
                      placeholder="HKUST"
                      list="university-suggestions"
                    />
                    {/* Issue #190: suggestions + free text, any university works. */}
                    <datalist id="university-suggestions">
                      {UNIVERSITY_SUGGESTIONS.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </Field>
                  <Field
                    label={t("join.form.degree_programme")}
                    required
                    error={fieldErrors.programme}
                  >
                    <Input
                      value={base.programme}
                      onChange={(event) => setBaseField("programme", event.target.value)}
                      placeholder="BBA Global Business & BSc Computer Science"
                    />
                  </Field>
                  {!professional ? (
                    <div className="sm:col-span-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-[color:var(--ink)]">
                        <Checkbox
                          checked={base.hasPostgrad}
                          onCheckedChange={(checked) => {
                            setBaseField("hasPostgrad", checked === true);
                            if (!checked) {
                              clearFieldError("postgradUniversity");
                              clearFieldError("postgradDegree");
                            }
                          }}
                        />
                        <span>
                          I hold or am pursuing a Master&apos;s / Postgraduate / Dual Degree
                        </span>
                      </label>
                    </div>
                  ) : null}
                  {base.hasPostgrad ? (
                    <>
                      <Field
                        label={t("join.form.postgrad_university")}
                        required
                        error={fieldErrors.postgradUniversity}
                      >
                        <Input
                          value={base.postgradUniversity}
                          onChange={(event) =>
                            setBaseField("postgradUniversity", event.target.value)
                          }
                          placeholder="University of Edinburgh"
                        />
                      </Field>
                      <Field
                        label={t("join.form.postgrad_degree")}
                        required
                        error={fieldErrors.postgradDegree}
                      >
                        <Input
                          value={base.postgradDegree}
                          onChange={(event) => setBaseField("postgradDegree", event.target.value)}
                          placeholder="MSc Theoretical Physics"
                        />
                      </Field>
                    </>
                  ) : null}
                  {!professional && !verticalOnly ? (
                    <div className="sm:col-span-2">
                      <Hint>
                        Parents and students actively seek alumni from their own secondary schools,
                        or mentors from their dream universities and majors. Accurate details
                        increase your chances of securing a premium case.
                      </Hint>
                      {qualifications.map((qualification, index) => (
                        <div key={index} className="mt-4 rounded-sm border border-border p-4">
                          <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
                            <Field
                              label={
                                index === 0 ? "Primary Curriculum" : "Additional Qualification"
                              }
                              required
                              error={fieldErrors[`curriculum-${index}`]}
                            >
                              <div className="flex items-center gap-2">
                                <SingleChoice
                                  options={CURRICULUM_OPTIONS}
                                  value={qualification.curriculum}
                                  onChange={(curriculum) =>
                                    updateQualification(index, blankQualification(curriculum))
                                  }
                                  invalid={Boolean(fieldErrors[`curriculum-${index}`])}
                                />
                                {index > 0 ? (
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    onClick={() =>
                                      setQualifications((previous) =>
                                        previous.filter((_, itemIndex) => itemIndex !== index),
                                      )
                                    }
                                  >
                                    <Trash2 />
                                  </Button>
                                ) : null}
                              </div>
                            </Field>
                            <Field
                              label={
                                qualification.curriculum === "HKDSE"
                                  ? "Best 5 Score"
                                  : qualification.curriculum === IELTS_CURRICULUM
                                    ? "Overall Band Score"
                                    : ["IBDP", "SAT", ISAT_CURRICULUM].includes(
                                          qualification.curriculum,
                                        ) || isUcatCurriculum(qualification.curriculum)
                                      ? "Overall Achieved Score"
                                      : "Overall Achieved Grades"
                              }
                              error={fieldErrors[`overall-${index}`]}
                            >
                              <Input
                                type={
                                  ["IBDP", "HKDSE", "SAT", ISAT_CURRICULUM].includes(
                                    qualification.curriculum,
                                  ) || isUcatCurriculum(qualification.curriculum)
                                    ? "number"
                                    : "text"
                                }
                                value={qualification.overall}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  const fixedSubject =
                                    FIXED_SCORE_SUBJECTS[qualification.curriculum];
                                  if (
                                    fixedSubject &&
                                    qualification.scores[0]?.subject === fixedSubject
                                  ) {
                                    updateQualification(index, {
                                      overall: value,
                                      scores: qualification.scores.map((score, scoreIndex) =>
                                        scoreIndex === 0 ? { ...score, grade: value } : score,
                                      ),
                                    });
                                    return;
                                  }
                                  updateQualification(index, { overall: value });
                                }}
                                placeholder={
                                  qualification.curriculum === "IBDP"
                                    ? "43"
                                    : qualification.curriculum === "HKDSE"
                                      ? "32"
                                      : qualification.curriculum === "SAT"
                                        ? "1450"
                                        : qualification.curriculum === ISAT_CURRICULUM
                                          ? "165"
                                          : isUcatCurriculum(qualification.curriculum)
                                            ? "2450"
                                            : qualification.curriculum === IELTS_CURRICULUM
                                              ? "8.0"
                                              : "A*AA"
                                }
                              />
                            </Field>
                            {["A-Level", "IGCSE / GCSE"].includes(qualification.curriculum) ? (
                              <Field
                                label={t("join.form.exam_boards")}
                                required
                                error={fieldErrors[`boards-${index}`]}
                                className="sm:col-span-2"
                              >
                                <Choices
                                  options={[
                                    "Cambridge CAIE",
                                    "Pearson Edexcel",
                                    "AQA",
                                    "OxfordAQA",
                                    "OCR",
                                  ]}
                                  values={qualification.boards}
                                  onToggle={(board) =>
                                    updateQualification(index, {
                                      boards: updateArray(qualification.boards, board),
                                    })
                                  }
                                  invalid={Boolean(fieldErrors[`boards-${index}`])}
                                />
                              </Field>
                            ) : null}
                            {qualification.curriculum === "HKDSE" ? (
                              <Field label={t("join.form.best_6_score")}>
                                <Input
                                  type="number"
                                  value={qualification.best6}
                                  onChange={(event) =>
                                    updateQualification(index, { best6: event.target.value })
                                  }
                                  placeholder="36"
                                />
                              </Field>
                            ) : null}
                          </div>
                          <div className="mt-5 border-t border-border pt-5">
                            <h3 className="text-base font-bold text-[color:var(--ink)]">
                              Subject Scores
                            </h3>
                            <Hint>
                              List your full academic profile. Specific paper grades or breakdowns
                              highlight niche strengths for parents looking for targeted support.
                            </Hint>
                            <div className="mt-4">{scoreEditor(qualification, index)}</div>
                          </div>
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-4 rounded-sm"
                        onClick={() =>
                          setQualifications((previous) => [
                            ...previous,
                            blankQualification("IGCSE / GCSE"),
                          ])
                        }
                      >
                        <Plus /> Add another qualification
                      </Button>
                      <Hint>
                        Did you also complete IGCSE, MYP, IELTS, or another prior qualification?
                        Adding them opens you to a wider pool of potential cases.
                      </Hint>
                    </div>
                  ) : null}
                </div>
                {/* Issue #323: required smart headline, auto-filled from the
                  qualifications while pristine; manual edits freeze it. */}
                <div className="mt-4">
                  <Field
                    label={t("join.form.academic_headline")}
                    required
                    error={fieldErrors.academicHeadline}
                    hint={`Auto-filled from your qualifications, edit freely. Shown on your public card (${MAX_ACADEMIC_HEADLINE} characters max).`}
                  >
                    <Input
                      maxLength={MAX_ACADEMIC_HEADLINE}
                      value={academicHeadline}
                      onChange={(event) => {
                        setAcademicHeadline(event.target.value);
                        setHeadlineDirty(true);
                        if (fieldErrors.academicHeadline) clearFieldError("academicHeadline");
                      }}
                      onBlur={() => {
                        if (academicHeadline.trim() === "") setHeadlineDirty(false);
                      }}
                      placeholder="e.g. IBDP 44/45 or HKDSE Tutor"
                    />
                  </Field>
                </div>
                {/* Issue #188: legal-warning card removed by product decision. */}
              </>
            ) : null}

            {step === 3 ? (
              <>
                <Heading step={3} titleKey="join.form.heading_subjects" />
                <Field
                  label={t("join.form.curriculum")}
                  optional
                  hint="Narrow the subject list to one curriculum, Primary School, Junior Secondary, or University Admissions & Test Prep (SAT, ACT, IELTS, TOEFL, UCAT, ISAT, personal statement, interview and portfolio support)."
                  className="mb-5"
                >
                  <div className="space-y-2">
                    {taughtCurricula.map((curriculum, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <SearchableSelect
                          value={curriculum}
                          onChange={(next) =>
                            setTaughtCurricula((prev) =>
                              prev.map((entry, i) => (i === index ? next : entry)),
                            )
                          }
                          options={[
                            { value: "", label: t("join.form.all_curricula") },
                            ...TEACHING_CURRICULA.map((entry) => ({
                              value: entry.value,
                              label: entry.label,
                            })),
                          ]}
                          placeholder={t("join.form.all_curricula")}
                          searchPlaceholder={t("join.form.search_curriculum")}
                          className={controlClassName}
                        />
                        {taughtCurricula.length > 1 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() =>
                              setTaughtCurricula((prev) => prev.filter((_, i) => i !== index))
                            }
                          >
                            {t("join.form.remove_curriculum")}
                          </Button>
                        ) : null}
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setTaughtCurricula((prev) => [...prev, ""])}
                    >
                      {t("join.form.add_curriculum")}
                    </Button>
                  </div>
                </Field>
                <Field
                  label={t("join.form.subjects_willing")}
                  required
                  hint="Select subjects from your academic profile that you are confident and capable of teaching. You can choose more than one."
                  error={fieldErrors.subjectsTaught}
                >
                  <SubjectPicker
                    studiedSubjects={allResultSubjects.filter(
                      (subject) => !removedStudiedSubjects.includes(subject),
                    )}
                    addedSubjects={base.subjectsTaught}
                    options={[
                      ...new Set([
                        ...(taughtCurricula.some((curriculum) => curriculum)
                          ? Array.from(
                              new Set(
                                taughtCurricula
                                  .filter((curriculum) => curriculum)
                                  .flatMap((curriculum) =>
                                    getSubjectOptionsForCategory(curriculum),
                                  ),
                              ),
                            )
                          : DEFAULT_SUBJECT_OPTIONS),
                        ...allResultSubjects,
                      ]),
                    ]}
                    invalid={Boolean(fieldErrors.subjectsTaught)}
                    onToggle={(subject) => {
                      if (allResultSubjects.includes(subject)) {
                        setRemovedStudiedSubjects((current) =>
                          current.includes(subject)
                            ? current.filter((item) => item !== subject)
                            : [...current, subject],
                        );
                        return;
                      }
                      setBaseField("subjectsTaught", updateArray(base.subjectsTaught, subject));
                    }}
                  />
                </Field>
              </>
            ) : null}

            {step === 4 ? (
              <>
                <Heading step={4} titleKey="join.form.heading_preferences" />
                <div className="grid gap-4">
                  <Field
                    label={t("join.form.mode_of_lesson")}
                    required
                    hint="Being open to in-person lessons significantly increases your match rate."
                    error={fieldErrors.format}
                  >
                    <SingleChoice
                      options={FORMAT_OPTIONS}
                      value={base.format}
                      onChange={(format) => setBaseField("format", format)}
                      invalid={Boolean(fieldErrors.format)}
                    />
                  </Field>
                  {base.format !== "Online" ? (
                    <Field
                      label={t("join.form.teaching_locations")}
                      required
                      hint="Suggestions use estimated MTR rail and transfer time, not straight-line station distance. Walking time and delays are not included. You can choose more than one station."
                      error={fieldErrors.stations}
                    >
                      <div
                        className={cn(
                          "grid gap-3 rounded-sm border border-[color:var(--ink)]/10 bg-[color:var(--surface-subtle)] p-4",
                          fieldErrors.stations && "border-destructive",
                        )}
                      >
                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                          <div className="grid gap-2">
                            <label className={labelClassName}>
                              {t("join.form.starting_station")}
                            </label>
                            <SearchableSelect
                              value={originStation}
                              onChange={setOrigin}
                              options={MTR_STATION_OPTIONS}
                              placeholder={t("join.form.choose_station")}
                              searchPlaceholder={t("join.form.search_stations")}
                              className={controlClassName}
                            />
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="rounded-sm"
                            onClick={locateOrigin}
                            disabled={locating}
                          >
                            <LocateFixed />
                            {locating ? "Locating…" : "Use my location"}
                          </Button>
                        </div>
                        {locationMessage ? (
                          <p className="text-xs font-semibold text-[color:var(--ink)]/70">
                            {locationMessage}
                          </p>
                        ) : null}
                        <div className="grid gap-2">
                          <label className={labelClassName}>{t("join.form.travel_time")}</label>
                          <div className="flex flex-wrap gap-2">
                            {["10", "20", "30"].map((budget) => (
                              <button
                                key={budget}
                                type="button"
                                disabled={!originStation}
                                onClick={() => {
                                  setTravelBudget(budget);
                                  setSuggestionStatus("idle");
                                }}
                                className={cn(
                                  "rounded-full border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ring)] disabled:cursor-not-allowed disabled:opacity-50",
                                  travelBudget === budget && originStation
                                    ? "border-[color:var(--ink)] bg-[color:var(--surface-invert)] text-[color:var(--surface-invert-fg)]"
                                    : "border-border bg-card text-foreground hover:border-[color:var(--foreground)]/25",
                                )}
                              >
                                Within {budget} min
                              </button>
                            ))}
                          </div>
                        </div>
                        {originStation ? (
                          <p className="text-xs text-muted-foreground">
                            Stations within {travelBudget} minutes of {originStation} are
                            preselected. You can edit the list below.
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-3">
                          <Button
                            type="button"
                            variant="solid"
                            color="accent"
                            onClick={addTravelSuggestions}
                            disabled={!originStation || suggestionStatus === "adding"}
                            loading={suggestionStatus === "adding"}
                          >
                            <Plus />
                            Quick Add Stations
                          </Button>
                          {suggestionStatus !== "idle" ? (
                            <p
                              className={cn(
                                "text-sm font-semibold transition-colors",
                                suggestionStatus === "adding"
                                  ? "animate-pulse text-[color:var(--muted-foreground)]"
                                  : "text-emerald-700",
                              )}
                              role="status"
                              aria-live="polite"
                            >
                              {suggestionStatus === "adding"
                                ? "Adding stations…"
                                : `Done · ${autoStations.length} stations within ${travelBudget} min`}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <Accordion
                        type="single"
                        collapsible
                        className="overflow-hidden rounded-sm border border-border px-4"
                      >
                        {MTR_LINES.map((line) => (
                          <AccordionItem key={line.id} value={line.id}>
                            <AccordionTrigger className="font-semibold text-foreground hover:no-underline">
                              {line.label} -{" "}
                              {
                                line.stations.filter((station) => base.stations.includes(station))
                                  .length
                              }{" "}
                              selected
                            </AccordionTrigger>
                            <AccordionContent className="pt-2">
                              <div className="grid gap-3 sm:grid-cols-3">
                                <label className="flex items-center gap-2 text-sm font-semibold">
                                  <Checkbox
                                    checked={line.stations.every((station) =>
                                      base.stations.includes(station),
                                    )}
                                    onCheckedChange={() => toggleManualLine(line)}
                                  />{" "}
                                  Select all
                                </label>
                                {line.stations.map((station) => (
                                  <label
                                    key={`${line.id}-${station}`}
                                    className="flex items-center gap-2 text-sm"
                                  >
                                    <Checkbox
                                      checked={base.stations.includes(station)}
                                      onCheckedChange={() => toggleManualStation(station)}
                                    />
                                    {station}
                                  </label>
                                ))}
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        ))}
                      </Accordion>
                    </Field>
                  ) : null}

                  {/* Issue #718: availability collected at intake — the same
                    weekly grid + capacity editors as Dashboard → Availability.
                    Saved to availability_grid / preferred_time_windows via the
                    owner-scoped RPCs right after the card publishes. */}
                  <div className="rounded-sm border border-[color:var(--ink)]/10 bg-[color:var(--surface-subtle)] p-4">
                    <Field
                      label={t("join.availability_title")}
                      error={fieldErrors.availabilityGrid}
                      hint={t("join.availability_hint")}
                    >
                      <HourlyAvailabilityEditor
                        value={availabilityGrid}
                        onChange={(next) => {
                          setAvailabilityGrid(next);
                          clearFieldError("availabilityGrid");
                        }}
                      />
                    </Field>
                    {/* #798 AC-9: the grid is stored and shown in HKT, so a tutor
                      outside Hong Kong is told that plainly instead of having
                      their local hours silently read as HKT. */}
                    {base.timeZone && base.timeZone !== "Asia/Hong_Kong" ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {t("join.form.availability_hkt_note", { zone: base.timeZone })}
                      </p>
                    ) : null}
                    <div className="mt-5 border-t border-border pt-5">
                      <p className={labelClassName}>{t("join.capacity_title")}</p>
                      <div className="mt-1.5">
                        <CapacityEditorFields
                          value={{ acceptingStudents, openSlots, timeWindows }}
                          onChange={(next) => {
                            setAcceptingStudents(next.acceptingStudents);
                            setOpenSlots(next.openSlots);
                            setTimeWindows(next.timeWindows);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : null}

            {step === 5 ? (
              <>
                <Heading step={5} titleKey="join.form.heading_experience" />
                <Hint>
                  Achievements and experience are optional. Add only items you would like MatchMax
                  to consider. You do not upload any evidence here, grade slips are added later from
                  your profile editor, where MatchMax staff review them.
                </Hint>
                <div className="mt-5 grid gap-4">
                  {base.achievements.map((achievement, index) => (
                    <div
                      key={index}
                      className="grid gap-3 rounded-sm border border-border p-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)_auto]"
                    >
                      <Field
                        label={t("join.form.achievement_title")}
                        required
                        error={fieldErrors[`achievement-title-${index}`]}
                      >
                        <Input
                          value={achievement.title}
                          onChange={(event) =>
                            updateAchievement(index, { title: event.target.value })
                          }
                          placeholder={t("join.form.award_role")}
                        />
                      </Field>
                      <Field
                        label={t("join.form.achievement_description")}
                        required
                        error={fieldErrors[`achievement-description-${index}`]}
                      >
                        <Textarea
                          value={achievement.description}
                          onChange={(event) =>
                            updateAchievement(index, { description: event.target.value })
                          }
                          placeholder={t("join.form.brief_details")}
                          aria-invalid={
                            fieldErrors[`achievement-description-${index}`] ? true : undefined
                          }
                          className={cn(
                            "w-full rounded-sm",
                            fieldErrors[`achievement-description-${index}`] &&
                              "border-destructive hover:border-destructive focus-visible:border-destructive focus-visible:ring-destructive/30",
                          )}
                        />
                      </Field>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={t("join.form.remove_achievement")}
                        onClick={() =>
                          setBaseField(
                            "achievements",
                            base.achievements.filter((_, itemIndex) => itemIndex !== index),
                          )
                        }
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                  {base.achievements.length < MAX_FILES ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-fit rounded-sm"
                      onClick={() =>
                        setBaseField("achievements", [
                          ...base.achievements,
                          { title: "", description: "" },
                        ])
                      }
                    >
                      <Plus /> Add achievement or experience
                    </Button>
                  ) : null}
                </div>
                <div className="mt-6 border-t border-border pt-5">
                  {/* Issue #97: optional Trophy Cabinet. Consent appears only
                    after a photo is added; blank section = fully anonymous. */}
                  <Field
                    label={t("join.form.portfolio_photos")}
                    optional
                    error={fieldErrors.portfolioConsent}
                    className="sm:col-span-2"
                  >
                    <TrophyCabinetUpload
                      files={base.portfolioImages}
                      onChange={(images) => setBaseField("portfolioImages", images)}
                    />
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      Want to stand out to parents? Upload photos of your competition medals,
                      trophies, or teaching certificates.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      JPG, PNG, or WebP, up to {readableFileSize(MAX_FILE_BYTES)} each, up to{" "}
                      {MAX_PORTFOLIO_FILES} photos. If you prefer to keep your profile 100%
                      anonymous, simply leave this section blank.
                    </p>
                    {base.portfolioImages.length > 0 ? (
                      <label className="mt-2 flex gap-3 text-sm text-muted-foreground">
                        <Checkbox
                          checked={base.portfolioConsent}
                          onCheckedChange={(checked) => {
                            setBaseField("portfolioConsent", checked === true);
                            if (checked) clearFieldError("portfolioConsent");
                          }}
                          aria-invalid={fieldErrors.portfolioConsent ? true : undefined}
                          className={
                            fieldErrors.portfolioConsent ? "border-destructive" : undefined
                          }
                        />
                        <span>
                          I understand that uploading photos here makes them publicly visible on my
                          MatchMax profile, and I consent to their display.
                          {fieldErrors.portfolioConsent ? (
                            <span className="ml-2 align-middle text-xs font-medium text-destructive">
                              Required
                            </span>
                          ) : null}
                        </span>
                      </label>
                    ) : null}
                  </Field>
                </div>
                <div className="mt-6 border-t border-border pt-5">
                  <Field
                    label={t("join.form.self_introduction")}
                    optional
                    error={fieldErrors.selfIntroduction}
                    hint="Write what the form does not ask: how you teach, who you work well with, results not on the transcript, and any specific service (e.g. IA review). No phone number, email, or social handle, parents reach you through MatchMax. You may write in English, Chinese, or both. Paragraph breaks are kept."
                  >
                    <Textarea
                      rows={6}
                      maxLength={2000}
                      value={base.selfIntroduction}
                      onChange={(event) => setBaseField("selfIntroduction", event.target.value)}
                      aria-invalid={fieldErrors.selfIntroduction ? true : undefined}
                      className={cn(
                        "w-full rounded-sm",
                        fieldErrors.selfIntroduction && "border-destructive",
                      )}
                      placeholder={
                        "Hello! I am a current HKU BBA student with 3 years of experience teaching IB and DSE Mathematics.\n\nMy teaching philosophy focuses on breaking down complex concepts into simple, digestible steps. I provide custom notes and past-paper drills, and I am available for questions between lessons.\n\nI successfully helped my last student jump from a Level 4 to a Level 5* in just one semester..."
                      }
                    />
                    <p className="mt-1 text-right text-xs text-muted-foreground" aria-live="polite">
                      {base.selfIntroduction.length}/2000
                    </p>
                  </Field>
                </div>
                <div className="mt-6 border-t border-border pt-5">
                  {/* Issue #798 AC-2: optional matching chips. Nothing here is
                    required and nothing here feeds the publish gate, so an
                    empty selection simply stores no values. */}
                  <p className="text-sm font-semibold text-[color:var(--ink)]">
                    {matchingCopy.sectionTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{matchingCopy.sectionHint}</p>
                  <Field
                    label={matchingCopy.styleLabel}
                    optional
                    className="mt-4"
                    hint={matchingCopy.hint(base.tutoringStyles.length, MAX_STYLES)}
                  >
                    <MatchingChips
                      groupLabel={matchingCopy.styleLabel}
                      options={STYLE_OPTIONS}
                      selected={base.tutoringStyles}
                      max={MAX_STYLES}
                      language={chipLanguage}
                      onToggle={(value) =>
                        setBaseField(
                          "tutoringStyles",
                          toggleChip(base.tutoringStyles, value, MAX_STYLES),
                        )
                      }
                    />
                  </Field>
                  <Field
                    label={matchingCopy.fitLabel}
                    optional
                    className="mt-4"
                    hint={matchingCopy.hint(base.studentFit.length, MAX_FIT)}
                  >
                    <MatchingChips
                      groupLabel={matchingCopy.fitLabel}
                      options={FIT_OPTIONS}
                      selected={base.studentFit}
                      max={MAX_FIT}
                      language={chipLanguage}
                      onToggle={(value) =>
                        setBaseField("studentFit", toggleChip(base.studentFit, value, MAX_FIT))
                      }
                    />
                  </Field>
                  <Field
                    label={matchingCopy.tagLabel}
                    optional
                    className="mt-4"
                    hint={matchingCopy.hint(base.syllabusTags.length, MAX_TAGS)}
                  >
                    <MatchingChips
                      groupLabel={matchingCopy.tagLabel}
                      options={showAllTags ? TAG_OPTIONS : TAG_OPTIONS.slice(0, 6)}
                      selected={base.syllabusTags}
                      max={MAX_TAGS}
                      language={chipLanguage}
                      onToggle={(value) =>
                        setBaseField("syllabusTags", toggleChip(base.syllabusTags, value, MAX_TAGS))
                      }
                    />
                    {TAG_OPTIONS.length > 6 ? (
                      <button
                        type="button"
                        aria-expanded={showAllTags}
                        onClick={() => setShowAllTags((current) => !current)}
                        className="mt-2 text-xs font-semibold text-[color:var(--ink)] underline underline-offset-4"
                      >
                        {showAllTags ? matchingCopy.showLess : matchingCopy.showAll}
                      </button>
                    ) : null}
                  </Field>
                </div>
                <div className="mt-6 border-t border-border pt-5">
                  {/* Issue #199: SEN experience & qualifications. Categories use
                    the shared HK-common vocabulary (src/features/tutors/sen.ts). */}
                  <label className="flex cursor-pointer items-start justify-between gap-3">
                    <span>
                      <span className="block text-sm font-semibold text-[color:var(--ink)]">
                        {t("sen.join_toggle")}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {t("sen.join_toggle_hint")}
                      </span>
                    </span>
                    <Checkbox
                      checked={base.senEnabled}
                      onCheckedChange={(checked) => {
                        setBaseField("senEnabled", checked === true);
                        if (checked) clearFieldError("senCategories");
                      }}
                      aria-invalid={fieldErrors.senCategories ? true : undefined}
                      className={fieldErrors.senCategories ? "border-destructive" : undefined}
                    />
                  </label>

                  {base.senEnabled ? (
                    <div className="mt-4 space-y-4">
                      <div
                        role="group"
                        aria-label={t("sen.categories_aria")}
                        className="space-y-1.5 rounded-sm border border-border p-3"
                      >
                        {SEN_CATEGORY_OPTIONS.map((category) => {
                          const active = base.senCategories.includes(category);
                          return (
                            <label
                              key={category}
                              className="flex cursor-pointer items-center gap-3 rounded-sm px-2 py-1.5 text-sm text-[color:var(--ink)] transition-colors hover:bg-[color:var(--foreground)]/[0.04]"
                            >
                              <Checkbox
                                checked={active}
                                onCheckedChange={(checked) => {
                                  setBaseField(
                                    "senCategories",
                                    checked
                                      ? [...base.senCategories, category]
                                      : base.senCategories.filter((item) => item !== category),
                                  );
                                  if (checked) clearFieldError("senCategories");
                                }}
                                aria-invalid={fieldErrors.senCategories ? true : undefined}
                              />
                              <span className="font-medium">{senCategoryLabels[category]}</span>
                            </label>
                          );
                        })}
                        {fieldErrors.senCategories ? (
                          <p className="text-xs font-semibold text-destructive">
                            {fieldErrors.senCategories}
                          </p>
                        ) : null}
                      </div>
                      <Field
                        label={t("sen.experience_label")}
                        optional
                        hint={t("sen.experience_hint")}
                      >
                        <Textarea
                          rows={4}
                          maxLength={2000}
                          value={base.senExperience}
                          onChange={(event) => setBaseField("senExperience", event.target.value)}
                          placeholder={t("sen.experience_placeholder")}
                          className="w-full rounded-sm"
                        />
                      </Field>
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}

            {step === 6 ? (
              <>
                <Heading step={6} titleKey="join.form.heading_logistics" />
                {primary.curriculum === "IBDP" ? (
                  <Hint>
                    Suggested recent graduate rates: 45/45 HK$500/hr, 43-44 HK$400/hr, 40-42
                    HK$300-350/hr.
                  </Hint>
                ) : primary.curriculum === "HKDSE" ? (
                  <Hint>
                    Suggested DSE rates: high achievers HK$150-200/hr; premium HK$250-300/hr for top
                    scorers, sought-after majors, or extensive experience.
                  </Hint>
                ) : null}
                {/* Issue #319: two base rates replace the single proposed rate.
                  Whole dollars only (step=1 blocks decimals at the input);
                  which field is required follows the lesson format.
                  Issue #113: the tutor picks the currency every rate is
                  quoted in; labels + the ≈HK$ note follow it. */}
                <Field label={t("join.rates.currency_label")}>
                  <Select value={base.currency} onValueChange={(v) => setBaseField("currency", v)}>
                    <SelectTrigger aria-label={t("join.rates.currency_label")} className="max-w-48">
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
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label={t("join.rates.online", { currency: base.currency })}
                    required={base.format !== "Face to face"}
                    error={fieldErrors.onlineRate}
                    hint={onlineRateApprox ? `≈ ${onlineRateApprox} / hr` : undefined}
                  >
                    <Input
                      type="number"
                      step={1}
                      min={RATE_MIN}
                      max={RATE_MAX}
                      inputMode="numeric"
                      value={base.onlineRate}
                      onChange={(event) => setBaseField("onlineRate", event.target.value)}
                      placeholder="250"
                    />
                  </Field>
                  <Field
                    label={t("join.rates.in_person", { currency: base.currency })}
                    required={base.format !== "Online"}
                    error={fieldErrors.inpersonRate}
                    hint={inpersonRateApprox ? `≈ ${inpersonRateApprox} / hr` : undefined}
                  >
                    <Input
                      type="number"
                      step={1}
                      min={RATE_MIN}
                      max={RATE_MAX}
                      inputMode="numeric"
                      value={base.inpersonRate}
                      onChange={(event) => setBaseField("inpersonRate", event.target.value)}
                      placeholder="350"
                    />
                  </Field>
                  <Field
                    label={t("join.form.teaching_materials")}
                    required
                    error={fieldErrors.materials}
                    className="self-start"
                  >
                    <SingleChoice
                      options={MATERIALS_OPTIONS}
                      value={base.materials}
                      onChange={(materials) => setBaseField("materials", materials)}
                      invalid={Boolean(fieldErrors.materials)}
                    />
                  </Field>
                </div>

                {/* Issue #319: optional travel note, only meaningful when the
                  tutor teaches in person. */}
                {base.inpersonRate.trim() !== "" ? (
                  <Field
                    label={t("join.rates.travel_note")}
                    optional
                    error={fieldErrors.travelNote}
                    hint={t("join.rates.travel_note_hint")}
                  >
                    <Input
                      value={base.travelNote}
                      maxLength={TRAVEL_NOTE_MAX}
                      onChange={(event) => setBaseField("travelNote", event.target.value)}
                      placeholder="Kowloon and Hong Kong Island only"
                    />
                  </Field>
                ) : null}

                {/* Issue #319: one optional line about anything that changes the rate. */}
                <Field
                  label={t("join.rates.rate_note")}
                  optional
                  error={fieldErrors.rateNote}
                  hint={t("join.rates.rate_note_hint")}
                >
                  <Input
                    value={base.rateNote}
                    maxLength={RATE_NOTE_MAX}
                    onChange={(event) => setBaseField("rateNote", event.target.value)}
                    placeholder="+HK$100 for lessons over 30 minutes away"
                  />
                </Field>

                {/* Issue #319: optional extra rate rows (profile-only). A row
                  saves only when BOTH the label and the rate are filled. */}
                <div className="rounded-md border border-border p-4">
                  <p className="text-sm font-medium text-foreground">
                    {t("join.rates.rows_label")}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {t("join.rates.rows_hint", { max: MAX_RATE_ROWS })}
                  </p>
                  <div className="mt-3 grid gap-3">
                    {base.rateRows.map((row, index) => (
                      <div
                        key={index}
                        className="grid gap-2 rounded-sm border border-border/70 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
                      >
                        <div className="grid gap-1.5">
                          <Label
                            htmlFor={`rate-row-label-${index}`}
                            className="text-xs font-semibold text-foreground"
                          >
                            {t("join.rates.row_label")}
                          </Label>
                          <Input
                            id={`rate-row-label-${index}`}
                            value={row.label}
                            maxLength={RATE_ROW_LABEL_MAX}
                            onChange={(event) =>
                              updateRateRow(index, { label: event.target.value })
                            }
                            placeholder={t("join.form.small_group")}
                          />
                        </div>
                        <div className="grid gap-1.5">
                          <Label
                            htmlFor={`rate-row-rate-${index}`}
                            className="text-xs font-semibold text-foreground"
                          >
                            {t("join.rates.row_rate", { currency: base.currency })}
                          </Label>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                              {base.currency}
                            </span>
                            <Input
                              id={`rate-row-rate-${index}`}
                              type="number"
                              step={1}
                              min={RATE_MIN}
                              max={RATE_MAX}
                              inputMode="numeric"
                              value={row.rate}
                              onChange={(event) =>
                                updateRateRow(index, { rate: event.target.value })
                              }
                              placeholder="200"
                              className="pl-11"
                            />
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={t("join.form.remove_rate_row")}
                          onClick={() => removeRateRow(index)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ))}
                  </div>
                  {fieldErrors.rateRows ? (
                    <p className="mt-2 text-xs font-medium text-destructive">
                      {fieldErrors.rateRows}
                    </p>
                  ) : null}
                  {base.rateRows.length < MAX_RATE_ROWS ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 w-fit rounded-sm"
                      onClick={addRateRow}
                    >
                      <Plus /> {t("join.rates.add_row")}
                    </Button>
                  ) : (
                    <p className="mt-3 text-xs font-medium text-muted-foreground">
                      Maximum of {MAX_RATE_ROWS} rate rows reached. Remove one to add another.
                    </p>
                  )}
                </div>

                {/* Issue #191: intake asks capacity up front so admin can compare
                  supply against demand without a follow-up email. Optional. */}
                <Field
                  label={t("join.form.students_at_once")}
                  hint="Leave blank if you're not sure yet."
                >
                  <Input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    value={base.maxStudents}
                    onChange={(event) => setBaseField("maxStudents", event.target.value)}
                    placeholder="2"
                  />
                </Field>

                {/* Issue #108: per-curriculum pricing with a Standardize toggle.
                  The proposed hourly rate above stays the base/flat rate shown
                  on search cards; tiers override it per curriculum. */}
                <div className="rounded-md border border-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {t("join.form.per_curriculum_pricing")}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Charge different rates for different curriculum levels, or keep one flat
                        rate across everything you teach.
                      </p>
                    </div>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 py-1 text-sm text-foreground">
                      <Checkbox
                        checked={base.pricingStandardized}
                        onCheckedChange={(checked) =>
                          setBaseField("pricingStandardized", checked === true)
                        }
                        aria-label={t("join.form.standardize_rate")}
                      />
                      <span>{t("join.form.standardize_rate_label")}</span>
                    </label>
                  </div>
                  {!base.pricingStandardized ? (
                    <div className="mt-4 border-t border-border pt-4">
                      <p className="text-xs text-muted-foreground">
                        Enter your rate for each curriculum you completed above. Leave a level blank
                        and we&apos;ll apply your lowest entered rate to it.
                      </p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {qualifications.map((qualification, index) => (
                          <div key={`${qualification.curriculum}-${index}`} className="space-y-1.5">
                            <Label
                              htmlFor={`tier-rate-${index}`}
                              className="text-xs font-semibold text-foreground"
                            >
                              {qualification.curriculum}
                            </Label>
                            <div className="relative">
                              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                                HK$
                              </span>
                              <Input
                                id={`tier-rate-${index}`}
                                type="number"
                                min={0}
                                inputMode="numeric"
                                value={base.pricingTiers[index]?.rate ?? ""}
                                onChange={(event) => {
                                  const rate = event.target.value;
                                  setBase((previous) => {
                                    const tiers = [...previous.pricingTiers];
                                    while (tiers.length <= index)
                                      tiers.push({ curriculum: "", rate: "" });
                                    tiers[index] = {
                                      curriculum: qualification.curriculum,
                                      rate,
                                    };
                                    return { ...previous, pricingTiers: tiers };
                                  });
                                  clearFieldError("pricingTiers");
                                }}
                                placeholder={rateFloor || "450"}
                                className="pl-11 text-sm font-semibold"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                      {fieldErrors.pricingTiers ? (
                        <p className="mt-2 text-xs font-medium text-destructive">
                          {fieldErrors.pricingTiers}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}

            {step === stepTitles.length ? (
              <>
                <Heading step={stepTitles.length} titleKey="join.form.heading_acknowledgments" />
                <div className="grid gap-5">
                  <div className="grid gap-1.5">
                    <label className="flex gap-3 text-sm text-muted-foreground">
                      <Checkbox
                        checked={base.terms}
                        onCheckedChange={(checked) => setBaseField("terms", checked === true)}
                        aria-invalid={fieldErrors.terms ? true : undefined}
                        className={fieldErrors.terms ? "border-destructive" : undefined}
                      />
                      <span>
                        I agree to the MatchMax{" "}
                        <Link
                          className="font-semibold text-[color:var(--brand-link)] underline underline-offset-4"
                          to="/tos"
                          target="_blank"
                        >
                          Terms and Conditions
                        </Link>{" "}
                        and confirm the information I have provided is true and complete.
                        {fieldErrors.terms ? (
                          <span className="ml-2 align-middle text-xs font-medium text-destructive">
                            {t("join.form.required")}
                          </span>
                        ) : null}
                        {/* Issue #309: verification scope lines, part of the
                          tutor terms consent, in both locales. */}
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed">
                          {([1, 2, 3, 4] as const).map((line) => (
                            <li key={line}>{t(`join.terms_verification_${line}`)}</li>
                          ))}
                        </ul>
                        {/* Issue #508: tutor-intake row — centre spin-offs are
                          reportable; short note + fee-guide link. */}
                        <p className="mt-2 text-xs leading-relaxed">
                          {t("join.centre_spinoff_note")}{" "}
                          <Link
                            className="font-semibold text-[color:var(--brand-link)] underline underline-offset-4"
                            to="/guide/tutors"
                            target="_blank"
                          >
                            {t("join.centre_spinoff_guide_link")}
                          </Link>
                        </p>
                      </span>
                    </label>
                  </div>
                  {/* Issue #214: the terms gate, records which ToS version the
                    applicant accepted (server-side) and links the matching,
                    verification and referral sections. */}
                  <TermsGateCheckbox
                    checked={base.termsGate}
                    invalid={Boolean(fieldErrors.termsGate)}
                    onCheckedChange={(checked) => setBaseField("termsGate", checked)}
                  />
                  <div className="grid gap-1.5">
                    <label className="flex gap-3 text-sm text-muted-foreground">
                      <Checkbox
                        checked={base.privacy}
                        onCheckedChange={(checked) => setBaseField("privacy", checked === true)}
                        aria-invalid={fieldErrors.privacy ? true : undefined}
                        className={fieldErrors.privacy ? "border-destructive" : undefined}
                      />
                      <span>
                        {professional
                          ? t("join.form.privacy_ack_professional")
                          : t("join.form.privacy_ack")}
                        {fieldErrors.privacy ? (
                          <span className="ml-2 align-middle text-xs font-medium text-destructive">
                            {t("join.form.required")}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  </div>
                  <div className="grid gap-1.5">
                    <label className="flex gap-3 text-sm text-muted-foreground">
                      <Checkbox
                        checked={base.commission}
                        onCheckedChange={(checked) => setBaseField("commission", checked === true)}
                        aria-invalid={fieldErrors.commission ? true : undefined}
                        className={fieldErrors.commission ? "border-destructive" : undefined}
                      />
                      <span>
                        {t("join.form.commission_ack")}
                        {fieldErrors.commission ? (
                          <span className="ml-2 align-middle text-xs font-medium text-destructive">
                            {t("join.form.required")}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  </div>
                  <div ref={captchaRef} className="min-h-[65px]" />
                  {captchaError ? (
                    <p className="text-xs font-medium text-destructive" role="alert">
                      {captchaError}
                    </p>
                  ) : null}
                  {fieldErrors.captcha ? (
                    <p className="text-xs font-medium text-destructive" role="alert">
                      {fieldErrors.captcha}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}
          </motion.div>
        </div>

        {/* #798 AC-4: shown only when Submit was blocked by an in-app browser. */}
        {resumeLink ? (
          <div className="mt-6 rounded-sm border border-border bg-muted/40 p-4">
            <p className="text-sm font-semibold text-[color:var(--ink)]">
              {t("join.form.resume_title")}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{t("join.form.resume_body")}</p>
            <p className="mt-2 break-all rounded-sm border border-border bg-[color:var(--surface)] px-2 py-1.5 text-xs text-muted-foreground">
              {resumeLink}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(resumeLink)
                    .then(() => toast.success(t("join.form.resume_copied")))
                    .catch(() => toast.error(t("join.form.resume_save_failed")));
                }}
              >
                {t("join.form.resume_copy")}
              </Button>
              <span className="text-xs text-muted-foreground">{t("join.form.resume_hint")}</span>
            </div>
          </div>
        ) : null}

        {/* Footer */}
        <div className="mt-6 flex flex-col gap-3 border-t border-border pt-6">
          {/* #759 Part 1: guests sign in with Google at the moment of submit. */}
          {!user && step === stepTitles.length ? (
            <p className="text-center text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {t("pending_submit.helper_notice")}
            </p>
          ) : null}
          {pendingNotice === "cancelled" ? (
            <p className="rounded-sm border border-border bg-muted/40 p-3 text-center text-sm text-muted-foreground">
              {t("pending_submit.cancelled_banner")}
            </p>
          ) : null}
          {autoSubmitStage === "fire" ? (
            <p className="rounded-sm border border-border bg-muted/40 p-3 text-center text-sm text-muted-foreground">
              {t("pending_submit.hydrating")}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="outline"
              className="h-12 rounded-sm px-6 font-bold"
              disabled={step === 1 || submitting}
              onClick={() => changeStep(step - 1)}
            >
              <ArrowLeft className="mr-2 h-5 w-5" /> Back
            </Button>
            <Button
              type="submit"
              disabled={submitting || autoSubmitStage === "fire"}
              variant="solid"
              color="blue"
              className="h-12 w-full rounded-sm px-8 font-bold sm:w-auto"
            >
              {autoSubmitStage === "fire" ? (
                t("pending_submit.hydrating")
              ) : submitting ? (
                "Submitting…"
              ) : step < stepTitles.length ? (
                <>
                  {t("join.form.next")} <ArrowRight className="ml-2 h-5 w-5" />
                </>
              ) : user ? (
                <>
                  <Send className="mr-2 h-5 w-5" /> {t("join.form.submit_application")}
                </>
              ) : (
                <>
                  <GoogleGIcon className="mr-2 h-4 w-4" />
                  {t("pending_submit.guest_cta_tutor")}
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

function Heading({ step, titleKey }: { step: number; titleKey: string }) {
  const { t } = useTranslation();
  return (
    <div className="mb-6">
      <p className="text-xs font-medium text-[color:var(--muted-foreground)]">
        {t("join.form.step_label", { step })}
      </p>
      <h2 className="mt-2 text-2xl font-bold text-[color:var(--ink)] sm:text-3xl">{t(titleKey)}</h2>
    </div>
  );
}
