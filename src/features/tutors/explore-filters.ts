/**
 * Issue #894: pure rules behind the 4-box Explore bar
 * (Curriculum & Grade · Subject · Lesson mode · Price) and the two new
 * secondary filters (teaching language, tutoring experience).
 *
 * Everything here is deterministic and UI-free so the route and the tests
 * share one source of truth.
 */

// ---------------------------------------------------------------------------
// Grade (Box 1). Year picks map to the four live `target_students` bands only;
// tutor profiles do not store P5 / S5 / Year 11, so this is never sold as an
// exact-year match (#894 locked decision 10).
// ---------------------------------------------------------------------------

export type GradeBand = "Kindergarten" | "Primary" | "Secondary" | "University";

export type GradeOption = { value: string; band: GradeBand };

const range = (prefix: string, from: number, to: number, band: GradeBand): GradeOption[] =>
  Array.from({ length: to - from + 1 }, (_, index) => ({
    value: `${prefix}${from + index}`,
    band,
  }));

const KINDERGARTEN_GRADES: GradeOption[] = [
  { value: "K1", band: "Kindergarten" },
  { value: "K2", band: "Kindergarten" },
  { value: "K3", band: "Kindergarten" },
];
const PRIMARY_GRADES = range("P", 1, 6, "Primary");
const DSE_GRADES = range("S", 1, 6, "Secondary");
const IB_GRADES: GradeOption[] = [
  ...range("MYP ", 1, 5, "Secondary"),
  { value: "DP 1", band: "Secondary" },
  { value: "DP 2", band: "Secondary" },
];
const UK_YEAR_GRADES = range("Year ", 7, 13, "Secondary");
const US_GRADES = range("Grade ", 6, 12, "Secondary");
const UNIVERSITY_GRADES = range("Uni Year ", 1, 4, "University");

/** Grouped full set, shown when no curriculum is picked. */
export const ALL_GRADE_OPTIONS: GradeOption[] = [
  ...KINDERGARTEN_GRADES,
  ...PRIMARY_GRADES,
  ...DSE_GRADES,
  ...IB_GRADES,
  ...UK_YEAR_GRADES,
  ...UNIVERSITY_GRADES,
];

/** Year/grade list scoped by the chosen curriculum (#894 Box 1). */
export function gradeOptionsForCurriculum(category: string | undefined): GradeOption[] {
  switch (category) {
    case "IB":
      return IB_GRADES;
    case "DSE":
      return DSE_GRADES;
    case "IGCSE":
    case "A-Level":
      return UK_YEAR_GRADES;
    case "AP":
      return US_GRADES;
    case "Primary":
      return PRIMARY_GRADES;
    case "Junior Secondary":
      return range("S", 1, 3, "Secondary");
    case "Admissions":
    case undefined:
    case "":
      return ALL_GRADE_OPTIONS;
    default:
      return ALL_GRADE_OPTIONS;
  }
}

const ALL_KNOWN_GRADES = [...ALL_GRADE_OPTIONS, ...US_GRADES];

export function gradeBand(grade: string | undefined): GradeBand | null {
  if (!grade) return null;
  return ALL_KNOWN_GRADES.find((option) => option.value === grade)?.band ?? null;
}

/** `target_students` values that imply each band (curricula are secondary). */
const BAND_TARGETS: Record<GradeBand, readonly string[]> = {
  Kindergarten: ["Kindergarten"],
  Primary: ["Primary"],
  Secondary: [
    "Secondary",
    "Junior Secondary",
    "Senior Secondary",
    "HKDSE",
    "DSE",
    "IBDP",
    "MYP",
    "IGCSE",
    "GCSE",
    "A-Level",
    "AP",
  ],
  University: ["University"],
};

/**
 * Band match for a grade pick. Tutors with no `target_students` at all are
 * kept (legacy profiles must not vanish); everyone else needs the band.
 */
export function matchesGradeBand(
  grade: string | undefined,
  targetStudents: readonly string[] | null | undefined,
): boolean {
  const band = gradeBand(grade);
  if (!band) return true;
  const targets = targetStudents ?? [];
  if (targets.length === 0) return true;
  return targets.some((target) => BAND_TARGETS[band].includes(target));
}

// ---------------------------------------------------------------------------
// Price (Box 4) with the SOP HK$50 flex: in-budget first, up to +HK$50 listed
// after, above that hidden unless the cap is raised.
// ---------------------------------------------------------------------------

export const PRICE_FLEX_HKD = 50;

export type PriceFit = "in" | "flex" | "out";

export function priceFit(rate: number, maxPrice: number | undefined): PriceFit {
  if (maxPrice === undefined) return "in";
  if (rate <= maxPrice) return "in";
  if (rate <= maxPrice + PRICE_FLEX_HKD) return "flex";
  return "out";
}

/** Preset chips for Box 4; `undefined` is "Any budget". */
export const PRICE_PRESETS: ReadonlyArray<{
  id: string;
  min?: number;
  max?: number;
}> = [
  { id: "any" },
  { id: "le300", max: 300 },
  { id: "300_500", min: 300, max: 500 },
  { id: "500_800", min: 500, max: 800 },
  { id: "800_plus", min: 800 },
];

// ---------------------------------------------------------------------------
// Teaching language (secondary filter). Stored values are the profile's
// `languages` strings; Putonghua is stored as "Mandarin".
// ---------------------------------------------------------------------------

export const TEACHING_LANGUAGES = ["Cantonese", "English", "Mandarin"] as const;
export type TeachingLanguage = (typeof TEACHING_LANGUAGES)[number];

export function parseLanguagesParam(raw: string | undefined): TeachingLanguage[] {
  return (raw ?? "")
    .split("||")
    .map((value) => value.trim())
    .filter((value): value is TeachingLanguage =>
      (TEACHING_LANGUAGES as readonly string[]).includes(value),
    );
}

export function serializeLanguages(languages: readonly string[]): string | undefined {
  const clean = parseLanguagesParam(languages.join("||"));
  return clean.length > 0 ? [...new Set(clean)].join("||") : undefined;
}

/** OR match; no pick = everyone. */
export function matchesTeachingLanguages(
  selected: readonly TeachingLanguage[],
  tutorLanguages: readonly string[] | null | undefined,
): boolean {
  if (selected.length === 0) return true;
  const have = (tutorLanguages ?? []).map((value) => value.trim().toLowerCase());
  return selected.some((language) => have.includes(language.toLowerCase()));
}

// ---------------------------------------------------------------------------
// Tutoring experience (secondary filter). Bands 1+ / 3+ / 5+. Empty years are
// never a fail: they stay, listed last.
// ---------------------------------------------------------------------------

export const EXPERIENCE_BANDS = [1, 3, 5] as const;
export type ExperienceBand = (typeof EXPERIENCE_BANDS)[number];

export function parseExperienceParam(raw: unknown): ExperienceBand | undefined {
  const value = typeof raw === "number" ? raw : Number(raw);
  return (EXPERIENCE_BANDS as readonly number[]).includes(value)
    ? (value as ExperienceBand)
    : undefined;
}

export type ExperienceFit = "match" | "unknown" | "out";

export function experienceFit(
  years: number | null | undefined,
  minYears: ExperienceBand | undefined,
): ExperienceFit {
  if (minYears === undefined) return "match";
  if (years === null || years === undefined) return "unknown";
  return years >= minYears ? "match" : "out";
}

// ---------------------------------------------------------------------------
// Tutor code inside the Subject box: MM-T137 / mm-t137 / MM-137 / MM-1234.
// ---------------------------------------------------------------------------

const TUTOR_CODE_PATTERN = /^mm-?t?-?(\d{1,6})$/i;

/** Normalised digits of a typed tutor code, or null when it is not one. */
export function parseTutorCodeQuery(raw: string | undefined): string | null {
  const match = (raw ?? "").trim().match(TUTOR_CODE_PATTERN);
  return match ? match[1] : null;
}

/** Does a stored tutor code (e.g. "MM-T137") match the typed code digits? */
export function matchesTutorCode(tutorCode: string, digits: string): boolean {
  const stored = tutorCode.match(/(\d+)$/);
  if (!stored) return false;
  return Number(stored[1]) === Number(digits);
}
