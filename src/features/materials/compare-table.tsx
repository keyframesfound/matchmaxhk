import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Shared transposed comparison matrix: one attribute per row, one product per
 * column. The note page's "recommended" compare and the shop's compare dialog
 * render the same matrix, so the table semantics live here once.
 */

export type CompareTableColumn = {
  id: string;
  title: ReactNode;
  /** Emphasise every cell in this column (the note being viewed). */
  emphasis?: boolean;
};

export type CompareTableRow = {
  key: string;
  label: ReactNode;
  /** Right-align the row with tabular figures (prices, counts). */
  numeric?: boolean;
  /** One cell per column, in the same order as `columns`. */
  values: ReactNode[];
};

export function CompareTable({
  columns,
  rows,
  label,
  labelledBy,
  className,
}: {
  columns: CompareTableColumn[];
  rows: CompareTableRow[];
  /** Accessible name for the table, also its visually hidden caption. */
  label: string;
  /** Optional id of the visible heading that names the table instead. */
  labelledBy?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
      tabIndex={0}
    >
      <table className="w-full min-w-[520px] text-left text-sm" aria-labelledby={labelledBy}>
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="w-28 py-2 pr-3 text-left align-bottom">
              <span className="sr-only">Attribute</span>
            </th>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className="py-2 pr-3 text-left align-bottom font-semibold"
              >
                {column.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-border last:border-0">
              <th
                scope="row"
                className="w-28 py-2 pr-3 text-left align-top text-xs font-semibold text-muted-foreground"
              >
                {row.label}
              </th>
              {columns.map((column, index) => (
                <td
                  key={column.id}
                  className={cn(
                    "py-2 pr-3 align-top",
                    row.numeric ? "text-right tabular-nums" : "text-left",
                    column.emphasis && "font-semibold",
                  )}
                >
                  {row.values[index]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
