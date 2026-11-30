import { useRouterState } from "@tanstack/react-router";
import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useCompareBarVisible } from "@/lib/compare-bar";

export function BackToTopButton() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const compareBarVisible = useCompareBarVisible();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const updateVisibility = () => setIsVisible(window.scrollY > 300);

    updateVisibility();
    window.addEventListener("scroll", updateVisibility, { passive: true });

    return () => window.removeEventListener("scroll", updateVisibility);
  }, []);

  // Issue #492: the floating ↑ collides with the WhatsApp float and the
  // mobile bottom nav on the guide hub, so it is excluded on guide routes
  // (the router strips the locale prefix, so /zh/guide arrives as /guide),
  // mirroring the existing /join exclusion. WhatsApp float is unchanged.
  // Issue #500: also excluded on /help/* — help articles render their own
  // inline "Back to top" link, so the float would duplicate it.
  const isGuideRoute = pathname === "/guide" || pathname.startsWith("/guide/");
  const isHelpRoute = pathname === "/help" || pathname.startsWith("/help/");
  // Issue #728: on the phone Account hub the float covered the language /
  // currency row (right edge); the page is short, so no float there.
  const isAccountHub = pathname === "/me" || pathname === "/account";

  if (
    isGuideRoute ||
    isHelpRoute ||
    isAccountHub ||
    pathname === "/join" ||
    !isVisible ||
    compareBarVisible
  ) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Back to top"
      className="fixed bottom-[calc(9rem+env(safe-area-inset-bottom))] right-4 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[color:var(--ink)] text-[color:var(--surface)] transition-transform duration-200 hover:scale-105 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ink)] focus-visible:ring-offset-2 lg:bottom-24 lg:right-6"
    >
      <ArrowUp className="h-7 w-7" aria-hidden="true" />
      <span className="sr-only">Back to top</span>
    </button>
  );
}
