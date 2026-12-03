import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { setMyBlockedSlot } from "@/features/cases/case-schedule.functions";
import type { PrefSlot } from "@/features/cases/case-schedule";
import { SlotGrid } from "@/features/cases/slot-grid";
import type { AvailBand } from "@/features/tutors/availability-filter";
import type { GridDay } from "@/features/tutors/availability-grid-model";
import { cn } from "@/lib/utils";

/**
 * #659: the parent's User-Blocked master. This is the one place that writes it;
 * search and case-posting edits stay session-only.
 */
export function BlockedTimes({ slots }: { slots: readonly PrefSlot[] }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [failedSlot, setFailedSlot] = useState<{ day: GridDay; period: AvailBand } | null>(null);
  const blocked = new Set(slots.map((s) => `${s.day}-${s.period}`));
  const toggle = useMutation({
    mutationFn: (input: { day: GridDay; period: AvailBand; blocked: boolean }) =>
      setMyBlockedSlot({ data: input }),
    onMutate: ({ day, period }) => {
      setPendingKeys((prev) => new Set(prev).add(`${day}-${period}`));
      setFailedSlot(null);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["case-manager-schedule"] }),
    onError: (_error, { day, period }) => {
      setFailedSlot({ day, period });
      toast.error(t("schedule_fit.blocked_error"));
    },
    onSettled: (_data, _error, { day, period }) => {
      setPendingKeys((prev) => {
        const next = new Set(prev);
        next.delete(`${day}-${period}`);
        return next;
      });
    },
  });
  return (
    <section className="space-y-3 rounded-[var(--radius-panel)] border border-border p-4">
      <div>
        <h2 className="text-sm font-semibold">{t("schedule_fit.blocked_title")}</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {t("schedule_fit.blocked_help")}
        </p>
      </div>
      <SlotGrid
        label={t("schedule_fit.blocked_title")}
        pendingKeys={pendingKeys}
        renderCell={({ day, period, key, index }, { pending, tabIndex, onFocus, onKeyDown }) => {
          const on = blocked.has(key);
          return (
            <button
              type="button"
              data-slot-cell={index}
              tabIndex={tabIndex}
              onFocus={onFocus}
              onKeyDown={onKeyDown}
              aria-pressed={on}
              aria-busy={pending || undefined}
              aria-label={[
                t(`case_intake.day_${day}`),
                t(`case_intake.period_${period}`),
                on ? t("schedule_state.blocked") : null,
                pending ? t("settings.grid.saving") : null,
              ]
                .filter(Boolean)
                .join(" ")}
              disabled={pending}
              onClick={() => toggle.mutate({ day, period, blocked: !on })}
              className={cn(
                "h-8 w-9 rounded-md border border-border disabled:opacity-60",
                on && "mm-slot-blocked",
              )}
            />
          );
        }}
      />
      {failedSlot ? (
        <p role="alert" className="text-xs text-destructive">
          {`${t(`case_intake.day_${failedSlot.day}`)} ${t(`case_intake.period_${failedSlot.period}`)} · ${t("schedule_fit.blocked_error")}`}
        </p>
      ) : null}
    </section>
  );
}
