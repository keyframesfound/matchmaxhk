import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ClipboardList,
  ExternalLink,
  Eye,
  MousePointerClick,
  Tag,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { format } from "date-fns";

import { SiteHeader } from "@/components/layout/SiteHeader";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { EmptyState } from "@/components/business/empty-state";
import { BusinessLayout, UsageMeter } from "@/components/business/business-layout";
import { CoursesPanel } from "@/features/business/courses-panel";
import { TeamPanel } from "@/features/business/team-panel";
import { ProfilePanel } from "@/features/business/profile-panel";
import { getOrganizationCases } from "@/features/cases/centre-case.functions";
import { OrganisationLessonsPanel } from "@/features/business/organisation-lessons-panel";
import { EngagementSummaryCard } from "@/features/cases/engagement-summary-card";
import { useAuth } from "@/features/auth/useAuth";
import { useMyOrganization } from "@/features/business/useMyOrganization";
import { useTheme } from "@/features/theme/ThemeProvider";
import {
  getBusinessAnalytics,
  type BusinessAnalytics,
} from "@/features/business/business.functions";
import {
  courseModeLabel,
  fetchCoursesByOrganizationId,
  formatCoursePrice,
} from "@/features/courses/queries";
import { cn } from "@/lib/utils";
import { CENTRE_MARKET_ENABLED } from "@/lib/feature-flags";

import { NotFoundComponent } from "./__root";

/*
 * Recharts SVG attributes can't resolve CSS custom properties, so series/grid
 * colors resolve from the active theme (inline styles like contentStyle can).
 * Light = ink second series; dark swaps it to Sky per the brand gradient.
 */
const CHART_THEME = {
  light: { grid: "#e2e8f0", tick: "#64748b", ink: "#0f1419", azure: "#1d9bf0" },
  dark: { grid: "#2e3033", tick: "#9ba1a6", ink: "#8ecdf8", azure: "#1d9bf0" },
} as const;

export const Route = createFileRoute("/_authenticated/business/")({
  validateSearch: (search: Record<string, unknown>) => {
    const tab = typeof search.tab === "string" ? search.tab : undefined;
    return {
      tab:
        tab === "courses" ||
        tab === "cases" ||
        tab === "team" ||
        tab === "profile" ||
        tab === "overview"
          ? tab
          : undefined,
    };
  },
  head: () => ({
    meta: [
      { title: "Business overview | MatchMax" },
      {
        name: "description",
        content: "Manage your organisation's courses, team and public profile on MatchMax.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BusinessOverview,
});

type ConsoleTab = "overview" | "courses" | "cases" | "team" | "profile";

function BusinessOverview() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { tab: searchTab } = Route.useSearch();
  const tab: ConsoleTab = (searchTab as ConsoleTab) ?? "overview";
  const { user } = useAuth();
  const { membership, organization, usage, isLoading } = useMyOrganization();
  const { resolvedTheme } = useTheme();
  const chart = resolvedTheme === "dark" ? CHART_THEME.dark : CHART_THEME.light;
  const [onboardingDismissed, setOnboardingDismissed] = useState(
    () => typeof window !== "undefined" && localStorage.getItem("mm-onboarding-dismissed") === "1",
  );

  const { data: recentCourses } = useQuery({
    queryKey: ["my-organization-recent-courses", organization?.id],
    queryFn: () => fetchCoursesByOrganizationId(organization!.id, 3),
    enabled: !!organization,
  });

  const analyticsFn = useServerFn(getBusinessAnalytics);
  const { data: analytics } = useQuery({
    queryKey: ["business-analytics", organization?.id],
    queryFn: () =>
      analyticsFn({ data: { organizationId: organization!.id } }) as Promise<BusinessAnalytics>,
    enabled: !!organization,
  });

  const showOnboarding = !!organization && !onboardingDismissed;

  const onboardingSteps = organization
    ? [
        { label: "Create your account", done: true, tab: "overview" as ConsoleTab },
        {
          label: "Complete your business profile",
          done: !!(organization.tagline && organization.description && organization.district),
          tab: "profile" as ConsoleTab,
        },
        {
          label: "Upload your logo & cover",
          done: !!(organization.logo_url && organization.cover_image_url),
          tab: "profile" as ConsoleTab,
        },
        {
          label: "Post your first course",
          done: (usage?.coursesUsed ?? 0) > 0,
          tab: "courses" as ConsoleTab,
        },
        {
          label: "Invite your team",
          done: (usage?.memberCount ?? 1) > 1,
          tab: "team" as ConsoleTab,
        },
      ]
    : [];
  const completedSteps = onboardingSteps.filter((step) => step.done).length;
  const onboardingPercent = Math.round((completedSteps / onboardingSteps.length) * 100);

  const dismissOnboarding = () => {
    setOnboardingDismissed(true);
    localStorage.setItem("mm-onboarding-dismissed", "1");
  };

  const switchTab = (next: string) => {
    navigate({ to: "/business", search: { tab: next } });
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col bg-muted/40">
        <SiteHeader />
        <main className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted-foreground">{t("common.loading.content")}</p>
        </main>
      </div>
    );
  }

  if (!CENTRE_MARKET_ENABLED && !membership) {
    return <NotFoundComponent />;
  }

  if (!user) {
    return (
      <div className="flex h-screen flex-col overflow-hidden bg-background">
        <SiteHeader />
        <main className="flex flex-1 items-center justify-center px-4 py-16">
          <EmptyState
            title="Sign in to continue"
            description="You need a MatchMax account to access the business console."
            action={
              <Button asChild>
                <Link to="/auth">Sign in</Link>
              </Button>
            }
          />
        </main>
      </div>
    );
  }

  if (!membership || !organization) {
    return (
      <div className="flex h-screen flex-col overflow-hidden bg-background">
        <SiteHeader />
        <main className="flex flex-1 items-center justify-center px-4 py-16">
          <div className="w-full max-w-lg">
            <EmptyState
              icon={BookOpen}
              title="No business account yet"
              description="Create a business account to post courses on MatchMax, up to 10 courses on the Business plan, unlimited on Enterprise."
              action={
                <Button
                  onClick={() => navigate({ to: "/business/join" })}
                  variant="solid"
                  color="blue"
                  className="font-bold"
                >
                  Create a business account
                </Button>
              }
              secondaryAction={
                // /pricing 404s while the centre market is off, so do not link
                // to a page the router refuses to serve.
                CENTRE_MARKET_ENABLED ? (
                  <Button variant="outline" asChild>
                    <Link to="/pricing">Compare plans</Link>
                  </Button>
                ) : undefined
              }
            />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <SiteHeader />
      <BusinessLayout
        organization={organization}
        usage={usage}
        activeTab={tab}
        onTabChange={switchTab}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[color:var(--ink)]">Overview</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {organization.tagline ?? "Your business account on MatchMax"}
            </p>
          </div>
          <PlanBadgeInline plan={organization.plan} status={organization.status} />
        </div>

        {organization.status === "pending" && (
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/20 dark:bg-amber-500/10">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-400">
              Your account is pending activation
            </p>
            <p className="mt-1 text-sm text-amber-700/80 dark:text-amber-400/80">
              Our team is reviewing your organization. Once activated, your courses will appear in
              the public directory automatically. You can already set up courses and your team.
            </p>
          </div>
        )}

        <Tabs value={tab} onValueChange={switchTab} className="mt-8 gap-6">
          <TabsContent value="overview">
            {/* Engagement stats (last 30 days) */}
            <div className="grid grid-cols-2 divide-x divide-y divide-border rounded-lg border border-border bg-card sm:grid-cols-4 sm:divide-y-0">
              <EngagementStat
                icon={Eye}
                label="Impressions"
                value={analytics?.totals.impression.current ?? 0}
                previous={analytics?.totals.impression.previous ?? 0}
                loading={!analytics}
              />
              <EngagementStat
                icon={BookOpen}
                label="Profile views"
                value={analytics?.totals.profile_view.current ?? 0}
                previous={analytics?.totals.profile_view.previous ?? 0}
                loading={!analytics}
              />
              <EngagementStat
                icon={Tag}
                label="Course views"
                value={analytics?.totals.course_view.current ?? 0}
                previous={analytics?.totals.course_view.previous ?? 0}
                loading={!analytics}
              />
              <EngagementStat
                icon={MousePointerClick}
                label="Contact clicks"
                value={analytics?.totals.contact_click.current ?? 0}
                previous={analytics?.totals.contact_click.previous ?? 0}
                loading={!analytics}
              />
            </div>

            {/* Traffic charts */}
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <section className="rounded-lg border border-border bg-card p-5">
                <div>
                  <h2 className="text-lg font-bold text-[color:var(--ink)]">Reach</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Directory impressions and public profile views over the last 30 days
                  </p>
                </div>
                <div className="mt-4 h-60">
                  {analytics ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={analytics.daily}
                        margin={{ top: 4, right: 8, bottom: 0, left: -18 }}
                      >
                        <defs>
                          <linearGradient id="mmImpressions" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={chart.azure} stopOpacity={0.25} />
                            <stop offset="100%" stopColor={chart.azure} stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="mmProfileViews" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={chart.ink} stopOpacity={0.25} />
                            <stop offset="100%" stopColor={chart.ink} stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chart.grid} />
                        <XAxis
                          dataKey="date"
                          tickFormatter={(value: string) =>
                            format(new Date(`${value}T00:00:00`), "MMM d")
                          }
                          tickLine={false}
                          axisLine={false}
                          minTickGap={28}
                          tick={{ fontSize: 11, fill: chart.tick }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fontSize: 11, fill: chart.tick }}
                        />
                        <Tooltip
                          labelFormatter={(value) =>
                            format(new Date(`${String(value)}T00:00:00`), "EEE, MMM d")
                          }
                          contentStyle={{
                            borderRadius: 10,
                            border: "1px solid var(--border)",
                            background: "var(--popover)",
                            color: "var(--popover-foreground)",
                            fontSize: 12,
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Area
                          type="monotone"
                          dataKey="impression"
                          name="Impressions"
                          stroke={chart.azure}
                          strokeWidth={2}
                          fill="url(#mmImpressions)"
                        />
                        <Area
                          type="monotone"
                          dataKey="profile_view"
                          name="Profile views"
                          stroke={chart.ink}
                          strokeWidth={2}
                          fill="url(#mmProfileViews)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      Loading analytics…
                    </div>
                  )}
                </div>
              </section>

              <section className="rounded-lg border border-border bg-card p-5">
                <div>
                  <h2 className="text-lg font-bold text-[color:var(--ink)]">Engagement</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Course views and contact clicks over the last 30 days
                  </p>
                </div>
                <div className="mt-4 h-60">
                  {analytics ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analytics.daily}
                        margin={{ top: 4, right: 8, bottom: 0, left: -18 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chart.grid} />
                        <XAxis
                          dataKey="date"
                          tickFormatter={(value: string) =>
                            format(new Date(`${value}T00:00:00`), "MMM d")
                          }
                          tickLine={false}
                          axisLine={false}
                          minTickGap={28}
                          tick={{ fontSize: 11, fill: chart.tick }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fontSize: 11, fill: chart.tick }}
                        />
                        <Tooltip
                          labelFormatter={(value) =>
                            format(new Date(`${String(value)}T00:00:00`), "EEE, MMM d")
                          }
                          contentStyle={{
                            borderRadius: 10,
                            border: "1px solid var(--border)",
                            background: "var(--popover)",
                            color: "var(--popover-foreground)",
                            fontSize: 12,
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          dataKey="course_view"
                          name="Course views"
                          fill={chart.azure}
                          radius={[3, 3, 0, 0]}
                        />
                        <Bar
                          dataKey="contact_click"
                          name="Contact clicks"
                          fill={chart.ink}
                          radius={[3, 3, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      Loading analytics…
                    </div>
                  )}
                </div>
              </section>
            </div>

            <div className={cn("mt-4 grid gap-4", showOnboarding && "lg:grid-cols-[1.5fr_1fr]")}>
              {showOnboarding && (
                <section className="overflow-hidden rounded-lg border border-border bg-card">
                  <div className="flex items-start justify-between gap-3 border-b border-border p-6 pb-4">
                    <div className="flex flex-col gap-2">
                      <h2 className="text-lg font-bold text-[color:var(--ink)]">Getting started</h2>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {completedSteps} of {onboardingSteps.length} complete
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={dismissOnboarding}
                      aria-label="Dismiss getting started checklist"
                      className="text-muted-foreground transition-colors hover:text-[color:var(--ink)]"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>

                  <div className="px-6 pt-4">
                    <Progress
                      value={onboardingPercent}
                      className="h-1.5 bg-muted [&>div]:bg-[#1d9bf0]"
                    />
                  </div>

                  <ul className="flex flex-col p-2">
                    {onboardingSteps.map((step) => (
                      <li key={step.label}>
                        <button
                          type="button"
                          onClick={() => switchTab(step.tab)}
                          className="flex w-full items-center gap-3 rounded-md px-4 py-2.5 text-left text-sm transition-colors hover:bg-muted/60"
                        >
                          <span
                            className={cn(
                              "flex size-5 shrink-0 items-center justify-center rounded-full border",
                              step.done
                                ? "border-[color:var(--btn-accent)] bg-[color:var(--btn-accent)] text-[color:var(--btn-accent-fg)]"
                                : "border-border",
                            )}
                          >
                            {step.done && <Check className="h-3 w-3" aria-hidden />}
                          </span>
                          <span
                            className={cn(
                              "flex-1",
                              step.done
                                ? "text-muted-foreground line-through"
                                : "font-medium text-[color:var(--ink)]",
                            )}
                          >
                            {step.label}
                          </span>
                          {!step.done && (
                            <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="rounded-lg border border-border bg-card p-6">
                <h2 className="text-lg font-bold text-[color:var(--ink)]">Plan & usage</h2>
                {usage ? (
                  <div className="mt-4 space-y-4">
                    <UsageMeter
                      used={usage.coursesUsed}
                      limit={usage.courseLimit}
                      label="Courses"
                    />
                    <UsageMeter
                      used={usage.memberCount}
                      limit={usage.memberLimit}
                      label="Team members"
                    />
                  </div>
                ) : null}
                <p className="mt-4 text-xs text-muted-foreground">
                  Need more courses or admin seats? Contact us to upgrade to Enterprise.
                </p>
              </section>
            </div>

            <section className="mt-8">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-[color:var(--ink)]">Recent posts</h2>
                <Button variant="outline" size="sm" onClick={() => switchTab("courses")}>
                  Manage courses
                </Button>
              </div>
              <div className="mt-4 space-y-3">
                {(recentCourses ?? []).length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                    No published courses yet, post your first course to appear in the directory.
                  </div>
                ) : (
                  (recentCourses ?? []).map((course) => {
                    const price = formatCoursePrice(course.price, course.currency);
                    return (
                      <a
                        key={course.id}
                        href={`/courses/${course.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-4 rounded-lg border border-border bg-card p-4 transition-colors hover:bg-muted/50"
                      >
                        {course.image_url ? (
                          <img
                            src={course.image_url}
                            alt=""
                            className="h-14 w-20 shrink-0 rounded-md border border-border object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
                            <BookOpen className="h-5 w-5" />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[color:var(--ink)]">
                            {course.title}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            {course.level ?? "General"} · {courseModeLabel(course.mode)}
                            {price ? ` · ${price}` : ""}
                            {` · Posted ${format(new Date(course.created_at), "d MMM yyyy")}`}
                          </p>
                        </div>
                        <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
                      </a>
                    );
                  })
                )}
              </div>
            </section>
          </TabsContent>

          <TabsContent value="courses">
            <CoursesPanel />
          </TabsContent>

          <TabsContent value="team">
            <TeamPanel />
          </TabsContent>

          <TabsContent value="profile">
            <ProfilePanel />
          </TabsContent>
          <TabsContent value="cases">
            <RequestsPanel
              organizationId={organization.id}
              organizationStatus={organization.status}
            />
          </TabsContent>
        </Tabs>
      </BusinessLayout>
    </div>
  );
}

function EngagementStat({
  icon: Icon,
  label,
  value,
  previous,
  loading,
}: {
  icon: typeof Eye;
  label: string;
  value: number;
  previous: number;
  loading: boolean;
}) {
  const delta =
    previous > 0 ? Math.round(((value - previous) / previous) * 100) : value > 0 ? null : 0;
  return (
    <div className="flex flex-col gap-0.5 px-4 py-4">
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {label}
      </span>
      <span className="text-xl font-bold tabular-nums text-[color:var(--ink)]">
        {loading ? "…" : value.toLocaleString("en-HK")}
      </span>
      <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
        last 30 days
        {delta !== null && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 font-semibold",
              delta > 0
                ? "text-emerald-600 dark:text-emerald-400"
                : delta < 0
                  ? "text-red-500 dark:text-red-400"
                  : "text-muted-foreground",
            )}
          >
            {delta > 0 ? <TrendingUp className="h-3 w-3" /> : null}
            {delta < 0 ? <TrendingDown className="h-3 w-3" /> : null}
            {delta > 0 ? `+${delta}%` : delta === 0 ? "0%" : `${delta}%`}
          </span>
        )}
        {delta === null && (
          <span className="font-medium text-emerald-600 dark:text-emerald-400">new</span>
        )}
      </span>
    </div>
  );
}

function PlanBadgeInline({ plan, status }: { plan: string; status: string }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
          plan === "enterprise"
            ? "bg-violet-50 text-violet-700 ring-violet-700/10 dark:bg-violet-500/10 dark:text-violet-400 dark:ring-violet-400/20"
            : "bg-blue-50 text-blue-700 ring-blue-700/10 dark:bg-blue-500/10 dark:text-blue-400 dark:ring-blue-400/20"
        }`}
      >
        {plan === "enterprise" ? "Enterprise" : "Business"}
      </span>
      <span
        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
          status === "active"
            ? "bg-emerald-50 text-emerald-700 ring-emerald-700/10 dark:bg-emerald-500/10 dark:text-emerald-400 dark:ring-emerald-400/20"
            : status === "pending"
              ? "bg-amber-50 text-amber-700 ring-amber-700/10 dark:bg-amber-500/10 dark:text-amber-400 dark:ring-amber-400/20"
              : "bg-red-50 text-red-700 ring-red-700/10 dark:bg-red-500/10 dark:text-red-400 dark:ring-red-400/20"
        }`}
      >
        {status === "active" ? "Active" : status === "pending" ? "Pending" : "Suspended"}
      </span>
    </div>
  );
}

// Issue #412: the org's case requests, triage status at a glance, with the
// compliance-hold state surfaced so centres understand the review step.
function RequestsPanel({
  organizationId,
  organizationStatus,
}: {
  organizationId: string;
  organizationStatus: "pending" | "active" | "suspended";
}) {
  const { t } = useTranslation();
  const casesFn = useServerFn(getOrganizationCases);
  const { data: cases = [], isLoading } = useQuery({
    queryKey: ["organization-cases", organizationId],
    queryFn: () => casesFn({ data: { orgId: organizationId } }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[color:var(--ink)]">Case requests</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Independent educator engagements requested by your organisation.
          </p>
        </div>
        <Button asChild variant="solid" color="blue" className="font-bold">
          <Link to="/business/cases/new">New case request</Link>
        </Button>
      </div>

      {organizationStatus !== "active" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-400">
          Your account is still under Business Registration review, case requests open once your
          account is activated.
        </div>
      ) : (
        // #461 3d: lessons on this centre's cases (value + hours, no tutor net).
        <OrganisationLessonsPanel organizationId={organizationId} />
      )}

      {isLoading ? (
        <p className="text-sm text-muted-foreground">{t("common.loading.content")}</p>
      ) : cases.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No case requests yet"
          description="Engage an independent educator for a course module, exam clinic, or class series."
          action={
            <Button variant="solid" color="blue" className="font-bold" asChild>
              <Link to="/business/cases/new">New case request</Link>
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-card">
          {cases.map((row) => {
            const held = row.status === "compliance_hold";
            // #815 §2.5 (AC-CRS-2): a course showcase enquiry is a lead, not a
            // dispatched case. Surface who enquired and which tutor they asked for.
            const isCourseEnquiry = row.source === "website_centre_course";
            const requestedTutorTag = isCourseEnquiry
              ? ((row.tags ?? []).find((tag) => tag.startsWith("[Requested Tutor:")) ?? null)
              : null;
            const requestedTutorLabel = requestedTutorTag
              ? requestedTutorTag.replace(/^\[/, "").replace(/\]$/, "")
              : null;
            return (
              <div key={row.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[color:var(--ink)]">
                      {row.title}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {row.case_code}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {new Date(row.created_at).toLocaleDateString()} ·{" "}
                      {held
                        ? "On compliance hold, under review before it can reach educators"
                        : row.status === "matched"
                          ? "Matched with an educator"
                          : row.status === "closed"
                            ? "Closed"
                            : row.status === "rejected"
                              ? "Declined"
                              : "With the matching desk"}
                    </p>
                    {isCourseEnquiry ? (
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="font-medium">Enquirer</span>
                        {row.contact_name ? <span>{row.contact_name}</span> : null}
                        {row.contact_phone ? (
                          <a href={`tel:${row.contact_phone}`}>{row.contact_phone}</a>
                        ) : null}
                        {row.contact_email ? <span>{row.contact_email}</span> : null}
                      </p>
                    ) : null}
                    {requestedTutorLabel ? (
                      <span className="mt-1 inline-flex rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        {requestedTutorLabel}
                      </span>
                    ) : null}
                    {isCourseEnquiry ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Course enquiry, not a paid enrolment.
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                      held
                        ? "bg-purple-500/15 text-purple-700 dark:text-purple-400"
                        : row.status === "matched"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                    )}
                  >
                    {held ? "Compliance hold" : (STATUS_LABELS[row.status] ?? row.status)}
                  </span>
                </div>
                {/* Issue #412 F: matched engagements confirm the summary on the
                  exact version before contact details are finalised. */}
                {row.status === "matched" ? (
                  <div className="pb-3">
                    <EngagementSummaryCard caseId={row.id} party="customer" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const STATUS_LABELS: Record<string, string> = {
  new: "In review",
  contacted: "Contacting",
  compliance_hold: "Compliance hold",
  matched: "Matched",
  closed: "Closed",
  rejected: "Declined",
};
