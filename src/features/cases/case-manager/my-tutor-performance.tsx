import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { getMyTutorPerformance } from "@/features/cases/tutor-performance.functions";
import { TutorHoursChart } from "./staff-progress-panel";

/**
 * #736: the tutor's own 12-week operating record on their Tutor Dashboard:
 * verified hours per week, homework review rate and the rolling rating from
 * visible parent reviews. Private to the tutor (and the desk via the case);
 * never shown on the public card, Explore or ads, and makes no score-lift
 * claims.
 */
export function MyTutorPerformanceCard() {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ["tutor", "my-performance"],
    queryFn: () => getMyTutorPerformance(),
    staleTime: 60_000,
  });
  const perf = query.data;
  if (!perf) return null;
  const { homework, rating } = perf;
  const hasHours = perf.weeks.some((week) => week.hours > 0);

  return (
    <section className="mt-6 space-y-3 rounded-2xl border border-border bg-card p-5">
      <div>
        <h2 className="text-lg font-bold">{t("tutor_perf.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("tutor_perf.subtitle")}</p>
      </div>
      {hasHours ? (
        <TutorHoursChart perf={perf} />
      ) : (
        <p className="text-sm text-muted-foreground">{t("tutor_perf.no_hours")}</p>
      )}
      <dl className="divide-y divide-border rounded-xl border border-border text-sm">
        <div className="flex items-baseline justify-between gap-3 px-3 py-2">
          <dt className="text-muted-foreground">{t("tutor_perf.hours")}</dt>
          <dd className="font-semibold tabular-nums">{perf.totalHours.toFixed(1)}h</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 px-3 py-2">
          <dt className="text-muted-foreground">{t("tutor_perf.homework")}</dt>
          <dd className="font-semibold tabular-nums">
            {homework.rate === null
              ? t("tutor_perf.none_yet")
              : t("tutor_perf.homework_value", {
                  reviewed: homework.reviewed,
                  assigned: homework.assigned,
                  rate: homework.rate,
                })}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 px-3 py-2">
          <dt className="text-muted-foreground">{t("tutor_perf.rating")}</dt>
          <dd className="font-semibold tabular-nums">
            {rating.average === null
              ? t("tutor_perf.none_yet")
              : t("tutor_perf.rating_value", {
                  average: rating.average.toFixed(1),
                  count: rating.count,
                })}
          </dd>
        </div>
      </dl>
    </section>
  );
}
