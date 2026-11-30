import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { formatPostedAgo } from "@/lib/relative-time";
import { commitDraftToSearch, FILTER_URL_COMMIT_MS } from "@/features/search/draft-commit";
import {
  canonicalUrl,
  currentSeoLocale,
  localeLinks,
  localizedMeta,
  pickCopy,
} from "@/features/i18n/seo";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Check,
  Hash,
  Inbox,
  SearchX,
  Share2,
  Sparkles,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { PageContainer } from "@/components/layout/PageContainer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { CaseRequestForm } from "@/features/cases/CaseRequestForm";
import { CaseSaveButton } from "@/features/cases/saved-cases";
import { hourlyRangeLabel } from "@/features/tutors/availability-grid-model";
import {
  CasesSearchBar,
  CasesSearchMobile,
  useCasesCompactSegments,
} from "@/components/search/cases-search";
import {
  CompactSearchPill,
  SearchGroupProvider,
  StickySearchBar,
} from "@/components/search/sticky-search-group";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import {
  CaseCompareBar,
  CaseCompareDialog,
  CaseCompareToggle,
  useCaseCompare,
} from "@/features/cases/compare-cases";
import {
  CaseCap57Chip,
  CaseChipRow,
  CaseFeePill,
  CaseIdentityRow,
  CaseLogisticsLine,
  CaseStudentsRow,
  CaseTypeBadge,
  caseLogisticsParts,
  caseRateText,
  useCaseTitles,
} from "@/features/cases/case-card";
import { caseBudgetForTutor } from "@/features/cases/display";
import { useDisplayCurrency } from "@/features/currency/display-currency-context";
import { useTutorDisplayCurrency } from "@/features/currency/tutor-currency";
import { shareOrCopy } from "@/lib/share";
import { normalizeProfileTag } from "@/features/tutors/profile-tags";
import {
  matchesCaseFilters,
  getSelectedCaseTags,
  parseCaseBackgroundParam,
  parseCaseFeeParam,
  parseCaseGenderParam,
  parseCaseLanguageParam,
  parseCaseModeParam,
  parseCaseRateParam,
  parseCaseTagsParam,
} from "@/features/cases/case-filters";
import {
  CASE_TYPES,
  caseTypeLabelKey,
  parseCaseTypeParam,
  type CaseType,
} from "@/features/cases/case-type";
import { cn } from "@/lib/utils";
import { parseTierParam } from "@/features/tutors/search-tiers";
import {
  joinAvailParam,
  parseAvailBands,
  parseAvailDate,
  parseAvailDays,
  parseAvailMode,
} from "@/features/tutors/availability-filter";
import type { AcademicTier } from "@/features/tutors/verticals";
import { getPublicCaseBoard, type PublicCaseBoardItem } from "@/lib/cases.functions";
import { useAuth } from "@/features/auth/useAuth";
import { rankCasesByFit } from "@/features/cases/schedule-fit";
import { isMatchProfileComplete, sortCasesByBestMatch } from "@/features/cases/case-best-match";
import { useTutorMatchProfile } from "@/features/cases/use-tutor-match-profile";
import { ScheduleFitBadge, ScheduleSyncPanel } from "@/features/cases/schedule-fit-ui";
import { useTutorScheduleSync } from "@/features/cases/use-schedule-fit";
import {
  listMyAppliedCaseCodes,
  myAppliedCasesQueryKey,
} from "@/features/cases/applications.functions";
import { SaveSearchButton, SavedSearchStrip } from "@/components/search/saved-search-ui";
import { withSafetyAttestationGate } from "@/features/trust/safety-attestation-gate";

/**
 * QA 2026-11-30: the params the board's search bar owns. Everything else on
 * `CaseBoardSearch` (post, open, tutor, req_curriculum, req_subject, req_time,
 * tag) is navigation intent from a link, never something the filters write.
 */
const BOARD_FILTER_KEYS = [
  "q",
  "category",
  "district",
  "type",
  "tier",
  "subject",
  "mode",
  "fee",
  "rate_min",
  "rate_max",
  "background",
  "gender",
  "language",
  "sen",
  "tags",
  "avail_days",
  "avail_bands",
  "avail_mode",
  "avail_date_from",
  "avail_date_to",
] as const;

/** Issue #423 ship-order 5: every board filter lives on the URL so chip
 * links (?tag=/q=) and the advanced-filters dialog share one state. */
type CaseBoardSearch = {
  post?: true;
  q?: string;
  category?: string;
  district?: string;
  tag?: string;
  open?: true;
  // #709: a Notes-surface "Request 1-on-1 Trial" CTA lands here with the
  // author's public tutor code; the post form pre-fills it into the notes.
  tutor?: string;
  // #731: the note's curriculum / subject, pre-filled into the request form.
  req_curriculum?: string;
  req_subject?: string;
  // #768: a tapped Open cell on the tutor's public hourly grid, pre-filled
  // into the request notes ("mon".."sun" + HKT start hour 6..23).
  req_time?: string;
} & CaseBoardFiltersState;

type CaseBoardFiltersState = {
  type?: CaseType;
  tier?: AcademicTier;
  subject?: string;
  mode?: string;
  fee?: string;
  rate_min?: number;
  rate_max?: number;
  background?: string;
  gender?: string;
  language?: string;
  sen?: boolean;
  tags?: string;
  avail_days?: string;
  avail_bands?: string;
  /** #771 §2.2: schedule mode + optional HKT date range on the case board. */
  avail_mode?: "specific" | "flexible";
  avail_date_from?: string;
  avail_date_to?: string;
};

// Hover-intent prefetch target for the case board: cached data renders the
// board instantly instead of flashing the loading skeleton.
const caseBoardLoader = async ({ context }: { context: { queryClient: QueryClient } }) => {
  // Intent prefetch means this loader also runs when the Case tab is merely
  // hovered from another page; a rejection there must not replace that page
  // with the global error screen. The board's own useQuery fetches again.
  await context.queryClient
    .ensureQueryData({
      queryKey: ["cases", "board"],
      queryFn: () => getPublicCaseBoard(),
    })
    .catch(() => undefined);
};

export const Route = createFileRoute("/_authenticated/tutor-requests/")({
  loader: caseBoardLoader,
  validateSearch: (search: Record<string, unknown>): CaseBoardSearch => {
    const result: CaseBoardSearch = {};
    if (search.post === "1" || search.post === true || search.post === "true") result.post = true;
    if (typeof search.q === "string" && search.q.trim()) result.q = search.q;
    if (typeof search.category === "string" && search.category.trim())
      result.category = search.category;
    if (typeof search.district === "string" && search.district.trim())
      result.district = search.district;
    // Issue #311: tag filter shares the tutor-tag vocabulary and its
    // normalization, so ?tag=ia-review and ?tag=ia review hit the same cases.
    if (typeof search.tag === "string" && search.tag.trim())
      result.tag = normalizeProfileTag(search.tag);
    if (search.open === "1" || search.open === "true" || search.open === true) result.open = true;
    // #709: Notes-surface trial CTA pre-attach; keep the public tutor code
    // only (MM-T### per lib/tutor-code.ts — no free-form data rides the URL).
    if (typeof search.tutor === "string" && /^MM-T\d{1,6}$/i.test(search.tutor.trim()))
      result.tutor = search.tutor.trim().toUpperCase();
    // #731: short plain labels only (curriculum / subject from a note).
    if (typeof search.req_curriculum === "string" && search.req_curriculum.trim())
      result.req_curriculum = search.req_curriculum.trim().slice(0, 40);
    if (typeof search.req_subject === "string" && search.req_subject.trim())
      result.req_subject = search.req_subject.trim().slice(0, 60);
    // #768: Open-cell tap pre-fill — strictly a grid day code + HKT hour so no
    // free-form data rides the URL.
    if (typeof search.req_time === "string") {
      const match = /^(mon|tue|wed|thu|fri|sat|sun)-(\d{1,2})$/i.exec(search.req_time.trim());
      const hour = match ? Number(match[2]) : -1;
      if (match && hour >= 6 && hour <= 23) {
        result.req_time = `${match[1].toLowerCase()}-${hour}`;
      }
    }
    // Issue #423 ship-order 5: advanced filters. Absent params stay
    // undefined (never null/false) so cold URLs are never rewritten.
    const tier = parseTierParam(search.tier);
    if (tier) result.tier = tier;
    if (typeof search.subject === "string" && search.subject.trim())
      result.subject = search.subject;
    const mode = parseCaseModeParam(search.mode);
    if (mode) result.mode = mode;
    const fee = parseCaseFeeParam(search.fee);
    if (fee) result.fee = fee;
    const rateMin = parseCaseRateParam(search.rate_min);
    if (rateMin !== undefined) result.rate_min = rateMin;
    const rateMax = parseCaseRateParam(search.rate_max);
    if (rateMax !== undefined) result.rate_max = rateMax;
    const background = parseCaseBackgroundParam(search.background);
    if (background) result.background = background;
    const gender = parseCaseGenderParam(search.gender);
    if (gender) result.gender = gender;
    const caseType = parseCaseTypeParam(search.type);
    if (caseType) result.type = caseType;
    const language = parseCaseLanguageParam(search.language);
    if (language) result.language = language;
    if (search.sen === true || search.sen === "true") result.sen = true;
    const tags = parseCaseTagsParam(search.tags);
    if (tags) result.tags = tags;
    // #605 §3.11: availability picks (unknown values drop).
    const availDays = joinAvailParam(parseAvailDays(search.avail_days));
    if (availDays) result.avail_days = availDays;
    const availBands = joinAvailParam(parseAvailBands(search.avail_bands));
    if (availBands) result.avail_bands = availBands;
    // #771 §2.2: schedule mode + optional HKT date range.
    const availMode = parseAvailMode(search.avail_mode);
    if (availMode) result.avail_mode = availMode;
    const availFrom = parseAvailDate(search.avail_date_from);
    if (availFrom) result.avail_date_from = availFrom;
    const availTo = parseAvailDate(search.avail_date_to);
    if (availTo) result.avail_date_to = availTo;
    return result;
  },
  head: () => {
    const locale = currentSeoLocale();
    return {
      meta: [
        ...localizedMeta(locale, {
          title: {
            en: "Tutor Request Board, Post a Request or Apply for Cases | MatchMax",
            "zh-HK": "補習個案板, 家長免費出需求，導師申請個案 | MatchMax",
            "zh-CN": "家教需求板：家长免费发布需求，导师申请个案 | MatchMax",
          },
          description: {
            en: "Browse open tutoring cases posted by parents and students, or submit your requirements free and let qualified tutors apply for your case.",
            "zh-HK":
              "瀏覽家長及學生發佈的開放補習個案，或免費提交你的要求，讓合資格導師申請你的個案。",
            "zh-CN":
              "浏览家长和学生发布的家教需求，或免费提交你的要求，让合资格的导师申请你的个案。",
          },
        }),
        // This board sits under `_authenticated` with ssr:false: a crawler gets
        // the skeleton and then a client redirect to /auth, which is noindex.
        // Declaring it indexable is what put it in Search Console as a phantom
        // "Excluded by noindex" URL while the sitemap advertised it.
        { name: "robots", content: "noindex, follow" },
        {
          property: "og:description",
          content: pickCopy(
            {
              en: "Real tutoring requests from Hong Kong parents. Apply for a case that fits you, or post your own, free for parents.",
              "zh-HK": "真實的香港家長補習需求。申請適合你的個案，或自行發佈需求，家長完全免費。",
              "zh-CN":
                "真实的香港家长家教需求。申请适合你的家教需求，或自己发布需求——家长完全免费。",
            },
            locale,
          ),
        },
        { property: "og:url", content: canonicalUrl("/tutor-requests") },
      ],
      links: localeLinks("/tutor-requests"),
    };
  },
  component: withSafetyAttestationGate(TutorRequestsPage),
});

/**
 * Issue #423 bug 2 + section 3: the board renders ONE chip system and a
 * unified card (identity row → bilingual auto-title → 1-line logistics →
 * students → chips → neutral CTAs → fee pill + posted ago). The grey `#`
 * tag row is gone; #149 pills and #311 tags merge in case-chips.ts.
 */

// Legacy `?category=` filter key for a case's exam system.
function caseSectionKey(examSystem: string | null): string {
  const value = examSystem?.trim();
  if (!value || value === "Other") return "Other";
  if (value === "Local Primary" || value === "Int'l Primary") return "Primary School";
  return value;
}

// #552: the spacing SoT for equal-card marketplace grids. Cards stay one `1fr`
// column even with one or two items.
const BOARD_GRID_CLASS =
  "grid w-full grid-cols-1 items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3";

function CaseShareButton({ item }: { item: PublicCaseBoardItem }) {
  const { t } = useTranslation();
  const { primary } = useCaseTitles(item);
  const [isSharing, setIsSharing] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-10 w-8 shrink-0 rounded-sm border-0 bg-transparent p-0 text-[color:var(--ink)] hover:bg-[color:var(--foreground)]/[0.06] hover:text-[color:var(--ink)]"
      aria-label={t("case_board.share_case")}
      title={t("case_board.share_case")}
      disabled={isSharing}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setIsSharing(true);
        void shareOrCopy({
          title: t("tutor_requests.share_title", { title: primary, code: item.caseCode }),
          text: t("tutor_requests.share_text", { code: item.caseCode }),
          url: `${window.location.origin}/tutor-requests/${item.caseCode}`,
        }).finally(() => setIsSharing(false));
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <Share2 className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
    </Button>
  );
}

/** #81: small "Applied" pill for board cards of cases the tutor already hit
 * 1-click Apply on. Only rendered with a true prop, additive, default off. */
/** #552: All · Private · Centre · Activity / Gig, combinable with other filters. */
function CaseTypeFilter({
  value,
  onChange,
}: {
  value: CaseType | undefined;
  onChange: (type: CaseType | undefined) => void;
}) {
  const { t } = useTranslation();
  const options: { type: CaseType | undefined; label: string }[] = [
    { type: undefined, label: t("case_board.type_filter_all") },
    ...CASE_TYPES.map((type) => ({
      type,
      label: t(type === "activity" ? "case_board.type_filter_activity" : caseTypeLabelKey(type)),
    })),
  ];
  return (
    <div
      role="group"
      aria-label={t("case_board.type_filter_aria")}
      className="mt-5 flex flex-wrap gap-2"
    >
      {options.map(({ type, label }) => (
        <button
          key={label}
          type="button"
          aria-pressed={value === type}
          onClick={() => onChange(type)}
          className={cn(
            "inline-flex h-9 items-center rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]",
            value === type
              ? "border-[color:var(--surface-invert)] bg-[color:var(--surface-invert)] text-[color:var(--surface-invert-fg)]"
              : "border-border bg-[color:var(--surface)] text-[color:var(--ink)] hover:border-[color:var(--foreground)]/25",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function CaseAppliedPill() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
      <Check className="h-3 w-3" aria-hidden="true" />
      {t("caseApplications.applied", { defaultValue: "Applied" })}
    </span>
  );
}

function CaseCard({
  item,
  applied = false,
  fitScore,
  profileMatch,
}: {
  item: PublicCaseBoardItem;
  applied?: boolean;
  /** #660: Schedule Fit Score for the signed-in tutor; absent shows no badge. */
  fitScore?: number;
  /** #699: profile-fit score when the case matches the tutor's profile. */
  profileMatch?: number;
}) {
  const { t, i18n } = useTranslation();
  const { primary, secondary } = useCaseTitles(item);
  // Issue #113/#423: tutors quoting in another currency see the converted
  // rate first; an empty string (both bounds blank) omits the rate entirely
  //, never "HK$?".
  const tutorCurrency = useTutorDisplayCurrency();
  const { rates: fxRates } = useDisplayCurrency();
  const budget = caseBudgetForTutor(item, tutorCurrency, fxRates, item.rateUnit);
  const rateHkd = caseRateText(item);
  const logisticsParts = caseLogisticsParts(item);
  const postedAgo = formatPostedAgo(item.boardPublishedAt ?? item.createdAt, i18n.language);
  return (
    <li className="mm-case-card relative flex h-full w-full min-w-0 flex-col rounded-2xl p-5">
      {/* Identity row, trust pills ONLY with real data; there is NO parent
          rating today, so nothing fabricated renders (precedent #151).
          Centre cases swap in the verified-org identity (#412/#423). */}
      <div className="flex h-7 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <CaseTypeBadge item={item} />
          <CaseIdentityRow item={item} />
        </div>
        {item.startTiming === "asap" ? (
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[color:var(--warning)]/15 px-1.5 py-0.5 text-xs font-bold text-[#a16207] dark:text-[color:var(--warning)]">
            <CalendarClock className="h-3 w-3" aria-hidden="true" />
            {t("case_board.badge_asap")}
          </span>
        ) : null}
      </div>

      {/* Bilingual structured auto-title (#411 pattern): locale-primary
          line + the parallel line; legacy title is the fallback only. */}
      <Link
        to="/tutor-requests/$caseCode"
        params={{ caseCode: item.caseCode }}
        className="mt-2 block min-w-0"
      >
        <h3 className="truncate text-base font-bold text-[color:var(--ink)]">{primary}</h3>
        {secondary ? <p className="truncate text-sm text-muted-foreground">{secondary}</p> : null}
      </Link>

      {/* #699: badge only on strong profile fits (subject + stage + curriculum). */}
      {profileMatch ? (
        <span className="mt-2 inline-flex w-fit items-center gap-1 rounded-full border border-[color:var(--brand-link)]/40 bg-[color:var(--brand-link)]/10 px-2.5 py-0.5 text-xs font-bold text-[color:var(--ink)]">
          <Sparkles className="h-3 w-3 text-[color:var(--brand-link)]" aria-hidden="true" />
          {t("case_best_match.badge")}
          <span className="font-semibold text-muted-foreground">
            · {t("case_best_match.fit_pct", { n: profileMatch })}
          </span>
        </span>
      ) : null}

      {/* #660: same badge family and formula as the parent Tutor Search. */}
      {fitScore ? (
        <div className="mt-2 space-y-1">
          <ScheduleFitBadge kind="fit" score={fitScore} />
          {item.scheduleMode === "specific" && item.scheduleSlots.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("schedule_fit.explain_fit", { n: fitScore })}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* 1-line logistics row. */}
      <CaseLogisticsLine parts={logisticsParts} className="mt-2 [&>span]:w-full [&>span]:min-w-0" />
      {/* Dedicated rate line (#113): converted figure bold + original HKD in
          parens for non-HKD tutors; plain HKD rate otherwise. GLM round-2
          blocker, the logistics line no longer carries the rate. */}
      {budget.primary ? (
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          <span className="font-semibold text-[color:var(--ink)]">{budget.primary}</span> (
          {budget.original})
        </p>
      ) : rateHkd ? (
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{rateHkd}</p>
      ) : null}

      <div className="mt-1">
        <CaseStudentsRow item={item} />
      </div>

      {/* Permanent Cap.57 chip on centre cards (#412). */}
      {item.centre ? (
        <div className="mt-1.5 min-w-0">
          <CaseCap57Chip />
        </div>
      ) : null}

      <div className="mb-3 mt-2 min-h-[1.75rem]">
        <CaseChipRow item={item} />
      </div>

      {/* Footer: neutral CTAs (tutor-card parity) + fee-rule pill + posted. */}
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex min-w-0 items-center gap-0.5">
          <CaseCompareToggle caseId={item.id} />
          <CaseShareButton item={item} />
          <CaseSaveButton caseId={item.id} compact />
          <Link
            to="/tutor-requests/$caseCode"
            params={{ caseCode: item.caseCode }}
            className="group ml-1 flex shrink-0 items-center gap-1 text-sm font-semibold text-[color:var(--ink)] hover:underline"
          >
            {t("case_board.view_details")}
            <ArrowRight
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-4">
        <div className="flex shrink-0 items-center gap-1.5">
          <CaseFeePill packageType={item.packageType} />
          {/* Issue #81: 1-click Apply receipt on the card itself. */}
          {applied ? <CaseAppliedPill /> : null}
        </div>
        <span className="min-w-0 truncate text-right text-xs text-muted-foreground">
          {t("case_board.posted_ago", { ago: postedAgo })}
        </span>
      </div>
    </li>
  );
}

function ListSkeleton({ cards }: { cards: number }) {
  return (
    <ul className={BOARD_GRID_CLASS}>
      {Array.from({ length: cards }).map((_, i) => (
        <li key={i} className="flex flex-col gap-2 rounded-xl border border-border p-4">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-5 w-40 max-w-full" />
          <Skeleton className="h-3 w-56 max-w-full" />
          <Skeleton className="h-6 w-full" />
          <div className="flex items-center justify-between gap-2 pt-2">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-3 w-14" />
          </div>
        </li>
      ))}
    </ul>
  );
}

const NOTICE_DISMISSED_KEY = "mm-case-request-notice-dismissed";

function TutorRequestsPage() {
  const { t } = useTranslation();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/tutor-requests/" });
  const initialPost = search.post;
  // #768: an Open-cell tap on the tutor's hourly grid rides in as req_time
  // ("day-hour", HKT) and lands in the request notes alongside any #709 tutor
  // pre-attach. No instant-book — the request still waits for tutor confirm.
  const timePrefill = search.req_time
    ? t("case_request.notes_time_prefill", {
        slot: `${t(`profile.grid_day_${search.req_time.split("-")[0]}`)} ${hourlyRangeLabel(
          Number(search.req_time.split("-")[1]),
        )}`,
      })
    : undefined;
  const tutorPrefill = search.tutor
    ? t("case_request.notes_tutor_prefill", { code: search.tutor })
    : undefined;
  const prefillNote = [tutorPrefill, timePrefill].filter(Boolean).join(" ") || undefined;
  const [draft, setDraft] = useState<CaseBoardSearch>({ ...search });
  const [formOpen, setFormOpen] = useState(Boolean(initialPost));
  const [noticeOpen, setNoticeOpen] = useState(false);
  const formSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft({ ...search });
  }, [search]);

  const setDraftParam = (patch: Partial<CaseBoardSearch>) => {
    setDraft((prev) => {
      const next: CaseBoardSearch = { ...prev, ...patch };
      (Object.keys(next) as (keyof CaseBoardSearch)[]).forEach((key) => {
        const value = next[key];
        if (
          value === "" ||
          value === undefined ||
          (typeof value === "number" && Number.isNaN(value))
        )
          delete next[key];
      });
      return next;
    });
  };

  // QA 2026-11-30: same contract as the tutor directory — the board filters from
  // `draft` and now writes it to the URL once it settles, so the pill, the
  // results, the URL and a shared link all describe one search.
  const searchRef = useRef(search);
  const navigateRef = useRef(navigate);
  useEffect(() => {
    searchRef.current = search;
    navigateRef.current = navigate;
  }, [search, navigate]);
  useEffect(() => {
    const { next, changed } = commitDraftToSearch(searchRef.current, draft, BOARD_FILTER_KEYS);
    if (!changed) return;
    const timer = setTimeout(() => {
      void navigateRef.current({ search: next, replace: true });
    }, FILTER_URL_COMMIT_MS);
    return () => clearTimeout(timer);
  }, [draft]);

  const applySearch = (override?: Partial<CaseBoardSearch>) => {
    const next = { ...draft, ...override };
    navigate({
      search: {
        post: initialPost,
        q: next.q,
        category: next.category,
        district: next.district,
        // Issue #311: keep the active tag filter when the search bar is
        // applied, tag ANDs with the rest; multi-tag picks come from the
        // advanced draft.
        tag: search.tag,
        // Issue #423 ship-order 5: advanced filters ride the same draft.
        tier: next.tier,
        subject: next.subject,
        mode: next.mode,
        fee: next.fee,
        rate_min: next.rate_min,
        rate_max: next.rate_max,
        background: next.background,
        gender: next.gender,
        language: next.language,
        sen: next.sen,
        tags: next.tags,
        // #552: the type row lives outside the search draft.
        type: search.type,
      },
    });
  };

  const clearSearch = () => {
    setDraft({});
    navigate({ search: { post: initialPost } });
  };

  const { data } = useQuery({
    queryKey: ["cases", "board"],
    queryFn: () => getPublicCaseBoard(),
  });
  const cases = useMemo(() => data?.items ?? [], [data]);
  const isLoading = !data;

  // Issue #81: one fetch of the signed-in tutor's applied case codes, so the
  // board cards can show the small Applied pill. Guests / non-tutors: [].
  const { user } = useAuth();
  const { data: myAppliedCaseCodes } = useQuery({
    queryKey: myAppliedCasesQueryKey,
    queryFn: () => listMyAppliedCaseCodes(),
    enabled: Boolean(user),
  });
  const appliedCodes = useMemo(() => new Set(myAppliedCaseCodes ?? []), [myAppliedCaseCodes]);

  // #660: matched by default when the tutor has schedule data. Show All and
  // slot edits last for this session and never touch Case Manager.
  const scheduleFit = useTutorScheduleSync();
  const [matchedToSchedule, setMatchedToSchedule] = useState(true);
  const [fitEditing, setFitEditing] = useState(false);

  const searchedCases = useMemo(() => {
    const query = (search.q ?? "").trim().toLowerCase();
    // Issue #311: ?tag= is an exact-match filter on the case's stored tags,
    // mirroring the /tutors tag filter.
    const tagFilter = search.tag ? normalizeProfileTag(search.tag) : "";
    return cases.filter((item) => {
      if (search.category && caseSectionKey(item.examSystem) !== search.category) return false;
      if (search.district && item.district !== search.district) return false;
      if (tagFilter && !(item.tags ?? []).includes(tagFilter)) return false;
      // Issue #423 ship-order 5: the advanced filters (tier/subject/mode/
      // fee/rate/background/gender/language/SEN) plus the multi-tag AND.
      if (!matchesCaseFilters(item, search)) return false;
      if (query) {
        const haystack = [
          item.title,
          item.description ?? "",
          ...item.subjects,
          item.district ?? "",
          item.examSystem ?? "",
          ...item.tags,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [cases, search]);

  const { compareCases, compareOpen, setCompareOpen, clearCompare } = useCaseCompare(cases);

  // Auto-show the Klarna-style notice sheet on load unless permanently dismissed.
  useEffect(() => {
    if (!initialPost && window.localStorage.getItem(NOTICE_DISMISSED_KEY) !== "1") {
      setNoticeOpen(true);
    }
  }, [initialPost]);

  const openForm = () => {
    setFormOpen(true);
    window.requestAnimationFrame(() => {
      const el = formSectionRef.current;
      if (!el) return;
      // The form opens directly under the header CTA; only scroll when it
      // isn't already comfortably in view (notice sheet, empty-board CTA).
      const headerHeight =
        document.querySelector<HTMLElement>("[data-site-header]")?.offsetHeight ?? 72;
      const top = el.getBoundingClientRect().top;
      if (top >= headerHeight && top <= window.innerHeight - 240) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const {
    items: fitRankedCases,
    scores: caseFitScores,
    zeroFit,
  } = useMemo(
    () => rankCasesByFit(searchedCases, scheduleFit.open, matchedToSchedule),
    [searchedCases, scheduleFit.open, matchedToSchedule],
  );

  // #699: "Best Match for You" for signed-in tutors (soft order + badge).
  // Schedule match (#660), when on, stays the primary order.
  const tutorMatch = useTutorMatchProfile();
  const [caseSort, setCaseSort] = useState<"best" | "latest">("best");
  const profileComplete = isMatchProfileComplete(tutorMatch.profile);
  const { items: filteredCases, matches: caseMatches } = useMemo(() => {
    const ranked = sortCasesByBestMatch(fitRankedCases, tutorMatch.profile);
    if (caseSort !== "best" || !profileComplete) {
      return { items: fitRankedCases, matches: ranked.matches };
    }
    const scheduleActive = Boolean(scheduleFit.sync) && matchedToSchedule;
    if (!scheduleActive) return ranked;
    // Schedule Fit first (#660), best profile match within the same fit.
    const position = new Map(fitRankedCases.map((item, index) => [item.id, index]));
    const items = [...fitRankedCases].sort(
      (a, b) =>
        (caseFitScores.get(b.id) ?? 0) - (caseFitScores.get(a.id) ?? 0) ||
        (ranked.matches.get(b.id)?.score ?? 0) - (ranked.matches.get(a.id)?.score ?? 0) ||
        (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0),
    );
    return { items, matches: ranked.matches };
  }, [
    fitRankedCases,
    caseFitScores,
    tutorMatch.profile,
    caseSort,
    profileComplete,
    scheduleFit.sync,
    matchedToSchedule,
  ]);

  const toggleForm = () => {
    if (formOpen) {
      setFormOpen(false);
      if (initialPost) {
        void navigate({ to: "/tutor-requests", search: {}, replace: true });
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      openForm();
    }
  };

  const dismissNoticePermanently = () => {
    window.localStorage.setItem(NOTICE_DISMISSED_KEY, "1");
    setNoticeOpen(false);
  };

  // Issue #423: the board is one flat card grid (wireframe), the exam-system
  // sections are gone; `?category=` still filters by curriculum.
  const hasActiveFilters = Boolean(
    search.q ||
    search.category ||
    search.district ||
    search.tag ||
    search.tags ||
    search.tier ||
    search.subject ||
    search.mode ||
    search.fee ||
    search.rate_min !== undefined ||
    search.rate_max !== undefined ||
    search.background ||
    search.gender ||
    search.language ||
    search.sen ||
    search.avail_days ||
    search.avail_bands ||
    search.avail_mode ||
    search.avail_date_from ||
    search.type,
  );

  // Issue #311/#423: every active requirement tag (single ?tag= + the
  // multi-tag advanced picks), one click to remove each.
  const activeTags = [
    ...(search.tag ? [search.tag] : []),
    ...getSelectedCaseTags({ tags: search.tags }).filter((tag) => tag !== search.tag),
  ];
  const removeTag = (tag: string) => {
    const remaining = getSelectedCaseTags({ tags: search.tags }).filter((value) => value !== tag);
    navigate({
      search: (prev) => ({
        ...prev,
        tag: prev.tag === tag ? undefined : prev.tag,
        tags: remaining.length > 0 ? remaining.join("||") : undefined,
      }),
    });
  };

  const compactSegments = useCasesCompactSegments(draft);

  return (
    <SearchGroupProvider>
      <div className="flex min-h-screen min-w-0 flex-col overflow-x-clip bg-[color:var(--surface-subtle)] text-foreground">
        <SiteHeader
          merged
          centerSlot={<CompactSearchPill segments={compactSegments} icon="/nav-case-board.png" />}
        />
        <main className="min-w-0 flex-1 bg-[color:var(--surface-subtle)]">
          {/* Page header with the post CTA */}
          <section className="border-b border-border bg-[color:var(--surface-header)] lg:border-b-0">
            <PageContainer width="default" className="py-10 sm:py-12">
              <Badge variant="outline" className="mb-4">
                {t("tutor_requests.badge")}
              </Badge>
              <h1 className="text-2xl font-bold tracking-tight text-[color:var(--ink)] sm:text-3xl">
                {t("tutor_requests.hero_title")}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {t("tutor_requests.hero_body")}
              </p>
              <div className="mt-6">
                <Button
                  onClick={toggleForm}
                  variant="solid"
                  color="neutral"
                  shape="pill"
                  className="h-11 px-6 font-bold"
                >
                  {formOpen ? t("tutor_requests.hide_form") : t("tutor_requests.post_cta")}
                </Button>
              </div>
              <CasesSearchMobile
                className="mt-7"
                draft={draft}
                onDraftChange={setDraftParam}
                onApply={applySearch}
                onClear={clearSearch}
                defaultOverlayOpen={search.open === true}
              />
            </PageContainer>
          </section>

          {/* Collapsible request form */}
          {formOpen ? (
            <div ref={formSectionRef} className="scroll-mt-24">
              <PageContainer width="default" className="py-10 sm:py-12">
                <div className="mb-6">
                  <h2 className="text-2xl font-bold tracking-tight text-[color:var(--ink)] sm:text-3xl">
                    {t("tutor_requests.form_title")}
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    {t("tutor_requests.form_body")}
                  </p>
                </div>
                <CaseRequestForm
                  idPrefix="tr"
                  // #709 + #768: a Notes/Order trial CTA pre-attaches the tutor
                  // code, a tapped Open grid cell pre-attaches the time — both
                  // into the request notes.
                  prefillNote={prefillNote}
                  prefillStudy={
                    search.req_curriculum || search.req_subject
                      ? {
                          curriculum: search.req_curriculum ?? null,
                          subjects: search.req_subject ? [search.req_subject] : [],
                        }
                      : undefined
                  }
                />
              </PageContainer>
            </div>
          ) : null}

          <StickySearchBar>
            <PageContainer width="default" className="py-3">
              <CasesSearchBar
                draft={draft}
                onDraftChange={setDraftParam}
                onApply={applySearch}
                onClear={clearSearch}
              />
            </PageContainer>
          </StickySearchBar>

          {/* Klarna-style notice: bottom sheet on mobile, centered modal on desktop */}
          <Dialog open={noticeOpen} onOpenChange={setNoticeOpen}>
            <DialogContent className="max-h-[92dvh] w-full max-w-full gap-0 overflow-y-auto p-0 inset-x-0 top-auto bottom-0 translate-x-0 translate-y-0 rounded-none rounded-t-3xl border-x-0 border-b-0 data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:max-w-lg sm:rounded-3xl sm:border-x sm:border-b sm:data-[state=open]:zoom-in-95 sm:data-[state=closed]:zoom-out-95 sm:data-[state=open]:slide-in-from-bottom-0 sm:data-[state=closed]:slide-out-to-bottom-0">
              <div className="flex flex-col items-stretch p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:p-8">
                <BadgeCheck
                  className="h-12 w-12 text-[color:var(--ink)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <DialogTitle className="mt-6 text-2xl font-bold tracking-tight text-[color:var(--ink)] sm:text-[28px]">
                  {t("tutor_requests.hero_title")}
                </DialogTitle>
                <DialogDescription className="mt-2 text-base leading-relaxed">
                  {t("tutor_requests.hero_body")}
                </DialogDescription>
                <div className="mt-8 flex flex-col gap-2">
                  <Button
                    onClick={() => {
                      setNoticeOpen(false);
                      openForm();
                    }}
                    variant="solid"
                    color="neutral"
                    shape="pill"
                    className="h-13 w-full text-base font-bold"
                  >
                    {t("tutor_requests.post_cta")}
                  </Button>
                  <Button
                    onClick={dismissNoticePermanently}
                    variant="ghost"
                    className="h-10 w-full text-sm text-muted-foreground"
                  >
                    {t("tutor_requests.notice_dismiss")}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* Board */}
          <section className="py-10 sm:py-12">
            <div className="mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-8">
              <div className="mb-10">
                <Badge variant="outline" className="mb-4">
                  {t("tutor_requests.badge")}
                </Badge>
                <h2 className="text-2xl font-bold tracking-tight text-[color:var(--ink)] sm:text-3xl">
                  {t("tutor_requests.board_title")}
                </h2>
                {hasActiveFilters ? (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <p className="text-sm font-semibold text-[color:var(--ink)]/70">
                      {t("tutor_requests.match_count", { count: filteredCases.length })}
                    </p>
                    {/* #725: save this case search for 1-tap reuse. */}
                    <SaveSearchButton
                      scope="cases"
                      params={search}
                      label={[
                        search.category,
                        search.subject,
                        search.district,
                        search.mode === "online"
                          ? t("search_ui.mode_online")
                          : search.mode === "in_person"
                            ? t("search_ui.mode_in_person")
                            : null,
                        search.q ? `“${search.q}”` : null,
                        search.tag ? `#${search.tag}` : null,
                      ]
                        .filter(Boolean)
                        .slice(0, 3)
                        .join(" · ")}
                    />
                  </div>
                ) : null}
                <SavedSearchStrip
                  scope="cases"
                  className="mt-4"
                  onApply={(params) => navigate({ search: params as CaseBoardSearch })}
                />
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  {t("tutor_requests.board_body")}
                </p>
                <CaseTypeFilter
                  value={search.type}
                  onChange={(type) => navigate({ search: (prev) => ({ ...prev, type }) })}
                />
                {/* #699: Best Match / Latest sort for signed-in tutors. */}
                {tutorMatch.isTutor && !tutorMatch.isLoading ? (
                  profileComplete ? (
                    <div className="mt-4 space-y-1.5">
                      <div
                        role="radiogroup"
                        aria-label={t("case_best_match.sort_label")}
                        className="inline-flex rounded-full border border-border bg-card p-1"
                      >
                        {(["best", "latest"] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={caseSort === value}
                            onClick={() => setCaseSort(value)}
                            className={cn(
                              "rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors",
                              caseSort === value
                                ? "bg-[color:var(--ink)] text-[color:var(--surface-invert-fg)]"
                                : "text-[color:var(--ink)]/70 hover:text-[color:var(--ink)]",
                            )}
                          >
                            {value === "best"
                              ? t("case_best_match.sort_best")
                              : t("case_best_match.sort_latest")}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {t("case_best_match.profile_line", {
                          value: [
                            tutorMatch.profile?.targetStudents.join(", "),
                            tutorMatch.profile?.subjects.slice(0, 4).join(", "),
                          ]
                            .filter(Boolean)
                            .join(" · "),
                        })}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-4 rounded-lg border border-border bg-[color:var(--surface-subtle)] px-3 py-2 text-sm text-[color:var(--ink)]">
                      {t("case_best_match.incomplete")}{" "}
                      <Link
                        to="/account"
                        className="font-bold text-[color:var(--brand-link)] underline-offset-4 hover:underline"
                      >
                        {t("case_best_match.incomplete_cta")}
                      </Link>
                    </p>
                  )
                ) : null}
                {/* #660: session-only schedule match; never an Airbnb "When" bar. */}
                {scheduleFit.isLoading ? (
                  <Skeleton className="mt-4 h-9 w-64 rounded-md" />
                ) : scheduleFit.sync ? (
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-[color:var(--ink)]">
                        <Checkbox
                          checked={matchedToSchedule}
                          onCheckedChange={(checked) => setMatchedToSchedule(checked === true)}
                        />
                        {t("schedule_fit.matched_pill")}
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-expanded={fitEditing}
                        onClick={() => setFitEditing((value) => !value)}
                      >
                        {t("schedule_fit.edit")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!matchedToSchedule}
                        onClick={() => setMatchedToSchedule(false)}
                      >
                        {t("schedule_fit.show_all")}
                      </Button>
                    </div>
                    {fitEditing ? (
                      <ScheduleSyncPanel
                        sync={scheduleFit.sync}
                        banner={t("schedule_fit.sync_banner_tutor")}
                      />
                    ) : null}
                    {zeroFit ? (
                      <p className="text-sm text-muted-foreground">
                        {t("schedule_fit.zero_fit_notice")}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {/* Issue #311: the active tag filters, one click each to clear. */}
                {activeTags.length > 0 ? (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {activeTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => removeTag(tag)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[color:var(--brand-link)] bg-[color:var(--brand-link)]/10 px-3 py-1 text-xs font-medium text-[color:var(--ink)] transition-colors hover:bg-[color:var(--brand-link)]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]"
                      >
                        <Hash className="h-3 w-3" aria-hidden="true" />
                        {tag}
                        <span aria-hidden="true" className="text-[color:var(--ink)]/50">
                          ×
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div>
                {isLoading ? (
                  <ListSkeleton cards={6} />
                ) : cases.length === 0 ? (
                  <div className="p-8 text-center sm:p-12">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center">
                      <Inbox
                        className="h-5 w-5 text-[color:var(--muted-foreground)]"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="mt-4 text-xl font-bold tracking-tight text-[color:var(--ink)] sm:text-2xl">
                      {t("tutor_requests.empty_title")}
                    </h3>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                      {t("tutor_requests.empty_body")}
                    </p>
                    <div className="mt-6 flex justify-center">
                      <Button
                        onClick={openForm}
                        variant="solid"
                        color="neutral"
                        shape="pill"
                        className="h-11 px-6 font-bold"
                      >
                        {t("tutor_requests.post_cta")}
                      </Button>
                    </div>
                  </div>
                ) : filteredCases.length === 0 ? (
                  <div className="p-8 text-center sm:p-12">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[color:var(--foreground)]/15 bg-[color:var(--foreground)]/[0.04]">
                      <SearchX
                        className="h-5 w-5 text-[color:var(--muted-foreground)]"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="mt-4 text-xl font-bold tracking-tight text-[color:var(--ink)] sm:text-2xl">
                      {t("tutor_requests.empty_filtered_title")}
                    </h3>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                      {t("tutor_requests.empty_filtered_body")}
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-2">
                      {/* #815 §2.10: reset just the case-type filter. */}
                      {search.type ? (
                        <Button
                          onClick={() =>
                            navigate({ search: (prev) => ({ ...prev, type: undefined }) })
                          }
                        >
                          {t("case_board.type_filter_reset")}
                        </Button>
                      ) : null}
                      <Button onClick={clearSearch} variant="outline">
                        {t("search_ui.clear_all")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <ul className={BOARD_GRID_CLASS}>
                    {filteredCases.map((item) => (
                      <CaseCard
                        key={item.id}
                        item={item}
                        applied={appliedCodes.has(item.caseCode)}
                        fitScore={caseFitScores.get(item.id)}
                        profileMatch={
                          tutorMatch.isTutor && caseMatches.get(item.id)?.matched
                            ? caseMatches.get(item.id)?.score
                            : undefined
                        }
                      />
                    ))}
                  </ul>
                )}

                <p className="mt-8 text-center text-xs text-muted-foreground sm:text-sm">
                  {t("tutor_requests.footer_note")}
                </p>
              </div>
            </div>
          </section>
          {compareCases.length > 0 && !compareOpen ? (
            <CaseCompareBar
              count={compareCases.length}
              onOpenCompare={() => setCompareOpen(true)}
              onClear={clearCompare}
            />
          ) : null}
          <CaseCompareDialog
            open={compareOpen}
            onOpenChange={setCompareOpen}
            cases={compareCases}
          />
        </main>
        <SiteFooter />
      </div>
    </SearchGroupProvider>
  );
}
