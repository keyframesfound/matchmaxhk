import * as React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import type { EmptyStateProps } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";

type ConsoleTableDensity = "compact" | "comfortable";

const DensityContext = React.createContext<ConsoleTableDensity>("comfortable");

interface ConsoleTableProps extends React.HTMLAttributes<HTMLDivElement> {
  density?: ConsoleTableDensity;
  tableClassName?: string;
  minTableWidth?: string;
  label?: string;
  caption?: React.ReactNode;
  scrollRegion?: boolean;
}

export function ConsoleTable({
  density = "comfortable",
  tableClassName,
  minTableWidth,
  label,
  caption,
  scrollRegion = true,
  className,
  children,
  "aria-label": ariaLabel,
  ...props
}: ConsoleTableProps) {
  const accessibleName = label ?? ariaLabel;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-[color:var(--ink)]/10 bg-[color:var(--surface)]",
        className,
      )}
      {...props}
    >
      <div
        className={cn(
          "relative overflow-x-auto",
          scrollRegion &&
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] focus-visible:ring-offset-2",
        )}
        tabIndex={scrollRegion ? 0 : undefined}
        role={scrollRegion && accessibleName ? "region" : undefined}
        aria-label={scrollRegion && accessibleName ? accessibleName : undefined}
      >
        <table
          aria-label={accessibleName}
          className={cn("w-full text-sm", tableClassName)}
          style={minTableWidth ? { minWidth: minTableWidth } : undefined}
        >
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <DensityContext.Provider value={density}>{children}</DensityContext.Provider>
        </table>
      </div>
    </div>
  );
}

const cellPadding = {
  compact: { th: "px-4 py-3.5", td: "px-4 py-3.5" },
  comfortable: { th: "px-5 py-3.5", td: "px-5 py-4" },
} as const;

export function ConsoleTableHead({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn(
        "border-b border-[color:var(--ink)]/10 bg-[color:var(--surface-subtle)]/60 text-left text-xs font-medium text-[color:var(--muted-foreground)]",
        className,
      )}
      {...props}
    />
  );
}

export function ConsoleTableBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      className={cn(
        "divide-y divide-[color:var(--ink)]/10 [&_tr]:transition-colors [&_tr]:hover:bg-[color:var(--foreground)]/[0.03] motion-reduce:[&_tr]:transition-none",
        className,
      )}
      {...props}
    />
  );
}

interface ConsoleThProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  align?: "left" | "right";
  sort?: "ascending" | "descending" | "none";
}

export function ConsoleTh({
  align = "left",
  sort,
  scope = "col",
  className,
  children,
  ...props
}: ConsoleThProps) {
  const density = React.useContext(DensityContext);
  const showIndicator = sort === "ascending" || sort === "descending";

  return (
    <th
      scope={scope}
      aria-sort={sort}
      className={cn(
        cellPadding[density].th,
        // The UA stylesheet sets th { font-weight: bold }, so the weight must be
        // set on the th itself; font-medium on thead is only inherited and loses.
        "font-medium",
        align === "right" && "text-right",
        className,
      )}
      {...props}
    >
      {showIndicator ? (
        <span className="inline-flex items-center gap-1">
          {children}
          {sort === "ascending" ? (
            <ChevronUp aria-hidden className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0" />
          )}
        </span>
      ) : (
        children
      )}
    </th>
  );
}

interface ConsoleTdProps extends Omit<React.TdHTMLAttributes<HTMLTableCellElement>, "align"> {
  align?: "left" | "right" | "numeric";
}

export function ConsoleTd({ align = "left", className, ...props }: ConsoleTdProps) {
  const density = React.useContext(DensityContext);
  return (
    <td
      className={cn(
        cellPadding[density].td,
        align === "right" && "text-right",
        align === "numeric" && "text-right tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export function ConsoleRowHeader({
  className,
  scope = "row",
  ...props
}: React.ThHTMLAttributes<HTMLTableCellElement>) {
  const density = React.useContext(DensityContext);
  return (
    <th
      scope={scope}
      className={cn(
        cellPadding[density].td,
        "text-left font-normal text-[color:var(--foreground)]",
        className,
      )}
      {...props}
    />
  );
}

interface ConsoleTableSkeletonRowsProps {
  columns: number;
  rows?: number;
}

const skeletonWidths = ["w-28", "w-24", "w-20", "w-32", "w-16", "w-28", "w-20", "w-24", "w-28"];

export function ConsoleTableSkeletonRows({ columns, rows = 5 }: ConsoleTableSkeletonRowsProps) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <tr key={rowIndex}>
          {Array.from({ length: columns }).map((_, colIndex) => (
            <ConsoleTd key={colIndex}>
              <Skeleton className={cn("h-4", skeletonWidths[colIndex % skeletonWidths.length])} />
            </ConsoleTd>
          ))}
        </tr>
      ))}
    </>
  );
}

interface ConsoleTableEmptyProps extends EmptyStateProps {
  colSpan: number;
}

export function ConsoleTableEmpty({ colSpan, ...emptyStateProps }: ConsoleTableEmptyProps) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-12 text-center text-muted-foreground">
        <EmptyState {...emptyStateProps} />
      </td>
    </tr>
  );
}
