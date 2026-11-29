import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { supabase } from "@/integrations/supabase/client";
import { Segmented } from "@/components/search/search-controls";
import {
  CASE_FUNNEL_SIDE,
  CASE_FUNNEL_STEPS,
  NOT_INSTRUMENTED_891,
  SITE_FUNNEL_STEPS,
  buildFunnel,
  caseUntracked,
  hktDate,
  type FunnelStep,
} from "@/features/analytics/funnels";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics, MatchMax Admin" },
      { name: "description", content: "Website and matching funnels." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminAnalytics,
});

const PERIODS = ["7", "30", "90"] as const;
type Period = (typeof PERIODS)[number];

/**
 * Issue #895: staff-only analytics (admin / super_admin; the RPCs enforce
 * it). Public-site funnel from first-party coarse events, and the matching
 * funnel straight from case_funnel_events. All dates are HKT.
 */
function AdminAnalytics() {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<Period>("30");
  const [locale, setLocale] = useState<"" | "en" | "zh">("");
  const [viewport, setViewport] = useState<"" | "mobile" | "desktop">("");
  const range = useMemo(() => {
    const now = new Date();
    return { from: hktDate(now, Number(period) - 1), to: hktDate(now) };
  }, [period]);

  const site = useQuery({
    queryKey: ["admin", "site-funnel", range, locale, viewport],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_site_funnel", {
        p_from: range.from,
        p_to: range.to,
        p_locale: locale || null,
        p_viewport: viewport || null,
      });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const cases = useQuery({
    queryKey: ["admin", "case-funnel", range],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_case_funnel", {
        p_from: range.from,
        p_to: range.to,
      });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const siteSteps = useMemo(
    () =>
      buildFunnel(
        SITE_FUNNEL_STEPS,
        new Map((site.data ?? []).map((r) => [r.event_type, Number(r.viewers)])),
      ),
    [site.data],
  );
  const caseRows = cases.data ?? [];
  const caseCounts = new Map(caseRows.map((r) => [r.event_type, Number(r.cases)]));
  const untracked = caseUntracked(caseRows);
  const caseSteps = buildFunnel(CASE_FUNNEL_STEPS, caseCounts, untracked);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">{t("analytics.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("analytics.range", { from: range.from, to: range.to })}
        </p>
      </header>

      <div className="flex flex-wrap gap-3">
        <Segmented
          ariaLabel={t("analytics.period")}
          value={period}
          onChange={setPeriod}
          options={PERIODS.map((p) => ({ value: p, label: t("analytics.days", { n: p }) }))}
        />
        <Segmented
          ariaLabel={t("analytics.locale")}
          value={locale}
          onChange={setLocale}
          options={[
            { value: "", label: t("analytics.all_locales") },
            { value: "en", label: "EN" },
            { value: "zh", label: "中文" },
          ]}
        />
        <Segmented
          ariaLabel={t("analytics.viewport")}
          value={viewport}
          onChange={setViewport}
          options={[
            { value: "", label: t("analytics.all_devices") },
            { value: "mobile", label: t("analytics.mobile") },
            { value: "desktop", label: t("analytics.desktop") },
          ]}
        />
      </div>

      <FunnelCard
        title={t("analytics.site_title")}
        subtitle={t("analytics.site_subtitle")}
        steps={siteSteps}
        unitKey="analytics.unit_visitors"
        error={site.isError}
        loading={site.isLoading}
        stepLabel={(key) => t(`analytics.site_step.${key}`)}
        footnote={t("analytics.consent_note")}
      />

      <FunnelCard
        title={t("analytics.case_title")}
        subtitle={t("analytics.case_subtitle")}
        steps={caseSteps}
        unitKey="analytics.unit_cases"
        error={cases.isError}
        loading={cases.isLoading}
        stepLabel={(key) => t(`analytics.case_step.${key}`)}
        footnote={t("analytics.case_filter_note")}
      >
        <ul className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4 text-sm">
          {CASE_FUNNEL_SIDE.map((key) => (
            <li key={key} className="rounded-full border border-border px-3 py-1">
              {t(`analytics.case_step.${key}`)}:{" "}
              <span className="font-semibold">
                {untracked(key) || (NOT_INSTRUMENTED_891.has(key) && !caseCounts.has(key))
                  ? t("analytics.not_tracked")
                  : (caseCounts.get(key) ?? 0).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      </FunnelCard>
    </div>
  );
}

function FunnelCard({
  title,
  subtitle,
  steps,
  unitKey,
  error,
  loading,
  stepLabel,
  footnote,
  children,
}: {
  title: string;
  subtitle: string;
  steps: FunnelStep[];
  unitKey: string;
  error: boolean;
  loading: boolean;
  stepLabel: (key: string) => string;
  footnote?: string;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const max = Math.max(1, ...steps.map((s) => s.count ?? 0));
  return (
    <section className="rounded-[var(--radius-panel)] border border-border bg-card p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="text-sm text-muted-foreground">{subtitle}</p>
      {error ? (
        <p className="mt-4 text-sm text-destructive">{t("analytics.unavailable")}</p>
      ) : loading ? (
        <p className="mt-4 text-sm text-muted-foreground">{t("analytics.loading")}</p>
      ) : (
        <ol className="mt-4 space-y-2">
          {steps.map((step) => (
            <li
              key={step.key}
              className="grid grid-cols-[minmax(0,12rem)_1fr_auto] items-center gap-3 text-sm"
            >
              <span className="truncate font-medium">{stepLabel(step.key)}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-[color:var(--surface-subtle)]">
                {step.count !== null ? (
                  <span
                    className="block h-full rounded-full bg-[color:var(--brand-royal)]"
                    style={{ width: `${Math.round(((step.count ?? 0) / max) * 100)}%` }}
                  />
                ) : null}
              </span>
              <span
                className={cn("text-right tabular-nums", step.untracked && "text-muted-foreground")}
              >
                {step.untracked ? (
                  t("analytics.not_tracked")
                ) : (
                  <>
                    <span className="font-semibold">
                      {t(unitKey, { n: (step.count ?? 0).toLocaleString() })}
                    </span>
                    {step.conversionPct !== null ? (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {t("analytics.conversion", {
                          pct: step.conversionPct,
                          drop: (step.dropOff ?? 0).toLocaleString(),
                        })}
                      </span>
                    ) : null}
                  </>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {children}
      {footnote ? <p className="mt-4 text-xs text-muted-foreground">{footnote}</p> : null}
    </section>
  );
}
