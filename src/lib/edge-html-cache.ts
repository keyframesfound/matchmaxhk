/**
 * Edge HTML cache for public locale pages (2026-11-09).
 *
 * Every SSR render costs Worker CPU; on the Free plan concurrent crawls of
 * tutor profiles hit the limit and Cloudflare answered 503 (error 1102).
 * SSR output here is anonymous (auth lives client-side), so a public page is
 * the same for every visitor and safe to share from the Workers Cache API:
 * fresh for FRESH_SECONDS, then served stale while a background render
 * refreshes it, up to STALE_SECONDS. The build id is part of the key, so a
 * deploy never serves HTML that points at deleted asset hashes.
 */

import { parseLocalePath } from "@/features/i18n/routing";

export const FRESH_SECONDS = 5 * 60;
/** Kept for the tests/back-compat; the served-stale ceiling is MAX_STALE_SECONDS. */
export const STALE_SECONDS = 60 * 60;
/**
 * How long a cached page may be served without a successful re-render. The
 * cache key embeds the build id, so a deploy resets it long before this; the
 * ceiling only stops a permanently-stuck entry from living forever.
 */
export const MAX_STALE_SECONDS = 7 * 24 * 60 * 60;
/**
 * Best-effort per-isolate debounce for background re-renders: a crawl burst
 * must not fire one render per request (each one burns CPU that Workers Free
 * does not have). Isolates are short-lived, so this is a pressure valve, not a
 * guarantee — the cached copy is served either way.
 */
const REFRESH_DEBOUNCE_MS = 5 * 60 * 1000;

const lastRefreshAttempt = new Map<string, number>();

function shouldAttemptRefresh(url: string, nowMs: number): boolean {
  const last = lastRefreshAttempt.get(url);
  if (last !== undefined && nowMs - last < REFRESH_DEBOUNCE_MS) return false;
  if (lastRefreshAttempt.size > 200) lastRefreshAttempt.clear();
  lastRefreshAttempt.set(url, nowMs);
  return true;
}

const CACHED_AT_HEADER = "x-mm-cached-at";
const ORIGIN_CACHE_CONTROL_HEADER = "x-mm-origin-cache-control";
const CACHE_STATUS_HEADER = "x-mm-cache";
const BUILD_PARAM = "__mm_build";

/**
 * App areas used to be excluded here ("nothing is gained by caching them").
 * That stopped being true when the plan's CPU budget became the binding
 * constraint: every `_authenticated` route is `ssr: false`, so its HTML is the
 * same anonymous app shell for every visitor (auth hydrates from localStorage),
 * and re-rendering that shell per request is what pushed /admin, /account,
 * /calendar … over the Workers CPU limit (Cloudflare error 1102, 2026-11-29).
 *
 * The guard that matters is per RESPONSE, not per path: `isCacheableResponse`
 * refuses anything carrying `Set-Cookie` or an explicit `private`/`no-store`
 * Cache-Control. A route that ever server-renders personal data must send that
 * header and it is then never stored or shared.
 */
const PRIVATE_PREFIXES: readonly string[] = [];

export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

type CacheStatus = "HIT" | "STALE" | "MISS";

export function isCacheablePageRequest(request: Request): boolean {
  if (request.method !== "GET") return false;
  const parsed = parseLocalePath(new URL(request.url).pathname);
  if (!parsed) return false;
  const { rest } = parsed;
  if (rest.slice(rest.lastIndexOf("/") + 1).includes(".")) return false;
  return !PRIVATE_PREFIXES.some((prefix) => rest === prefix || rest.startsWith(`${prefix}/`));
}

function isCacheableResponse(response: Response): boolean {
  if (response.status !== 200) return false;
  if (!(response.headers.get("content-type") ?? "").includes("text/html")) return false;
  if (response.headers.has("set-cookie")) return false;
  return !/no-store|private/i.test(response.headers.get("cache-control") ?? "");
}

function cacheKey(request: Request, buildId: string): Request {
  const url = new URL(request.url);
  url.searchParams.set(BUILD_PARAM, buildId);
  return new Request(url.toString(), { method: "GET" });
}

/** Copy for the cache: stamped with its age and a lifetime the store honours. */
function toStored(response: Response, nowMs: number): Response {
  const headers = new Headers(response.headers);
  const originCacheControl = headers.get("cache-control");
  if (originCacheControl) headers.set(ORIGIN_CACHE_CONTROL_HEADER, originCacheControl);
  headers.set(CACHED_AT_HEADER, String(nowMs));
  headers.set("cache-control", `public, max-age=${STALE_SECONDS}`);
  return new Response(response.body, { status: response.status, headers });
}

/**
 * Cache-Control for an HTML document as the BROWSER should cache it.
 *
 * The Workers cache may keep a page for STALE_SECONDS, but the browser must
 * never replay it: a shell held across a deploy points at hashed chunks the
 * new deployment deleted, and the app dies with "Importing a module script
 * failed" (customer report 2026-11-29 — a tutor got an error page on /join).
 * Explicit no-store/private from the app is respected; everything else is
 * forced to revalidate.
 */
export function browserHtmlCacheControl(originCacheControl: string | null): string {
  if (originCacheControl && /no-store|private/i.test(originCacheControl)) return originCacheControl;
  return "no-cache, must-revalidate";
}

/** Strip the internal stamps so browsers see the page's own caching headers. */
function toServed(stored: Response, status: CacheStatus): Response {
  const headers = new Headers(stored.headers);
  const originCacheControl = headers.get(ORIGIN_CACHE_CONTROL_HEADER);
  headers.delete(ORIGIN_CACHE_CONTROL_HEADER);
  headers.delete(CACHED_AT_HEADER);
  headers.set("cache-control", browserHtmlCacheControl(originCacheControl));
  headers.set(CACHE_STATUS_HEADER, status);
  return new Response(stored.body, { status: stored.status, headers });
}

function logCacheError(error: unknown): void {
  console.error("[edge-html-cache]", error);
}

/** Render, and when the result is shareable, start writing a copy to the cache. */
async function renderAndStore(
  render: () => Promise<Response>,
  cache: EdgeCache,
  key: Request,
  nowMs: number,
): Promise<{ response: Response; stored: Promise<void> | null }> {
  const response = await render();
  if (!isCacheableResponse(response)) return { response, stored: null };
  const stored = cache.put(key, toStored(response.clone(), nowMs)).catch(logCacheError);
  return { response, stored };
}

export async function serveWithEdgeCache(options: {
  request: Request;
  cache: EdgeCache;
  buildId: string;
  render: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
  now?: () => number;
}): Promise<Response> {
  const { request, cache, buildId, render, waitUntil, now = Date.now } = options;
  if (!isCacheablePageRequest(request)) return render();

  const key = cacheKey(request, buildId);
  let cached: Response | undefined;
  try {
    cached = await cache.match(key);
  } catch (error) {
    logCacheError(error);
  }

  if (cached) {
    const ageMs = now() - Number(cached.headers.get(CACHED_AT_HEADER) ?? 0);
    if (ageMs <= FRESH_SECONDS * 1000) return toServed(cached, "HIT");
    // Free-plan CPU hardening (2026-11-30): once a page is in the cache, NEVER
    // block a visitor on a render again. The old code awaited a fresh render
    // once the copy passed STALE_SECONDS, and on Workers Free a render is what
    // gets killed with 1102 — so an hour after the last successful render every
    // request turned into a 503, and the next ones could not repopulate the
    // cache either. Serving the cached copy and refreshing in the background
    // makes a page that rendered once stay up for as long as the deploy lives;
    // when the background render is killed, nothing user-visible happens.
    if (ageMs <= MAX_STALE_SECONDS * 1000) {
      if (shouldAttemptRefresh(key.url, now())) {
        waitUntil(
          renderAndStore(render, cache, key, now())
            .then(({ stored }) => stored)
            .catch(logCacheError),
        );
      }
      return toServed(cached, "STALE");
    }
  }

  // One retry on a hard failure: a cold render is the most expensive thing this
  // Worker does, and a transient Supabase/network error would otherwise hand a
  // 500 page to the visitor AND leave the cache empty for the next one.
  let rendered = await renderAndStore(render, cache, key, now());
  if (rendered.response.status >= 500) {
    rendered = await renderAndStore(render, cache, key, now());
  }
  const { response, stored } = rendered;
  if (stored) waitUntil(stored);
  const headers = new Headers(response.headers);
  headers.set(CACHE_STATUS_HEADER, "MISS");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
