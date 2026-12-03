import { cn } from "@/lib/utils";
import type { ReactNode, HTMLAttributes } from "react";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /** Content to wrap; when loading, its dimensions are preserved beneath the overlay. */
  children?: ReactNode;
  /** Additional Tailwind classes for the skeleton container. */
  className?: string;
  /** Controls whether the skeleton overlay is rendered. */
  loading?: boolean;
  /** Accessible name for a placeholder that stands on its own. Pass a translated
   *  string at the call site. Omitted, the block is decorative: the section that
   *  owns it announces the wait once, rather than once per block. */
  label?: string;
}

function Skeleton({ loading = true, children, className, label, ...props }: SkeletonProps) {
  if (!loading && children) {
    return <>{children}</>;
  }

  if (loading && children) {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        aria-label={label}
        role="status"
        className={cn("relative", className)}
        {...props}
      >
        <div className="invisible">{children}</div>
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse rounded-[inherit] bg-muted-foreground/20 motion-reduce:animate-none"
        />
      </div>
    );
  }

  // A bare grey block says nothing to a screen reader, and a panel of them
  // announces "loading" once per block. The section that owns the placeholder
  // names the wait (role="status" + one message); the blocks stay decorative.
  if (!label) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "animate-pulse rounded-md bg-muted-foreground/20 motion-reduce:animate-none",
          className,
        )}
        {...props}
      />
    );
  }

  return (
    <div
      role="status"
      aria-label={label}
      className={cn(
        "animate-pulse rounded-md bg-muted-foreground/20 motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
export default Skeleton;
