import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { trackSiteEvent } from "@/features/tracking/engagement-client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import {
  canonicalUrl,
  currentSeoLocale,
  hreflangLinks,
  localizedMeta,
  resolveMetaCopy,
} from "@/features/i18n/seo";
import { Button } from "@/components/ui/button";
import {
  CompactSearchPill,
  SearchGroupProvider,
  StickySearchBar,
} from "@/components/search/sticky-search-group";
import {
  TutorsSearchBar,
  TutorsSearchMobile,
  useTutorsCompactSegments,
  type TutorsSearchState,
} from "@/components/search/tutors-search";
import { PublicTutorCard } from "@/features/tutors/public-tutor-card";
import { TutorCardSkeleton } from "@/features/tutors/tutor-card-skeleton";
import { TutorSaveButton } from "@/features/tutors/saved-tutors";
import { HomeNotesRow } from "@/features/materials/home-notes-row";
import { HomePromoRow } from "@/features/home/home-promo-row";
import { HomeGigsRow } from "@/features/gigs/home-gigs-row";
import { CompareBar, CompareDialog, useTutorCompare } from "@/features/tutors/compare-tutors";
import { getTutorInquiryAction } from "@/features/tutors/tutor-display";
import { cn } from "@/lib/utils";
import {
  fetchPublishedTutors,
  fetchTopWeeklyTutors,
  getTutorCardHighlights,
  isTutorFullyBooked,
  type Tutor,
} from "@/features/tutors/queries";
import {
  isTopScorer,
  rankTrending,
  type EngagementQuality,
  type RankedTrending,
} from "@/features/tutors/engagement";
import { fetchTrendingTutorSummaries } from "@/features/tutors/trending";
import { buildHomeCurriculumRails } from "@/features/tutors/home-rails";
import {
  buildMostRequestedTutorIds,
  emptyRankedEngagement,
  mostRequestedCandidateIds,
} from "@/features/tutors/most-requested";
import {
  fetchTutorPublicStats,
  type TutorPublicStats,
} from "@/features/tutors/most-requested-stats";
import { dailyTieBreakSort, hktDate } from "@/features/tutors/daily-shuffle";
import { trackTutorEvent } from "@/features/tracking/engagement-client";
import { collectEducationValueSets } from "@/features/tutors/education-filters";
import { supabase } from "@/integrations/supabase/client";
import { SuggestedTutorsSection } from "@/features/tutors/suggested-tutors-section";

const OG_IMAGE =
  "https://storage.googleapis.com/gpt-engineer-file-uploads/8gNheRvRfCOczS8mI5H1ghF3qLL2/social-images/social-1784777386937-Untitled_design.webp";

/** #894: the landing bar carries the same structured params as /tutors. */
type HomeTutorSearchState = TutorsSearchState;

const CURRICULUM_CATEGORIES = [
  { label: "IBDP", value: "IB" },
  { label: "DSE", value: "DSE" },
  { label: "IGCSE", value: "IGCSE" },
  { label: "A Levels", value: "A-Level" },
  { label: "Examiner/pro teachers", value: "International" },
];

const TUTORS_PER_PAGE = 4;
const MAX_HOME_TUTORS = 6;

// Issue #151 Option A: the home trending showcase. Candidates come from the
// get_trending_tutors RPC, get re-ranked here with the quality multipliers
// and are capped at 8 rendered cards. Cold-start guardrail: below three
// tutors with ANY real engagement we keep the previous page (no near-empty
// trending row, the empty-restaurant problem).
const TRENDING_CANDIDATE_LIMIT = 24;
const TRENDING_TUTOR_LIMIT = 8;
const TRENDING_MIN_ELIGIBLE = 3;

type TrendingEntry = { tutor: Tutor; engagement: RankedTrending };

// Issue #768: the card's social-proof footer takes camelCase counts while the
// stats row is snake_case. One converter keeps both public rails consistent,
// and a missing row yields null so the card renders no footer at all.
type TutorCardSocialProof = { activeCasesCount: number; engagementCount: number };

function socialProofForTutor(
  byId: ReadonlyMap<string, TutorPublicStats>,
  tutorId: string,
): TutorCardSocialProof | null {
  const stats = byId.get(tutorId);
  if (!stats) return null;
  return { activeCasesCount: stats.active_cases, engagementCount: stats.engagement_count };
}

async function fetchWhatsappNumber(): Promise<string> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", "whatsapp_number")
    .maybeSingle();
  if (error) throw error;
  return typeof data?.value === "string" ? data.value : "";
}

// Pre-warm the landing data so hover-intent prefetch (and cold loads)
// resolve before the page paints instead of flashing section skeletons.
const landingLoader = async ({ context }: { context: { queryClient: QueryClient } }) => {
  await Promise.all([
    context.queryClient.ensureQueryData({
      queryKey: ["tutors", "published"],
      queryFn: fetchPublishedTutors,
    }),
    context.queryClient.ensureQueryData({
      queryKey: ["landing", "featured_tutors"],
      queryFn: () => fetchTopWeeklyTutors(3),
    }),
    context.queryClient.ensureQueryData({
      queryKey: ["landing", "trending_candidates"],
      queryFn: () => fetchTrendingTutorSummaries(TRENDING_CANDIDATE_LIMIT),
    }),
    context.queryClient.ensureQueryData({
      queryKey: ["settings", "whatsapp_number"],
      queryFn: fetchWhatsappNumber,
    }),
  ]);
};

export const Route = createFileRoute("/")({
  loader: landingLoader,
  // Issue #401: locale-aware SEO copy (exact CEO-approved strings).
  head: () => {
    const locale = currentSeoLocale();
    // Social-card copy keeps its own (shorter) wording; the en / zh-HK strings
    // are unchanged, /cn is the Simplified rendition of the same sentence.
    const twitterCopy = {
      title: {
        en: "Tutoring Made Convenient in Hong Kong | MatchMax",
        "zh-HK": "MatchMax | 香港最透明的補習配對平台",
        "zh-CN": "MatchMax | 香港最便捷的家教配对平台",
      },
      description: {
        en: "Find elite IB, HKDSE, IGCSE, AP, A-Level and international school tutors in Hong Kong.",
        "zh-HK": "極速專人配對、透明紙面成績，家長全免手續費。",
        "zh-CN": "高效专人配对、透明的纸面成绩，家长完全免收中介费。",
      },
    };
    const twitter = resolveMetaCopy(locale, twitterCopy);
    return {
      meta: [
        ...localizedMeta(locale, {
          title: {
            en: "MatchMax | Tutoring Made Convenient in Hong Kong",
            "zh-HK": "MatchMax | 香港最透明的補習配對平台 · 極速配對・免中介費",
            // #401 locked Simplified homepage copy (#824 AC-401-1).
            "zh-CN": "MatchMax | 香港最便捷的家教配对平台 · 透明收费・高效匹配",
          },
          description: {
            en: "Hong Kong's fairest and most transparent tutoring matching platform. Fast concierge matching, zero parent fees, an industry-low 1.5-lesson commission for tutors, and an integrated study notes shop.",
            "zh-HK":
              "Tutoring Made Convenient。打破傳統中介收費模式，提供極速專人配對及精讀筆記專門店。家長全免手續費，導師盡享全港最公平的 1.5 堂行政費。",
            "zh-CN":
              "打破传统中介模式，提供高效专人匹配及备考笔记商城。家长完全免收中介费，导师享有最公平的 1.5 节课行政费，让香港上门家教变得更简单透明。",
          },
        }),
        { name: "robots", content: "index, follow" },
        { property: "og:url", content: canonicalUrl("/") },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "MatchMax" },
        { property: "og:image", content: OG_IMAGE },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: twitter.title },
        { name: "twitter:description", content: twitter.description },
        { name: "twitter:image", content: OG_IMAGE },
      ],
      links: [
        { rel: "canonical", href: canonicalUrl("/") },
        ...hreflangLinks("/"),
        { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
        { rel: "shortcut icon", href: "/favicon.ico" },
        { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
        { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16.png" },
        { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png" },
        { rel: "manifest", href: "/site.webmanifest" },
      ],
    };
  },

  component: Landing,
});

function CurriculumTutorSection({
  label,
  category,
  tutors,
  loading,
  priceSuffix,
  whatsappNumber,
  onOpen,
  compareSelectedIds,
  onCompareToggle,
  socialProofById,
}: {
  label: string;
  category: string;
  tutors: Tutor[];
  loading: boolean;
  priceSuffix: string;
  whatsappNumber: string;
  onOpen: (tutorCode: string) => void;
  compareSelectedIds: string[];
  onCompareToggle: (tutor: Tutor) => void;
  socialProofById: ReadonlyMap<string, TutorPublicStats>;
}) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(0);

  const pages: Tutor[][] = [];
  let visibleTutors = tutors;
  if (tutors.length > TUTORS_PER_PAGE && tutors.length % TUTORS_PER_PAGE === 0) {
    visibleTutors = tutors.slice(0, tutors.length - 1);
  }
  for (let i = 0; i < visibleTutors.length; i += TUTORS_PER_PAGE) {
    pages.push(visibleTutors.slice(i, i + TUTORS_PER_PAGE));
  }
  const currentPage = Math.min(page, pages.length - 1);
  const goToPage = (next: number) => setPage(Math.max(0, Math.min(pages.length - 1, next)));

  const renderTutorCard = (tutor: Tutor, className?: string) => {
    const inquiry = getTutorInquiryAction(tutor, whatsappNumber, i18n.language);
    return (
      <div key={tutor.id} className={cn("min-w-0", className)}>
        <PublicTutorCard
          hideTags
          tutor={tutor}
          priceSuffix={priceSuffix}
          onOpen={onOpen}
          socialProof={socialProofForTutor(socialProofById, tutor.id)}
          compareSelected={compareSelectedIds.includes(tutor.id)}
          onCompareToggle={() => onCompareToggle(tutor)}
          footerAction={
            <>
              <TutorSaveButton tutorId={tutor.id} compact />
              {inquiry.kind === "status" ? (
                <span className="inline-flex h-9 items-center rounded-sm bg-[color:var(--ink)]/[0.06] px-4 text-[13px] font-bold text-[color:var(--ink)] @max-sm:h-8 @max-sm:px-3 @max-sm:text-xs">
                  {inquiry.label}
                </span>
              ) : (
                <Button
                  asChild
                  className="h-9 rounded-sm bg-[color:var(--surface-invert)] px-4 text-[13px] font-bold text-[color:var(--surface-invert-fg)] hover:bg-[color:var(--surface-invert-hover)] @max-sm:h-8 @max-sm:px-3 @max-sm:text-xs"
                >
                  <a
                    href={inquiry.href}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {inquiry.label}
                  </a>
                </Button>
              )}
            </>
          }
        />
      </div>
    );
  };

  const seeAllTile = (className: string) => (
    <Link
      to="/tutors"
      search={{ category }}
      className={cn(
        "group flex flex-col items-center justify-center gap-3 rounded-[var(--radius-panel)] border border-dashed border-border bg-[color:var(--surface-subtle)]/40 text-center transition-colors hover:bg-[color:var(--surface-subtle)]",
        className,
      )}
    >
      <ArrowRight
        className="h-6 w-6 text-[color:var(--brand-link)] transition-transform duration-200 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="text-sm font-bold text-[color:var(--ink)]">{t("featured.see_all")}</span>
    </Link>
  );

  return (
    <section className="mx-auto max-w-[1536px]">
      <div className="mb-4 flex items-center gap-2 sm:gap-3">
        <h2 className="min-w-0 truncate text-xl font-bold tracking-tight text-[color:var(--ink)] md:text-2xl">
          {label} tutors
        </h2>
        <Button
          asChild
          variant="ghost"
          refined
          hoverArrow
          className="h-8 shrink-0 rounded-full px-2.5 text-[13px] font-bold text-[color:var(--brand-link)] hover:bg-[color:var(--surface-subtle)] hover:text-[color:var(--ink)] sm:h-9 sm:px-3 sm:text-sm"
        >
          <Link to="/tutors" search={{ category }}>
            {t("featured.view_all")}
            <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
        {pages.length > 1 ? (
          <div className="ml-auto hidden shrink-0 items-center gap-1.5 md:flex">
            <button
              type="button"
              aria-label={t("featured.prev")}
              disabled={currentPage === 0}
              onClick={() => goToPage(currentPage - 1)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-[color:var(--ink)] transition-colors hover:bg-[color:var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={t("featured.next")}
              disabled={currentPage === pages.length - 1}
              onClick={() => goToPage(currentPage + 1)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-[color:var(--ink)] transition-colors hover:bg-[color:var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="-mx-4 flex gap-3 overflow-hidden px-4 md:mx-0 md:grid md:grid-cols-2 md:gap-6 md:px-0 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: TUTORS_PER_PAGE }).map((_, index) => (
            <TutorCardSkeleton
              key={index}
              className="h-[23rem] w-[min(80vw,380px)] shrink-0 md:h-auto md:w-auto"
            />
          ))}
        </div>
      ) : tutors.length > 0 ? (
        <>
          {/* Mobile: one swipeable row, first page of tutors, then the see-all tile */}
          <div className="-mx-4 rail-scroll flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pt-1 pb-2 scroll-px-4 md:hidden">
            {tutors
              .slice(0, TUTORS_PER_PAGE)
              .map((tutor) => renderTutorCard(tutor, "w-[min(80vw,380px)] shrink-0 snap-start"))}
            {tutors.length > TUTORS_PER_PAGE
              ? seeAllTile("min-h-[20rem] w-[min(80vw,380px)] shrink-0 snap-start")
              : null}
          </div>

          {/* md+: paged sliding track */}
          <div className="hidden overflow-hidden pt-1 md:block">
            <div
              className="flex items-stretch transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: `translateX(-${currentPage * 100}%)` }}
            >
              {pages.map((pageTutors, pageIndex) => {
                const isCurrentPage = pageIndex === currentPage;
                const withSeeAllTile = pages.length > 1 && pageIndex === pages.length - 1;
                return (
                  <div
                    key={pageIndex}
                    inert={!isCurrentPage}
                    aria-hidden={!isCurrentPage}
                    className="grid w-full shrink-0 grid-cols-2 gap-6 lg:grid-cols-3 xl:grid-cols-4"
                  >
                    {pageTutors.map((tutor) => renderTutorCard(tutor))}
                    {withSeeAllTile ? seeAllTile("min-h-[23rem]") : null}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}

// Issue #151 Option A: horizontal trending carousel. Same card-row anatomy as
// the curriculum rails' swipeable row (snap scroll, same card width), with
// the section's demand + Parent Favorite badges fed by the candidate's
// engagement summary. The WhatsApp inquiry CTA fires the inquiry_click
// tracking event via a capture-phase wrapper so the click itself is never
// blocked (tracking is fire-and-forget).
function TrendingTutorsSection({
  entries,
  loading = false,
  priceSuffix,
  whatsappNumber,
  onOpen,
  compareSelectedIds,
  onCompareToggle,
  socialProofById,
}: {
  entries: TrendingEntry[];
  /** Reserves the rail's footprint while the source queries are in flight. */
  loading?: boolean;
  priceSuffix: string;
  whatsappNumber: string;
  onOpen: (tutorCode: string) => void;
  compareSelectedIds: string[];
  onCompareToggle: (tutor: Tutor) => void;
  socialProofById: ReadonlyMap<string, TutorPublicStats>;
}) {
  const { t, i18n } = useTranslation();
  const prefersReducedMotion = useReducedMotion();
  const railRef = useRef<HTMLDivElement>(null);
  const [railCanPrev, setRailCanPrev] = useState(false);
  const [railCanNext, setRailCanNext] = useState(false);

  // Arrow states track the snap row's scroll position; the buttons hide on
  // mobile where the swipe row is the affordance (same chrome as the
  // curriculum rails' paged arrows).
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const update = () => {
      setRailCanPrev(rail.scrollLeft > 4);
      setRailCanNext(rail.scrollLeft < rail.scrollWidth - rail.clientWidth - 4);
    };
    update();
    rail.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      rail.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [entries.length]);

  const scrollRail = (direction: 1 | -1) => {
    const rail = railRef.current;
    if (!rail) return;
    rail.scrollBy({
      left: direction * rail.clientWidth * 0.85,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  };

  return (
    <section className="mx-auto max-w-[1536px]">
      <div className="mb-4 flex items-center gap-2 sm:gap-3">
        <Flame
          className="h-5 w-5 shrink-0 text-[color:var(--brand-link)] sm:h-6 sm:w-6"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <h2 className="min-w-0 truncate text-xl font-bold tracking-tight text-[color:var(--ink)] md:text-2xl">
          {t("home.trending_title")}
        </h2>
        {!loading && entries.length > 0 ? (
          <div className="ml-auto hidden shrink-0 items-center gap-1.5 md:flex">
            <button
              type="button"
              aria-label={t("featured.prev")}
              disabled={!railCanPrev}
              onClick={() => scrollRail(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-[color:var(--ink)] transition-colors hover:bg-[color:var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={t("featured.next")}
              disabled={!railCanNext}
              onClick={() => scrollRail(1)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-[color:var(--ink)] transition-colors hover:bg-[color:var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </div>

      <div
        ref={railRef}
        className="-mx-4 rail-scroll flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pt-1 pb-2"
      >
        {loading
          ? Array.from({ length: TRENDING_TUTOR_LIMIT }).map((_, index) => (
              <div key={index} className="min-w-0 w-[min(80vw,380px)] shrink-0 snap-start">
                <TutorCardSkeleton className="h-full" />
              </div>
            ))
          : entries.map((entry) => {
              const { tutor } = entry;
              const inquiry = getTutorInquiryAction(tutor, whatsappNumber, i18n.language);
              return (
                <div key={tutor.id} className="min-w-0 w-[min(80vw,380px)] shrink-0 snap-start">
                  <PublicTutorCard
                    hideTags
                    tutor={tutor}
                    engagement={entry.engagement}
                    priceSuffix={priceSuffix}
                    onOpen={onOpen}
                    socialProof={socialProofForTutor(socialProofById, tutor.id)}
                    compareSelected={compareSelectedIds.includes(tutor.id)}
                    onCompareToggle={() => onCompareToggle(tutor)}
                    footerAction={
                      <>
                        <TutorSaveButton tutorId={tutor.id} compact />
                        {inquiry.kind === "status" ? (
                          <span className="inline-flex h-9 items-center rounded-sm bg-[color:var(--ink)]/[0.06] px-4 text-[13px] font-bold text-[color:var(--ink)] @max-sm:h-8 @max-sm:px-3 @max-sm:text-xs">
                            {inquiry.label}
                          </span>
                        ) : (
                          // The CTA is the slot's direct last child (no wrapper) so the
                          // card's 44px CTA height applies here like every other rail.
                          <Button
                            asChild
                            className="h-9 rounded-sm bg-[color:var(--surface-invert)] px-4 text-[13px] font-bold text-[color:var(--surface-invert-fg)] hover:bg-[color:var(--surface-invert-hover)] @max-sm:h-8 @max-sm:px-3 @max-sm:text-xs"
                          >
                            <a
                              href={inquiry.href}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(event) => {
                                event.stopPropagation();
                                void trackTutorEvent(tutor.id, "inquiry_click");
                              }}
                            >
                              {inquiry.label}
                            </a>
                          </Button>
                        )}
                      </>
                    }
                  />
                </div>
              );
            })}
      </div>
    </section>
  );
}

function Landing() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  // #895: coarse first-party funnel step (no PII; see Privacy §8).
  useEffect(() => trackSiteEvent("landing_view"), []);
  const heroVideoRef = useRef<HTMLVideoElement>(null);
  const [homeSearch, setHomeSearch] = useState<HomeTutorSearchState>({});

  useEffect(() => {
    const video = heroVideoRef.current;
    if (!video) return;

    const tryPlay = () => {
      video.muted = true;
      video.defaultMuted = true;
      void video.play().catch(() => {
        // Safari may defer autoplay until the next readiness event.
      });
    };

    video.addEventListener("loadedmetadata", tryPlay);
    video.addEventListener("canplay", tryPlay);
    tryPlay();

    return () => {
      video.removeEventListener("loadedmetadata", tryPlay);
      video.removeEventListener("canplay", tryPlay);
    };
  }, []);

  const setHomeSearchParam = (patch: Partial<HomeTutorSearchState>) => {
    setHomeSearch((prev) => {
      const next = { ...prev, ...patch };
      (Object.keys(next) as (keyof HomeTutorSearchState)[]).forEach((k) => {
        if (!next[k]) delete next[k];
      });
      return next;
    });
  };

  // Queries
  const { data: featuredTutors = [] } = useQuery({
    queryKey: ["landing", "featured_tutors"],
    queryFn: () => fetchTopWeeklyTutors(3),
  });

  const { data: trendingCandidates = [], isLoading: trendingCandidatesLoading } = useQuery({
    queryKey: ["landing", "trending_candidates"],
    queryFn: () => fetchTrendingTutorSummaries(TRENDING_CANDIDATE_LIMIT),
  });

  // Shared cache key with /tutors: both surfaces fetch the same rows, so
  // navigating between them renders from cache, and profile-edit
  // invalidations of ["tutors", "published"] cover both pages.
  const { data: publishedTutors = [], isLoading: publishedTutorsLoading } = useQuery({
    queryKey: ["tutors", "published"],
    queryFn: fetchPublishedTutors,
  });

  // The Most Requested rail needs both rows; reserve its footprint until both
  // land so the section does not pop in and shove the promo row and curriculum
  // rails down the page.
  const trendingLoading = trendingCandidatesLoading || publishedTutorsLoading;

  // Issue #768: per-tutor demand + capacity stats for the Most Requested rail.
  // Same key as landingLoader's pre-warm, so a cold load renders from cache.
  // An empty row set (RPC not deployed, or a failure) leaves the rail on its
  // pre-#768 ranking instead of blanking it.
  const statsTutorIds = useMemo(
    () => mostRequestedCandidateIds(publishedTutors, trendingCandidates),
    [publishedTutors, trendingCandidates],
  );

  const { data: tutorPublicStats = [] } = useQuery({
    queryKey: ["landing", "tutor_public_stats", statsTutorIds],
    queryFn: () => fetchTutorPublicStats(statsTutorIds),
    enabled: publishedTutors.length > 0,
  });

  // Issue #768: keyed lookup for the card social-proof footer. The card owns
  // the thresholds (2+ active cases, else 3+ saves); this only pipes the row
  // through, and a tutor with no row renders no footer.
  const socialProofById = useMemo(() => {
    const map = new Map<string, TutorPublicStats>();
    for (const row of tutorPublicStats) map.set(row.tutor_id, row);
    return map;
  }, [tutorPublicStats]);

  // Issue #151 Option A: merge the RPC's base-score candidates with the full
  // Tutor rows already fetched for the curriculum rails (no new SELECT),
  // re-rank with the quality multipliers and keep the top 8. qualityFor keys
  // off the public Tutor row: verification_tier ships in the public select
  // (#142; tier_2_verified = transcripts + HKID passed manual review) and
  // top-scorer detection runs over APPROVED grade labels only. Cold-start
  // guardrail: fewer than three candidates with popularity_score > 0 means
  // the page renders exactly as before, no near-empty trending row.
  const trendingEntries = useMemo<TrendingEntry[]>(() => {
    if (publishedTutors.length === 0 || trendingCandidates.length === 0) return [];
    const tutorById = new Map(publishedTutors.map((tutor) => [tutor.id, tutor]));
    const qualityFor = (tutorId: string): EngagementQuality => {
      const tutor = tutorById.get(tutorId);
      return {
        verified: tutor?.verification_tier === "tier_2_verified",
        topScorer: isTopScorer(tutor?.approved_grade_labels),
      };
    };
    const rankedCandidates = rankTrending(
      // Issue #715: the trending row is a discovery carousel — full tutors
      // (paused or 0 open slots) never surface, and the ≥3 cold-start guardrail
      // keeps hiding the whole row when too few discoverable tutors remain.
      trendingCandidates.filter((candidate) => {
        const tutor = tutorById.get(candidate.tutor_id);
        return tutor !== undefined && !isTutorFullyBooked(tutor);
      }),
      qualityFor,
    ).filter((candidate) => candidate.popularity_score > 0);
    // Issue #768 Part 2 §3.C: deterministic 50/50 blend of trailing-14-day
    // demand and profile completeness, rotated by the HKT calendar day. A
    // `null` result means the stats RPC gave us nothing trustworthy, so the
    // pre-#768 ranking below still runs untouched.
    const blendedIds = buildMostRequestedTutorIds({
      tutors: publishedTutors,
      stats: tutorPublicStats,
      railLength: TRENDING_TUTOR_LIMIT,
      day: hktDate(),
    });
    if (blendedIds) {
      const candidateById = new Map(rankedCandidates.map((c) => [c.tutor_id, c]));
      // Issue #715 still applies to the blend: a fully-booked tutor must not
      // come back through the completeness half just because the blend picked
      // it from the wider tutor pool rather than the trending candidates.
      return blendedIds.flatMap((tutorId) => {
        const tutor = tutorById.get(tutorId);
        if (!tutor || isTutorFullyBooked(tutor)) return [];
        // A completeness-half tutor may have no trending row at all; zeroed
        // engagement keeps the card badge-free rather than inventing demand.
        return [
          { tutor, engagement: candidateById.get(tutorId) ?? emptyRankedEngagement(tutorId) },
        ];
      });
    }
    if (rankedCandidates.length < TRENDING_MIN_ELIGIBLE) return [];
    // Issue #485 Phase B: rankTrending already ordered by popularity_score
    // desc, then requests_30d desc. This pass re-orders ONLY exact ties on
    // BOTH keys (never different engagement tiers) by the daily HKT hash,
    // ascending, so tie groups rotate at Hong Kong midnight instead of
    // sticking to query order all week. Slice AFTER the tie-break so the
    // TRENDING_TUTOR_LIMIT cut itself is what rotates.
    const tieBroken = dailyTieBreakSort(
      rankedCandidates,
      (a, b) => b.popularity_score - a.popularity_score || b.requests_30d - a.requests_30d,
      (candidate) => candidate.tutor_id,
      hktDate(),
    );
    return tieBroken.slice(0, TRENDING_TUTOR_LIMIT).flatMap((candidate) => {
      const tutor = tutorById.get(candidate.tutor_id);
      return tutor ? [{ tutor, engagement: candidate }] : [];
    });
  }, [publishedTutors, trendingCandidates, tutorPublicStats]);

  // Issue #715: discovery carousels exclude full tutors (paused or 0 open
  // slots). Deliberately home-only — the /tutors browse grid and direct
  // profile URLs keep every published tutor, they just badge them.
  const discoverableTutors = useMemo(
    () => publishedTutors.filter((tutor) => !isTutorFullyBooked(tutor)),
    [publishedTutors],
  );

  // Issue #485 Phase A: one card per home layout. The old per-category
  // tutorsForCategory() built every rail independently, so multi-tag tutors
  // repeated across Most Requested + IBDP + DSE. This single sequential
  // builder seeds alreadyShown with the trending row, then walks the
  // categories in CURRICULUM_CATEGORIES order, taking the NEXT 6 unique
  // tutors per rail (exclude BEFORE the slice). Rails whose post-exclude
  // pool drops below 3 are hidden at render time (same ≥3 bar as the
  // notes/gigs rows); /tutors?category= browse keeps full membership.
  const curriculumRails = useMemo(
    () =>
      buildHomeCurriculumRails({
        tutors: discoverableTutors,
        trendingTutorIds: trendingEntries.map((entry) => entry.tutor.id),
        categories: CURRICULUM_CATEGORIES.map(({ value }) => value),
        maxPerRail: MAX_HOME_TUTORS,
        day: hktDate(),
        highlightsFor: getTutorCardHighlights,
      }),
    [discoverableTutors, trendingEntries],
  );

  // Education dropdown options = the distinct values that actually appear on
  // tutor profiles (issue #130), refreshed whenever the tutor list does.
  const educationValues = useMemo(
    () => collectEducationValueSets(publishedTutors),
    [publishedTutors],
  );

  const { data: whatsappNumber = "" } = useQuery({
    queryKey: ["settings", "whatsapp_number"],
    queryFn: fetchWhatsappNumber,
  });

  const { compareIds, compareTutors, toggleCompare, compareOpen, setCompareOpen, clearCompare } =
    useTutorCompare(publishedTutors);

  const openTutorDetail = (tutorCode: string) => {
    navigate({ to: "/tutors/$tutorCode", params: { tutorCode } });
  };

  const tutorSearchParams = useMemo(() => {
    const params: HomeTutorSearchState = {
      category: homeSearch.category,
      subject: homeSearch.subject,
      mode: homeSearch.mode,
      gender: homeSearch.gender,
      q: homeSearch.q,
    };
    if (homeSearch.mode === "in_person") {
      params.station = homeSearch.station;
    }
    return params;
  }, [homeSearch]);

  const applyHomeSearch = (override?: Partial<HomeTutorSearchState>) => {
    trackSiteEvent("explore_search_used");
    const next: HomeTutorSearchState = { ...homeSearch, ...override };
    if (next.mode !== "in_person") next.station = undefined;
    // #894 AC8: the landing never routes to /search; every submit (tutor
    // code included) lands on the structured /tutors grid.
    const params = Object.fromEntries(
      Object.entries(next).filter(([, value]) => value !== undefined && value !== ""),
    ) as HomeTutorSearchState;
    navigate({ to: "/tutors", search: params });
  };

  // JSON-LD
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: "MatchMax",
    url: "https://matchmax.hk/",
    description:
      "Find elite IB, HKDSE, IGCSE, AP, A-Level and international school tutors in Hong Kong.",
    areaServed: {
      "@type": "City",
      name: "Hong Kong",
    },
  };

  // Issue #151: ItemList JSON-LD follows what actually renders on the page —
  // the trending tutors once the carousel is up, the previous newest-tutors
  // featured list while the cold-start guardrail holds it back.
  const itemListTutors =
    trendingEntries.length > 0 ? trendingEntries.map((entry) => entry.tutor) : featuredTutors;

  const tutorListStructuredData =
    itemListTutors.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          itemListElement: itemListTutors.map((tut, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Person",
              name: tut.tutor_code,
              url: `https://matchmax.hk/tutors/${tut.tutor_code}`,
            },
          })),
        }
      : null;

  const compactSegments = useTutorsCompactSegments(homeSearch);

  return (
    <SearchGroupProvider>
      <div className="flex min-h-screen flex-col bg-background">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        {tutorListStructuredData && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(tutorListStructuredData) }}
          />
        )}

        <SiteHeader
          merged
          centerSlot={<CompactSearchPill segments={compactSegments} icon="/nav-find.png" />}
        />

        {/* Google OAuth brand verification: the app name and what the app does
            must be RENDERED text. An sr-only <h1> is in the HTML but invisible
            to a visibility-aware checker, and every other page on this site
            already opens with a visible h1. Same band as /tutors: the name as a
            page title, one subline carrying the purpose. */}
        <div className="border-b border-border">
          <div className="mx-auto max-w-[1600px] px-4 pt-6 pb-4 md:px-6 md:pt-8 md:pb-6">
            <h1 className="text-[28px] font-bold tracking-tight text-foreground md:text-[36px]">
              {t("home.page_heading")}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              {t("home.page_description")}
            </p>
            {/* Google brand verification (round 4): Google's homepage rules ask
                for the app's functionality, why it requests user data, and a
                privacy-policy link, visible without login and above the fold.
                The About block further down is kept; reviewers do not scroll a
                long listing feed to find it. */}
            <p className="mt-2 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {t("home.page_signin_note")}
            </p>
            <nav
              aria-label={t("home.page_legal_aria")}
              className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold sm:text-sm"
            >
              <Link to="/privacy-policy" className="text-[color:var(--brand-link)] hover:underline">
                {t("home.page_link_privacy")}
              </Link>
              <Link to="/tos" className="text-[color:var(--brand-link)] hover:underline">
                {t("home.page_link_terms")}
              </Link>
              <Link
                to="/privacy-policy"
                hash="google-sign-in"
                className="text-[color:var(--brand-link)] hover:underline"
              >
                {t("home.page_link_google")}
              </Link>
            </nav>
          </div>
        </div>

        <StickySearchBar>
          <div className="mx-auto max-w-5xl px-4 sm:px-6 py-3">
            <TutorsSearchBar
              draft={homeSearch}
              onDraftChange={setHomeSearchParam}
              onApply={applyHomeSearch}
              onClear={() => setHomeSearch({})}
              educationValues={educationValues}
            />
          </div>
        </StickySearchBar>

        {/* #307: grey band behind the mobile search pill, mirroring the
            desktop StickySearchBar band -- full-bleed, hairline bottom. */}
        {/* #594: Airbnb-style, the search pill + quick pills stay pinned
            under the mobile header while the tutor feed scrolls. */}
        <div className="sticky top-14 z-40 border-b border-border bg-[color:var(--surface-header)]/95 backdrop-blur-sm lg:hidden">
          <div className="mx-auto max-w-[1600px] px-4 md:px-6">
            <div className="py-2.5 sm:p-5">
              <TutorsSearchMobile
                draft={homeSearch}
                onDraftChange={setHomeSearchParam}
                onApply={applyHomeSearch}
                onClear={() => setHomeSearch({})}
                educationValues={educationValues}
              />
            </div>
          </div>
        </div>

        <section className="relative pb-10 md:pt-6 md:pb-16">
          <div className="mx-auto max-w-[1600px] px-4 md:px-6">
            <div className="mt-4 space-y-10 md:mt-10 md:space-y-12">
              {/* Issue #329: Tutor services row, ORDER IS SEMANTIC: the
                  notes row (#312) stays first, gigs sit immediately below it.
                  Same ≥3-listings guardrail; renders nothing when the gigs
                  RPC is missing or fewer than three services are published. */}
              <HomeGigsRow />
              {/* #716: signed-in "Suggested for you" above Most Requested;
                  renders nothing for guests or without an honest pick. */}
              <SuggestedTutorsSection
                tutors={publishedTutors}
                renderCard={(tutor) => {
                  const inquiry = getTutorInquiryAction(tutor, whatsappNumber, i18n.language);
                  return (
                    <PublicTutorCard
                      hideTags
                      tutor={tutor}
                      priceSuffix={t("featured.per_hour")}
                      onOpen={openTutorDetail}
                      compareSelected={compareIds.includes(tutor.id)}
                      onCompareToggle={() => toggleCompare(tutor)}
                      footerAction={
                        <>
                          <TutorSaveButton tutorId={tutor.id} compact />
                          {inquiry.kind === "status" ? (
                            <span className="inline-flex h-9 items-center rounded-sm bg-[color:var(--ink)]/[0.06] px-4 text-[13px] font-bold text-[color:var(--ink)] @max-sm:h-8 @max-sm:px-3 @max-sm:text-xs">
                              {inquiry.label}
                            </span>
                          ) : (
                            <Button
                              asChild
                              className="h-9 rounded-sm bg-[color:var(--surface-invert)] px-4 text-[13px] font-bold text-[color:var(--surface-invert-fg)] hover:bg-[color:var(--surface-invert-hover)] @max-sm:h-8 @max-sm:px-3 @max-sm:text-xs"
                            >
                              <a
                                href={inquiry.href}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void trackTutorEvent(tutor.id, "inquiry_click");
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
                }}
              />
              {/* Issue #151 Option A: trending showcase; hidden entirely
                  (existing page) until 3+ tutors clear the guardrail. */}
              {trendingLoading || trendingEntries.length > 0 ? (
                <TrendingTutorsSection
                  entries={trendingEntries}
                  loading={trendingLoading}
                  priceSuffix={t("featured.per_hour")}
                  whatsappNumber={whatsappNumber}
                  onOpen={openTutorDetail}
                  compareSelectedIds={compareIds}
                  onCompareToggle={toggleCompare}
                  socialProofById={socialProofById}
                />
              ) : null}
              {/* #620: one compact promo row mid-feed (Referral · Impact · Upload). */}
              <HomePromoRow />
              {CURRICULUM_CATEGORIES.map(({ label, value }) => {
                const tutors = curriculumRails[value] ?? [];
                // Issue #485: hide a rail whose post-exclude pool fell
                // below the notes/gigs ≥3 bar — no empty heading. While the
                // tutor fetch is in flight the rails are still empty, so
                // keep the section (and its skeletons) until loading ends.
                if (!publishedTutorsLoading && tutors.length < 3) return null;
                return (
                  <CurriculumTutorSection
                    key={value}
                    label={label}
                    category={value}
                    tutors={tutors}
                    loading={publishedTutorsLoading}
                    priceSuffix={t("featured.per_hour")}
                    whatsappNumber={whatsappNumber}
                    onOpen={openTutorDetail}
                    compareSelectedIds={compareIds}
                    onCompareToggle={toggleCompare}
                    socialProofById={socialProofById}
                  />
                );
              })}
              {/* #557 CEO lock (2026-11-02): tutors first; the thin Study
                  notes row (compact photo cards) sits BELOW the tutor rails
                  and renders nothing until a note is published. */}
              <HomeNotesRow />
            </div>
          </div>
        </section>

        {/* Google OAuth brand verification: the app name and what the app does.
            A heading and paragraph above the search bar get classified as
            boilerplate by readability-style extractors and dropped; text that
            follows the listings survives. Kept plain and short: this is an
            about section, not a marketing band. */}
        <section className="border-t border-border">
          <div className="mx-auto max-w-[1600px] px-4 py-10 md:px-6 md:py-12">
            <div className="max-w-3xl">
              <h2 className="text-[22px] font-bold tracking-tight text-foreground">
                {t("home.about_title")}
              </h2>
              <p className="mt-3 text-base leading-[1.6] text-muted-foreground">
                {t("home.about_body")}
              </p>
            </div>
          </div>
        </section>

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
