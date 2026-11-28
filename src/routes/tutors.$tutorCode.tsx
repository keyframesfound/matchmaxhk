import { readSimilarContext } from "@/features/tutors/similar-tutors";
import { ActiveCasesSection } from "@/features/cases/active-cases/active-cases-section";
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { useMemo, useEffect, useState } from "react";
import {
  MapPin,
  MessageCircle,
  Star,
  ArrowLeft,
  Award,
  BookOpen,
  CalendarDays,
  ChevronDown,
  Clock,
  Coins,
  Flame,
  Globe,
  GraduationCap,
  Heart,
  Info,
  Languages,
  Layers,
  LineChart,
  Lock,
  School,
  Share2,
  Sparkles,
  Trophy,
  User,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { ReviewSummaryBlock } from "@/features/tutors/review-summary-block";
import { useTutorReviewSummary } from "@/features/tutors/use-tutor-review-summary";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/useAuth";
import {
  trackTutorEvent,
  useTutorEngagementSummaries,
  useTrackProfileView,
} from "@/features/tracking/engagement-client";
import { selectProfileSocialProof } from "@/features/tutors/engagement";
import {
  fetchSimilarTutors,
  fetchTutorByCode,
  fetchTutorReviews,
  getTutorGenderLabel,
  getTutorLessonModeLabel,
  getTutorStationsText,
  type Tutor,
} from "@/features/tutors/queries";
import { type ExamResult } from "@/features/tutors/examSystems";
import {
  buildCoreAcademicBreakdown,
  formatExamSystemLabel,
  type CoreAcademicGroup,
} from "@/features/tutors/core-academic-breakdown";
import { getActiveCustomHeadline } from "@/features/tutors/custom-headline";
import { useDisplayCurrency } from "@/features/currency/display-currency-context";
import {
  convertedTextFromHkd,
  hasActiveConversion,
  nativeToDisplayText,
} from "@/features/currency/convert";
import { DEFAULT_CURRENCY, formatMoney, toCurrencyCode } from "@/lib/money";
import {
  formatAvailabilityDate,
  caseRequestMode,
  formatTutorCode,
  getTutorAvailabilityReadiness,
  getTutorInquiryAction,
  getTutorPriceDisplay,
  getTutorStatusLabelKey,
  getTutorSubjectGroups,
} from "@/features/tutors/tutor-display";
import { PublicTutorCard } from "@/features/tutors/public-tutor-card";
import { ExperienceLine } from "@/features/tutors/experience-badge";
import { ChampionBadge } from "@/features/tutors/champion-badge";
import { VerifiedBadge } from "@/features/tutors/verified-badge";
import { ScrcReadyPill } from "@/features/trust/scrc-ready";
import { AchievementProof } from "@/features/tutors/achievement-proof";
import { CompletedCasesLine } from "@/features/tutors/completed-cases-line";
import { VerifiedHoursLine } from "@/features/tutors/verified-hours-line";
import { TutorGroupClassesSection } from "@/features/cases/tutor-cohorts-section";
import { InitialAvatar } from "@/components/ui/initial-avatar";
import {
  normalizeTargetLevels,
  normalizeUniversityCourses,
  normalizeUniversityGpa,
  normalizeUniversityYear,
  type TargetTeachingLevel,
} from "@/features/tutors/verticals";
import { kindergartenTopicLabel, yearOfStudyLabel } from "@/features/tutors/verticals-labels";
import {
  courseGradeRows,
  formatCourseGradeLine,
  kindergartenTopicsInSubjects,
} from "@/features/tutors/verticals-form";
import { TrophyCabinet } from "@/features/tutors/trophy-cabinet";
import { AvailabilityHourlyGrid } from "@/features/tutors/availability-hourly-grid";
import { useViewerTimezone } from "@/features/tutors/use-viewer-timezone";
import { TutorReviews } from "@/features/tutors/tutor-reviews";
import { fetchMaterialsForTutor } from "@/features/materials/queries";
import { TutorMaterialsSection } from "@/features/materials/tutor-materials-section";
import { TutorAuthoredNotes } from "@/features/materials/home-notes-row";
import { InlineReportLink, ReportMenuButton } from "@/features/reports/report-button";
import { fetchTutorOccupiedHours } from "@/features/tutors/availability-occupancy.functions";
import {
  emptyHourlyOpenHours,
  isHourlyGridEmpty,
  type HourlyOpenHours,
} from "@/features/tutors/availability-grid-model";
import { resolvePublicOpenHours } from "@/features/tutors/queries";
import { TutorSaveButton } from "@/features/tutors/saved-tutors";
import { ConnectTutorButton } from "@/features/connections/connect-tutor-button";
import { Skeleton } from "@/components/ui/skeleton";
import { MarkdownText } from "@/components/ui/markdown-text";
import { shareOrCopy } from "@/lib/share";
import {
  canonicalUrl,
  currentSeoLocale,
  localeLinks,
  localizedMeta,
  ogLocaleMeta,
  type LocaleCopy,
  type SeoLocale,
} from "@/features/i18n/seo";
import { ConciergeReferButton } from "@/features/connections/concierge-refer-button";

/**
 * SEO fix: tutors.target_students stores canonical English level tags (data,
 * not copy), so the per-locale meta title/description needs its own label map
 * rather than a new locale JSON key.
 */
const TEACHING_LEVEL_LABEL: Record<SeoLocale, Record<TargetTeachingLevel, string>> = {
  en: {
    Kindergarten: "Kindergarten",
    Primary: "Primary",
    Secondary: "Secondary",
    University: "University",
  },
  "zh-HK": {
    Kindergarten: "幼稚園",
    Primary: "小學",
    Secondary: "中學",
    University: "大學",
  },
  "zh-CN": {
    Kindergarten: "幼儿园",
    Primary: "小学",
    Secondary: "中学",
    University: "大学",
  },
};

function joinLevels(labels: string[], locale: SeoLocale): string {
  // Chinese lists read with an enumeration comma; English joins the last item
  // with "and" ("Secondary and University", never "A and B and C").
  if (labels.length <= 1) return labels[0] ?? "";
  if (locale === "en") {
    return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
  }
  return labels.join("、");
}

function buildTutorSeoCopy(tutor: Tutor): { title: LocaleCopy; description: LocaleCopy } {
  const subjects = (tutor.subjects ?? []).filter(Boolean);
  const subjectText = subjects.slice(0, 3).join(", ");
  const areaText = getTutorStationsText(tutor);
  const levels = normalizeTargetLevels(tutor.target_students);
  const levelText: LocaleCopy = {
    en: joinLevels(
      levels.map((level) => TEACHING_LEVEL_LABEL.en[level]),
      "en",
    ),
    "zh-HK": joinLevels(
      levels.map((level) => TEACHING_LEVEL_LABEL["zh-HK"][level]),
      "zh-HK",
    ),
    "zh-CN": joinLevels(
      levels.map((level) => TEACHING_LEVEL_LABEL["zh-CN"][level]),
      "zh-CN",
    ),
  };
  // Issue #502: prefer the display name in the SEO/og title when set, keeping
  // the tutor code in brackets so parents can still quote it. Issue #568: the
  // code itself can be stored as the display_name when no public name was set
  // (same guard as the header's isNamedProfile) — treat that as unnamed so the
  // title renders the code once, not "MM-T129 (MM-T129)".
  const rawName = tutor.display_name.trim();
  const hasRealDisplayName =
    Boolean(rawName) &&
    rawName !== tutor.tutor_code &&
    rawName !== formatTutorCode(tutor.tutor_code);
  const identity = hasRealDisplayName ? `${rawName} (${tutor.tutor_code})` : tutor.tutor_code;

  const modeSentence: LocaleCopy = {
    en:
      tutor.lesson_mode === "online"
        ? "Lessons are available online."
        : tutor.lesson_mode === "either"
          ? "Lessons are available online or in person."
          : "Lessons are held in person.",
    "zh-HK":
      tutor.lesson_mode === "online"
        ? "提供網上課堂。"
        : tutor.lesson_mode === "either"
          ? "網上及面授課堂均可。"
          : "只提供面授課堂。",
    "zh-CN":
      tutor.lesson_mode === "online"
        ? "支持线上上课。"
        : tutor.lesson_mode === "either"
          ? "线上和线下都可以。"
          : "只提供线下授课。",
  };
  const place: LocaleCopy = {
    en: areaText ? `in ${areaText}, Hong Kong` : "in Hong Kong",
    "zh-HK": areaText ? `於${areaText}一帶` : "於香港",
    "zh-CN": areaText ? `在${areaText}一带` : "在香港",
  };

  return {
    title: {
      en: `${identity} | ${subjectText || "Tutoring"} Tutor${levelText.en ? ` for ${levelText.en}` : ""} | MatchMax`,
      "zh-HK": `${identity}｜${subjectText || "補習"}導師${levelText["zh-HK"] ? `（${levelText["zh-HK"]}）` : ""}｜MatchMax`,
      "zh-CN": `${identity}｜${subjectText || "家教"}导师${levelText["zh-CN"] ? `（${levelText["zh-CN"]}）` : ""}｜MatchMax`,
    },
    description: {
      en: `Tutor ${identity} teaches ${subjectText || "tutoring"}${levelText.en ? ` to ${levelText.en} students` : ""} ${place.en}. ${modeSentence.en} Browse rates, availability and reviews on MatchMax.`,
      "zh-HK": `導師 ${identity} 教授${subjectText || "各科"}${levelText["zh-HK"] ? `，對象為${levelText["zh-HK"]}學生` : ""}，授課地點${place["zh-HK"]}。${modeSentence["zh-HK"]} 於 MatchMax 查看學費、上課時間及評價。`,
      "zh-CN": `导师 ${identity} 教授${subjectText || "各科"}${levelText["zh-CN"] ? `，面向${levelText["zh-CN"]}学生` : ""}，授课地点${place["zh-CN"]}。${modeSentence["zh-CN"]} 在 MatchMax 查看学费、上课时间与评价。`,
    },
  };
}

/** Issue #23 header format: "HKU (Bachelor of Engineering in Computer
 * Engineering)" / just the institution when no degree is stored. */
function formatInstitutionDegree(institution: string | null, degree: string | null) {
  const school = institution?.trim() ?? "";
  const programme = degree?.trim() ?? "";
  if (school && programme) return `${school} (${programme})`;
  return school || programme;
}

function ProfileSection({
  icon: Icon,
  title,
  children,
  iconClassName = "text-[color:var(--muted-foreground)]",
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
  iconClassName?: string;
}) {
  return (
    <section className="border-b border-border last:border-b-0 px-5 py-5 sm:px-6">
      <div className="flex items-center gap-2.5">
        <Icon className={`h-5 w-5 ${iconClassName}`} strokeWidth={1.75} aria-hidden="true" />
        <h2 className="text-lg font-bold tracking-tight text-[color:var(--ink)] sm:text-xl">
          {title}
        </h2>
      </div>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

function LessonDetailRow({
  icon: Icon,
  label,
  value,
  iconClassName,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  iconClassName: string;
}) {
  return (
    <li className="flex items-start gap-3">
      <Icon
        aria-hidden="true"
        className={`mt-0.5 h-5 w-5 shrink-0 ${iconClassName}`}
        strokeWidth={2.35}
      />
      <p className="text-sm leading-relaxed sm:text-base">
        <span className="font-bold text-[color:var(--ink)]">{label}:</span>{" "}
        <span className="text-muted-foreground">{value}</span>
      </p>
    </li>
  );
}

function getExamSystemSubjectSummary(result: ExamResult) {
  const systemLabel = formatExamSystemLabel(result.system);
  const subjects = (result.subjects ?? []).map((entry) => entry.subject.trim()).filter(Boolean);

  return { systemLabel, subjects };
}

/** Issue #411: shared per-curriculum groups (totals as headers). */
const academicBreakdown = (t: Tutor) =>
  buildCoreAcademicBreakdown(t.exam_results ?? [], t.academic_headline);

function CoreAcademicGroupBlock({
  group,
  isFirst,
}: {
  group: CoreAcademicGroup;
  isFirst: boolean;
}) {
  const normalizedSystem = String(group.curriculum).trim().toLowerCase();
  const gradeNoun =
    normalizedSystem === "ielts"
      ? "Band"
      : normalizedSystem === "isat" || normalizedSystem === "ucat"
        ? "Score"
        : "Grade";
  const subjects = group.grades.filter((entry) => entry.subject.trim());

  if (subjects.length === 0 && !group.total) return null;

  return (
    <div
      className={isFirst ? "space-y-2" : "mt-4 space-y-2 border-t border-dashed border-border pt-4"}
    >
      {/* Issue #411: the curriculum's total score IS the group header
          ("IBDP: 41/45"); partial data shows the curriculum name only. */}
      <p className="text-sm font-bold text-[color:var(--ink)]">
        {group.total ? `${group.curriculum}: ${group.total}` : group.curriculum}
      </p>
      {subjects.length > 0 ? (
        <ul className="space-y-1.5">
          {subjects.map((entry, subjectIndex) => (
            <li
              key={`${entry.subject}-${subjectIndex}`}
              className="border-l-2 border-[color:var(--brand-link)] pl-3"
            >
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-bold text-[color:var(--ink)]">{entry.subject}</span>
                {entry.grade.trim() ? (
                  <span className="text-sm font-bold text-[color:var(--brand-link)]">
                    – {gradeNoun} {entry.grade}
                  </span>
                ) : null}
              </div>
              {entry.papers && entry.papers.length > 0 ? (
                <p className="mt-0.5 text-xs font-semibold text-[color:var(--brand-link)]">
                  {entry.papers.map((paper, paperIndex) => (
                    <span key={`${paper.label}-${paperIndex}`}>
                      {paperIndex > 0 ? <strong> · </strong> : null}
                      {paper.label}: {paper.score}
                    </span>
                  ))}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function RateValue({ rate, nativeCurrency }: { rate: number; nativeCurrency: string | null }) {
  const { t } = useTranslation();
  // Issue #114: rates are stored in the tutor's native currency; when the
  // visitor picked a display currency the row shows the converted figure with
  // the stored one beside it. Without a conversion (display = HKD or no
  // rates) the row renders exactly as before.
  const { currency: displayCurrency, rates: fxRates } = useDisplayCurrency();
  const native = toCurrencyCode(nativeCurrency);
  const converted = nativeToDisplayText(rate, native, displayCurrency, fxRates);
  const nativeText = native === DEFAULT_CURRENCY ? `$${rate}` : formatMoney(rate, native);
  return (
    <span className="shrink-0 text-sm font-bold text-[color:var(--ink)]">
      {converted ?? nativeText}
      <span className="ml-0.5 text-xs font-medium text-muted-foreground">
        {t("featured.per_hour")}
      </span>
      {converted ? (
        <span className="ml-1.5 text-xs font-medium text-muted-foreground">({nativeText})</span>
      ) : null}
    </span>
  );
}

function TutorProfileSkeleton() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="flex-1" aria-busy="true" aria-label={t("profile.loading_aria")}>
        <section className="border-b border-border bg-muted/30 py-8 sm:py-10">
          <div className="mx-auto max-w-[1536px] px-5 sm:px-8">
            <Skeleton className="h-9 w-24 rounded-md" />
            <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
              <Skeleton className="h-16 w-16 shrink-0 rounded-full sm:h-20 sm:w-20" />
              <div className="min-w-0 flex-1 space-y-3">
                <Skeleton className="h-7 w-44" />
                <Skeleton className="h-5 w-2/3 max-w-md" />
                <Skeleton className="h-5 w-1/2 max-w-sm" />
              </div>
              <div className="w-full space-y-3 sm:w-auto sm:text-right">
                <Skeleton className="h-9 w-40 sm:ml-auto" />
                <Skeleton className="h-10 w-full rounded-md sm:w-44" />
              </div>
            </div>
          </div>
        </section>
        <section className="py-8 sm:py-10">
          <div className="mx-auto max-w-[1536px] px-4 sm:px-6">
            <div className="overflow-hidden rounded-lg border border-border">
              {[0, 1, 2].map((section) => (
                <div
                  key={section}
                  className="border-b border-border px-5 py-5 last:border-b-0 sm:px-6"
                >
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="h-7 w-7 rounded-[3px]" />
                    <Skeleton className="h-5 w-40" />
                  </div>
                  <div className="mt-4 space-y-2.5">
                    <Skeleton className="h-4 w-full max-w-2xl" />
                    <Skeleton className="h-4 w-5/6 max-w-xl" />
                    <Skeleton className="h-4 w-2/3 max-w-lg" />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-10">
              <Skeleton className="h-7 w-64" />
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[0, 1, 2].map((card) => (
                  <div
                    key={card}
                    className="rounded-[var(--radius-panel)] border border-border bg-[color:var(--surface)] p-4"
                  >
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-11 w-11 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-20" />
                        <Skeleton className="h-3 w-24" />
                      </div>
                    </div>
                    <Skeleton className="mt-4 h-3 w-full" />
                    <Skeleton className="mt-2 h-3 w-3/4" />
                    <Skeleton className="mt-4 h-9 w-full rounded-md" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export const Route = createFileRoute("/tutors/$tutorCode")({
  loader: async ({
    params,
    context,
  }: {
    params: { tutorCode: string };
    context: { queryClient: QueryClient };
  }) => {
    // Read-through react-query cache: hover-intent prefetch warms it, a click
    // resolves instantly, and ["tutors"] invalidations cover the detail page.
    const tutor = await context.queryClient.ensureQueryData({
      queryKey: ["tutors", "detail", params.tutorCode],
      queryFn: () => fetchTutorByCode(params.tutorCode),
    });
    if (!tutor) throw notFound();
    // Issue #768: Occupied overrides derive at READ time from confirmed
    // bookings (case lessons + roster sessions) — never stored, so editing
    // base hours never erases them and a cancel restores the slot. Public-safe
    // integers only (day/hour in HKT).
    const occupied: HourlyOpenHours = tutor.user_id
      ? await context.queryClient.ensureQueryData({
          queryKey: ["tutors", "occupancy", params.tutorCode],
          queryFn: () =>
            fetchTutorOccupiedHours({
              data: { tutorId: tutor.id },
            }).then((result) => result.occupied),
        })
      : emptyHourlyOpenHours();
    return { tutor, occupied };
  },
  pendingComponent: TutorProfileSkeleton,
  pendingMs: 0,
  head: ({ loaderData, params }) => {
    const path = `/tutors/${params.tutorCode}`;
    const locale = currentSeoLocale();
    if (!loaderData) {
      return {
        meta: [{ title: "Tutor not found | MatchMax" }, { name: "robots", content: "noindex" }],
        links: localeLinks(path),
      };
    }
    const { tutor } = loaderData;
    return {
      meta: [
        ...localizedMeta(locale, buildTutorSeoCopy(tutor)),
        { name: "robots", content: "index, follow" },
        { property: "og:url", content: canonicalUrl(path) },
        { property: "og:type", content: "profile" },
        ...ogLocaleMeta(locale),
        ...(tutor.photo_url
          ? [
              { property: "og:image", content: tutor.photo_url },
              { name: "twitter:image", content: tutor.photo_url },
            ]
          : []),
      ],
      links: localeLinks(path),
    };
  },
  notFoundComponent: function TutorNotFound() {
    const { t } = useTranslation();
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <SiteHeader />
        <main className="mx-auto max-w-3xl px-4 py-24 text-center">
          <h1 className="text-3xl font-bold text-[color:var(--ink)]">
            {t("profile.not_found_title")}
          </h1>
          <p className="mt-3 text-muted-foreground">{t("profile.not_found_body")}</p>
          <Button asChild className="mt-6">
            <Link to="/tutors">{t("profile.browse_all")}</Link>
          </Button>
        </main>
        <SiteFooter />
      </div>
    );
  },
  errorComponent: TutorErrorComponent,
  component: TutorDetail,
});

function TutorErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const { t } = useTranslation();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold text-[color:var(--ink)]">{t("profile.error_title")}</h1>
        <p className="mt-3 text-sm text-muted-foreground">{t("profile.error_body")}</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Button onClick={reset}>{t("common.try_again")}</Button>
          <Button asChild variant="outline">
            <Link to="/tutors">{t("profile.browse_all")}</Link>
          </Button>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function TutorDetail() {
  const { tutor, occupied } = Route.useLoaderData();
  const navigate = useNavigate();
  const { t: translate, i18n } = useTranslation();
  const { currency: displayCurrency, rates: fxRates } = useDisplayCurrency();
  const { user } = useAuth();
  // #798: name the reader's own zone beside the tutor's on the grid.
  const viewerTimezone = useViewerTimezone();

  const { data: whatsappNumber } = useQuery({
    queryKey: ["settings", "whatsapp_number"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "whatsapp_number")
        .maybeSingle();
      if (error) throw error;
      return typeof data?.value === "string" ? data.value : "";
    },
  });

  const { data: liveTutor } = useQuery({
    queryKey: ["tutor", "byCode", tutor.tutor_code],
    queryFn: () => fetchTutorByCode(tutor.tutor_code),
    initialData: tutor,
  });
  const t: Tutor = liveTutor ?? tutor;
  // #751: the profile's lesson mode rides into the web request form, the same
  // way the WhatsApp request already carries the applied filters.
  const requestMode = caseRequestMode(t.lesson_mode);

  // Issues #83 + #105 (+ reviews half of #116): verified parent/student
  // reviews, admin-curated. Read-only; hidden entirely when there are none.
  const { data: reviews = [] } = useQuery({
    queryKey: ["tutor", "reviews", t.id],
    queryFn: () => fetchTutorReviews(t.id),
  });

  // #794 §2.1: the in-platform aggregate hides entirely at zero published
  // reviews — the section only renders when there is at least one.
  const { summary: caseReviewSummary } = useTutorReviewSummary(t.id);

  // Issues #131/#134: published study-materials listings for this tutor.
  const { data: materials = [] } = useQuery({
    queryKey: ["tutor", "materials", t.id],
    queryFn: () => fetchMaterialsForTutor(t.id),
  });

  // #563: server-picked, bounded rail. A failed read hides the rail and never
  // blocks the enquiry path.
  const { data: similar, isLoading: similarLoading } = useQuery({
    queryKey: ["tutor", "similar", t.id],
    queryFn: () => fetchSimilarTutors(t.id, readSimilarContext(t.tutor_code)),
    staleTime: 60_000,
  });
  const similarEntries = useMemo(() => similar ?? [], [similar]);
  const suggestedTutors = useMemo(
    () => similarEntries.map((entry) => entry.tutor),
    [similarEntries],
  );

  // Issue #102: one profile_view per mount, plus batched engagement summaries
  // for this tutor's social-proof block and the suggested-tutor cards below.
  useTrackProfileView(t.id);
  const engagementTutorIds = useMemo(
    () => [t.id, ...suggestedTutors.map((candidate) => candidate.id)],
    [t.id, suggestedTutors],
  );
  const { data: engagementSummaries } = useTutorEngagementSummaries(engagementTutorIds);
  const profileEngagement = engagementSummaries?.get(t.id) ?? null;
  // Renders nothing below both thresholds, never a "0 inquiries" line.
  const profileSocialProof = profileEngagement ? selectProfileSocialProof(profileEngagement) : null;

  const waDigits = (whatsappNumber ?? "").replace(/[^\d]/g, "");
  const inquiry = getTutorInquiryAction(t, whatsappNumber, i18n.language);
  const waUrl = waDigits ? inquiry.href : "";
  const availabilityReadiness = getTutorAvailabilityReadiness(t);
  // Issue #768: hourly Open/Occupied calendar is the public availability UI.
  // "Prefers: ..." macro windows stay private (Settings only) and leave the
  // public profile with the hourly grid.
  const openHours = resolvePublicOpenHours(t);
  const hasOpenHours = !isHourlyGridEmpty(openHours);
  // Issue #768 CEO lock: the grid's Open cells pre-fill the request only when
  // the profile's Request action is actually live — same predicate order as the
  // header CTA below (own listing, then a status chip for full/inactive/
  // suspended, then the no-Open-hours disable).
  const isOwnListing = Boolean(user && user.id === t.user_id);
  const requestActionable = !isOwnListing && inquiry.kind !== "status" && hasOpenHours;
  const genderLabel = getTutorGenderLabel(t.gender);
  // Issue #502: the display name (preferred name) is the primary identity in
  // the header — named: "DisplayName • Gender (TutorCode)"; unnamed keeps
  // today's "TutorCode • Gender". The code stays visible for parent requests.
  const profileName = t.display_name.trim();
  const formattedProfileCode = formatTutorCode(t.tutor_code);
  const isNamedProfile =
    Boolean(profileName) && profileName !== formattedProfileCode && profileName !== t.tutor_code;
  // Issue #411: the active dual-language custom headline is the prominent
  // main line (custom_headline_en/zh with strict fallback to academic_headline).
  const activeHeadline = useMemo(
    () => getActiveCustomHeadline(t, i18n.language),
    [t, i18n.language],
  );
  // Issues #77/#52: tutor status badge key (null when unset/unknown).
  const statusKey = getTutorStatusLabelKey(t.tutor_status);
  const subjectText = (t.subjects ?? []).filter(Boolean).slice(0, 3).join(", ");
  const subjectGroups = getTutorSubjectGroups(t).map((group) => {
    const systemLabel = formatExamSystemLabel(group.systemId);
    const subjects = group.subjects.filter(
      (subject) => subject.trim().toLowerCase() !== systemLabel.trim().toLowerCase(),
    );
    return {
      ...group,
      systemLabel,
      // A taught subject may be the system label itself (e.g. "IELTS");
      // render it once instead of "IELTS: IELTS".
      subjects: subjects.length > 0 ? subjects : [systemLabel],
    };
  });
  // Issue #190 verticals: University block shows when any university field is
  // set; Kindergarten block when the level is opted into OR K topics sit in
  // subjects. Labels localize through verticals-labels.
  const universityYear = normalizeUniversityYear(t.university_year_of_study);
  // Canonical normalizer: tolerant of string numerics (BE review soft).
  const universityGpa = normalizeUniversityGpa(t.university_gpa);
  const universityCourses = normalizeUniversityCourses(t.university_courses);
  const courseGradeLines = courseGradeRows(t.course_specific_grades).filter(
    (row) => row.course.trim() && row.grade.trim(),
  );
  const hasUniversityBlock =
    Boolean(universityYear) ||
    universityGpa !== null ||
    universityCourses.length > 0 ||
    courseGradeLines.length > 0;
  const kindergartenTopics = kindergartenTopicsInSubjects(t.subjects ?? []);
  const hasKindergartenBlock =
    (t.target_students ?? []).includes("Kindergarten") || kindergartenTopics.length > 0;
  const profileBio = t.qualifications_summary?.trim() ?? "";
  const selfIntroduction = t.self_introduction?.trim() ?? "";
  const lessonLocation = (() => {
    const area = getTutorStationsText(t);
    return area ? `Hong Kong, ${area}` : "Hong Kong";
  })();
  const tutorLanguages = (t.languages ?? []).filter(Boolean);
  const lessonLanguages =
    tutorLanguages.length > 0 ? tutorLanguages.join(", ") : translate("profile.not_specified");
  const price = getTutorPriceDisplay(t);
  // Issue #319: the Rates block supersedes the old per-curriculum pricing
  // tiers. Rows render only when the tutor filled them; the block hides
  // entirely when there are no base rates and no extra rows.
  const extraRateRows = (t.rate_rows ?? []).filter(
    (row) => row.label.trim() && Number.isFinite(row.rate),
  );
  const hasRatesBlock =
    t.online_rate !== null || t.inperson_rate !== null || extraRateRows.length > 0;
  const lessonFormat = (getTutorLessonModeLabel(t.lesson_mode) ?? "To be confirmed").replace(
    / tutoring$/,
    "",
  );
  const tutorSeoSummary = `Tutor ${t.tutor_code} offers ${subjectText || "tutoring"} support${getTutorStationsText(t) ? ` in ${getTutorStationsText(t)}` : " in Hong Kong"}. ${t.lesson_mode === "online" ? "Online lessons are available." : t.lesson_mode === "either" ? "Online and in-person lessons are available." : "In-person lessons are available."} Browse rates and availability on MatchMax.`;

  const [isSharing, setIsSharing] = useState(false);
  const handleShare = () => {
    setIsSharing(true);
    void shareOrCopy(
      {
        // Issue #417: share title is the tutor's display name; the URL is the
        // canonical profile URL of the page the visitor is on.
        title: t.display_name,
        // Issue #125: flagged pricing strips the rate, omit it from shares.
        // Issue #319: matches the card, "$X up/hr" (base-rate floor).
        text:
          price.baseRate > 0
            ? `Check out tutor ${t.tutor_code} on MatchMax, $${price.baseRate} up/hr.`
            : `Check out tutor ${t.tutor_code} on MatchMax.`,
        url: window.location.href,
      },
      translate("share.copied"),
      translate("share.share_failed"),
    ).finally(() => setIsSharing(false));
  };
  const tutorStructuredData = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: t.tutor_code,
    url: `https://matchmax.hk/tutors/${t.tutor_code}`,
    description: tutorSeoSummary,
    ...(t.photo_url ? { image: t.photo_url } : {}),
    ...(t.district
      ? {
          address: {
            "@type": "PostalAddress",
            addressLocality: t.district,
            addressRegion: "Hong Kong",
          },
        }
      : {}),
    ...(t.subjects?.length ? { knowsAbout: t.subjects } : {}),
  };

  // Breadcrumb trail mirrors the visible navigation: home → directory → profile.
  const breadcrumbStructuredData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: canonicalUrl("/"),
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Tutors",
        item: canonicalUrl("/tutors"),
      },
      {
        "@type": "ListItem",
        position: 3,
        name: t.tutor_code,
        item: canonicalUrl(`/tutors/${t.tutor_code}`),
      },
    ],
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(tutorStructuredData) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbStructuredData) }}
      />
      <SiteHeader />
      <main className="flex-1">
        {/* Epic #280 P2: unclaimed card + signed-in visitor → claim entry point.
            Wrong-person claims are safe: the RPC routes them to staff review. */}
        {user && !t.user_id ? (
          <div className="border-b border-[color:var(--border)] bg-[color:var(--accent)]/10">
            <div className="mx-auto flex max-w-[1536px] flex-wrap items-center justify-between gap-2 px-5 py-2.5 sm:px-8">
              <p className="text-sm text-[color:var(--muted-foreground)]">
                {translate("profile.claim_banner.text")}
              </p>
              <Link
                to="/account/claim"
                search={{ tutor: t.id }}
                className="text-sm font-bold text-[color:var(--brand-link)] hover:underline"
              >
                {translate("profile.claim_banner.cta")}
              </Link>
            </div>
          </div>
        ) : null}
        <section className="border-b border-border bg-muted/30 py-8 sm:py-10">
          <div className="mx-auto max-w-[1536px] px-5 sm:px-8">
            <Button
              type="button"
              variant="link"
              size="sm"
              className="mb-6"
              onClick={() => window.history.back()}
            >
              <ArrowLeft aria-hidden="true" />
              Back
            </Button>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
              <div className="relative shrink-0 self-start">
                {t.photo_url ? (
                  <img
                    src={t.photo_url}
                    alt={
                      isNamedProfile
                        ? translate("tutor_card.tutor_alt_named", {
                            name: profileName,
                            code: formattedProfileCode,
                          })
                        : t.tutor_code
                    }
                    className="h-16 w-16 rounded-full object-cover sm:h-20 sm:w-20"
                  />
                ) : (
                  // Issue #437: branded deterministic initial avatar fallback.
                  <InitialAvatar
                    stableId={t.user_id ?? t.tutor_code}
                    name={t.display_name || t.tutor_code}
                    className="h-16 w-16 text-xl sm:h-20 sm:w-20 sm:text-2xl"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                {/* Issue #411 header restructure + Issue #502 identity line:
                    (1) name-or-code • gender + BLUE TICK as the small
                    secondary line — named profiles lead with the display
                    name and keep "(TutorCode)" for parent requests, unnamed
                    keep today's code lead — (2) active custom headline as
                    the prominent main bold line, (3) university,
                    (4) secondary school. */}
                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  {isNamedProfile ? (
                    <>
                      <span className="font-semibold text-[color:var(--ink)]">{profileName}</span>
                      {genderLabel ? (
                        <>
                          <span aria-hidden="true">•</span>
                          <span>{genderLabel}</span>
                        </>
                      ) : null}
                      <span>({formattedProfileCode})</span>
                    </>
                  ) : (
                    <>
                      <span className="font-semibold">{t.tutor_code}</span>
                      {genderLabel ? (
                        <>
                          <span aria-hidden="true">•</span>
                          <span>{genderLabel}</span>
                        </>
                      ) : null}
                    </>
                  )}
                  {/* Issue #411: minimalist BLUE TICK (MatchMax azure),
                      same #309 approved-grade gate as the card. */}
                  {/* #575 §4b: profile header shares the card badge — same
                  tip, same Verify explainer. */}
                  {(t.approved_grade_labels?.length ?? 0) > 0 ? (
                    <VerifiedBadge className="h-4 w-4" />
                  ) : null}
                  {/* #794 AC-400-1: staff-earned pro-bono mark. */}
                  {t.community_champion_at ? <ChampionBadge className="h-4 w-4" /> : null}
                  {/* #782 §2.2: SCRC Ready pill (distinct from the Blue Tick). */}
                  {t.scrc_ready ? <ScrcReadyPill /> : null}
                  {/* Issues #77/#52: tutor status badge on the profile header. */}
                  {statusKey ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs font-semibold text-[color:var(--ink)]">
                      <UserRound
                        className="h-3 w-3 text-[color:var(--brand-link)]"
                        aria-hidden="true"
                      />
                      {translate(statusKey)}
                    </span>
                  ) : null}
                </div>
                <h1 className="mt-1 break-words text-2xl font-bold leading-tight text-[color:var(--ink)] sm:text-3xl">
                  {activeHeadline ?? t.tutor_code}
                </h1>
                {/* Issue #387: verified lessons · hours · tenure, verified
                    sessions only; hides completely at zero. */}
                <ExperienceLine tutorId={t.id} className="mt-1" />
                {/* Issue #503: completed (ended + fee-settled) case count;
                    hides completely at zero. */}
                <CompletedCasesLine tutorId={t.id} className="mt-1" />
                {/* #459 §15.8: verified teaching hours from the hours ledger
                    + Rising (25h)/Azure (100h) badges; hides at zero. */}
                <VerifiedHoursLine tutorId={t.id} className="mt-1" />
                {t.has_postgrad && (t.postgrad_university || t.postgrad_degree) ? (
                  <p className="mt-2 flex items-start gap-1.5 text-base leading-snug text-[color:var(--ink)] sm:text-lg">
                    <GraduationCap
                      className="mt-1 h-4 w-4 shrink-0 text-[color:var(--brand-link)]"
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      {translate("profile.education_postgraduate")}:{" "}
                      {formatInstitutionDegree(t.postgrad_university, t.postgrad_degree)}
                    </span>
                  </p>
                ) : null}
                {t.undergrad_university || t.undergrad_degree ? (
                  <p className="mt-1 flex items-start gap-1.5 text-base leading-snug text-[color:var(--ink)] sm:text-lg">
                    <GraduationCap
                      className="mt-1 h-4 w-4 shrink-0 text-[color:var(--brand-link)]"
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      {translate("profile.education_undergraduate")}:{" "}
                      {formatInstitutionDegree(t.undergrad_university, t.undergrad_degree)}
                    </span>
                  </p>
                ) : null}
                {t.secondary_school ? (
                  <p className="mt-1 flex items-start gap-1.5 text-base leading-snug text-[color:var(--ink)] sm:text-lg">
                    <School
                      className="mt-1 h-4 w-4 shrink-0 text-[color:var(--brand-link)]"
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      {translate("profile.education_secondary")}: {t.secondary_school}
                    </span>
                  </p>
                ) : null}
              </div>
              <div className="w-full sm:w-auto sm:text-right">
                <div className="flex items-center justify-start gap-1.5 sm:justify-end">
                  {/* Issue #125: flagged pricing strips the rate, hide the
                      hero price instead of rendering HK$0. Issue #319: one
                      "$X up/hr" figure, the base-rate floor, never a range. */}
                  {price.baseRate > 0 ? (
                    <p className="text-3xl font-bold text-[color:var(--ink)]">
                      {convertedTextFromHkd(price.baseRate, displayCurrency, fxRates) ??
                        `$${price.baseRate}`}
                      <span className="ml-1 text-sm font-semibold text-muted-foreground">
                        {translate("tutor_card.price_up")}
                        {translate("featured.per_hour")}
                      </span>
                    </p>
                  ) : null}
                  <TutorSaveButton tutorId={t.id} compact />
                  {/* Issue #216 feedback: one icon-only report control in the
                      profile header (card + photo as menu items), the old
                      text link duplicated the flag icon next to it. */}
                  <ReportMenuButton
                    menuLabel={translate("report.menu_label_profile")}
                    targets={[
                      {
                        targetType: "tutor_card",
                        targetId: t.id,
                        label: translate("report.item_card"),
                      },
                      ...(t.photo_url
                        ? [
                            {
                              targetType: "tutor_photo" as const,
                              targetId: t.id,
                              label: translate("report.item_photo"),
                            },
                          ]
                        : []),
                    ]}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 shrink-0"
                    aria-label={translate("share.share_tutor")}
                    title={translate("share.share_tutor")}
                    disabled={isSharing}
                    onClick={() => void handleShare()}
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
                {availabilityReadiness === "pre_booking" && t.earliest_start_date ? (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                    {translate("tutor_card.available_from", {
                      date: formatAvailabilityDate(t.earliest_start_date, i18n.language),
                    })}
                  </p>
                ) : null}
                {inquiry.kind === "waitlist" ? (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[color:var(--ink)]/[0.06] px-2.5 py-1 text-xs font-semibold text-[color:var(--ink)]">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    {translate("profile.fully_booked")}
                  </p>
                ) : null}
                {/* Issue #768: "Prefers: ..." macro window tags left the public
                    profile — preferred_time_windows stays a private Settings
                    note; the hourly grid below is the availability UI. */}
                {/* Issue #102: social-proof lines, each only above its
                    threshold (selectProfileSocialProof); nothing renders for
                    quiet tutors. No response-time line, no real data (#102). */}
                {profileSocialProof &&
                (profileSocialProof.showInquiries || profileSocialProof.showSaves) ? (
                  <div className="mt-3 space-y-1">
                    {profileSocialProof.showInquiries ? (
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[color:var(--ink)]">
                        <Flame
                          className="h-3.5 w-3.5 text-[color:var(--muted-foreground)]"
                          aria-hidden="true"
                        />
                        {translate("engagement.profile.inquiries_7d", {
                          count: profileEngagement?.inquiries_7d ?? 0,
                        })}
                      </p>
                    ) : null}
                    {profileSocialProof.showSaves ? (
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[color:var(--ink)]">
                        <Heart
                          className="h-3.5 w-3.5 text-[color:var(--muted-foreground)]"
                          aria-hidden="true"
                        />
                        {translate("engagement.profile.saves", {
                          count: profileEngagement?.saves_total ?? 0,
                        })}
                      </p>
                    ) : null}
                  </div>
                ) : null}
                {/* #459 §F guardrail: the card owner cannot request their
                    own listing. */}
                {user && user.id === t.user_id ? (
                  <Button asChild variant="outline" className="mr-2 mt-3 rounded-sm font-bold">
                    {/* #633: owner-only entry to Case Manager, same as Explore Manage. */}
                    <Link to="/calendar">{translate("profile.active_cases.manage")}</Link>
                  </Button>
                ) : null}
                {/* #617: verified-tutor Connect CTA — renders only for a
                    signed-in tier_2_verified tutor viewing another verified
                    tutor; hides itself for everyone else. */}
                <ConnectTutorButton
                  targetTutorId={t.id}
                  targetUserId={t.user_id}
                  targetName={t.display_name || t.tutor_code}
                  targetVerified={t.verification_tier === "tier_2_verified"}
                />
                {/* #797 §2.4: Refer / Partner via Concierge (Ops WhatsApp, no thread). */}
                <ConciergeReferButton
                  targetCode={t.tutor_code}
                  targetUserId={t.user_id}
                  className="ml-2 mt-3"
                />
                {isOwnListing ? (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[color:var(--ink)]/[0.06] px-2.5 py-1 text-xs font-semibold text-[color:var(--ink)]">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    {translate("profile.own_listing_disabled")}
                  </p>
                ) : inquiry.kind === "status" ? (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[color:var(--ink)]/[0.06] px-2.5 py-1 text-xs font-semibold text-[color:var(--ink)]">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    {inquiry.label}
                  </p>
                ) : waUrl ? (
                  <Button
                    asChild
                    variant="solid"
                    color="blue"
                    className="mt-3 w-full rounded-sm font-bold sm:w-auto"
                  >
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClickCapture={() => {
                        // Issue #102: fire-and-forget; never blocks the CTA.
                        void trackTutorEvent(t.id, "inquiry_click");
                      }}
                    >
                      <MessageCircle className="mr-2 h-4 w-4" /> {inquiry.label}
                    </a>
                  </Button>
                ) : !hasOpenHours ? (
                  // Issue #768 CEO lock: no Open hours on the grid — Request is
                  // disabled on this profile only; the card stays in Explore
                  // and search (never hidden from discovery).
                  <Button
                    variant="solid"
                    color="blue"
                    disabled
                    className="mt-3 w-full font-bold sm:w-auto"
                  >
                    <MessageCircle className="mr-2 h-4 w-4" />{" "}
                    {translate("profile.request_via_team")}
                  </Button>
                ) : (
                  <Button
                    asChild
                    variant="solid"
                    color="blue"
                    className="mt-3 w-full font-bold sm:w-auto"
                  >
                    <Link
                      to="/case-request"
                      search={{ tutor: t.tutor_code, req_mode: requestMode }}
                    >
                      <MessageCircle className="mr-2 h-4 w-4" />{" "}
                      {translate("profile.request_via_team")}
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="py-8 sm:py-10">
          <div className="mx-auto max-w-[1536px] px-4 sm:px-6">
            <div className="mb-8">
              <ActiveCasesSection
                subject={{ kind: "tutor", tutorCode: t.tutor_code }}
                isOwner={Boolean(user && user.id === t.user_id)}
              />
            </div>
            <div>
              {/* Issue #394 (TDO liability): non-Gold-Verified profiles must
                  proactively flag their scores as self-reported, never render a
                  generic "Verified" checkmark. Gate matches the card badge
                  (public-tutor-card: badge only for staff-approved grades) so a
                  tutor never shows a Verified card badge alongside a
                  Self-Reported pill here; the tier check stays belt-and-braces. */}
              {(t.approved_grade_labels?.length ?? 0) === 0 &&
              t.verification_tier !== "tier_2_verified" ? (
                <p className="mb-4 inline-flex w-full items-start gap-2 rounded-md border border-border bg-muted px-3 py-2 text-xs leading-snug text-muted-foreground sm:w-auto sm:max-w-xl">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    <span className="font-bold">{translate("profile.self_reported")}:</span>{" "}
                    {translate("profile.self_reported_note")}
                  </span>
                </p>
              ) : null}
              {(() => {
                // Issue #411: Core Academic Breakdown, per-curriculum groups
                // with the total as the header and the existing vertical-bar
                // grade rows underneath; hidden when there are no scores at
                // all (Examiner / pro tutors).
                const breakdown = academicBreakdown(t);
                if (breakdown.length === 0) return null;
                return (
                  <ProfileSection icon={LineChart} title={translate("profile.section_academic")}>
                    <div className="space-y-4">
                      {breakdown.map((group, index) => (
                        <CoreAcademicGroupBlock
                          key={`${group.curriculum}-${index}`}
                          group={group}
                          isFirst={index === 0}
                        />
                      ))}
                    </div>
                  </ProfileSection>
                );
              })()}

              {/* Issue #190: University vertical block, extends the existing
                  education lines (university + degree stay in the header);
                  adds year of study, GPA, courses taught and course grades. */}
              {hasUniversityBlock ? (
                <ProfileSection
                  icon={GraduationCap}
                  title={translate("verticals.profile_university")}
                >
                  <div className="space-y-3 text-sm">
                    {universityYear || universityGpa !== null ? (
                      <div className="flex flex-wrap gap-x-6 gap-y-1">
                        {universityYear ? (
                          <p className="leading-relaxed">
                            <span className="font-bold text-[color:var(--ink)]">
                              {translate("verticals.profile_year_of_study")}:
                            </span>{" "}
                            <span className="text-muted-foreground">
                              {yearOfStudyLabel(universityYear)}
                            </span>
                          </p>
                        ) : null}
                        {universityGpa !== null ? (
                          <p className="leading-relaxed">
                            <span className="font-bold text-[color:var(--ink)]">
                              {translate("verticals.profile_gpa")}
                            </span>{" "}
                            <span className="text-muted-foreground">{universityGpa}</span>
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {universityCourses.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="font-bold text-[color:var(--ink)]">
                          {translate("verticals.profile_courses")}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {universityCourses.map((course) => (
                            <span
                              key={course}
                              className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-[color:var(--ink)]"
                            >
                              {course}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                    {courseGradeLines.length > 0 ? (
                      <div className="space-y-1.5">
                        <p className="font-bold text-[color:var(--ink)]">
                          {translate("verticals.profile_course_grades")}
                        </p>
                        <ul className="space-y-1">
                          {courseGradeLines.map((row) => (
                            <li key={row.course} className="leading-relaxed text-muted-foreground">
                              {formatCourseGradeLine(row)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                </ProfileSection>
              ) : null}

              {/* Issue #190: Kindergarten block, translated topic tags from
                  subjects (gated on the level opt-in OR topics present; no
                  topics → no chips to list, so nothing renders). */}
              {hasKindergartenBlock && kindergartenTopics.length > 0 ? (
                <ProfileSection icon={School} title={translate("verticals.profile_kindergarten")}>
                  <div className="flex flex-wrap gap-1.5">
                    {kindergartenTopics.map((topic) => (
                      <span
                        key={topic}
                        className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-[color:var(--ink)]"
                      >
                        {kindergartenTopicLabel(topic)}
                      </span>
                    ))}
                  </div>
                </ProfileSection>
              ) : null}

              {profileBio || t.achievements.length > 0 ? (
                <ProfileSection icon={Award} title={translate("profile.section_achievements")}>
                  <div className="space-y-4">
                    {profileBio ? (
                      <MarkdownText className="text-[color:var(--ink)]">{profileBio}</MarkdownText>
                    ) : null}
                    {t.achievements.length > 0 ? (
                      <ul className="space-y-2.5">
                        {t.achievements.map((achievement, index) => (
                          <li key={`${achievement.short_text}-${index}`} className="flex gap-2.5">
                            <Sparkles
                              className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--muted-foreground)]"
                              strokeWidth={2.1}
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[color:var(--ink)]">
                                {achievement.short_text}
                              </p>
                              {achievement.detail_text ? (
                                <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-[color:var(--ink)]">
                                  {achievement.detail_text}
                                </p>
                              ) : null}
                              {/* #575: public photo proof thumbnail — opens the
                              image large; the tutor chose to publish it. */}
                              {achievement.proof_image_path ? (
                                <AchievementProof
                                  path={achievement.proof_image_path}
                                  label={achievement.short_text}
                                />
                              ) : null}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </ProfileSection>
              ) : null}

              {/* Issue #312: the tutor's public notes with delivered-order
                  bought counts; hidden when the tutor has none. Sits under
                  the bio, above the marketplace section (#176). */}
              <TutorAuthoredNotes tutorCode={t.tutor_code} />

              {/* Issue #97: Trophy Cabinet, optional award photos; hidden
                  entirely when the tutor uploaded none. */}
              {t.portfolio_images.length > 0 ? (
                <ProfileSection icon={Trophy} title={translate("profile.section_trophy")}>
                  <TrophyCabinet images={t.portfolio_images} />
                </ProfileSection>
              ) : null}

              {/* Issue #119: tutor-written self-introduction; hidden entirely
                  when blank so profiles without one keep no empty gap. */}
              {selfIntroduction ? (
                <ProfileSection icon={User} title={translate("profile.section_about")}>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-[color:var(--ink)] sm:text-base">
                    {selfIntroduction}
                  </p>
                  {/* Issue #216: report the introduction. */}
                  <div className="mt-3">
                    <InlineReportLink
                      targetType="tutor_introduction"
                      targetId={t.id}
                      label={translate("report.item_introduction")}
                    />
                  </div>
                </ProfileSection>
              ) : null}

              {t.subjects.length > 0 || t.ia_ee_tok_support.length > 0 ? (
                <ProfileSection icon={Layers} title={translate("profile.section_subjects")}>
                  <div className="text-left text-sm">
                    {t.subjects.length > 0 ? (
                      <div className="space-y-1">
                        {subjectGroups.map((group) => (
                          <p key={group.systemId} className="leading-relaxed text-sm">
                            <span className="font-bold text-[color:var(--ink)]">
                              {group.systemLabel}:
                            </span>{" "}
                            <span className="text-muted-foreground">
                              {group.subjects.join(", ")}
                            </span>
                          </p>
                        ))}
                      </div>
                    ) : null}
                    {t.ia_ee_tok_support.length > 0 ? (
                      <p className="mt-1 text-muted-foreground">
                        <span className="font-bold text-[color:var(--ink)]">IA / EE / TOK:</span>{" "}
                        {t.ia_ee_tok_support.join(", ")}
                        {t.ia_ee_tok_notes ? `, ${t.ia_ee_tok_notes}` : ""}
                      </p>
                    ) : null}
                  </div>
                </ProfileSection>
              ) : null}

              {hasRatesBlock ? (
                <ProfileSection icon={Coins} title={translate("profile.section_rates")}>
                  <ul className="divide-y divide-border overflow-hidden rounded-sm border border-border">
                    {t.online_rate !== null ? (
                      <li className="flex items-center justify-between gap-4 px-4 py-2.5">
                        <span className="text-sm font-bold text-[color:var(--ink)]">
                          {translate("profile.rates_online")}
                        </span>
                        <RateValue rate={t.online_rate} nativeCurrency={t.currency} />
                      </li>
                    ) : null}
                    {t.inperson_rate !== null ? (
                      <li className="px-4 py-2.5">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-sm font-bold text-[color:var(--ink)]">
                            {translate("profile.rates_inperson")}
                          </span>
                          <RateValue rate={t.inperson_rate} nativeCurrency={t.currency} />
                        </div>
                        {t.travel_note ? (
                          <p className="mt-1 text-xs text-muted-foreground">{t.travel_note}</p>
                        ) : null}
                      </li>
                    ) : null}
                    {extraRateRows.map((row, index) => (
                      <li key={`${row.label}-${index}`} className="px-4 py-2.5">
                        <div className="flex items-center justify-between gap-4">
                          <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold text-[color:var(--ink)]">
                            {row.label}
                            {/* #391: what the rate buys, per-student group
                                band or bootcamp; plain 1-on-1 rows stay bare. */}
                            {row.mode && row.mode !== "one_on_one" ? (
                              <span className="whitespace-nowrap rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-bold leading-tight text-[color:var(--ink)]">
                                {translate(`settings.my_tutor.rate_mode_${row.mode}`)}
                              </span>
                            ) : null}
                          </span>
                          <RateValue rate={row.rate} nativeCurrency={t.currency} />
                        </div>
                        {/* #391: optional expandable per-row description
                            (contact-filtered at save time, max 300 chars). */}
                        {row.description ? (
                          <Collapsible className="mt-1">
                            <CollapsibleTrigger className="group cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-[color:var(--ink)]">
                              {translate("settings.my_tutor.rate_row_details_toggle")}
                              <ChevronDown
                                className="ml-1 inline-block h-3 w-3 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                                aria-hidden="true"
                              />
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                {row.description}
                              </p>
                            </CollapsibleContent>
                          </Collapsible>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {hasActiveConversion(displayCurrency, fxRates) ? (
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {translate("currency.profile_disclaimer", {
                        currency: displayCurrency,
                      })}
                    </p>
                  ) : null}
                  {t.rate_note ? (
                    <p className="mt-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {t.rate_note}
                    </p>
                  ) : null}
                </ProfileSection>
              ) : null}

              {/* Issue #391: the tutor's open small-group cohorts, with
                  booking on the /group-classes board. Hidden when none. */}
              {inquiry.kind !== "waitlist" && t.id ? (
                <ProfileSection icon={Users} title={translate("profile.section_group_classes")}>
                  <TutorGroupClassesSection tutorId={t.id} />
                </ProfileSection>
              ) : null}

              {/* Issue #768: the hourly Open/Occupied calendar replaces the
                  3-hour grid and its hide-when-empty behaviour — the section
                  stays visible with the empty state when no Open hours exist.
                  #798: rendered in the tutor's stored zone, with the reader's
                  own zone named alongside it. */}
              <ProfileSection icon={Clock} title={translate("profile.section_availability")}>
                <AvailabilityHourlyGrid
                  openHours={openHours}
                  occupiedHours={occupied}
                  tutorCode={t.tutor_code}
                  allowPrefill={requestActionable}
                  timezone={t.timezone}
                  viewerTimezone={viewerTimezone}
                />
              </ProfileSection>

              {/* Issues #83 + #105 (+ reviews half of #116): verified
                  parent/student reviews, admin-curated; hidden when empty. */}
              {reviews.length > 0 ? (
                <ProfileSection icon={MessageCircle} title={translate("profile.section_reviews")}>
                  <TutorReviews reviews={reviews} />
                </ProfileSection>
              ) : null}

              {/* #205 + #287 + #794 §2.1: in-platform case reviews, average +
                  count from the FIRST published parent→tutor review with a
                  "New" cue until three; the whole block hides at zero. */}
              {caseReviewSummary && caseReviewSummary.count > 0 ? (
                <ProfileSection icon={Star} title={translate("sor.case_reviews_title")}>
                  <ReviewSummaryBlock tutorId={t.id} summary={caseReviewSummary} />
                </ProfileSection>
              ) : null}

              {/* Issues #131/#134: study materials marketplace listings;
                  hidden entirely when the tutor has none. */}
              {materials.length > 0 ? (
                <ProfileSection icon={BookOpen} title={translate("materials.section_title")}>
                  <TutorMaterialsSection
                    tutorId={t.id}
                    tutorName={t.display_name}
                    tutorCode={t.tutor_code}
                    whatsappNumber={whatsappNumber}
                  />
                </ProfileSection>
              ) : null}

              <ProfileSection icon={MapPin} title={translate("profile.section_lesson")}>
                <ul className="space-y-3.5">
                  <LessonDetailRow
                    icon={Globe}
                    label={translate("profile.label_format")}
                    value={lessonFormat}
                    iconClassName="text-[color:var(--ink)]"
                  />
                  <LessonDetailRow
                    icon={MapPin}
                    label={translate("profile.label_location")}
                    value={lessonLocation}
                    iconClassName="text-[color:var(--ink)]"
                  />
                  <LessonDetailRow
                    icon={Languages}
                    label={translate("profile.label_languages")}
                    value={lessonLanguages}
                    iconClassName="text-[color:var(--ink)]"
                  />
                </ul>
              </ProfileSection>
            </div>
          </div>
        </section>

        {similarLoading || suggestedTutors.length > 0 ? (
          <section className="border-t border-border bg-muted/30 py-10 sm:py-12">
            <div className="mx-auto max-w-[1536px] px-4 sm:px-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-[color:var(--ink)] sm:text-3xl">
                    {translate("rail.similar_tutors.title")}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {translate("rail.similar_tutors.subtitle")}
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link to="/tutors">{translate("profile.browse_all")}</Link>
                </Button>
              </div>
              <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                {similarLoading
                  ? [0, 1, 2].map((slot) => (
                      <Skeleton key={slot} className="h-80 w-full rounded-[var(--radius-panel)]" />
                    ))
                  : null}
                {similarEntries.map(({ tutor: candidate, reason }) => {
                  const candidateInquiry = getTutorInquiryAction(
                    candidate,
                    whatsappNumber,
                    i18n.language,
                  );
                  return (
                    <div key={candidate.id} className="flex min-w-0 flex-col gap-2">
                      <span className="w-fit rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        {translate(`rail.similar_tutors.badge_${reason}`)}
                      </span>
                      <PublicTutorCard
                        tutor={candidate}
                        engagement={engagementSummaries?.get(candidate.id) ?? null}
                        priceSuffix={translate("featured.per_hour")}
                        onOpen={(code) =>
                          void navigate({ to: "/tutors/$tutorCode", params: { tutorCode: code } })
                        }
                        footerAction={
                          candidateInquiry.kind === "status" ? (
                            <span className="inline-flex h-9 items-center rounded-sm bg-[color:var(--ink)]/[0.06] px-4 text-[13px] font-bold text-[color:var(--ink)]">
                              {candidateInquiry.label}
                            </span>
                          ) : (
                            <Button
                              asChild
                              className="h-9 rounded-sm bg-[color:var(--surface-invert)] px-4 text-[13px] font-bold text-[color:var(--surface-invert-fg)] hover:bg-[color:var(--surface-invert-hover)]"
                            >
                              <a
                                href={candidateInquiry.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(event) => event.stopPropagation()}
                              >
                                {candidateInquiry.kind === "pre_book" &&
                                candidate.earliest_start_date
                                  ? translate("tutor_card.prebook_cta", {
                                      date: formatAvailabilityDate(
                                        candidate.earliest_start_date,
                                        i18n.language,
                                      ),
                                    })
                                  : translate("profile.request_tutor")}
                              </a>
                            </Button>
                          )
                        }
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-8 rounded-sm border border-border bg-[color:var(--surface)] px-5 py-4 sm:px-6">
                <p className="text-sm text-muted-foreground sm:text-base">
                  {translate("profile.cant_find")}{" "}
                  <span className="font-bold text-[color:var(--ink)]">
                    {translate("profile.skip_pitch")}
                  </span>
                </p>
                <Button asChild variant="solid" color="blue" className="mt-3 font-bold">
                  <Link
                    to="/case-request"
                    search={{ tutor: tutor.tutor_code, req_mode: requestMode }}
                  >
                    {translate("profile.submit_case")}
                  </Link>
                </Button>
              </div>
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </div>
  );
}
