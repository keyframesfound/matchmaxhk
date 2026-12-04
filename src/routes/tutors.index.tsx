import { compareRecommended } from "@/features/tutors/recommended-order";
import {
  experienceFit,
  matchesGradeBand,
  matchesTeachingLanguages,
  matchesTutorCode,
  parseExperienceParam,
  parseLanguagesParam,
  parseTutorCodeQuery,
  priceFit,
} from "@/features/tutors/explore-filters";
import { trackSiteEvent } from "@/features/tracking/engagement-client";
import { commitDraftToSearch, FILTER_URL_COMMIT_MS } from "@/features/search/draft-commit";
import { rememberSimilarContext, similarFiltersFromSearch } from "@/features/tutors/similar-tutors";
import { cn } from "@/lib/utils";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { GraduationCap, Hash, SearchX } from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { WhatsAppIcon } from "@/components/layout/WhatsAppFloatButton";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CompactSearchPill,
  SearchGroupProvider,
  StickySearchBar,
} from "@/components/search/sticky-search-group";
import {
  TutorsSearchBar,
  TutorsSearchMobile,
  useTutorsCompactSegments,
} from "@/components/search/tutors-search";
import {
  trackTutorEvent,
  useTutorEngagementSummaries,
} from "@/features/tracking/engagement-client";
import { FULL_FIT, compareFit, parentTutorFit } from "@/features/cases/schedule-fit";
import { ScheduleSyncContext, ScheduleSyncPanel } from "@/features/cases/schedule-fit-ui";
import { useParentScheduleSync } from "@/features/cases/use-schedule-fit";
import { PublicTutorCard } from "@/features/tutors/public-tutor-card";
import { TutorCardsSkeleton } from "@/features/tutors/tutor-card-skeleton";
import { TutorSaveButton } from "@/features/tutors/saved-tutors";
import { CompareBar, CompareDialog, useTutorCompare } from "@/features/tutors/compare-tutors";
import {
  buildTutorWhatsAppUrl,
  caseRequestMode,
  getTutorBaseRate,
  getTutorInquiryAction,
} from "@/features/tutors/tutor-display";
import { DirectoryToggle, MaterialsDirectory } from "@/features/materials/materials-directory";
import { ParentCoachTour } from "@/features/tours/ParentCoachTour";
import { canonicalUrl, currentSeoLocale, hreflangLinks, localizedMeta } from "@/features/i18n/seo";
import {
  fetchPublishedTutors,
  getTutorCardHighlights,
  matchesLessonModeFilter,
  matchesStationFilter,
  resolvePublicOpenHours,
  type Tutor,
} from "@/features/tutors/queries";
import { matchesSenFilter } from "@/features/tutors/sen";
import { normalizeProfileTag, popularProfileTags } from "@/features/tutors/profile-tags";
import { mostRequestedCandidateIds } from "@/features/tutors/most-requested";
import {
  fetchTutorPublicStats,
  type TutorPublicStats,
} from "@/features/tutors/most-requested-stats";
import { fetchTutorsOccupiedHours } from "@/features/tutors/availability-occupancy.functions";
import { countOpenHourSlots } from "@/features/tutors/availability-grid-model";
import { matchesCategoryFilter, matchesSubjectQuery } from "@/features/tutors/subjects";
import {
  collectEducationValueSets,
  matchesHighSchoolFilter,
  matchesUniversityFilter,
  matchesMajorFilter,
  isElitePedigree,
} from "@/features/tutors/education-filters";
import {
  kindergartenActiveToggles,
  matchesFieldOfStudyFilter,
  matchesKeywordHaystack,
  matchesTierFilter,
  parseTierParam,
  parseToggleParam,
  tierSwitchPatch,
} from "@/features/tutors/search-tiers";
import {
  matchesKindergartenFilter,
  universityCourseTexts,
  type AcademicTier,
} from "@/features/tutors/verticals";
import { supabase } from "@/integrations/supabase/client";
import { ActiveFilterRibbon } from "@/components/search/active-filter-ribbon";
import { LearnerContextBanner } from "@/components/search/who-picker";
import { requestOpenSearch } from "@/components/search/open-search-event";
import {
  isLearnerActive,
  learnerCurriculumLabel,
  learnerLevelLabel,
  scoreTutorForLearner,
  setRecentSearchSignals,
  useLearnerContext,
} from "@/features/children/learner-context";
import { buildActiveFilterChips } from "@/features/tutors/active-filter-chips";
import {
  availabilityRank,
  isAvailabilityActive,
  matchTutorAvailability,
  parseAvailBands,
  parseAvailDate,
  parseAvailDays,
} from "@/features/tutors/availability-filter";
import {
  parseSelectedStatuses,
  parseStatusListParam,
  parseStatusParam,
  tutorMatchesStatusFilter,
  tutorStatusFilterRank,
} from "@/features/tutors/status-taxonomy";
import { SaveSearchButton, SavedSearchStrip } from "@/components/search/saved-search-ui";

const searchSchema = z.object({
  // Issue #190: academic-tier tab (Kindergarten | Primary & Secondary |
  // University). Only the exact canonical strings are accepted, TanStack
  // delivers search params JSON-decoded (?tier=university is "university").
  tier: z.preprocess(
    parseTierParam,
    z.enum(["kindergarten", "primary_secondary", "university"]).optional(),
  ),
  category: z.string().optional(),
  subject: z.string().optional(),
  // Issue #187: extra subjects beyond the primary (comma-free, "||"-joined).
  // #605: OR by default (tutors teaching more of the picks rank higher);
  // `subject_match=and` requires every selected subject.
  subjects_extra: z.string().optional(),
  subject_match: z.enum(["and", "or"]).optional(),
  // #605 §3.11: soft availability over tutors.availability_grid.
  avail_days: z.string().optional(), // "mon,tue"
  avail_bands: z.string().optional(), // "morning,evening"
  // #771 §2.2: parent schedule mode (flexible = no slot narrowing at all) and
  // an optional HKT date range, "YYYY-MM-DD". Total parsing: junk drops.
  avail_mode: z.preprocess(
    (value) => (value === "specific" || value === "flexible" ? value : undefined),
    z.enum(["specific", "flexible"]).optional(),
  ),
  avail_date_from: z.preprocess(
    (value) => (typeof value === "string" ? value : undefined),
    z.string().optional(),
  ),
  avail_date_to: z.preprocess(
    (value) => (typeof value === "string" ? value : undefined),
    z.string().optional(),
  ),
  station: z.string().optional(), // nearest MTR station to the student
  mode: z.string().optional(), // online | in_person | either
  gender: z.string().optional(), // male | female | other
  // Issue #658: multi-select tutor-status pick, OR semantics. `status` leads
  // (legacy single-pick links keep working), `statuses_extra` is "||"-joined.
  // Parsing is total — TanStack JSON-decodes (?status=1 arrives as NUMBER 1,
  // absent params as null), and unknown values drop instead of dead-ending.
  status: z.preprocess(parseStatusParam, z.string().optional()),
  statuses_extra: z.preprocess(parseStatusListParam, z.string().optional()),
  tag: z.string().optional(), // issue #217: profile-tag search (?tag=ia review)
  // Issue #894: Box 1 grade pick (band match only), teaching language
  // ("||"-joined, OR) and tutoring-experience band (1 | 3 | 5).
  grade: z.preprocess(
    (value) => (typeof value === "string" || typeof value === "number" ? String(value) : undefined),
    z.string().optional(),
  ),
  languages: z.string().optional(),
  exp_min: z.preprocess(parseExperienceParam, z.number().optional()),
  verified: z.preprocess(
    (value) =>
      value === 1 || value === "1" || value === "true" || value === true ? true : undefined,
    z.boolean().optional(),
  ), // issue #142: Verified Tutors Only (tier_2_verified), default off
  university: z.string().optional(), // issue #130 education filter bucket(s), comma-joined
  high_school: z.string().optional(), // issue #130 education filter bucket(s), comma-joined
  major: z.string().optional(), // issue #23 exact major over the free-text degree fields
  // Issue #190: university-tab field of study (text-contains over degrees).
  field: z.string().optional(),
  // Issue #190: kindergarten-tab toggles, persist as "true" strings; accept
  // boolean true too (the JSON-decode gotcha).
  k_phonics: z.preprocess(parseToggleParam, z.boolean().optional()),
  k_mandarin: z.preprocess(parseToggleParam, z.boolean().optional()),
  k_interview: z.preprocess(parseToggleParam, z.boolean().optional()),
  // Issue #199: SEN-experienced tutors only + required categories ("||"-joined).
  sen: z.preprocess(
    (value) =>
      value === 1 || value === "1" || value === "true" || value === true ? true : undefined,
    z.boolean().optional(),
  ),
  sen_categories: z.string().optional(), // SEN categories, ALL must match
  min_price: z.coerce.number().int().min(0).optional(),
  max_price: z.coerce.number().int().min(0).optional(),
  sort: z.string().optional(), // "" | price_asc | price_desc
  q: z.string().optional(),
  open: z.preprocess(
    (value) =>
      value === 1 || value === "1" || value === "true" || value === true ? true : undefined,
    z.boolean().optional(),
  ), // transient: opens the mobile search overlay when hopping tabs
  view: z.enum(["tutors", "materials"]).optional(), // #131 directory tab
});
type SearchState = z.infer<typeof searchSchema>;

/** #894 AC9: Explore tag UX is parked (unpark only on demand data). */
const SHOW_EXPLORE_TAGS = false;

async function fetchWhatsappNumber(): Promise<string> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "whatsapp_number")
    .maybeSingle();
  if (error) throw error;
  const value = data?.value;
  return typeof value === "string" ? value : "";
}

// Issue #768: the card's social-proof footer takes camelCase counts while the
// stats row is snake_case. A missing row yields null so the card renders no
// footer rather than a zero claim.
type TutorCardSocialProof = {
  activeCasesCount: number;
  engagementCount: number;
  slotsLeft?: number;
};

/** #768 AC3: at most one batched occupancy read per page of cards. */
const OCCUPANCY_BATCH_LIMIT = 60;

function socialProofForTutor(
  byId: ReadonlyMap<string, TutorPublicStats>,
  slotsLeftById: ReadonlyMap<string, number>,
  tutorId: string,
): TutorCardSocialProof | null {
  const stats = byId.get(tutorId);
  if (!stats) return null;
  return {
    activeCasesCount: stats.active_cases,
    engagementCount: stats.engagement_count,
    // Absent occupancy (server gap or failed read) means no "Last slot" line —
    // scarcity is only ever stated from a real open-cell count.
    slotsLeft: slotsLeftById.get(tutorId),
  };
}

// Hover-intent prefetch target: the directory list (shared cache key with
// the landing page) resolves before paint instead of flashing skeletons.
const tutorsLoader = async ({ context }: { context: { queryClient: QueryClient } }) => {
  await Promise.all([
    context.queryClient.ensureQueryData({
      queryKey: ["tutors", "published"],
      queryFn: fetchPublishedTutors,
    }),
    context.queryClient.ensureQueryData({
      queryKey: ["settings", "whatsapp_number"],
      queryFn: fetchWhatsappNumber,
    }),
  ]);
};

export const Route = createFileRoute("/tutors/")({
  loader: tutorsLoader,
  validateSearch: (s) => searchSchema.parse(s),
  head: () => {
    const locale = currentSeoLocale();
    return {
      meta: [
        ...localizedMeta(locale, {
          // English copy is main's post-#407 scrub ("elite", no Verified claims).
          title: {
            en: "Find Elite Tutors in Hong Kong | MatchMax",
            "zh-HK": "尋找香港精英導師 | MatchMax",
            "zh-CN": "寻找香港精英家教 | MatchMax",
          },
          description: {
            en: "Browse elite tutors in Hong Kong by subject, MTR station, lesson mode and price. Search for IB, DSE, IGCSE, AP, A-Level, Mathematics, English and more.",
            "zh-HK":
              "按科目、港鐵站、上課模式及價格瀏覽香港精英導師，尋找 IB、DSE、IGCSE、AP、A-Level、數學、英文等科目導師。",
            "zh-CN":
              "按科目、港铁站、上课方式和价格浏览香港精英导师。查找 IB、DSE、IGCSE、AP、A-Level、数学、英文等科目的导师。",
          },
        }),
        { name: "robots", content: "index, follow" },
        { property: "og:url", content: canonicalUrl("/tutors") },
      ],
      links: [{ rel: "canonical", href: canonicalUrl("/tutors") }, ...hreflangLinks("/tutors")],
    };
  },
  component: TutorsDirectory,
});

function TutorsDirectory() {
  const { t, i18n } = useTranslation();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/tutors/" });
  const [draft, setDraft] = useState<SearchState>(search);

  useEffect(() => {
    setDraft(search);
  }, [search]);

  const setDraftParam = (patch: Partial<SearchState>) => {
    setDraft((prev) => {
      const next: SearchState = { ...prev, ...patch };
      (Object.keys(next) as (keyof SearchState)[]).forEach((k) => {
        const v = next[k];
        if (v === "" || v === undefined || (typeof v === "number" && Number.isNaN(v)))
          delete next[k];
      });
      return next;
    });
  };

  // QA 2026-11-30: the directory filters live from `draft`, but the URL (and so
  // reload, Back, the applied-filter ribbon and any shared link) used to wait
  // for the Search button. Commit the draft once it settles instead. Keys come
  // from the schema, so a new filter param is covered automatically.
  const filterKeys = useMemo(() => Object.keys(searchSchema.shape), []);
  const searchRef = useRef(search);
  const navigateRef = useRef(navigate);
  useEffect(() => {
    searchRef.current = search;
    navigateRef.current = navigate;
  }, [search, navigate]);
  useEffect(() => {
    const { next, changed } = commitDraftToSearch(searchRef.current, draft, filterKeys);
    if (!changed) return;
    const timer = setTimeout(() => {
      trackSiteEvent("explore_search_used");
      void navigateRef.current({ search: next, replace: true });
    }, FILTER_URL_COMMIT_MS);
    return () => clearTimeout(timer);
  }, [draft, filterKeys]);

  const { data: tutors = [], isLoading } = useQuery({
    queryKey: ["tutors", "published"],
    queryFn: fetchPublishedTutors,
  });

  // Education dropdown options = the distinct values that actually appear on
  // tutor profiles (issue #130), refreshed whenever the tutor list does.
  const educationValues = useMemo(() => collectEducationValueSets(tutors), [tutors]);

  // Issue #768: per-tutor demand stats for the card social-proof footer. Every
  // published tutor can be rendered here, so the id list is the published rows
  // (sorted for a stable query key).
  const socialProofTutorIds = useMemo(() => mostRequestedCandidateIds(tutors, []), [tutors]);

  // Tolerant fetch: any RPC failure, including the function not being deployed
  // yet, resolves to an empty list, so cards simply render without a footer.
  // No loading state or gate is needed.
  const { data: tutorPublicStats = [] } = useQuery({
    queryKey: ["tutors", "public_stats", socialProofTutorIds],
    queryFn: () => fetchTutorPublicStats(socialProofTutorIds),
    enabled: socialProofTutorIds.length > 0,
  });

  const socialProofById = useMemo(() => {
    const map = new Map<string, TutorPublicStats>();
    for (const row of tutorPublicStats) map.set(row.tutor_id, row);
    return map;
  }, [tutorPublicStats]);

  // #768 Part 2 AC3: "Last slot" needs a real count of Open hourly cells that
  // no confirmed booking occupies, so the whole page shares ONE batched
  // occupancy read (at most 4 queries) instead of one per card. Only tutors
  // with a demand-stats row can render a footer; the server caps the batch.
  const occupancyTargets = useMemo(() => {
    const tutorById = new Map(tutors.map((tut) => [tut.id, tut]));
    const targets: { tutorId: string }[] = [];
    for (const tutorId of socialProofTutorIds) {
      if (targets.length >= OCCUPANCY_BATCH_LIMIT) break;
      if (!socialProofById.has(tutorId)) continue;
      const tutor = tutorById.get(tutorId);
      if (!tutor) continue;
      targets.push({ tutorId: tutor.id });
    }
    return targets;
  }, [socialProofTutorIds, socialProofById, tutors]);

  // Tolerant like the stats read: a schema gap or failed read yields no entry
  // for that tutor, so cards render without a "Last slot" line.
  const { data: occupiedHoursById = {} } = useQuery({
    queryKey: ["tutors", "occupancy", occupancyTargets],
    queryFn: () =>
      fetchTutorsOccupiedHours({ data: { tutors: occupancyTargets } }).then(
        (result) => result.occupiedById,
      ),
    enabled: occupancyTargets.length > 0,
  });

  const slotsLeftById = useMemo(() => {
    const map = new Map<string, number>();
    for (const tutor of tutors) {
      const occupied = occupiedHoursById[tutor.id];
      // No occupancy row = unknown, not zero: the card then shows no scarcity.
      if (!occupied) continue;
      map.set(tutor.id, countOpenHourSlots(resolvePublicOpenHours(tutor), occupied));
    }
    return map;
  }, [tutors, occupiedHoursById]);

  const { data: whatsappNumber = "" } = useQuery({
    queryKey: ["settings", "whatsapp_number"],
    queryFn: fetchWhatsappNumber,
  });

  const categoryFilter = (draft.category ?? "").toLowerCase();

  const subjectFilter = (draft.subject ?? "").toLowerCase();
  // Issue #187: every selected subject beyond the first must also match (AND).
  const extraSubjectFilters = (draft.subjects_extra ?? "")
    .split("||")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const subjectMatchAll = draft.subject_match === "and";
  // Issue #894: grade band, teaching language and experience band.
  const gradeFilter = draft.grade ?? "";
  const languageFilters = useMemo(() => parseLanguagesParam(draft.languages), [draft.languages]);
  const experienceMin = parseExperienceParam(draft.exp_min);
  const availPick = useMemo(
    () => ({
      days: parseAvailDays(draft.avail_days),
      bands: parseAvailBands(draft.avail_bands),
      // #771 §2.2: schedule mode + optional HKT range narrow the soft pick.
      mode:
        draft.avail_mode === "specific" || draft.avail_mode === "flexible"
          ? draft.avail_mode
          : undefined,
      dateFrom: parseAvailDate(draft.avail_date_from),
      dateTo: parseAvailDate(draft.avail_date_to),
    }),
    [
      draft.avail_days,
      draft.avail_bands,
      draft.avail_mode,
      draft.avail_date_from,
      draft.avail_date_to,
    ],
  );
  const availActive = isAvailabilityActive(availPick);
  // #659: Case Manager windows drive ranking; session edits never write back.
  const scheduleFit = useParentScheduleSync(availPick);
  const fitWindows = scheduleFit.active;
  const scheduleSyncValue = useMemo(
    () => ({ sync: scheduleFit.sync, isLoading: scheduleFit.isLoading }),
    [scheduleFit.sync, scheduleFit.isLoading],
  );
  const fitScores = useMemo(
    () => new Map(tutors.map((tut) => [tut.id, parentTutorFit(fitWindows, tut.availability_grid)])),
    [tutors, fitWindows],
  );
  const stationFilter = draft.station ?? "";
  const modeFilter = draft.mode ?? "";
  const genderFilter = draft.gender ?? "";
  // Issue #658: multi-select OR over tutor-status codes (canonical + legacy
  // equivalence, with the FT/PT backfill for bundled profiles).
  const statusFilters = parseSelectedStatuses(draft.status, draft.statuses_extra);
  const verifiedOnly = search.verified === true;
  const universityFilter = draft.university ?? "";
  const highSchoolFilter = draft.high_school ?? "";
  const majorFilter = draft.major ?? "";
  const effectiveStationFilter = modeFilter === "in_person" ? stationFilter : "";
  // Issue #217: profile-tag filter (the tag chips on the cards link here).
  const tagFilter = normalizeProfileTag(draft.tag ?? "");
  // Issue #199: SEN capability filter, sen_enabled AND every picked category.
  const senOnly = draft.sen === true;
  const senCategoryFilters = (draft.sen_categories ?? "")
    .split("||")
    .map((value) => value.trim())
    .filter(Boolean);
  // Issue #190: academic-tier tab (default Primary & Secondary) and its
  // per-tier filter states.
  const tier: AcademicTier = draft.tier ?? "primary_secondary";
  const isKindergartenTier = tier === "kindergarten";
  const isUniversityTier = tier === "university";
  const isPrimarySecondaryTier = tier === "primary_secondary";
  const fieldFilter = draft.field ?? "";
  const kindergartenToggles = kindergartenActiveToggles(draft);

  // #700 Priority 3: remember this visit's applied curriculum / subjects so
  // the Marketplace can put matching notes first (guests included).
  useEffect(() => {
    setRecentSearchSignals({
      curriculum: search.category ?? null,
      subjects: [search.subject ?? "", ...(search.subjects_extra ?? "").split("||")]
        .map((value) => value.trim())
        .filter(Boolean),
    });
  }, [search.category, search.subject, search.subjects_extra]);

  // #698: session learner ("Who is learning?") for the soft re-rank.
  const learner = useLearnerContext();
  const learnerActive = isLearnerActive(learner);

  // #751: carry the applied filters (and the #698 learner's grade) into each
  // card's WhatsApp request so the parent never retypes them.
  const inquirySearch = useMemo(
    () => ({
      curriculum: search.category
        ? learnerCurriculumLabel(search.category)
        : learner?.curriculum
          ? learnerCurriculumLabel(learner.curriculum)
          : null,
      grade: learner?.level ? learnerLevelLabel(learner.level, t) : null,
      subjects: [search.subject ?? "", ...(search.subjects_extra ?? "").split("||")]
        .map((value) => value.trim())
        .filter(Boolean),
      mode: search.mode ?? null,
      station: search.mode === "in_person" ? (search.station ?? null) : null,
    }),
    [
      search.category,
      search.subject,
      search.subjects_extra,
      search.mode,
      search.station,
      learner,
      t,
    ],
  );

  const filtered = useMemo(() => {
    const allSubjectFilters = [subjectFilter, ...extraSubjectFilters].filter(Boolean);
    const subjectHits = (tut: Tutor) =>
      allSubjectFilters.filter((wanted) => tut.subjects.some((s) => matchesSubjectQuery(s, wanted)))
        .length;
    // #553 / #771 §2.3: a leading "#" is the tag query language (the Explore
    // keyword field advertises "#tag"), so "#bio" matches the bio tag instead
    // of dead-ending on a literal hash. Everything else is a plain keyword.
    const rawQuery = (draft.q ?? "").trim();
    // #894: a tutor code typed in the Subject box filters to that tutor.
    const tutorCodeDigits = parseTutorCodeQuery(rawQuery);
    const hashtagQuery = rawQuery.startsWith("#") ? normalizeProfileTag(rawQuery) : "";
    const query = (hashtagQuery || rawQuery).toLowerCase();
    const sort = draft.sort ?? "";

    const list = tutors.filter((tut) => {
      // Issue #190: every tutor is gated to the active academic-tier tab
      // (legacy tutors with no tier data sit in the default tab).
      if (!matchesTierFilter(tier, tut.target_students)) return false;
      // Curriculum/subject filters only exist on the Primary & Secondary tab;
      // the vertical tabs replace those dropdowns with their own states.
      if (
        isPrimarySecondaryTier &&
        categoryFilter &&
        !matchesCategoryFilter(categoryFilter, tut.subjects, [
          ...tut.target_students,
          ...getTutorCardHighlights(tut),
        ])
      )
        return false;
      // #605: multi-subject OR by default; AND only with subject_match=and.
      if (isPrimarySecondaryTier && allSubjectFilters.length > 0) {
        const hits = subjectHits(tut);
        if (subjectMatchAll ? hits < allSubjectFilters.length : hits === 0) return false;
      }
      // #605 §3.11: soft availability; tutors with no grid stay (ranked last).
      // #659: a scored search ranks misses last instead of hiding them.
      if (
        availActive &&
        !fitWindows &&
        matchTutorAvailability(tut.availability_grid, availPick) === "miss"
      )
        return false;
      if (draft.min_price !== undefined && getTutorBaseRate(tut) < draft.min_price) return false;
      // #894 AC5: SOP flex, up to HK$50/hr above the cap still lists (after).
      if (priceFit(getTutorBaseRate(tut), draft.max_price) === "out") return false;
      if (gradeFilter && !matchesGradeBand(gradeFilter, tut.target_students)) return false;
      if (!matchesTeachingLanguages(languageFilters, tut.languages)) return false;
      // Blank experience is never a fail; it lists last below.
      if (experienceFit(tut.experience_years, experienceMin) === "out") return false;
      if (!matchesLessonModeFilter(modeFilter, tut.lesson_mode)) return false;
      if (!matchesStationFilter(effectiveStationFilter, tut.stations)) return false;
      if (genderFilter) {
        const g = (tut as unknown as { gender?: string | null }).gender ?? "";
        if (g !== genderFilter) return false;
      }
      if (statusFilters.length > 0 && !tutorMatchesStatusFilter(tut.tutor_status, statusFilters))
        return false;
      // Issue #217: exact match on one of the tutor's profile tags.
      if (tagFilter && !(tut.profile_tags ?? []).includes(tagFilter)) return false;
      // Issue #142: Verified Tutors Only, hide everything below tier_2_verified.
      if (verifiedOnly && tut.verification_tier !== "tier_2_verified") return false;
      // Issue #199: SEN support, enabled tutors only, and every picked
      // category must be on the tutor's profile (match-all).
      if (senOnly && !matchesSenFilter(senCategoryFilters, tut)) return false;
      // Issue #130: institutional-pedigree filters over free-text education
      // fields. The kindergarten tab replaces the education dropdowns, so the
      // pedigree filters don't apply there.
      if (
        !isKindergartenTier &&
        !matchesUniversityFilter(universityFilter, {
          undergradUniversity: tut.undergrad_university,
          postgradUniversity: tut.postgrad_university,
        })
      )
        return false;
      if (
        !isKindergartenTier &&
        !matchesHighSchoolFilter(highSchoolFilter, { secondarySchool: tut.secondary_school })
      )
        return false;
      // Issue #23: exact major over the free-text degree fields.
      if (
        !isKindergartenTier &&
        !matchesMajorFilter(majorFilter, {
          undergradDegree: tut.undergrad_degree,
          postgradDegree: tut.postgrad_degree,
        })
      )
        return false;
      // Issue #190: kindergarten tab, the three topic toggles (AND via
      // matchesKindergartenFilter).
      if (isKindergartenTier && !matchesKindergartenFilter(tut.subjects, kindergartenToggles))
        return false;
      // Issue #190: university tab, field of study, text-contains over the
      // degree fields.
      if (
        isUniversityTier &&
        !matchesFieldOfStudyFilter(fieldFilter, {
          undergradDegree: tut.undergrad_degree,
          postgradDegree: tut.postgrad_degree,
        })
      )
        return false;
      if (tutorCodeDigits !== null) {
        if (!matchesTutorCode(tut.tutor_code, tutorCodeDigits)) return false;
      } else if (
        query &&
        !(
          tut.tutor_code.toLowerCase().includes(query) ||
          // Issue #190: on the university tab the haystack also indexes the
          // tutor's course tags (universityCourseTexts) so "ECON1210" finds
          // course-tagged tutors.
          matchesKeywordHaystack(
            query,
            tut.subjects,
            isUniversityTier ? universityCourseTexts(tut) : [],
          ) ||
          getTutorCardHighlights(tut).some((highlight) =>
            highlight.toLowerCase().includes(query),
          ) ||
          // Issue #217: free-text search also matches a profile tag, so
          // searching "IA review" returns tutors who saved that tag.
          (tut.profile_tags ?? []).some((tag) => tag.includes(query)) ||
          // #771: "#bio" is an exact tag pick, not a literal keyword.
          (hashtagQuery !== "" &&
            (tut.profile_tags ?? []).some((tag) => normalizeProfileTag(tag) === hashtagQuery))
        )
      )
        return false;
      return true;
    });

    return [...list].sort((a, b) => {
      // #894 AC5: in-budget tutors first, then the +HK$50 flex band.
      const priceDelta =
        Number(priceFit(getTutorBaseRate(a), draft.max_price) === "flex") -
        Number(priceFit(getTutorBaseRate(b), draft.max_price) === "flex");
      if (priceDelta !== 0) return priceDelta;
      // #894 AC7: with an experience band set, blank years list last.
      const expDelta =
        Number(experienceFit(a.experience_years, experienceMin) === "unknown") -
        Number(experienceFit(b.experience_years, experienceMin) === "unknown");
      if (expDelta !== 0) return expDelta;
      // #659: the default sort is Schedule Fit Score, best first.
      if (fitWindows && sort !== "price_asc" && sort !== "price_desc") {
        const fitDelta = compareFit(fitScores.get(a.id) ?? null, fitScores.get(b.id) ?? null);
        if (fitDelta !== 0) return fitDelta;
      }
      // #698: tailored for the selected learner (level, curriculum,
      // subjects). Soft: it only orders, never hides.
      if (learnerActive && sort !== "price_asc" && sort !== "price_desc") {
        const learnerDelta = scoreTutorForLearner(learner, b) - scoreTutorForLearner(learner, a);
        if (learnerDelta !== 0) return learnerDelta;
      }
      // #605: tutors teaching more of the picked subjects rank first (OR).
      if (isPrimarySecondaryTier && allSubjectFilters.length > 1) {
        const hitDelta = subjectHits(b) - subjectHits(a);
        if (hitDelta !== 0) return hitDelta;
      }
      // #605 §3.11: explicit availability overlap ahead of unset grids.
      if (availActive) {
        const availDelta =
          availabilityRank(matchTutorAvailability(a.availability_grid, availPick)) -
          availabilityRank(matchTutorAvailability(b.availability_grid, availPick));
        if (availDelta !== 0) return availDelta;
      }
      // Issue #658 §2.2: with a status pick active, exact matches rank ahead
      // of legacy bundled profiles pulled in by the FT/PT backfill, before
      // the regular experience/rate ordering.
      if (statusFilters.length > 0) {
        const rankDelta =
          tutorStatusFilterRank(a.tutor_status, statusFilters) -
          tutorStatusFilterRank(b.tutor_status, statusFilters);
        if (rankDelta !== 0) return rankDelta;
      }
      if (sort === "price_asc")
        return (
          getTutorBaseRate(a) - getTutorBaseRate(b) || a.tutor_code.localeCompare(b.tutor_code)
        );
      if (sort === "price_desc")
        return (
          getTutorBaseRate(b) - getTutorBaseRate(a) || a.tutor_code.localeCompare(b.tutor_code)
        );
      // Matching SOP (team meeting, 27 Nov 2026): fast responders, then
      // Hong Kong time, then experience. Ordering only, never a filter.
      return compareRecommended(a, b, getTutorBaseRate);
    });
  }, [
    tutors,
    tier,
    isKindergartenTier,
    isUniversityTier,
    isPrimarySecondaryTier,
    categoryFilter,
    subjectFilter,
    extraSubjectFilters,
    subjectMatchAll,
    availActive,
    availPick,
    fitWindows,
    fitScores,
    learner,
    learnerActive,
    effectiveStationFilter,
    modeFilter,
    genderFilter,
    statusFilters,
    verifiedOnly,
    senOnly,
    senCategoryFilters,
    universityFilter,
    highSchoolFilter,
    majorFilter,
    fieldFilter,
    kindergartenToggles,
    tagFilter,
    gradeFilter,
    languageFilters,
    experienceMin,
    draft.q,
    draft.min_price,
    draft.max_price,
    draft.sort,
  ]);

  // #894: the first tutor above the stated budget (within the HK$50 flex).
  const firstFlexPrice =
    draft.max_price !== undefined
      ? filtered.findIndex((tut) => priceFit(getTutorBaseRate(tut), draft.max_price) === "flex")
      : -1;

  // #659: partial and unscored tutors sit under a divider, never hidden.
  const firstPartialFit =
    fitWindows && draft.sort !== "price_asc" && draft.sort !== "price_desc"
      ? filtered.findIndex((tut) => (fitScores.get(tut.id) ?? -1) < FULL_FIT)
      : -1;

  // Issue #130: when the pedigree filters alone zero out the results, show a
  // friendly empty state plus a fallback list of elite-pedigree tutors instead
  // of the generic "no matches" block.
  const educationFiltered =
    universityFilter !== "" || highSchoolFilter !== "" || majorFilter !== "";
  const fallbackTutors = useMemo(() => {
    if (!educationFiltered || filtered.length > 0) return [];
    return tutors
      .filter((tut) =>
        isElitePedigree({
          undergradUniversity: tut.undergrad_university,
          postgradUniversity: tut.postgrad_university,
          secondarySchool: tut.secondary_school,
        }),
      )
      .slice(0, 6);
  }, [educationFiltered, filtered.length, tutors]);

  // Issue #102: batched engagement summaries for every rendered card (main
  // grid + pedigree fallback), one RPC call; the card renders demand /
  // parent-favorite badges only above the #102/#151 thresholds.
  const engagementTutorIds = useMemo(
    () => [...filtered.map((tut) => tut.id), ...fallbackTutors.map((tut) => tut.id)],
    [filtered, fallbackTutors],
  );
  const { data: engagementSummaries } = useTutorEngagementSummaries(engagementTutorIds);

  const { compareIds, compareTutors, toggleCompare, compareOpen, setCompareOpen, clearCompare } =
    useTutorCompare(tutors);

  const clearAll = () => {
    setDraft({});
    navigate({ search: {} as SearchState });
  };

  // Issue #190: switching tier resets the vertical-specific filters (each tab
  // renders its own) and navigates immediately; q/subject and the generic
  // filters survive.
  const setTier = (next: AcademicTier) => {
    if (next === tier) return;
    const patch = tierSwitchPatch(next);
    setDraftParam(patch);
    applySearch(patch);
  };

  const openTutorDetail = (tutorCode: string) => {
    // #563: the profile's similar-tutors rail honours the active search.
    rememberSimilarContext(tutorCode, similarFiltersFromSearch(draft));
    navigate({ to: "/tutors/$tutorCode", params: { tutorCode } });
  };

  // Issue #190: per-tier empty-state copy for the generic SearchX block.
  const tierEmptyTitleKey =
    tier === "kindergarten"
      ? "directory.empty_kindergarten_title"
      : tier === "university"
        ? "directory.empty_university_title"
        : "directory.empty_primary_secondary_title";
  const tierEmptyDescKey =
    tier === "kindergarten"
      ? "directory.empty_kindergarten_desc"
      : tier === "university"
        ? "directory.empty_university_desc"
        : "directory.empty_primary_secondary_desc";

  const hotlineUrl = buildTutorWhatsAppUrl(whatsappNumber, "");

  // Issue #217: tags used by 3+ tutors become search suggestions under the
  // result count; clicking a card tag filters by that tag.
  const popularTags = useMemo(() => popularProfileTags(tutors), [tutors]);

  const applySearch = (override?: Partial<SearchState>) => {
    trackSiteEvent("explore_search_used");
    const next = { ...draft, ...override };
    navigate({
      search: {
        ...next,
        station: next.mode === "in_person" ? next.station : undefined,
      },
    });
  };

  const compactSegments = useTutorsCompactSegments(draft);

  // #605 AC8: chips for the APPLIED search; removing one navigates at once.
  const activeChips = buildActiveFilterChips(search, t);
  const removeChip = (patch: Partial<SearchState>) => navigate({ search: { ...search, ...patch } });

  // #131: Tutors | Study Materials directory tab.
  const directoryView = search.view === "materials" ? "materials" : "tutors";
  const setDirectoryView = (next: "tutors" | "materials") => {
    // #771 §2.4: the shared academic filters (curriculum, subject, #tag,
    // keyword) survive Tutors ↔ Notes; tutor-only filters (status,
    // availability, rate, mode) stay on the Tutors side.
    const shared = {
      category: search.category,
      subject: search.subject,
      subjects_extra: search.subjects_extra,
      tag: search.tag,
      q: search.q,
    };
    navigate({
      search: next === "materials" ? { view: "materials", ...shared } : { ...shared },
    });
  };

  return (
    <SearchGroupProvider>
      {/* Issue #397: once-only parent/student coach-mark tour. */}
      <ParentCoachTour ready={!isLoading && directoryView === "tutors" && filtered.length > 0} />
      <div className="flex min-h-screen flex-col bg-background">
        <SiteHeader
          merged
          centerSlot={<CompactSearchPill segments={compactSegments} icon="/nav-find.png" />}
        />
        <main className="flex-1">
          <section
            className={cn(
              "border-b border-border bg-[color:var(--surface-header)] lg:border-b-0",
              // #605: Marketplace keeps a compact title so listings sit above the fold.
              directoryView === "materials"
                ? "pt-5 pb-3 sm:pt-8 sm:pb-5"
                : "pt-10 pb-6 sm:pt-12 sm:pb-8",
            )}
          >
            <div className="mx-auto max-w-[1536px] px-4 sm:px-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1
                    className={cn(
                      "font-bold tracking-tight text-[color:var(--ink)]",
                      directoryView === "materials"
                        ? "text-2xl sm:text-4xl"
                        : "text-4xl sm:text-5xl",
                    )}
                  >
                    {directoryView === "materials"
                      ? t("materials.directory_title")
                      : t("directory.hero_title")}
                  </h1>
                  <p
                    className={cn(
                      "mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base",
                      directoryView === "materials" && "mt-1 hidden sm:block",
                    )}
                  >
                    {directoryView === "materials"
                      ? t("materials.directory_subtitle")
                      : t("directory.hero_subtitle")}
                  </p>
                </div>
                {/* #605 / #557 M2: no Tutors | Marketplace toggle on the
                    Marketplace (the header tabs / Explore pill switch). */}
                {directoryView === "tutors" ? (
                  <div data-tour="parent-shop" className="pt-2">
                    <DirectoryToggle active={directoryView} onChange={setDirectoryView} />
                  </div>
                ) : null}
              </div>
              {directoryView === "tutors" ? (
                <div data-tour="parent-search">
                  <ScheduleSyncContext.Provider value={scheduleSyncValue}>
                    <TutorsSearchMobile
                      className="mt-7"
                      draft={draft}
                      onDraftChange={setDraftParam}
                      onApply={applySearch}
                      onClear={clearAll}
                      tier={tier}
                      onTierChange={setTier}
                      allPrices={tutors.map((tutor) => getTutorBaseRate(tutor))}
                      educationValues={educationValues}
                      defaultOverlayOpen={search.open === true}
                      resultCount={isLoading ? undefined : filtered.length}
                      whatsappUrl={hotlineUrl || undefined}
                    />
                  </ScheduleSyncContext.Provider>
                </div>
              ) : null}
            </div>
          </section>
          {directoryView === "tutors" ? (
            <StickySearchBar>
              <div data-tour="parent-search" className="mx-auto max-w-5xl px-4 sm:px-6 py-3">
                <ScheduleSyncContext.Provider value={scheduleSyncValue}>
                  <TutorsSearchBar
                    draft={draft}
                    onDraftChange={setDraftParam}
                    onApply={applySearch}
                    onClear={clearAll}
                    tier={tier}
                    onTierChange={setTier}
                    resultCount={filtered.length}
                    allPrices={tutors.map((tutor) => getTutorBaseRate(tutor))}
                    educationValues={educationValues}
                    whatsappUrl={hotlineUrl || undefined}
                  />
                </ScheduleSyncContext.Provider>
              </div>
            </StickySearchBar>
          ) : null}
          {directoryView === "materials" ? (
            <MaterialsDirectory
              initialAcademic={{ curriculum: search.category, subject: search.subject }}
            />
          ) : (
            <section className="pt-6 pb-12 sm:pt-8">
              <div className="mx-auto max-w-[1536px] px-4 sm:px-6">
                <LearnerContextBanner onSwitch={requestOpenSearch} />
                <ActiveFilterRibbon
                  chips={activeChips}
                  onRemove={(chip) => removeChip(chip.patch as Partial<SearchState>)}
                  onClearAll={clearAll}
                />
                {/* #725: saved searches, one tap re-applies every filter. */}
                <SavedSearchStrip
                  scope="tutors"
                  className="mb-4"
                  onApply={(params) => navigate({ search: params as SearchState })}
                />
                <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {isLoading ? (
                    <Skeleton className="h-4 w-28" />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {t("directory.result_count", { count: filtered.length })}
                    </p>
                  )}
                  <SaveSearchButton
                    scope="tutors"
                    params={search}
                    label={activeChips
                      // "IB: Physics" already names the curriculum.
                      .filter(
                        (chip) =>
                          chip.key !== "category" ||
                          !activeChips.some((other) => other.key.startsWith("subject:")),
                      )
                      .slice(0, 3)
                      .map((chip) => chip.label)
                      .join(" · ")}
                  />
                  {/* Issue #217: popular-tag suggestions (3+ tutors) and the
                    active-tag chip with a one-click clear. */}
                  {tagFilter ? (
                    <button
                      type="button"
                      onClick={() => setDraftParam({ tag: "" })}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--brand-link)] bg-[color:var(--brand-link)]/10 px-3 py-1 text-xs font-medium text-[color:var(--ink)] transition-colors hover:bg-[color:var(--brand-link)]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]"
                    >
                      <Hash className="h-3 w-3" aria-hidden="true" />
                      {tagFilter}
                      <span aria-hidden="true" className="text-[color:var(--ink)]/50">
                        ×
                      </span>
                    </button>
                  ) : null}
                  {/* #894 AC9: tag UX is parked on Explore; the popular-tag
                    row stays off (data and ?tag= back-compat are kept). */}
                  {SHOW_EXPLORE_TAGS && popularTags.length > 0 ? (
                    <div className="ml-auto flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">
                        {t("directory.popular_tags")}
                      </span>
                      {popularTags.map((item) => (
                        <button
                          key={item.tag}
                          type="button"
                          onClick={() => {
                            setDraftParam({ tag: item.tag });
                            applySearch({ tag: item.tag });
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:border-[color:var(--brand-link)] hover:text-[color:var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]"
                        >
                          <Hash className="h-3 w-3" aria-hidden="true" />
                          {item.tag}
                          <span aria-hidden="true">·</span>
                          <span>{item.count}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                {scheduleFit.sync ? (
                  <div className="mb-6">
                    <ScheduleSyncPanel sync={scheduleFit.sync} collapsible />
                  </div>
                ) : null}

                {isLoading && (
                  <TutorCardsSkeleton
                    count={8}
                    className="grid gap-6 md:grid-cols-2 lg:grid-cols-3"
                  />
                )}

                {!isLoading && filtered.length === 0 && educationFiltered && (
                  <div className="rounded-sm border border-border bg-card p-8 text-center sm:p-12">
                    <GraduationCap
                      className="mx-auto mb-4 h-6 w-6 text-[color:var(--muted-foreground)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h2 className="mt-4 text-xl font-bold tracking-tight text-[color:var(--ink)] sm:text-2xl">
                      {t("directory.empty_edu_title")}
                    </h2>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                      {t("directory.empty_edu_desc")}
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-3">
                      <Button variant="outline" onClick={clearAll}>
                        {t("directory.empty_edu_clear")}
                      </Button>
                    </div>
                    {fallbackTutors.length > 0 && (
                      <div className="mt-8 text-left">
                        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                          {fallbackTutors.map((tut: Tutor) => {
                            const inquiry = getTutorInquiryAction(
                              tut,
                              whatsappNumber,
                              i18n.language,
                              { ...inquirySearch, rate: getTutorBaseRate(tut) },
                            );
                            return (
                              <PublicTutorCard
                                key={tut.id}
                                tutor={tut}
                                engagement={engagementSummaries?.get(tut.id) ?? null}
                                socialProof={socialProofForTutor(
                                  socialProofById,
                                  slotsLeftById,
                                  tut.id,
                                )}
                                priceSuffix={t("featured.per_hour")}
                                onOpen={openTutorDetail}
                                footerAction={
                                  <>
                                    <TutorSaveButton tutorId={tut.id} compact />
                                    {inquiry.kind === "status" ? (
                                      <span className="inline-flex h-9 items-center rounded-sm bg-[color:var(--ink)]/[0.06] px-4 text-[13px] font-bold text-[color:var(--ink)]">
                                        {inquiry.label}
                                      </span>
                                    ) : (
                                      <Button
                                        asChild
                                        className="h-9 rounded-sm bg-[color:var(--surface-invert)] px-4 text-[13px] font-bold text-[color:var(--surface-invert-fg)] hover:bg-[color:var(--surface-invert-hover)]"
                                      >
                                        <a
                                          href={inquiry.href}
                                          target="_blank"
                                          rel="noreferrer"
                                          onClick={(event) => event.stopPropagation()}
                                          onClickCapture={() => {
                                            // Issue #102: fire-and-forget; never
                                            // blocks or alters the CTA itself.
                                            void trackTutorEvent(tut.id, "inquiry_click");
                                          }}
                                        >
                                          {inquiry.label}
                                        </a>
                                      </Button>
                                    )}
                                  </>
                                }
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!isLoading && filtered.length === 0 && !educationFiltered && (
                  <div className="rounded-sm border border-border bg-card p-8 text-center sm:p-12">
                    <SearchX
                      className="mx-auto mb-4 h-6 w-6 text-[color:var(--muted-foreground)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h2 className="mt-4 text-xl font-bold tracking-tight text-[color:var(--ink)] sm:text-2xl">
                      {t(tierEmptyTitleKey)}
                    </h2>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                      {t(tierEmptyDescKey)}
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-3">
                      <Button variant="outline" onClick={clearAll}>
                        {t("directory.empty_clear")}
                      </Button>
                      {hotlineUrl ? (
                        <Button asChild variant="ghost">
                          <a href={hotlineUrl} target="_blank" rel="noreferrer">
                            <WhatsAppIcon
                              className="mr-2 h-4 w-4 text-[color:var(--muted-foreground)]"
                              aria-hidden="true"
                            />
                            {t("directory.empty_whatsapp")}
                          </a>
                        </Button>
                      ) : null}
                      <Button asChild variant="solid" color="blue" className="font-bold">
                        {/* #751: nobody matched these filters, so the request
                            keeps them instead of starting blank. */}
                        <Link
                          to="/case-request"
                          search={{
                            req_curriculum: inquirySearch.curriculum ?? undefined,
                            req_subject: inquirySearch.subjects[0] ?? undefined,
                            req_mode: caseRequestMode(inquirySearch.mode),
                          }}
                        >
                          {t("directory.empty_case")}
                        </Link>
                      </Button>
                    </div>
                  </div>
                )}

                {!isLoading && filtered.length > 0 && (
                  <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {filtered.map((tut: Tutor, index: number) => {
                      const inquiry = getTutorInquiryAction(tut, whatsappNumber, i18n.language, {
                        ...inquirySearch,
                        rate: getTutorBaseRate(tut),
                      });
                      return (
                        <Fragment key={tut.id}>
                          {index === firstFlexPrice ? (
                            <div className="col-span-full flex items-center gap-3 text-xs font-semibold text-muted-foreground">
                              <span className="h-px flex-1 bg-border" aria-hidden />
                              {t("explore_search.price_flex_divider")}
                              <span className="h-px flex-1 bg-border" aria-hidden />
                            </div>
                          ) : null}
                          {index === firstPartialFit ? (
                            <div className="col-span-full flex items-center gap-3 text-xs font-semibold text-muted-foreground">
                              <span className="h-px flex-1 bg-border" aria-hidden />
                              {t("schedule_fit.partial_divider")}
                              <span className="h-px flex-1 bg-border" aria-hidden />
                            </div>
                          ) : null}
                          <PublicTutorCard
                            key={tut.id}
                            tutor={tut}
                            engagement={engagementSummaries?.get(tut.id) ?? null}
                            socialProof={socialProofForTutor(
                              socialProofById,
                              slotsLeftById,
                              tut.id,
                            )}
                            priceSuffix={t("featured.per_hour")}
                            onOpen={openTutorDetail}
                            onCompareToggle={() => toggleCompare(tut)}
                            scheduleFit={fitScores.get(tut.id)}
                            compareSelected={compareIds.includes(tut.id)}
                            // #894 AC9: grey # chips are hidden on Explore cards.
                            hideTags
                            // Issue #397: the parent tour spotlights the first card.
                            tourId={index === 0 ? "parent-card" : undefined}
                            footerAction={
                              <>
                                <TutorSaveButton
                                  tutorId={tut.id}
                                  compact
                                  dataTour={index === 0 ? "parent-save" : undefined}
                                />
                                <Button
                                  asChild
                                  className="h-9 rounded-sm bg-[color:var(--surface-invert)] px-4 text-[13px] font-bold text-[color:var(--surface-invert-fg)] hover:bg-[color:var(--surface-invert-hover)]"
                                >
                                  <a
                                    href={inquiry.href}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(event) => event.stopPropagation()}
                                    onClickCapture={() => {
                                      // Issue #102: fire-and-forget; never blocks
                                      // or alters the CTA itself.
                                      void trackTutorEvent(tut.id, "inquiry_click");
                                    }}
                                  >
                                    {inquiry.label}
                                  </a>
                                </Button>
                              </>
                            }
                          />
                        </Fragment>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}
        </main>
        <SiteFooter />
        {compareTutors.length > 0 && !compareOpen ? (
          <CompareBar
            selectedTutors={compareTutors}
            onOpenCompare={() => setCompareOpen(true)}
            onClear={clearCompare}
          />
        ) : null}
        <CompareDialog
          open={compareOpen}
          onOpenChange={setCompareOpen}
          tutors={compareTutors}
          whatsappNumber={whatsappNumber}
        />
      </div>
    </SearchGroupProvider>
  );
}
