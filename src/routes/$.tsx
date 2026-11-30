import { createFileRoute } from "@tanstack/react-router";
import { NotFoundComponent } from "./__root";
import { currentSeoLocale } from "@/features/i18n/seo";

/**
 * Catch-all so that an unknown URL still matches a route.
 *
 * Pages are served by Workers Static Assets and the app is hydrated from a
 * prerendered shell document (see scripts/prerender.mjs), so an unknown URL is
 * resolved on the client. TanStack Start's hydration treats a document whose
 * last match differs from the URL's last match as SPA mode and then requires
 * `matches[1]` to exist:
 *
 *   const isSpaMode = matches[matches.length - 1].id !== lastMatchId;
 *   if (isSpaMode) { const match = matches[1]; if (!match) invariant(); }
 *
 * With no catch-all, an unknown URL resolves to the root match only, so
 * `matches[1]` is undefined, the invariant throws outside React, and the page
 * renders blank (verified: "Invariant failed" and document.body.innerText === "").
 * Matching a route keeps `matches[1]` present and renders the same 404 UI the
 * root route's notFoundComponent shows.
 */
export const Route = createFileRoute("/$")({
  head: () => {
    // Title in the URL's language, matching the 404 copy below it. Kept here
    // rather than read from i18next because head() runs outside React.
    const titles = {
      en: "Page not found | MatchMax",
      "zh-HK": "搵唔到呢頁 | MatchMax",
      "zh-CN": "找不到这页 | MatchMax",
    } as const;
    return {
      meta: [
        { title: titles[currentSeoLocale()] ?? titles.en },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: NotFoundComponent,
});
