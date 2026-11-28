import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/utils";
import {
  EXPERIENCE_BANDS,
  PRICE_PRESETS,
  TEACHING_LANGUAGES,
  gradeOptionsForCurriculum,
  parseExperienceParam,
  parseLanguagesParam,
  serializeLanguages,
} from "@/features/tutors/explore-filters";
import { OptionRowsList, PanelLabel, type OptionRow } from "./search-controls";

/**
 * Issue #894: building blocks of the 4-box Explore search
 * (Curriculum & Grade · Subject · Lesson mode · Price) and the two new
 * secondary filters. Shared by the desktop pill popovers, the phone ladder
 * sheet and the Filters modal/sheet so every surface behaves the same.
 */

type Patch = {
  category?: string;
  grade?: string;
  min_price?: number;
  max_price?: number;
  languages?: string;
  exp_min?: number;
};

const chipClass = (active: boolean) =>
  cn(
    "inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "border-[1.5px] border-[color:var(--foreground)] font-bold text-[color:var(--ink)]"
      : "border-border font-medium text-[color:var(--ink)]/75 hover:bg-[color:var(--surface-subtle)]",
  );

/** Box 1: curriculum list + a year/grade list scoped by the curriculum. */
export function CurriculumGradeContent({
  category,
  grade,
  categoryOptions,
  onCategorySelect,
  onGradeChange,
}: {
  category?: string;
  grade?: string;
  categoryOptions: OptionRow[];
  onCategorySelect: (category: string) => void;
  onGradeChange: (grade: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const grades = gradeOptionsForCurriculum(category);
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <PanelLabel>{t("search_ui.segment_curriculum")}</PanelLabel>
        <OptionRowsList
          options={[{ value: "", label: t("explore_search.any_curriculum") }, ...categoryOptions]}
          value={category ?? ""}
          onSelect={(value) => {
            onCategorySelect(value);
            // A grade outside the new curriculum's list is dropped.
            const next = gradeOptionsForCurriculum(value || undefined);
            if (grade && !next.some((option) => option.value === grade)) onGradeChange(undefined);
          }}
          className="max-h-56 overflow-y-auto"
        />
      </div>
      <div className="space-y-2">
        <PanelLabel>{t("explore_search.grade_title")}</PanelLabel>
        <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
          <button
            type="button"
            aria-pressed={!grade}
            onClick={() => onGradeChange(undefined)}
            className={chipClass(!grade)}
          >
            {t("explore_search.any_grade")}
          </button>
          {grades.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={grade === option.value}
              onClick={() => onGradeChange(grade === option.value ? undefined : option.value)}
              className={chipClass(grade === option.value)}
            >
              {option.value}
            </button>
          ))}
        </div>
        {/* Honest data note: years map to school stages until tutors
            declare the years they teach (#894 parked slice 1). */}
        <p className="text-xs text-muted-foreground">{t("explore_search.grade_band_note")}</p>
      </div>
    </div>
  );
}

/** Box 4: "Any budget" default, preset chips, then the fine range below. */
export function PriceBoxContent({
  minPrice,
  maxPrice,
  onChange,
  children,
}: {
  minPrice?: number;
  maxPrice?: number;
  onChange: (patch: Patch) => void;
  /** The existing histogram + slider, for a custom range. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {PRICE_PRESETS.map((preset) => {
          const active = preset.min === minPrice && preset.max === maxPrice;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ min_price: preset.min, max_price: preset.max })}
              className={chipClass(active)}
            >
              {t(`explore_search.price_${preset.id}`)}
            </button>
          );
        })}
      </div>
      {children}
      <p className="text-xs text-muted-foreground">{t("explore_search.price_helper")}</p>
    </div>
  );
}

export function priceSummary(
  minPrice: number | undefined,
  maxPrice: number | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const preset = PRICE_PRESETS.find((p) => p.min === minPrice && p.max === maxPrice);
  if (preset) return t(`explore_search.price_${preset.id}`);
  if (minPrice !== undefined && maxPrice !== undefined) return `HK$${minPrice}–${maxPrice}`;
  if (maxPrice !== undefined) return `≤ HK$${maxPrice}`;
  return `HK$${minPrice}+`;
}

/** Secondary filter: teaching language (OR multi-select). */
export function TeachingLanguageFilter({
  value,
  onChange,
}: {
  value?: string;
  onChange: (patch: Patch) => void;
}) {
  const { t } = useTranslation();
  const selected = parseLanguagesParam(value);
  return (
    <div className="flex flex-wrap gap-2">
      {TEACHING_LANGUAGES.map((language) => {
        const active = selected.includes(language);
        return (
          <button
            key={language}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange({
                languages: serializeLanguages(
                  active ? selected.filter((v) => v !== language) : [...selected, language],
                ),
              })
            }
            className={chipClass(active)}
          >
            {t(`explore_search.lang_${language.toLowerCase()}`)}
          </button>
        );
      })}
    </div>
  );
}

/** Secondary filter: tutoring-experience band (Any / 1+ / 3+ / 5+). */
export function ExperienceFilter({
  value,
  onChange,
}: {
  value?: number;
  onChange: (patch: Patch) => void;
}) {
  const { t } = useTranslation();
  const current = parseExperienceParam(value);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={current === undefined}
          onClick={() => onChange({ exp_min: undefined })}
          className={chipClass(current === undefined)}
        >
          {t("explore_search.exp_any")}
        </button>
        {EXPERIENCE_BANDS.map((band) => (
          <button
            key={band}
            type="button"
            aria-pressed={current === band}
            onClick={() => onChange({ exp_min: current === band ? undefined : band })}
            className={chipClass(current === band)}
          >
            {t(`explore_search.exp_${band}`)}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("explore_search.exp_helper")}</p>
    </div>
  );
}

/**
 * Phone ladder row (Airbnb Where / When / Who grammar, MatchMax labels):
 * collapsed it is a one-line summary; expanded it shows the box content.
 */
export function LadderBox({
  label,
  summary,
  expanded,
  onExpand,
  children,
}: {
  label: string;
  summary: string;
  expanded: boolean;
  onExpand: () => void;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-3xl border bg-card transition-shadow",
        expanded ? "border-[1.5px] border-[color:var(--foreground)] p-5" : "border-border",
      )}
    >
      {expanded ? (
        <>
          <h3 className="mb-4 text-xl font-bold text-[color:var(--ink)]">{label}</h3>
          {children}
        </>
      ) : (
        <button
          type="button"
          onClick={onExpand}
          aria-expanded={false}
          className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
        >
          <span className="text-sm font-medium text-muted-foreground">{label}</span>
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-[color:var(--ink)]">
              {summary}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </span>
        </button>
      )}
    </section>
  );
}
