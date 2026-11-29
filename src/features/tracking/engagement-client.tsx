import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import type { EngagementSummary } from "@/features/tutors/engagement";
import { supabase } from "@/integrations/supabase/client";
import { allowsNonEssential } from "@/features/legal/cookie-consent";

// Issues #102/#151: client-side engagement tracking + summary fetching.
// Anonymous-only: the viewer is identified by a random localStorage UUID —
// no account link, no IP/UA storage. Every call is fire-and-forget: tracking
// must never break the click or page it wraps (the RPC also swallows junk).

const VIEWER_KEY_STORAGE = "matchmax.viewer_key";

export type TutorEngagementEventType = "profile_view" | "inquiry_click" | "request_click";

/**
 * Anonymous viewer key. #783: only a visitor who chose "Accept all" keeps a
 * long-lived key; the default (Essential only) uses a per-tab key that is
 * gone when the tab closes, so counts still work without a persistent ID.
 */
export function getViewerKey(): string {
  try {
    const store = allowsNonEssential() ? window.localStorage : window.sessionStorage;
    const existing = store.getItem(VIEWER_KEY_STORAGE);
    if (existing) return existing;
    const generated = crypto.randomUUID();
    store.setItem(VIEWER_KEY_STORAGE, generated);
    return generated;
  } catch {
    // Storage unavailable (private mode etc.), the RPC dedupes this shared
    // key per day, so worst case we undercount, never break.
    return "anonymous";
  }
}

/** Record one engagement event. Never throws; dedupe is server-side. */
export async function trackTutorEvent(
  tutorId: string,
  eventType: TutorEngagementEventType,
): Promise<void> {
  try {
    await supabase.rpc("record_tutor_engagement", {
      p_tutor_id: tutorId,
      p_event_type: eventType,
      p_viewer_key: getViewerKey(),
    });
  } catch {
    // Swallow, analytics must not surface errors to parents.
  }
}

// ---------------------------------------------------------------------------
// Issue #895: first-party public-site funnel. Coarse event names only, plus
// the same anonymous viewer key, locale (en|zh) and viewport (mobile|desktop).
// Never search text, form values, names or phone numbers; the RPC rejects
// anything outside these enums. Fire-and-forget, never throws.
// ---------------------------------------------------------------------------

export const SITE_FUNNEL_EVENTS = [
  "landing_view",
  "explore_search_used",
  "tutor_saved",
  "case_request_started",
  "case_request_submitted",
  "auth_started",
  "auth_completed",
] as const;
export type SiteFunnelEvent = (typeof SITE_FUNNEL_EVENTS)[number];

/** The only payload the site-funnel endpoint ever receives. */
export function siteFunnelPayload(
  event: SiteFunnelEvent,
  env: { viewerKey: string; pathname: string; width: number },
): {
  p_event_type: SiteFunnelEvent;
  p_viewer_key: string;
  p_locale: "en" | "zh";
  p_viewport: "mobile" | "desktop";
} {
  return {
    p_event_type: event,
    p_viewer_key: env.viewerKey,
    p_locale: /^\/(zh|cn)(\/|$)/.test(env.pathname) ? "zh" : "en",
    p_viewport: env.width < 768 ? "mobile" : "desktop",
  };
}

export function trackSiteEvent(event: SiteFunnelEvent): void {
  if (typeof window === "undefined") return;
  try {
    const payload = siteFunnelPayload(event, {
      viewerKey: getViewerKey(),
      pathname: window.location.pathname,
      width: window.innerWidth,
    });
    void Promise.resolve(supabase.rpc("record_site_funnel_event", payload)).catch(() => {});
  } catch {
    // Analytics must never surface errors or block navigation / submits.
  }
}

const AUTH_STARTED_FLAG = "matchmax.funnel_auth_started";

/** auth_started + a per-tab marker so the return trip can log auth_completed. */
export function trackAuthStarted(): void {
  trackSiteEvent("auth_started");
  try {
    window.sessionStorage.setItem(AUTH_STARTED_FLAG, "1");
  } catch {
    // ignore
  }
}

/** Called once a session exists: logs auth_completed only after auth_started. */
export function trackAuthCompletedIfStarted(): void {
  try {
    if (window.sessionStorage.getItem(AUTH_STARTED_FLAG) !== "1") return;
    window.sessionStorage.removeItem(AUTH_STARTED_FLAG);
  } catch {
    return;
  }
  trackSiteEvent("auth_completed");
}

/** Fire a profile_view once per mount (#102/#151 popularity input). */
export function useTrackProfileView(tutorId: string | undefined): void {
  useEffect(() => {
    if (tutorId) void trackTutorEvent(tutorId, "profile_view");
  }, [tutorId]);
}

export type TutorEngagementMap = Map<string, EngagementSummary>;

/**
 * Batched engagement summaries for a page's tutor ids (#102 badge data).
 * One RPC call per surface, 60s fresh, badge counters do not need to be
 * realtime.
 */
export function useTutorEngagementSummaries(tutorIds: string[]) {
  const joined = tutorIds.join("|");
  const stableIds = useMemo(
    () => Array.from(new Set(joined ? joined.split("|") : [])).sort(),
    [joined],
  );

  return useQuery({
    queryKey: ["tutor-engagement", stableIds],
    queryFn: async (): Promise<TutorEngagementMap> => {
      if (stableIds.length === 0) return new Map<string, EngagementSummary>();
      const { data, error } = await supabase.rpc("get_tutor_engagement", {
        p_tutor_ids: stableIds,
      });
      if (error) throw error;
      const map: TutorEngagementMap = new Map();
      for (const row of data ?? []) map.set(row.tutor_id, row);
      return map;
    },
    staleTime: 60_000,
  });
}
