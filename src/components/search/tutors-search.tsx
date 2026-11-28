import {
  BadgeCheck,
  BookOpen,
  Briefcase,
  FileText,
  ClipboardList,
  Clock,
  Coins,
  GraduationCap,
  HeartHandshake,
  MapPin,
  Mars,
  Monitor,
  Venus,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { WhatsAppIcon } from "@/components/layout/WhatsAppFloatButton";
import { OptionRowsList, PanelLabel, Segmented, type OptionRow } from "./search-controls";
import { TutorStatusFilterChips } from "./tutor-status-chips";
import {
  CurriculumGradeContent,
  ExperienceFilter,
  LadderBox,
  PriceBoxContent,
  TeachingLanguageFilter,
  priceSummary,
} from "./explore-boxes";
import { parseLanguagesParam, parseTutorCodeQuery } from "@/features/tutors/explore-filters";
import {
  AvailabilityFilterContent,
  SubjectMatchToggle,
  availabilityFilterCount,
} from "./tutor-availability-filter";
import {
  FilterQuickPicks,
  FiltersDialog,
  FiltersPillButton,
  FiltersSection,
} from "./filters-dialog";
import { SearchPillBar, type PillSegment } from "./search-pill-bar";
import { SubjectMultiSelect } from "./subject-multi-select";
import { MobileSearchOverlay, type MobileSearchTab } from "./mobile-search-overlay";
import { setSearchSlideDirection } from "./slide-direction";
import { MobileSearchTrigger } from "./mobile-search-trigger";
import type { CompactSegment } from "./sticky-search-group";
import { MtrStationPickerContent } from "@/components/ui/mtr-station-select";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { CENTRE_MARKET_ENABLED } from "@/lib/feature-flags";
import {
  ADMISSIONS_APPLICATION_SUPPORT_CATEGORY,
  ADMISSIONS_STANDARDIZED_TEST_CATEGORY,
  getSubjectOptionsForCategory,
} from "@/features/tutors/subjects";
import type { EducationValueSets } from "@/features/tutors/education-filters";
import { SEN_CATEGORY_OPTIONS, type SenCategory } from "@/features/tutors/sen";
import { useSenCategoryLabels } from "@/features/tutors/sen-labels";
import { kindergartenActiveToggles, kindergartenParamPatch } from "@/features/tutors/search-tiers";
import {
  buildStatusParamPatch,
  parseSelectedStatuses,
  type TutorStatusCode,
} from "@/features/tutors/status-taxonomy";
import {
  FIELDS_OF_STUDY,
  type AcademicTier,
  type KindergartenFilterKey,
} from "@/features/tutors/verticals";
import { cn } from "@/lib/utils";
import { WhoPicker } from "./who-picker";
import { useOpenSearchEvent } from "./open-search-event";
import { SavedSearchStrip } from "./saved-search-ui";

export type TutorsSearchState = {
  /** Issue #190: academic-tier tab; default primary_secondary at the route. */
  tier?: AcademicTier;
  category?: string;
  subject?: string;
  /** Issue #187: extra subjects (comma-free, plain values), AND-ed with `subject`. */
  subjects_extra?: string;
  station?: string;
  mode?: string;
  gender?: string;
  /**
   * Issue #658: multi-select tutor-status pick, OR semantics. First pick
   * leads in `status` (legacy single-pick links keep working); the rest ride
   * in `statuses_extra` "||"-joined (same pattern as subject/subjects_extra).
   */
  status?: string;
  statuses_extra?: string;
  verified?: boolean;
  university?: string;
  high_school?: string;
  major?: string;
  /** Issue #190: university-tab field of study (FIELDS_OF_STUDY value). */
  field?: string;
  /** Issue #190: kindergarten-tab topic toggles (URL "true" strings / booleans). */
  k_phonics?: boolean;
  k_mandarin?: boolean;
  k_interview?: boolean;
  /** Issue #199: SEN-experienced tutors only (sen_enabled = true). */
  sen?: boolean;
  /** Issue #199: required SEN categories ("||"-joined); ALL must match. */
  sen_categories?: string;
  min_price?: number;
  max_price?: number;
  sort?: string;
  q?: string;
  /** #605: multi-subject OR by default; "and" = must teach all picks. */
  subject_match?: "and" | "or";
  /** #605 §3.11: soft availability picks, comma-joined. */
  avail_days?: string;
  avail_bands?: string;
  /** #771 §2.2: parent schedule mode + optional HKT date range (More Filters). */
  avail_mode?: "specific" | "flexible";
  avail_date_from?: string;
  avail_date_to?: string;
  /** Issue #217 / #771 §2.3: profile tag (legacy ?tag= back-compat). */
  tag?: string;
  /** #894: Box 1 year/grade pick (matched to the target_students band). */
  grade?: string;
  /** #894: teaching languages, "||"-joined, OR. */
  languages?: string;
  /** #894: tutoring-experience band (1 | 3 | 5). */
  exp_min?: number;
};

const PRICE_MIN = 100;
const PRICE_MAX = 1200;
const PRICE_STEP = 10;
const HISTOGRAM_BUCKETS = 28;

const CATEGORY_VALUES = ["IB", "DSE", "IGCSE", "AP", "A-Level"];

/** Issue #187: the draft's full multi-subject pick, primary + extras. */
export function getSelectedSubjects(draft: TutorsSearchState): string[] {
  const primary = draft.subject?.trim() ? [draft.subject.trim()] : [];
  const extras = (draft.subjects_extra ?? "")
    .split("||")
    .map((value) => value.trim())
    .filter(Boolean);
  return [...new Set([...primary, ...extras])];
}

const setSelectedSubjects = (
  draft: TutorsSearchState,
  subjects: string[],
): Partial<TutorsSearchState> => {
  // Keep the primary subject param in sync with the first pick so legacy
  // ?subject= links and the compact pill keep working; extras carry the rest.
  const [first, ...rest] = subjects;
  return {
    subject: first,
    subjects_extra: rest.length > 0 ? rest.join("||") : undefined,
  };
};

/** Issue #199: the draft's full SEN category pick ("||"-joined in the URL). */
export function getSelectedSenCategories(draft: TutorsSearchState): string[] {
  return (draft.sen_categories ?? "")
    .split("||")
    .map((value) => value.trim())
    .filter(Boolean);
}

/**
 * Issue #658: the draft's full multi-select tutor-status pick (OR). Unknown
 * values (old links, hand-typed URLs) drop instead of dead-ending the filter.
 */
export function getSelectedTutorStatuses(draft: TutorsSearchState): string[] {
  return parseSelectedStatuses(draft.status, draft.statuses_extra);
}

/** Toggle one status code in the draft's multi-select pick. */
const toggleTutorStatusPick = (
  draft: TutorsSearchState,
  code: TutorStatusCode,
): Partial<TutorsSearchState> => {
  const selected = getSelectedTutorStatuses(draft);
  const next = selected.includes(code)
    ? selected.filter((value) => value !== code)
    : [...selected, code];
  return buildStatusParamPatch(next);
};

const formatPrice = (price: number) =>
  price === PRICE_MAX ? `HK$${price.toLocaleString()}+` : `HK$${price.toLocaleString()}`;

const tutorsCategoryLabel = (value: string, t: (key: string) => string) => {
  if (value === "Primary") return t("search_panel.category_primary_school");
  if (value === "Junior Secondary") return t("search_panel.category_junior_secondary");
  if (value === "Admissions") return t("search_panel.category_admissions");
  if (value === ADMISSIONS_STANDARDIZED_TEST_CATEGORY)
    return t("search_panel.category_admissions_tests");
  if (value === ADMISSIONS_APPLICATION_SUPPORT_CATEGORY)
    return t("search_panel.category_admissions_support");
  return value;
};

/** Curriculum picker rows: exam systems, school stages, then the University
 * Admissions & Test Prep umbrella with its two indented sub-categories. */
const tutorsCategoryOptions = (t: (key: string) => string): OptionRow[] => [
  ...CATEGORY_VALUES.map((value) => ({ value, label: value })),
  { value: "Primary", label: t("search_panel.category_primary_school") },
  { value: "Junior Secondary", label: t("search_panel.category_junior_secondary") },
  { value: "Admissions", label: t("search_panel.category_admissions") },
  {
    value: ADMISSIONS_STANDARDIZED_TEST_CATEGORY,
    label: t("search_panel.category_admissions_tests"),
    description: t("search_panel.category_admissions_tests_desc"),
    indent: true,
  },
  {
    value: ADMISSIONS_APPLICATION_SUPPORT_CATEGORY,
    label: t("search_panel.category_admissions_support"),
    description: t("search_panel.category_admissions_support_desc"),
    indent: true,
  },
];

// --- Issue #190: academic-tier toggle (Kindergarten | Primary & Secondary | University) ---

const TIER_OPTIONS: AcademicTier[] = ["kindergarten", "primary_secondary", "university"];

const tierLabel = (tier: AcademicTier, t: (key: string) => string) => {
  if (tier === "kindergarten") return t("tutors.tier_kindergarten");
  if (tier === "university") return t("tutors.tier_university");
  return t("tutors.tier_primary_secondary");
};

/** Pill-toggle/tab row rendered above the search bar (mobile + desktop). */
export function TierToggleRow({
  tier,
  onChange,
  className,
}: {
  tier: AcademicTier;
  onChange: (next: AcademicTier) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="tablist"
      aria-label={t("tutors.tier_aria")}
      className={cn(
        "inline-flex max-w-full rounded-full border border-border bg-card p-1",
        className,
      )}
    >
      {TIER_OPTIONS.map((option) => {
        const isActive = option === tier;
        return (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(option)}
            className={cn(
              "min-w-0 truncate rounded-full px-2.5 py-2 text-[13px] font-bold sm:px-4 sm:text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ring)]",
              isActive
                ? "bg-[color:var(--ink)] text-[color:var(--surface-invert-fg)]"
                : "text-[color:var(--ink)]/70 hover:text-[color:var(--ink)]",
            )}
          >
            {tierLabel(option, t)}
          </button>
        );
      })}
    </div>
  );
}

// --- Issue #190: kindergarten tab, the three topic toggles ---

const KINDERGARTEN_TOGGLE_KEYS: KindergartenFilterKey[] = ["phonics", "mandarin", "interviewPrep"];

const kindergartenToggleLabel = (key: KindergartenFilterKey, t: (key: string) => string) => {
  if (key === "phonics") return t("tutors.k_filter_phonics");
  if (key === "mandarin") return t("tutors.k_filter_mandarin");
  return t("tutors.k_filter_interview");
};

const getSelectedKindergartenToggles = (draft: TutorsSearchState): KindergartenFilterKey[] => {
  const toggles = kindergartenActiveToggles(draft);
  return KINDERGARTEN_TOGGLE_KEYS.filter((key) => toggles[key] === true);
};

/** Quick-pick chips shared by the desktop filters dialog and the mobile overlay. */
const tutorsQuickPicks = (
  draft: TutorsSearchState,
  onDraftChange: (patch: Partial<TutorsSearchState>) => void,
  t: (key: string) => string,
) => {
  // Issue #658: the status picks ride the multi-select vocabulary, so any
  // combination of these chips ORs together (legacy single-value toggles
  // would silently overwrite each other).
  const statusPick = (code: TutorStatusCode, label: string, icon: LucideIcon) => ({
    id: code,
    label,
    icon,
    active: getSelectedTutorStatuses(draft).includes(code),
    onToggle: () => onDraftChange(toggleTutorStatusPick(draft, code)),
  });
  return [
    statusPick("uni_undergrad", t("tutor_status.uni_undergrad"), GraduationCap),
    statusPick("examiner", t("search_ui.pick_examiner"), BadgeCheck),
    statusPick("full_time", t("tutor_status.full_time"), Briefcase),
    statusPick("part_time", t("tutor_status.part_time"), Clock),
    {
      id: "female",
      label: t("search_ui.pick_female"),
      icon: Venus,
      active: draft.gender === "female",
      onToggle: () => onDraftChange({ gender: draft.gender === "female" ? undefined : "female" }),
    },
    {
      id: "male",
      label: t("search_ui.pick_male"),
      icon: Mars,
      active: draft.gender === "male",
      onToggle: () => onDraftChange({ gender: draft.gender === "male" ? undefined : "male" }),
    },
    {
      id: "budget",
      label: t("search_ui.pick_budget"),
      icon: Coins,
      active: draft.max_price === 300,
      onToggle: () => onDraftChange({ max_price: draft.max_price === 300 ? undefined : 300 }),
    },
    {
      id: "online",
      label: t("search_ui.pick_online"),
      icon: Monitor,
      active: draft.mode === "online",
      onToggle: () => onDraftChange({ mode: draft.mode === "online" ? undefined : "online" }),
    },
    {
      id: "inperson",
      label: t("search_ui.pick_in_person"),
      icon: MapPin,
      active: draft.mode === "in_person",
      onToggle: () => onDraftChange({ mode: draft.mode === "in_person" ? undefined : "in_person" }),
    },
    {
      id: "sen",
      label: "SEN",
      icon: HeartHandshake,
      active: draft.sen === true,
      onToggle: () =>
        onDraftChange(
          draft.sen === true ? { sen: undefined, sen_categories: undefined } : { sen: true },
        ),
    },
  ];
};

/** Bucketed rate distribution for the price slider, tinted by the active range. */
const buildPriceHistogram = (
  allPrices: number[] | undefined,
  priceValue: [number, number],
): Array<{ level: number; inRange: boolean }> | null => {
  if (!allPrices || allPrices.length === 0) return null;
  const span = PRICE_MAX - PRICE_MIN;
  const buckets = new Array<number>(HISTOGRAM_BUCKETS).fill(0);
  for (const price of allPrices) {
    const clamped = Math.min(Math.max(price, PRICE_MIN), PRICE_MAX);
    const index = Math.min(
      HISTOGRAM_BUCKETS - 1,
      Math.floor(((clamped - PRICE_MIN) / span) * HISTOGRAM_BUCKETS),
    );
    buckets[index] += 1;
  }
  const peak = Math.max(...buckets, 1);
  return buckets.map((count, index) => ({
    level: count / peak,
    inRange:
      (index + 0.5) / HISTOGRAM_BUCKETS >= (priceValue[0] - PRICE_MIN) / span &&
      (index + 0.5) / HISTOGRAM_BUCKETS <= (priceValue[1] - PRICE_MIN) / span,
  }));
};

export type TutorsSearchProps = {
  draft: TutorsSearchState;
  onDraftChange: (patch: Partial<TutorsSearchState>) => void;
  /** Apply the current draft (navigate). `override` merges values set in the same event. */
  onApply: (override?: Partial<TutorsSearchState>) => void;
  onClear: () => void;
  /** Issue #190: active academic-tier tab (default primary_secondary). */
  tier?: AcademicTier;
  /** Issue #190: tier switch handler; when omitted the toggle row is hidden (homepage). */
  onTierChange?: (next: AcademicTier) => void;
  /** Live count for the "Show N tutors" button; omit for a plain "Search tutors" label. */
  resultCount?: number;
  /** All published tutors' hourly rates, powers the price histogram. */
  allPrices?: number[];
  /** Distinct education values actually on tutor profiles, powers the university/school/major dropdowns. */
  educationValues?: EducationValueSets;
  /** Open the mobile overlay on mount (used when hopping between search tabs). */
  defaultOverlayOpen?: boolean;
  whatsappUrl?: string;
  className?: string;
};

/** Issue #894: one Explore box (desktop popover / phone ladder row). */
type ExploreBox = {
  id: string;
  label: string;
  summary: string;
  filled: boolean;
  grow?: string;
  content: ReactNode;
};

/** Format a typed tutor code the way codes are stored (MM-T137). */
const formatTutorCode = (digits: string) => `MM-T${digits.padStart(3, "0")}`;

/** #894 Box 1 summary: "IB · DP 1" / "Any curriculum". */
const curriculumGradeSummary = (draft: TutorsSearchState, t: (key: string) => string) => {
  const parts = [draft.category ? tutorsCategoryLabel(draft.category, t) : "", draft.grade ?? ""];
  const filled = parts.filter(Boolean);
  return filled.length > 0 ? filled.join(" · ") : t("explore_search.any_curriculum");
};

const subjectSummary = (draft: TutorsSearchState, t: (key: string) => string) => {
  const selected = getSelectedSubjects(draft);
  const code = draft.q?.trim();
  const parts = [...(code ? [code] : []), ...selected];
  return parts.length > 0 ? parts.join(" + ") : t("explore_search.any_subject");
};

const modeSummary = (draft: TutorsSearchState, t: (key: string) => string) => {
  if (draft.mode === "in_person") {
    return draft.station
      ? `${t("search_ui.mode_in_person")} (${draft.station})`
      : t("search_ui.mode_in_person");
  }
  if (draft.mode === "online") return t("search_ui.mode_online");
  return t("explore_search.any_mode");
};

const budgetSummary = (draft: TutorsSearchState, t: (key: string) => string) =>
  draft.min_price === undefined && draft.max_price === undefined
    ? t("explore_search.price_any")
    : priceSummary(draft.min_price, draft.max_price, t);

/**
 * Issue #894: the four major boxes (Curriculum & Grade · Subject · Lesson
 * mode · Price). The kindergarten / university tabs keep their own first
 * box in place of Curriculum & Grade + Subject (#190). Never Keyword,
 * Status, Experience or When.
 */
function useExploreBoxes({
  draft,
  onDraftChange,
  onApply,
  tier,
  allPrices,
  onDone,
}: {
  draft: TutorsSearchState;
  onDraftChange: (patch: Partial<TutorsSearchState>) => void;
  onApply: (override?: Partial<TutorsSearchState>) => void;
  tier: AcademicTier;
  allPrices?: number[];
  onDone: () => void;
}): ExploreBox[] {
  const { t } = useTranslation();
  const selectedSubjects = getSelectedSubjects(draft);
  const subjectOptions = getSubjectOptionsForCategory(draft.category);
  const selectedKToggles = getSelectedKindergartenToggles(draft);

  const priceValue = useMemo(
    () => [draft.min_price ?? PRICE_MIN, draft.max_price ?? PRICE_MAX] as [number, number],
    [draft.min_price, draft.max_price],
  );
  const priceHistogram = useMemo(
    () => buildPriceHistogram(allPrices, priceValue),
    [allPrices, priceValue],
  );

  const handleCategorySelect = (category: string) => {
    const nextSubjects = getSubjectOptionsForCategory(category);
    const nextSelected = selectedSubjects.filter((subject) => nextSubjects.includes(subject));
    onDraftChange({
      category: category || undefined,
      ...(selectedSubjects.length > 0 ? setSelectedSubjects(draft, nextSelected) : {}),
    });
  };

  const toggleSubject = (subject: string) => {
    const next = selectedSubjects.includes(subject)
      ? selectedSubjects.filter((value) => value !== subject)
      : [...selectedSubjects, subject];
    onDraftChange(setSelectedSubjects(draft, next));
  };

  const toggleKindergartenToggle = (key: KindergartenFilterKey) => {
    const next = selectedKToggles.includes(key)
      ? selectedKToggles.filter((value) => value !== key)
      : [...selectedKToggles, key];
    onDraftChange(kindergartenParamPatch(next));
  };

  // #894 AC3: a typed tutor code filters /tutors to that tutor (stays in
  // Explore, never opens the profile). Never a #tag or school suggestion.
  const tutorCodeAction = (query: string) => {
    const digits = parseTutorCodeQuery(query);
    if (digits === null) return null;
    const code = formatTutorCode(digits);
    return (
      <button
        type="button"
        onClick={() => {
          onDraftChange({ q: code });
          onApply({ q: code });
          onDone();
        }}
        className="mb-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] font-semibold text-[color:var(--ink)] hover:bg-[color:var(--foreground)]/[0.05]"
      >
        <GraduationCap className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t("explore_search.tutor_code_show", { code })}
      </button>
    );
  };

  const modeBox: ExploreBox = {
    id: "mode",
    label: t("search_ui.segment_mode"),
    summary: modeSummary(draft, t),
    filled: Boolean(draft.mode),
    content: (
      <ModePanelContent
        mode={draft.mode ?? ""}
        station={draft.station}
        onChange={(next) =>
          onDraftChange({
            mode: next.mode || undefined,
            station: next.mode === "in_person" ? next.station : undefined,
          })
        }
      />
    ),
  };

  const priceBox: ExploreBox = {
    id: "price",
    label: t("explore_search.box_price"),
    summary: budgetSummary(draft, t),
    filled: draft.min_price !== undefined || draft.max_price !== undefined,
    content: (
      <PriceBoxContent
        minPrice={draft.min_price}
        maxPrice={draft.max_price}
        onChange={(patch) => onDraftChange(patch)}
      >
        <PriceFields
          priceValue={priceValue}
          histogram={priceHistogram}
          onDraftChange={onDraftChange}
        />
      </PriceBoxContent>
    ),
  };

  if (tier === "kindergarten") {
    return [
      {
        id: "k_toggle",
        label: t("tutors.k_filter_title"),
        summary:
          selectedKToggles.length > 0
            ? selectedKToggles.map((key) => kindergartenToggleLabel(key, t)).join(" + ")
            : t("search_ui.any_value"),
        filled: selectedKToggles.length > 0,
        content: (
          <SubjectMultiSelect
            options={KINDERGARTEN_TOGGLE_KEYS}
            labelFor={(key: string) => kindergartenToggleLabel(key as KindergartenFilterKey, t)}
            selected={selectedKToggles}
            onToggle={(key) => toggleKindergartenToggle(key as KindergartenFilterKey)}
            onClear={() => onDraftChange(kindergartenParamPatch([]))}
            clearLabel={t("tutors.k_filter_clear")}
            searchPlaceholder={t("tutors.k_filter_search")}
            emptyText={t("search_panel.no_matches")}
          />
        ),
      },
      modeBox,
      priceBox,
    ];
  }

  if (tier === "university") {
    return [
      {
        id: "field",
        label: t("tutors.field_of_study"),
        summary: draft.field ? draft.field : t("search_ui.any_value"),
        filled: Boolean(draft.field),
        content: (
          <OptionRowsList
            options={[
              { value: "", label: t("search_ui.field_any") },
              ...FIELDS_OF_STUDY.map((field) => ({ value: field, label: field })),
            ]}
            value={draft.field ?? ""}
            onSelect={(value) => onDraftChange({ field: value || undefined })}
            className="max-h-72 overflow-y-auto"
          />
        ),
      },
      modeBox,
      priceBox,
    ];
  }

  return [
    {
      id: "curriculum",
      label: t("explore_search.box_curriculum_grade"),
      summary: curriculumGradeSummary(draft, t),
      filled: Boolean(draft.category || draft.grade),
      grow: "flex-[1.2]",
      content: (
        <CurriculumGradeContent
          category={draft.category}
          grade={draft.grade}
          categoryOptions={tutorsCategoryOptions(t)}
          onCategorySelect={handleCategorySelect}
          onGradeChange={(grade) => onDraftChange({ grade })}
        />
      ),
    },
    {
      id: "subject",
      label: t("search_ui.segment_subject"),
      summary: subjectSummary(draft, t),
      filled: selectedSubjects.length > 0 || Boolean(draft.q?.trim()),
      content: (
        <SubjectMultiSelect
          options={subjectOptions}
          selected={selectedSubjects}
          onToggle={toggleSubject}
          onClear={() =>
            onDraftChange({ subject: undefined, subjects_extra: undefined, q: undefined })
          }
          clearLabel={t("search_ui.clear_subjects")}
          searchPlaceholder={t("explore_search.subject_search_placeholder")}
          emptyText={t("search_panel.no_matches")}
          renderQueryAction={tutorCodeAction}
        />
      ),
    },
    modeBox,
    priceBox,
  ];
}

/** Segments for the compact nav pill: the four box summaries only (#894). */
export function useTutorsCompactSegments(draft: TutorsSearchState): CompactSegment[] {
  const { t } = useTranslation();
  const tier: AcademicTier = draft.tier ?? "primary_secondary";
  const tierSegment: CompactSegment[] =
    tier !== "primary_secondary" ? [{ id: "tier", text: tierLabel(tier, t) }] : [];
  const firstBoxes: CompactSegment[] =
    tier === "kindergarten"
      ? []
      : tier === "university"
        ? [{ id: "field", text: draft.field || t("search_ui.any_value") }]
        : [
            { id: "category", text: curriculumGradeSummary(draft, t) },
            { id: "subject", text: subjectSummary(draft, t) },
          ];
  return [
    ...tierSegment,
    ...firstBoxes,
    { id: "mode", text: modeSummary(draft, t) },
    { id: "price", text: budgetSummary(draft, t) },
  ];
}

/** #894 Filters (n): secondary filters only; the 4 bar boxes never count. */
function secondaryFilterCount(draft: TutorsSearchState): number {
  return [
    getSelectedTutorStatuses(draft).length > 0 ? "status" : "",
    draft.exp_min !== undefined ? "exp" : "",
    ...parseLanguagesParam(draft.languages),
    draft.gender,
    draft.verified === true ? "verified" : "",
    draft.sen === true ? "sen" : "",
    draft.university,
    draft.high_school,
    draft.major,
    draft.sort,
    availabilityFilterCount(draft) > 0 ? "availability" : "",
    draft.subject_match === "and" ? "subject_match" : "",
  ].filter(Boolean).length;
}

type SectionComponent = (props: {
  id: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) => ReactNode;

/** Phone Filters sheet section (desktop uses FiltersSection). */
function SheetSection({
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <PanelLabel>{title}</PanelLabel>
      {hint ? <p className="-mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      {children}
    </div>
  );
}

/**
 * Issue #894 secondary Filters, shared by the desktop modal and the phone
 * Filters sheet, in the ticket's order: Quick filters, Tutor status,
 * Tutoring experience, Teaching language, Gender, Price, Availability,
 * Verification & SEN, Subject AND, Education, Who is learning?, Sort.
 */
function TutorsSecondaryFilters({
  draft,
  onDraftChange,
  tier,
  educationValues,
  allPrices,
  Section,
}: {
  draft: TutorsSearchState;
  onDraftChange: (patch: Partial<TutorsSearchState>) => void;
  tier: AcademicTier;
  educationValues?: EducationValueSets;
  allPrices?: number[];
  Section: SectionComponent;
}) {
  const { t } = useTranslation();
  const isKindergartenTier = tier === "kindergarten";
  const isUniversityTier = tier === "university";
  const selectedStatuses = getSelectedTutorStatuses(draft);
  const toggleStatus = (code: TutorStatusCode) => onDraftChange(toggleTutorStatusPick(draft, code));
  const priceValue = useMemo(
    () => [draft.min_price ?? PRICE_MIN, draft.max_price ?? PRICE_MAX] as [number, number],
    [draft.min_price, draft.max_price],
  );
  const priceHistogram = useMemo(
    () => buildPriceHistogram(allPrices, priceValue),
    [allPrices, priceValue],
  );
  const sortOptions = [
    { value: "", label: t("search_panel.sort_recommended") },
    { value: "price_asc", label: t("search_panel.sort_price_asc") },
    { value: "price_desc", label: t("search_panel.sort_price_desc") },
  ];
  const genderOptions = [
    { value: "", label: t("search_ui.gender_any") },
    { value: "female", label: t("search_panel.gender_female") },
    { value: "male", label: t("search_panel.gender_male") },
  ];
  const universityOptions = [
    { value: "", label: t("search_ui.university_any") },
    ...(educationValues?.universities ?? []).map((value) => ({ value, label: value })),
  ];
  const highSchoolOptions = [
    { value: "", label: t("search_ui.high_school_any") },
    ...(educationValues?.highSchools ?? []).map((value) => ({ value, label: value })),
  ];

  return (
    <>
      <Section id="recommended" title={t("search_ui.quick_title")}>
        <FilterQuickPicks options={tutorsQuickPicks(draft, onDraftChange, t)} />
      </Section>
      <Section id="status" title={t("search_ui.status_title")}>
        <TutorStatusFilterChips
          selected={selectedStatuses}
          onToggle={toggleStatus}
          onClear={() => onDraftChange({ status: undefined, statuses_extra: undefined })}
        />
      </Section>
      <Section id="experience" title={t("explore_search.exp_title")}>
        <ExperienceFilter value={draft.exp_min} onChange={(patch) => onDraftChange(patch)} />
      </Section>
      <Section id="language" title={t("explore_search.lang_title")}>
        <TeachingLanguageFilter
          value={draft.languages}
          onChange={(patch) => onDraftChange(patch)}
        />
      </Section>
      <Section id="gender" title={t("search_ui.gender_title")}>
        <Segmented
          ariaLabel={t("search_panel.any_gender")}
          value={draft.gender ?? ""}
          onChange={(gender) => onDraftChange({ gender: gender || undefined })}
          options={genderOptions}
          className="max-w-xs"
        />
      </Section>
      <Section id="price" title={t("search_panel.price_range")} hint={t("search_ui.price_hint")}>
        <PriceBoxContent
          minPrice={draft.min_price}
          maxPrice={draft.max_price}
          onChange={(patch) => onDraftChange(patch)}
        >
          <PriceFields
            priceValue={priceValue}
            histogram={priceHistogram}
            onDraftChange={onDraftChange}
          />
        </PriceBoxContent>
      </Section>
      <Section id="availability" title={t("explore_search.avail_title")}>
        <AvailabilityFilterContent draft={draft} onDraftChange={onDraftChange} />
      </Section>
      <Section id="verified" title={t("search_ui.verified_title")}>
        <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium text-[color:var(--ink)]">
          <Checkbox
            checked={draft.verified === true}
            onCheckedChange={(checked) =>
              onDraftChange({ verified: checked === true ? true : undefined })
            }
          />
          {t("search_ui.verified_only")}
        </label>
      </Section>
      {/* Issue #199: SEN support, toggle plus match-all categories. */}
      <Section id="sen" title={t("sen.filter_title")}>
        <SenFilterContent draft={draft} onDraftChange={onDraftChange} />
      </Section>
      {!isKindergartenTier && !isUniversityTier ? (
        <Section id="subject_match" title={t("explore_search.subject_match_title")}>
          <SubjectMatchToggle
            value={draft.subject_match}
            onChange={(subject_match) => onDraftChange({ subject_match })}
          />
        </Section>
      ) : null}
      {/* Issue #190: education pedigree doesn't apply on the kindergarten tab. */}
      {!isKindergartenTier ? (
        <>
          <Section id="university" title={t("search_ui.university_title")}>
            <SearchableSelect
              value={draft.university ?? ""}
              onChange={(value) => onDraftChange({ university: value || undefined })}
              options={universityOptions}
              placeholder={t("search_ui.university_any")}
              className="h-11 rounded-xl"
            />
          </Section>
          <Section id="high_school" title={t("search_ui.high_school_title")}>
            <SearchableSelect
              value={draft.high_school ?? ""}
              onChange={(value) => onDraftChange({ high_school: value || undefined })}
              options={highSchoolOptions}
              placeholder={t("search_ui.high_school_any")}
              className="h-11 rounded-xl"
            />
          </Section>
          <Section id="major" title={t("search_ui.major_title")}>
            {/* Issue #23: open list, search or add any major (exact match). */}
            <SearchableSelect
              value={draft.major ?? ""}
              onChange={(value) => onDraftChange({ major: value || undefined })}
              options={[
                { value: "", label: t("search_ui.major_any") },
                ...(educationValues?.majors ?? []).map((major) => ({
                  value: major,
                  label: major,
                })),
              ]}
              placeholder={t("search_ui.major_any")}
              searchPlaceholder={t("search_ui.major_search_placeholder")}
              emptyText={t("search_ui.major_empty")}
              allowCustom
              className="h-11 rounded-xl"
            />
          </Section>
        </>
      ) : null}
      {/* #698: who the search is for (soft re-rank, never a URL filter). */}
      <Section id="who" title={t("learner.who_title")}>
        <WhoPicker />
      </Section>
      <Section id="sort" title={t("search_ui.sort_title")}>
        <SearchableSelect
          value={draft.sort ?? ""}
          onChange={(value) => onDraftChange({ sort: value || undefined })}
          options={sortOptions}
          placeholder={t("search_panel.sort_recommended")}
          searchPlaceholder={t("search_panel.search_sorting")}
          className="h-11 rounded-xl"
        />
      </Section>
    </>
  );
}

/**
 * Desktop Airbnb-style pill row: the 4 boxes + submit, and a separate
 * Filters button for the secondary filters (#894). On directory pages this
 * is hosted by StickySearchBar so it pins under the nav and retracts on
 * scroll; on the homepage it renders in the hero.
 */
export function TutorsSearchBar({
  draft,
  onDraftChange,
  onApply,
  onClear,
  tier: tierProp,
  onTierChange,
  resultCount,
  allPrices,
  educationValues,
  whatsappUrl,
  className,
}: TutorsSearchProps) {
  const { t } = useTranslation();
  const [filtersOpen, setFiltersOpen] = useState(false);
  // #698: the results banner's "Switch student" opens the Filters dialog.
  useOpenSearchEvent(true, () => setFiltersOpen(true));
  const [pillOpenId, setPillOpenId] = useState<string | null>(null);

  // Issue #190: effective tier; homepage callers stay on the default tab.
  const tier: AcademicTier = tierProp ?? draft.tier ?? "primary_secondary";

  const boxes = useExploreBoxes({
    draft,
    onDraftChange,
    onApply,
    tier,
    allPrices,
    onDone: () => setPillOpenId(null),
  });

  const segments: PillSegment[] = boxes.map((box) => ({
    id: box.id,
    label: box.label,
    display: box.summary,
    filled: box.filled,
    grow: box.grow,
    content: box.content,
  }));

  const filterCount = secondaryFilterCount(draft);

  const applyLabel =
    resultCount === undefined
      ? t("search_ui.search_tutors")
      : t("search_ui.show_tutors", { count: resultCount });

  return (
    <div className={className}>
      {onTierChange ? (
        <div className="mb-3 hidden lg:flex">
          <TierToggleRow tier={tier} onChange={onTierChange} />
        </div>
      ) : null}
      {/* Owner (2026-11-03): the search pill itself is page-centred, in line
          with the header tabs above; from xl the Filters button hangs to
          its right instead of pushing the pill left. */}
      <div className="relative hidden items-stretch gap-2 lg:flex">
        <SearchPillBar
          segments={segments}
          submitLabel={t("search_panel.search")}
          submitColor="blue"
          onSubmit={() => onApply()}
          className="min-w-0 flex-1"
          openSegmentId={pillOpenId}
          onOpenSegmentIdChange={setPillOpenId}
        />
        <div className="flex shrink-0 xl:absolute xl:inset-y-0 xl:left-full xl:ml-2">
          <FiltersPillButton
            label={t("search_ui.filters")}
            count={filterCount || undefined}
            onClick={() => {
              setPillOpenId(null);
              setFiltersOpen(true);
            }}
          />
        </div>
      </div>

      <FiltersDialog
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        clearLabel={t("search_ui.clear_all")}
        applyLabel={applyLabel}
        onClear={onClear}
        onApply={() => onApply()}
        footerExtra={
          whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[color:var(--brand-whatsapp)] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[color:var(--brand-whatsapp-hover)]"
            >
              <WhatsAppIcon className="h-4 w-4" aria-hidden="true" />
              {t("directory.empty_whatsapp")}
            </a>
          ) : undefined
        }
      >
        <TutorsSecondaryFilters
          draft={draft}
          onDraftChange={onDraftChange}
          tier={tier}
          educationValues={educationValues}
          allPrices={allPrices}
          Section={FiltersSection}
        />
      </FiltersDialog>
    </div>
  );
}

/**
 * Mobile search entry (#894): compact "Start your search" pill with two tap
 * zones. The body opens a short ladder sheet with the 4 boxes (one expanded
 * at a time); the sliders icon opens the secondary Filters sheet.
 */
export function TutorsSearchMobile({
  draft,
  onDraftChange,
  onApply,
  onClear,
  tier: tierProp,
  onTierChange,
  resultCount,
  allPrices,
  educationValues,
  defaultOverlayOpen,
  className,
}: TutorsSearchProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [overlayOpen, setOverlayOpen] = useState(Boolean(defaultOverlayOpen));
  const [filtersOpen, setFiltersOpen] = useState(false);
  // #698: "Switch student" on the results banner opens the Filters sheet,
  // where Who is learning? now lives.
  useOpenSearchEvent(false, () => setFiltersOpen(true));

  const tier: AcademicTier = tierProp ?? draft.tier ?? "primary_secondary";

  const boxes = useExploreBoxes({
    draft,
    onDraftChange,
    onApply,
    tier,
    allPrices,
    onDone: () => setOverlayOpen(false),
  });
  const [expandedId, setExpandedId] = useState<string>(boxes[0]?.id ?? "curriculum");
  const activeExpanded = boxes.some((box) => box.id === expandedId)
    ? expandedId
    : (boxes[0]?.id ?? "");

  const applyLabel =
    resultCount === undefined
      ? t("search_ui.search_tutors")
      : t("search_ui.show_tutors", { count: resultCount });

  // Empty pill: "Start your search" + the 4-box "Any …" family. Filled: the
  // values replace the title and subtitle (Airbnb's filled-pill pattern).
  const anyFilled = boxes.some((box) => box.filled);
  const [firstBox, ...restBoxes] = boxes;
  const triggerTitle = anyFilled
    ? boxes
        .slice(0, Math.max(1, boxes.length - 2))
        .map((box) => box.summary)
        .join(" · ")
    : t("search_ui.start_search");
  const triggerSubtitle = anyFilled
    ? boxes
        .slice(Math.max(1, boxes.length - 2))
        .map((box) => box.summary)
        .join(" · ")
    : [firstBox, ...restBoxes].map((box) => box?.summary).join(" · ");

  const overlayTabs: MobileSearchTab[] = [
    {
      id: "tutors",
      label: t("search_ui.tab_tutors"),
      icon: <GraduationCap className="h-5 w-5" aria-hidden="true" />,
      active: true,
      onSelect: () => {},
    },
    ...(CENTRE_MARKET_ENABLED
      ? [
          {
            id: "courses",
            label: t("search_ui.tab_courses"),
            icon: <BookOpen className="h-5 w-5" aria-hidden="true" />,
            active: false,
            onSelect: () => {
              setSearchSlideDirection("next");
              void navigate({
                to: "/courses",
                search: { subject: draft.subject, mode: draft.mode, open: true },
              });
            },
          },
        ]
      : []),
    {
      id: "cases",
      label: t("search_ui.tab_cases"),
      icon: <ClipboardList className="h-5 w-5" aria-hidden="true" />,
      active: false,
      onSelect: () => {
        setSearchSlideDirection("next");
        void navigate({ to: "/tutor-requests", search: { open: true } });
      },
    },
    {
      id: "notes",
      label: t("explore_search.tab_notes"),
      icon: <FileText className="h-5 w-5" aria-hidden="true" />,
      active: false,
      onSelect: () => {
        setSearchSlideDirection("next");
        setOverlayOpen(false);
        void navigate({ to: "/tutors", search: { view: "materials" } });
      },
    },
  ];

  return (
    <div className={className}>
      {onTierChange ? (
        <TierToggleRow tier={tier} onChange={onTierChange} className="mb-4 lg:hidden" />
      ) : null}
      <MobileSearchTrigger
        label={triggerTitle}
        subtitle={triggerSubtitle}
        badgeCount={secondaryFilterCount(draft)}
        onClick={() => setOverlayOpen(true)}
        onFiltersClick={() => setFiltersOpen(true)}
        filtersLabel={t("search_ui.filters")}
      />

      <MobileSearchOverlay
        open={overlayOpen}
        onOpenChange={setOverlayOpen}
        tabs={overlayTabs}
        clearLabel={t("search_ui.clear_all")}
        submitLabel={applyLabel}
        onClear={onClear}
        onSubmit={() => {
          onApply();
          setOverlayOpen(false);
        }}
      >
        {/* #894 AC6: strictly the 4 boxes, one expanded at a time. */}
        <div className="space-y-3">
          {boxes.map((box) => (
            <LadderBox
              key={box.id}
              label={box.label}
              summary={box.summary}
              expanded={box.id === activeExpanded}
              onExpand={() => setExpandedId(box.id)}
            >
              {box.content}
            </LadderBox>
          ))}
        </div>
      </MobileSearchOverlay>

      <MobileSearchOverlay
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        clearLabel={t("search_ui.clear_all")}
        submitLabel={applyLabel}
        onClear={onClear}
        onSubmit={() => {
          onApply();
          setFiltersOpen(false);
        }}
      >
        <div className="space-y-6">
          {/* #725: saved searches (applying one closes the sheet). */}
          <SavedSearchStrip
            scope="tutors"
            onApply={(params) => {
              setFiltersOpen(false);
              void navigate({ to: "/tutors", search: params });
            }}
          />
          <TutorsSecondaryFilters
            draft={draft}
            onDraftChange={onDraftChange}
            tier={tier}
            educationValues={educationValues}
            allPrices={allPrices}
            Section={SheetSection}
          />
        </div>
      </MobileSearchOverlay>
    </div>
  );
}

/** Issue #199: SEN support filter body, "SEN-experienced only" toggle plus
 * the check-marked category multi-select (match-all, same anatomy as the
 * subject picker). */
function SenFilterContent({
  draft,
  onDraftChange,
}: {
  draft: TutorsSearchState;
  onDraftChange: (patch: Partial<TutorsSearchState>) => void;
}) {
  const { t } = useTranslation();
  const senCategoryLabels = useSenCategoryLabels();
  const selected = getSelectedSenCategories(draft);
  return (
    <div className="space-y-3">
      <label className="flex w-fit cursor-pointer items-center gap-3 text-sm font-medium text-[color:var(--ink)]">
        <Checkbox
          checked={draft.sen === true}
          onCheckedChange={(checked) =>
            onDraftChange(
              checked === true ? { sen: true } : { sen: undefined, sen_categories: undefined },
            )
          }
        />
        {t("sen.filter_toggle")}
      </label>
      {draft.sen === true ? (
        <SubjectMultiSelect
          options={[...SEN_CATEGORY_OPTIONS]}
          labelFor={(category: string) => senCategoryLabels[category as SenCategory] ?? category}
          selected={selected}
          onToggle={(category) => {
            const next = selected.includes(category)
              ? selected.filter((value) => value !== category)
              : [...selected, category];
            onDraftChange({ sen_categories: next.length > 0 ? next.join("||") : undefined });
          }}
          onClear={() => onDraftChange({ sen_categories: undefined })}
          clearLabel={t("sen.clear_categories")}
          searchPlaceholder={t("sen.search_categories")}
          emptyText={t("sen.no_matches")}
        />
      ) : null}
    </div>
  );
}

/** Homepage composition: desktop pill row + mobile entry in one wrapper. */
export function TutorsSearch(props: TutorsSearchProps) {
  const { className, ...rest } = props;
  return (
    <div className={className}>
      <TutorsSearchBar {...rest} />
      <TutorsSearchMobile {...rest} />
    </div>
  );
}

/** Airbnb-style price range: histogram (optional) + slider + min/max pills. */
function PriceFields({
  priceValue,
  onDraftChange,
  histogram,
}: {
  priceValue: [number, number];
  onDraftChange: (patch: Partial<TutorsSearchState>) => void;
  histogram?: Array<{ level: number; inRange: boolean }> | null;
}) {
  const { t } = useTranslation();
  const span = PRICE_MAX - PRICE_MIN;
  return (
    <div className="space-y-3">
      {histogram ? (
        <div className="flex h-10 items-end gap-px" aria-hidden="true">
          {histogram.map((bucket, index) => (
            <span
              key={index}
              className={cn(
                "w-full min-w-px",
                bucket.inRange
                  ? "bg-[color:var(--brand-royal)]"
                  : "bg-[color:var(--foreground)]/[0.18]",
              )}
              style={{ height: `${Math.max(10, Math.round(bucket.level * 100))}%` }}
            />
          ))}
        </div>
      ) : null}
      <Slider
        value={priceValue}
        onValueChange={([lo, hi]) =>
          onDraftChange({
            min_price: lo > PRICE_MIN ? lo : undefined,
            max_price: hi < PRICE_MAX ? hi : undefined,
          })
        }
        min={PRICE_MIN}
        max={PRICE_MAX}
        step={PRICE_STEP}
        minStepsBetweenThumbs={1}
        showTooltip
        tooltipContent={formatPrice}
        aria-label={t("search_panel.price_range")}
      />
      <div className="flex items-end justify-between gap-3">
        <div className="w-28 space-y-1.5">
          <span className="text-xs font-semibold text-[color:var(--ink)]/70">
            {t("search_ui.price_min")}
          </span>
          <Input
            type="number"
            inputMode="numeric"
            min={PRICE_MIN}
            max={priceValue[1] - PRICE_STEP}
            step={PRICE_STEP}
            value={priceValue[0]}
            onChange={(event) => {
              const raw = Number(event.target.value);
              if (!Number.isFinite(raw)) return;
              const clamped = Math.min(Math.max(raw, PRICE_MIN), priceValue[1] - PRICE_STEP);
              onDraftChange({ min_price: clamped > PRICE_MIN ? clamped : undefined });
            }}
            aria-label={t("search_ui.price_min")}
            className="h-11 rounded-full border-[color:var(--ink)]/15 bg-card text-center font-semibold tabular-nums"
          />
        </div>
        <div className="w-28 space-y-1.5">
          <span className="text-xs font-semibold text-[color:var(--ink)]/70">
            {t("search_ui.price_max")}
          </span>
          <Input
            type="number"
            inputMode="numeric"
            min={priceValue[0] + PRICE_STEP}
            max={PRICE_MAX}
            step={PRICE_STEP}
            value={priceValue[1]}
            onChange={(event) => {
              const raw = Number(event.target.value);
              if (!Number.isFinite(raw)) return;
              const clamped = Math.min(Math.max(raw, priceValue[0] + PRICE_STEP), PRICE_MAX);
              onDraftChange({ max_price: clamped < PRICE_MAX ? clamped : undefined });
            }}
            aria-label={t("search_ui.price_max")}
            className="h-11 rounded-full border-[color:var(--ink)]/15 bg-card text-center font-semibold tabular-nums"
          />
        </div>
      </div>
    </div>
  );
}

function ModePanelContent({
  mode,
  station,
  onChange,
}: {
  mode: string;
  station?: string;
  onChange: (next: { mode: string; station?: string }) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <Segmented
        aria-label={t("search_panel.any_mode")}
        value={mode}
        onChange={(nextMode) =>
          onChange({
            mode: nextMode,
            station: nextMode === "in_person" ? station : undefined,
          })
        }
        options={[
          { value: "", label: t("search_ui.mode_any") },
          { value: "online", label: t("search_ui.mode_online") },
          { value: "in_person", label: t("search_ui.mode_in_person") },
        ]}
      />
      {mode === "in_person" ? (
        <div className="max-h-72 overflow-hidden rounded-2xl border border-border">
          <MtrStationPickerContent
            value={station}
            showAnyOption={false}
            onSelect={(nextStation) => onChange({ mode: "in_person", station: nextStation })}
            listClassName="max-h-56"
          />
        </div>
      ) : null}
    </div>
  );
}
