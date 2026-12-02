import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routerWithQueryClient } from "@tanstack/react-router-with-query";
import { routeTree } from "./routeTree.gen";
import { PageSkeleton } from "./components/layout/PageSkeleton";
import {
  getActiveUrlLocale,
  localeOfSegment,
  parseLocalePath,
  segmentOfLocale,
  setActiveUrlLocale,
  type LocaleSegment,
} from "@/features/i18n/routing";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Navigating back to a recently seen page must render from cache
        // instead of flashing its loading skeleton again; queries still
        // refetch in the background once stale (or on window focus).
        staleTime: 30_000,
        retry: 1,
        // Back off exponentially, with jitter so a burst of components does not
        // retry in lockstep against an origin that is already struggling.
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000) * (0.5 + Math.random() / 2),
        // refetchOnWindowFocus / refetchOnReconnect are intentionally left at
        // their library defaults (true): returning to the tab refetches stale data.
      },
    },
  });

  // The URL locale lives in a per-router-instance closure: on the server a
  // fresh router is built per request, so rendered link hrefs can never leak
  // one request's locale into another's HTML. The module-level mirror
  // (setActiveUrlLocale) only feeds head() meta helpers, which run in the
  // same request pipeline.
  let urlSegment: LocaleSegment = segmentOfLocale(getActiveUrlLocale());

  const rewrite = {
    // /zh/tutors → /tutors before route matching, recording the locale.
    input: ({ url }: { url: URL }) => {
      const parsed = parseLocalePath(url.pathname);
      if (parsed) {
        urlSegment = parsed.segment;
        setActiveUrlLocale(localeOfSegment(parsed.segment));
        url.pathname = parsed.rest;
      }
      return url;
    },
    // Internal /tutors → /zh/tutors for every href the router emits.
    output: ({ url }: { url: URL }) => {
      url.pathname =
        url.pathname === "/" || url.pathname === ""
          ? `/${urlSegment}`
          : `/${urlSegment}${url.pathname.startsWith("/") ? url.pathname : `/${url.pathname}`}`;
      return url;
    },
  };

  // routerWithQueryClient dehydrates the loader-prewarmed query cache into
  // the SSR payload and hydrates it before the client render. Without it the
  // client boots with an empty cache: data-conditional SSR content (e.g. the
  // landing JSON-LD script) mismatches at hydration and every loader query
  // refetches from scratch.
  return routerWithQueryClient(
    createRouter({
      routeTree,
      context: { queryClient },
      rewrite,
      scrollRestoration: true,
      // Hover/focus intent prefetches route loaders, so by the time a link is
      // clicked the data (and the chunk) is usually already cached and the
      // pending skeleton never appears.
      defaultPreload: "intent",
      defaultPreloadStaleTime: 0,
      defaultPendingComponent: PageSkeleton,
      // Nothing under 200ms is worth a skeleton, and once one is shown it holds
      // for 400ms so a fast loader cannot make it flash and disappear.
      defaultPendingMs: 200,
      defaultPendingMinMs: 400,
    }),
    queryClient,
  );
};
