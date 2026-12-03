import { Loader2 } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { AVAIL_BANDS, type AvailBand } from "@/features/tutors/availability-filter";
import { GRID_DAYS, type GridDay } from "@/features/tutors/availability-grid-model";
import { isGridNavKey, nextGridIndex } from "@/lib/grid-focus";

/**
 * #659 / #660: the one 7-day by time-band matrix behind Schedule Fit and the
 * Case Manager blocked-times master. Callers own the cell's interactivity and
 * labels; this owns the table semantics (caption, scopes), the horizontal
 * scroll region, the pending look and the single tab stop, so the two surfaces
 * cannot drift.
 *
 * Focus: the grid is ONE tab stop and the arrow keys move between cells (see
 * `@/lib/grid-focus`). Callers must spread `tabIndex`, `onFocus` and
 * `onKeyDown` onto their cell control, and put `data-slot-cell={index}` on it
 * so the grid can move focus after a key press.
 */

export type SlotGridSlot = {
  day: GridDay;
  period: AvailBand;
  /** The `${day}-${period}` key both call sites already use. */
  key: string;
  /** Row-major position in the grid, for the roving tab stop. */
  index: number;
};

export type SlotGridCellState = {
  /** The one slot currently being written; renderers should disable or busy it. */
  pending: boolean;
  /** Whole-grid freeze, for callers that lock every cell at once. */
  disabled: boolean;
  /** 0 for the single tabbable cell, -1 for the rest. */
  tabIndex: 0 | -1;
  onFocus: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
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
  const tableRef = useRef<HTMLTableElement>(null);
  const [active, setActive] = useState(0);
  const total = days.length * periods.length;
  const activeIndex = total > 0 ? Math.min(active, total - 1) : 0;

  function focusCell(index: number) {
    setActive(index);
    tableRef.current?.querySelector<HTMLElement>(`[data-slot-cell="${index}"]`)?.focus();
  }

  return (
    <div
      className="relative overflow-x-auto rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] focus-visible:ring-offset-2"
      tabIndex={0}
    >
      <table ref={tableRef} className="text-xs" aria-label={label}>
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
          {periods.map((period, rowIndex) => (
            <tr key={period}>
              <th scope="row" className="pr-2 text-left font-semibold text-muted-foreground">
                {t(`case_intake.period_${period}`)}
              </th>
              {days.map((day, colIndex) => {
                const key = `${day}-${period}`;
                const pending = pendingKeys?.has(key) ?? false;
                const index = rowIndex * days.length + colIndex;
                return (
                  <td key={key} className="relative p-0.5">
                    {renderCell(
                      { day, period, key, index },
                      {
                        pending,
                        disabled,
                        tabIndex: index === activeIndex ? 0 : -1,
                        onFocus: () => setActive(index),
                        onKeyDown: (event) => {
                          if (!isGridNavKey(event.key)) return;
                          event.preventDefault();
                          focusCell(nextGridIndex(index, event.key, periods.length, days.length));
                        },
                      },
                    )}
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
