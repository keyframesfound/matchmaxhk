import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageSkeleton } from "@/components/layout/PageSkeleton";
import { useAuth } from "@/features/auth/useAuth";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  // Without an explicit head this shell inherits the root's indexable title.
  // The private tree is noindex; robots.txt leaves it crawlable so Google can
  // actually read this tag and drop the URLs.
  head: () => ({
    meta: [
      { title: "MatchMax account | MatchMax" },
      { name: "description", content: "Sign in to view your MatchMax account." },
      { name: "robots", content: "noindex, follow" },
    ],
  }),
  component: AuthedLayout,
});

/** True only once `active` has held for `delayMs`, so a fast resolve paints no
 *  fallback at all and a slow one gets the real shell instead of a blank page. */
function useDelayedActive(active: boolean, delayMs = 200) {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!active) {
      setElapsed(false);
      return;
    }
    const id = window.setTimeout(() => setElapsed(true), delayMs);
    return () => window.clearTimeout(id);
  }, [active, delayMs]);

  return elapsed;
}

function AuthedLayout() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const pending = loading || !user;
  const showFallback = useDelayedActive(pending);

  useEffect(() => {
    if (loading || user) return;
    // Carry the intended destination so sign-in returns the user here
    // (epic #280 P1: sign-in happens before the form, then resumes it).
    const target = `${window.location.pathname}${window.location.search}`;
    void navigate({
      to: "/auth",
      search: { redirect: target },
      replace: true,
    });
  }, [loading, user, navigate]);

  if (pending) {
    // A useAuth() resolve is usually under 100ms, so nothing is painted at all
    // and a signed-in user never sees a fake page flash. Past 200ms the wait is
    // real, and an indefinite blank screen looks broken, so show the shell.
    return showFallback ? (
      <PageSkeleton />
    ) : (
      <div aria-busy="true" className="min-h-screen bg-background" />
    );
  }
  return <Outlet />;
}
