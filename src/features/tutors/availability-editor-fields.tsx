import { useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  GRID_DAYS,
  GRID_SLOTS,
  countAvailableCells,
  emptyAvailabilityGrid,
  gridSlotLabel,
  type GridCellState,
  type GridDay,
} from "@/features/tutors/availability-grid-model";
import { PREFERRED_TIME_WINDOWS, type PreferredTimeWindow } from "@/features/tutors/queries";
import { isGridNavKey, nextGridIndex } from "@/lib/grid-focus";
import { cn } from "@/lib/utils";

/**
 * Issue #103 capacity fields (accepting toggle, open slots, preferred time
 * windows) as one controlled block, shared by the tutor's Dashboard →
 * Availability card and the admin TutorEditor so both stay in lockstep. The
 * parent owns state and dirty tracking; this component only renders.
 */

const TIME_WINDOW_LABEL_KEYS: Record<PreferredTimeWindow, string> = {
  weekday_afternoon: "settings.capacity.window_weekday_afternoon",
  weekday_evening: "settings.capacity.window_weekday_evening",
  weekend_morning: "settings.capacity.window_weekend_morning",
  weekend_afternoon: "settings.capacity.window_weekend_afternoon",
};

export type CapacityValue = {
  acceptingStudents: boolean;
  openSlots: number;
  timeWindows: PreferredTimeWindow[];
};

export function CapacityEditorFields({
  value,
  onChange,
}: {
  value: CapacityValue;
  onChange: (next: CapacityValue) => void;
}) {
  const { t } = useTranslation();
  const { acceptingStudents, openSlots, timeWindows } = value;

  // Epic #280 P5: three owner states over the two stored fields.
  // taking = accepting + ≥1 slot · full = accepting + 0 slots (the cap)
  // inactive = not accepting (slots frozen until reactivated).
  const status: "taking" | "full" | "inactive" = !acceptingStudents
    ? "inactive"
    : openSlots <= 0
      ? "full"
      : "taking";

  const setStatus = (next: "taking" | "full" | "inactive") => {
    if (next === "inactive") {
      onChange({ ...value, acceptingStudents: false });
    } else if (next === "full") {
      onChange({ ...value, acceptingStudents: true, openSlots: 0 });
    } else {
      onChange({ ...value, acceptingStudents: true, openSlots: Math.max(1, openSlots) });
    }
  };

  const STATUS_OPTIONS = [
    { value: "taking", label: t("settings.capacity.status_taking") },
    { value: "full", label: t("settings.capacity.status_full") },
    { value: "inactive", label: t("settings.capacity.status_inactive") },
  ] as const;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label className="text-[color:var(--ink)]">{t("settings.capacity.status_label")}</Label>
        <div
          className="flex flex-wrap gap-2"
          role="radiogroup"
          aria-label={t("settings.capacity.status_label")}
        >
          {STATUS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={status === option.value}
              onClick={() => setStatus(option.value)}
              className={cn(
                "min-h-10 rounded-full border px-4 text-sm font-bold transition-colors",
                status === option.value
                  ? "border-[color:var(--ink)] bg-[color:var(--ink)] text-[color:var(--surface)]"
                  : "border-[color:var(--ink)]/20 bg-transparent text-[color:var(--ink)] hover:bg-[color:var(--ink)]/[0.05]",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-[color:var(--ink)]/55">
          {status === "taking"
            ? t("settings.capacity.status_taking_hint")
            : status === "full"
              ? t("settings.capacity.status_full_hint")
              : t("settings.capacity.status_inactive_hint")}
        </p>
      </div>

      {/* Issue #768 CEO lock: the numeric "Open slots remaining" stepper is
          gone — it must not remain a public availability signal, and the
          Taking/Full/Inactive states above remain the only capacity control
          (Full sets the stored slot count to 0, Taking restores ≥ 1). */}

      <div className="space-y-2">
        <Label className="text-[color:var(--ink)]">{t("settings.capacity.windows_label")}</Label>
        <div className="grid gap-2 sm:grid-cols-2">
          {PREFERRED_TIME_WINDOWS.map((window) => {
            const checked = timeWindows.includes(window);
            return (
              <label
                key={window}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[color:var(--ink)]/10 bg-[color:var(--surface)] px-3 py-2 text-sm text-[color:var(--ink)] transition-colors hover:bg-[color:var(--ink)]/[0.04]"
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={() =>
                    onChange({
                      ...value,
                      timeWindows: checked
                        ? timeWindows.filter((w) => w !== window)
                        : [...timeWindows, window],
                    })
                  }
                />
                <span>{t(TIME_WINDOW_LABEL_KEYS[window])}</span>
              </label>
            );
          })}
        </div>
        <p className="text-xs text-[color:var(--ink)]/55">{t("settings.capacity.windows_hint")}</p>
      </div>
    </div>
  );
}

/**
 * Issue #116 weekly availability grid, editable variant, tap a cell to cycle
 * available → partial → unavailable. Shared by the tutor's grid editor and the
 * admin TutorEditor; the read-only public display lives in availability-grid.tsx.
 */

const STATE_CYCLE: Record<GridCellState, GridCellState> = { a: "p", p: "u", u: "a" };

const STATE_CELL_CLASS: Record<GridCellState, string> = {
  a: "border-[color:var(--brand-link)]/40 bg-[color:var(--brand-link)]/85",
  p: "border-[color:var(--brand-link)]/25 bg-[color:var(--brand-link)]/30",
  u: "border-border bg-muted/50",
};

const STATE_LABEL_KEYS: Record<GridCellState, string> = {
  a: "profile.grid_cell_available",
  p: "profile.grid_cell_partial",
  u: "profile.grid_cell_unavailable",
};

export function EditableAvailabilityGrid({
  grid,
  onChange,
}: {
  grid: Record<GridDay, GridCellState[]>;
  onChange: (next: Record<GridDay, GridCellState[]>) => void;
}) {
  const { t } = useTranslation();
  // One tab stop for the matrix; the arrow keys move inside it.
  const [active, setActive] = useState(0);
  const cellRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rows = GRID_SLOTS.length;
  const cols = GRID_DAYS.length;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!isGridNavKey(event.key)) return;
    event.preventDefault();
    const next = nextGridIndex(index, event.key, rows, cols);
    setActive(next);
    cellRefs.current[next]?.focus();
  };

  const cycleCell = (day: GridDay, slotIndex: number) => {
    const next = emptyAvailabilityGrid();
    for (const d of GRID_DAYS) next[d] = [...grid[d]];
    next[day][slotIndex] = STATE_CYCLE[next[day][slotIndex]];
    onChange(next);
  };

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto pb-1">
        <table
          className="w-full min-w-[560px] border-separate border-spacing-1 text-center"
          aria-label={t("settings.grid.editor_aria")}
        >
          <thead>
            <tr>
              <th scope="col" className="w-[24%]" />
              {GRID_DAYS.map((day) => (
                <th
                  key={day}
                  scope="col"
                  className="pb-1 text-xs font-bold text-[color:var(--ink)] sm:text-sm"
                >
                  {t(`profile.grid_day_${day}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GRID_SLOTS.map((slot, slotIndex) => (
              <tr key={slot}>
                <th
                  scope="row"
                  className="pr-2 text-left text-[11px] leading-tight font-medium whitespace-nowrap text-muted-foreground sm:text-xs"
                >
                  {gridSlotLabel(slot, t)}
                </th>
                {GRID_DAYS.map((day, dayIndex) => {
                  const state = grid[day][slotIndex];
                  const cellIndex = slotIndex * cols + dayIndex;
                  return (
                    <td key={day} className="h-9">
                      <button
                        type="button"
                        ref={(node) => {
                          cellRefs.current[cellIndex] = node;
                        }}
                        tabIndex={cellIndex === active ? 0 : -1}
                        onFocus={() => setActive(cellIndex)}
                        onKeyDown={(event) => handleKeyDown(event, cellIndex)}
                        aria-label={`${t(`profile.grid_day_${day}`)} ${gridSlotLabel(slot, t)}: ${t(STATE_LABEL_KEYS[state])}`}
                        onClick={() => cycleCell(day, slotIndex)}
                        className={cn(
                          "h-9 w-full cursor-pointer rounded-[4px] border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ring)]",
                          STATE_CELL_CLASS[state],
                        )}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[color:var(--ink)]/60">
        {(["a", "p", "u"] as const).map((state) => (
          <span key={state} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn("inline-block h-3 w-3 rounded-[3px] border", STATE_CELL_CLASS[state])}
            />
            {t(STATE_LABEL_KEYS[state])}
          </span>
        ))}
        <span className="ml-auto">{t("settings.grid.tap_hint")}</span>
      </div>

      {countAvailableCells(grid) === 0 ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          {t("settings.grid.empty_hint")}
        </p>
      ) : null}
    </div>
  );
}
