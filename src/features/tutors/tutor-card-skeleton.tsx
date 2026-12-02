import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Placeholder that occupies the identical footprint of `PublicTutorCard`
 * (issue: editor-feel loading). It mirrors the real card's anatomy (panel
 * radius, header band, avatar column, chips, label/value rows and footer) so
 * dropping it into a rail or a grid never moves the surrounding layout.
 *
 * Decorative only: the root is hidden from assistive tech (a stream of empty
 * boxes is noise), while the calling section keeps its real heading and count.
 * No shimmer, gradient or shadow: resting surfaces are flat and bordered.
 */
export function TutorCardSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-full min-h-[20rem] w-full flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card md:min-h-[23rem]",
        className,
      )}
    >
      <div className="relative border-b border-border px-3 py-2.5 md:min-h-[8.75rem] md:px-4 md:py-3">
        <div className="flex items-start gap-2.5 md:gap-3.5">
          <div className="flex w-max min-w-12 max-w-24 shrink-0 flex-col items-center gap-1.5 md:min-w-14">
            <Skeleton className="h-11 w-11 rounded-full md:h-[3.25rem] md:w-[3.25rem]" />
            <Skeleton className="h-3 w-10" />
          </div>
          <div className="min-w-0 flex-1 space-y-2 pt-0.5">
            <Skeleton className="h-4 w-24 max-w-full" />
            <div className="flex flex-wrap gap-1.5">
              <Skeleton className="h-4 w-16 rounded-md" />
              <Skeleton className="h-4 w-16 rounded-md" />
            </div>
            <Skeleton className="h-3 w-full max-w-36" />
          </div>
        </div>
        <Skeleton className="absolute right-3 top-2.5 h-6 w-16 rounded-md md:right-4 md:top-3" />
      </div>

      <div className="flex flex-1 flex-col px-3 pb-3.5 pt-3 md:px-4 md:pb-4 md:pt-3.5">
        <div className="flex flex-wrap gap-1.5">
          <Skeleton className="h-4 w-14 rounded-full" />
          <Skeleton className="h-4 w-14 rounded-full" />
        </div>
        <div className="mt-3 space-y-2 border-b border-border pb-3.5 md:pb-4">
          <div className="flex items-center gap-2">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <div className="mt-3.5 space-y-2 md:mt-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-full max-w-48" />
          <Skeleton className="h-3 w-full max-w-44" />
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 md:gap-3 md:px-4 md:py-2.5">
        <Skeleton className="h-6 w-24 rounded-sm" />
        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          <Skeleton className="h-10 w-10 rounded-sm" />
          <Skeleton className="h-11 w-20 rounded-sm" />
        </div>
      </div>
    </div>
  );
}

/**
 * Repeats the card placeholder inside a caller-owned container so a grid or
 * rail can swap its children for skeletons without changing its layout.
 */
export function TutorCardsSkeleton({
  count,
  className,
  cardClassName,
}: {
  count: number;
  className?: string;
  cardClassName?: string;
}) {
  return (
    <div aria-busy="true" className={className}>
      {Array.from({ length: count }).map((_, index) => (
        <TutorCardSkeleton key={index} className={cardClassName} />
      ))}
    </div>
  );
}
