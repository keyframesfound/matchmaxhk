import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { AVAIL_BANDS, type AvailBand } from "@/features/tutors/availability-filter";
import { GRID_DAYS, type GridDay } from "@/features/tutors/availability-grid-model";

/**
 * #659 / #660: the one 7-day by time-band matrix behind Schedule Fit and the
 * Case Manager blocked-times master. Callers own the cell's interactivity and
 * labels; this owns the table semantics (caption, scopes), the horizontal
 * scroll region and the pending look, so the two surfaces cannot drift.
 */

export type SlotGridSlot = {
  day: GridDay;
  period: AvailBand;
  /** The `${day}-${period}` key both call sites already use. */
  key: string;
};

export type SlotGridCellState = {
  /** The one slot currently being written; renderers should disable or busy it. */
  pending: boolean;
  /** Whole-grid freeze, for callers that lock every cell at once. */
  disabled: boolean;
};

export type SlotGridProps = {
  /** Accessible name for the table. Required: an unnamed grid loses the day/period relationship. */
  label: string;
  /** Column headers, in display order. */
  days?: readonly GridDay[];
  /** Row headers, in display order. */
  periods?: readonly AvailBand[];
  /** Slots with a write in flight. Shows a spinner and flags `state.pending`. */
  pendingKeys?: ReadonlySet<string>;
  disabled?: boolean;
  renderCell: (slot: SlotGridSlot, state: SlotGridCellState) => ReactNode;
};

export function SlotGrid({
  label,
  days = GRID_DAYS,
  periods = AVAIL_BANDS,
  pendingKeys,
  disabled = false,
  renderCell,
}: SlotGridProps) {
  const { t } = useTranslation();
  return (
    <div
      className="relative overflow-x-auto rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] focus-visible:ring-offset-2"
      tabIndex={0}
    >
      <table className="text-xs" aria-label={label}>
        <thead>
          <tr>
            <th scope="col" />
            {days.map((day) => (
              <th key={day} scope="col" className="px-1 pb-1 font-semibold text-muted-foreground">
                {t(`case_intake.day_${day}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {periods.map((period) => (
            <tr key={period}>
              <th scope="row" className="pr-2 text-left font-semibold text-muted-foreground">
                {t(`case_intake.period_${period}`)}
              </th>
              {days.map((day) => {
                const key = `${day}-${period}`;
                const pending = pendingKeys?.has(key) ?? false;
                return (
                  <td key={key} className="relative p-0.5">
                    {renderCell({ day, period, key }, { pending, disabled })}
                    {pending ? (
                      <Loader2
                        aria-hidden
                        className="pointer-events-none absolute inset-0 m-auto h-3.5 w-3.5 animate-spin text-muted-foreground"
                      />
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
