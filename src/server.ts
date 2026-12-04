import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { setRuntimeBindings } from "./lib/runtime-env";
import { runWithRequestLocale } from "./features/i18n/request-locale.server";
import { browserHtmlCacheControl, serveWithEdgeCache, type EdgeCache } from "./lib/edge-html-cache";
import {
  buildLocalePath,
  parseLocalePath,
  resolveLocaleGateTarget,
  segmentOfLocale,
} from "./features/i18n/routing";

const CANONICAL_ORIGIN = "https://matchmax.hk";
const CANONICAL_HOST = new URL(CANONICAL_ORIGIN).hostname;
// Cloudflare Workers preview URLs (<version>-matchmaxhk / <branch>-matchmaxhk
// .keyframesfound.workers.dev) must render the PREVIEWED build instead of
// bouncing to production; canonical <link> tags still point at matchmax.hk.
const CANONICAL_BYPASS_HOST_SUFFIXES = [
  ".vercel.app",
  ".localhost",
  ".local",
  ".keyframesfound.workers.dev",
];
const CANONICAL_BYPASS_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

function hydrateProcessEnvFromBindings(env: unknown): void {
  if (typeof process === "undefined" || !process.env) return;
  if (!env || typeof env !== "object") return;

  for (const [key, value] of Object.entries(env as Record<string, unknown>)) {
    if (typeof value !== "string" || !value.trim()) continue;
    if (typeof process.env[key] === "string" && process.env[key]!.trim()) continue;
    process.env[key] = value;
  }
}

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"}, try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

function shouldBypassCanonicalRedirect(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (CANONICAL_BYPASS_HOSTS.has(host)) return true;
  if (isPrivateOrLoopbackIpHost(host)) return true;
  return CANONICAL_BYPASS_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function isPrivateOrLoopbackIpHost(host: string): boolean {
  if (host.includes(":")) {
    return host === "::1";
  }

  const parts = host.split(".");
  if (parts.length !== 4) return false;
  if (parts.some((part) => !/^\d+$/.test(part))) return false;

  const octets = parts.map((part) => Number(part));
  if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;

  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;

  return false;
}

function getCanonicalRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();

  if (host === CANONICAL_HOST || shouldBypassCanonicalRedirect(host)) {
    return null;
  }

  url.protocol = "https:";
  url.hostname = CANONICAL_HOST;
  url.port = "";

  return Response.redirect(url.toString(), 308);
}

// Locale URL prefixes (/en, /zh, /cn) — 2026-10-25. Prefixed page URLs pass
// through (the router's rewrite pair strips the segment for matching);
// everything else page-like gets redirected to a locale: ?hl= override →
// saved choice cookie → English.
// 2026-11-09 SEO fix: cookieless requests (every crawler) get a permanent 301,
// so Google consolidates the old bare URLs onto /en instead of keeping both
// (a 307 told it the bare URL was still the real page). Only the cookie leg
// varies per visitor, so it alone stays 307 + no-store.
// /api/: machine endpoints (webhooks) must answer GET in place. Meta's
// WhatsApp webhook verification does not follow a locale redirect.
const LOCALE_GATE_BYPASS_PREFIXES = ["/_", "/lovable", "/api/"];

function looksLikeFilePath(pathname: string): boolean {
  const lastSegment = pathname.slice(pathname.lastIndexOf("/") + 1);
  return lastSegment.includes(".");
}

// #seo trailing slash — 2026-11-24. `/en/tutors/` used to fall through to
// the router's normaliser, which answered with a 307 (temporary). Google keeps
// a temporary redirect as an unresolved URL and re-crawls it forever, which is
// part of the "Page with redirect" backlog in Search Console. Canonicalise the
// slash ourselves with a permanent 308 before anything else looks at the path.
function getTrailingSlashRedirect(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const url = new URL(request.url);
  const { pathname } = url;
  if (pathname.length <= 1 || !pathname.endsWith("/")) return null;
  // Never touch asset and file requests: /assets/ and /sitemap.xml style paths.
  if (looksLikeFilePath(pathname)) return null;

  // Path-only Location, like the locale redirects below: an absolute URL built
  // from the inbound host breaks behind a proxy that reports a different
  // host/port (the TanStack prerenderer proxies through localhost and turned
  // "http://localhost:3001/en" into "http://localhost:3001:3001/en").
  return new Response(null, {
    status: 308,
    headers: {
      Location: url.pathname.replace(/\/+$/, "") + url.search,
      "Cache-Control": "public, max-age=3600",
    },
  });
}

function getLocaleRedirect(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const url = new URL(request.url);
  const pathname = url.pathname;

  // Legacy full-tag prefix: /zh-HK/... → /zh/...
  if (/^\/zh-hk(?=\/|$)/i.test(pathname)) {
    url.pathname = `/zh${pathname.slice("/zh-HK".length) || ""}`;
    return permanentLocaleRedirect(url);
  }
  // Full-tag Simplified prefix: /zh-CN/... → /cn/...
  if (/^\/zh-cn(?=\/|$)/i.test(pathname)) {
    url.pathname = `/cn${pathname.slice("/zh-CN".length) || ""}`;
    return permanentLocaleRedirect(url);
  }

  const parsed = parseLocalePath(pathname);
  if (parsed) {
    // Doubled prefix (/en/en/tutors, /zh/EN/x from a bad share or a
    // case-normalized prepend): the router strips one segment, so the rest
    // would 404. Collapse to the single lowercased head.
    const dup = /^\/(en|zh|cn)(?=\/|$)/i.exec(parsed.rest);
    if (dup) {
      url.pathname = `/${parsed.segment}${parsed.rest.slice(dup[0].length) || "/"}`;
      return permanentLocaleRedirect(url);
    }
    return null;
  }

  // Case-variant head (/EN/tutors, /Zh): the case-sensitive parse misses it,
  // so without this the gate would prepend its own segment and 404
  // (/en/EN/tutors). Normalize to the lowercase segment.
  const upper = /^\/(en|zh|cn)(?=\/|$)/i.exec(pathname);
  if (upper) {
    url.pathname = `/${upper[1].toLowerCase()}${pathname.slice(upper[0].length) || ""}`;
    return permanentLocaleRedirect(url);
  }

  if (LOCALE_GATE_BYPASS_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return null;
  if (looksLikeFilePath(pathname)) return null;

  const { locale, personal } = resolveLocaleGateTarget(request);
  url.pathname = buildLocalePath(segmentOfLocale(locale), pathname);
  return personal ? personalLocaleRedirect(url) : permanentLocaleRedirect(url);
}

// Relative Location: immune to host/port reconstruction behind proxies.
// The short max-age keeps a future URL change from being pinned in browsers
// forever; Google reads permanence from the status code, not the cache.
function permanentLocaleRedirect(url: URL): Response {
  return new Response(null, {
    status: 301,
    headers: { Location: url.pathname + url.search, "Cache-Control": "public, max-age=3600" },
  });
}

// Cookie-chosen locale: varies per visitor, so it must not be cached.
function personalLocaleRedirect(url: URL): Response {
  return new Response(null, {
    status: 307,
    headers: { Location: url.pathname + url.search, "Cache-Control": "no-store" },
  });
}

// Set per build by vite.config.ts `define`; keys the edge HTML cache so a
// deploy never serves pages referencing the previous build's assets.
declare const __MM_BUILD_ID__: string | undefined;
const BUILD_ID = typeof __MM_BUILD_ID__ === "string" ? __MM_BUILD_ID__ : "dev";

// Workers Cache API; absent in vite dev / Node and on *.workers.dev hosts
// (where it is a silent no-op), so the cache simply never hits there.
function getEdgeCache(): EdgeCache | null {
  const store = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default;
  return store ?? null;
}

// Nitro's cloudflare-module preset calls this entry as fetch(request) and
// hangs the Workers ctx.waitUntil on the request itself; a direct Workers
// call passes it as the third argument. Accept either.
type WaitUntilCarrier = { waitUntil?: (promise: Promise<unknown>) => void } | null | undefined;

function getWaitUntil(
  request: Request,
  ctx: unknown,
): ((promise: Promise<unknown>) => void) | null {
  for (const carrier of [ctx as WaitUntilCarrier, request as unknown as WaitUntilCarrier]) {
    const waitUntil = carrier?.waitUntil;
    if (typeof waitUntil === "function") return waitUntil.bind(carrier);
  }
  return null;
}

/**
 * Ensure an HTML document is never browser-cached across a deploy — its script
 * tags point at hashed chunks the next deployment deletes (customer report
 * 2026-11-29: "Importing a module script failed" on /join). Pages that opt into
 * no-store/private keep their own value; personalised pages are left alone.
 */
function stampHtmlBrowserCache(response: Response): Response {
  if (!(response.headers.get("content-type") ?? "").includes("text/html")) return response;
  if (response.headers.has("set-cookie")) return response;
  const headers = new Headers(response.headers);
  headers.set("cache-control", browserHtmlCacheControl(headers.get("cache-control")));
  return new Response(response.body, { status: response.status, headers });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      setRuntimeBindings(env);
      hydrateProcessEnvFromBindings(env);

      const canonicalRedirect = getCanonicalRedirect(request);
      if (canonicalRedirect) {
        return canonicalRedirect;
      }

      const trailingSlashRedirect = getTrailingSlashRedirect(request);
      if (trailingSlashRedirect) {
        return trailingSlashRedirect;
      }

      const localeRedirect = getLocaleRedirect(request);
      if (localeRedirect) {
        return localeRedirect;
      }

      const handler = await getServerEntry();
      const render = async () =>
        stampHtmlBrowserCache(
          await normalizeCatastrophicSsrResponse(
            await runWithRequestLocale(request, () => handler.fetch(request, env, ctx)),
          ),
        );
      const cache = getEdgeCache();
      const waitUntil = getWaitUntil(request, ctx);
      if (!cache || !waitUntil) return await render();
      return await serveWithEdgeCache({ request, cache, buildId: BUILD_ID, render, waitUntil });
    } catch (error) {
      console.error(error);
      // #diagnostics: the worker's last-resort catch. Anything that reaches
      // here is unexpected, so it is always worth a (deduped) row.
      try {
        const { logRequestError } = await import("@/features/diagnostics/error-log.server");
        await logRequestError(request, error);
      } catch (logFailure) {
        console.warn("[error-log] worker report failed:", logFailure);
      }
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
