import { cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";

// Manual replacement for @lovable.dev/vite-tanstack-config.
//
// That package additionally handled, for free, inside the Lovable editor:
//   - TanStack Router devtools (dev-only) — not installed in this project, skipped
//   - VITE_* env var injection — Vite already does this natively via import.meta.env
//   - the "@" -> "src" path alias — now provided by tsConfigPaths() reading tsconfig.json
//   - React/TanStack package dedupe — only needed if you hit duplicate-instance errors
//   - Lovable's own error-logger plugin and sandbox port/host detection — editor-only,
//     not needed outside Lovable
//
// This config targets Cloudflare via Nitro's default detection, matching the original
// comment ("nitro (build-only using cloudflare as a default target)"). If you deploy
// elsewhere (Vercel, Node, Netlify), Nitro auto-detects most platforms at build time;
// see https://nitro.build for explicit preset configuration if auto-detection doesn't
// pick the right one.
// Notes: pdfjs renders many real PDFs only with its CMap (CJK), standard
// font, ICC and wasm (JPEG 2000 / colour profile) data. Copy them from the
// installed pdfjs-dist into public/pdfjs (gitignored) so they are served
// from our own origin and always match the bundled pdfjs version.
function copyPdfjsAssets() {
  return {
    name: "matchmax-copy-pdfjs-assets",
    buildStart() {
      const from = fileURLToPath(new URL("./node_modules/pdfjs-dist/", import.meta.url));
      const to = fileURLToPath(new URL("./public/pdfjs/", import.meta.url));
      for (const dir of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
        if (existsSync(`${from}${dir}`))
          cpSync(`${from}${dir}`, `${to}${dir}`, { recursive: true });
      }
    },
  };
}

// Free-plan CPU fix (2026-11-30).
//
// Workers Free allows 10 ms of CPU per invocation. Measured on production that
// same day: a cache hit cost 1 ms, but ANY server render cost far more —
// /en/tos (a static legal page) 23 ms, /en 246 ms, /en/tutors 362 ms — and a
// fresh isolate paid ~660 ms of module evaluation before it rendered anything.
// GraphQL analytics showed 5,268 invocations killed with error 1102 in 24 h and
// a median successful invocation of 14.2 ms, i.e. over budget.
//
// So page HTML never comes from the Worker any more. scripts/prerender.mjs
// writes each crawlable page to a static file after the build (Workers Static
// Assets answers it with zero CPU and no invocation), and every other route is
// answered by a prerendered app shell via assets.not_found_handling. The Worker
// keeps only what must run on the server: server functions, the
// Stripe/unsubscribe/wa-ingest API routes, the email preview routes and cron.

export default defineConfig({
  // Per-build id for the edge HTML cache key (src/lib/edge-html-cache.ts).
  define: { __MM_BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  resolve: {
    alias: [
      // pdf-lib (server-side note watermark / stamping) imports tslib. Its
      // CJS/UMD entry bundles to an undefined default in the Worker, so every
      // server function that loads pdf-lib crashed with "Cannot destructure
      // property '__extends'". The pure ESM build has named exports only.
      {
        find: /^tslib$/,
        replacement: fileURLToPath(new URL("./node_modules/tslib/tslib.es6.mjs", import.meta.url)),
      },
    ],
  },
  plugins: [
    copyPdfjsAssets(),
    tanstackStart({
      server: { entry: "server" },
      // Prerendering is NOT configured here: TanStack's built-in option has no
      // per-page or total time budget, and one loader that never settles hung a
      // Workers Builds run for 38 minutes before failing with no output
      // (2026-11-30). scripts/prerender.mjs does it instead, after the build,
      // with a timeout on every page and a wall-clock budget for the step.
    }),
    viteReact(),
    tailwindcss(),
    tsConfigPaths(),
    nitro({
      // Issue #112: daily FX rate refresh. experimental.tasks enables the
      // tasks/ directory; the cloudflare-module preset then exports a
      // scheduled() handler that runs fx-refresh on the Worker's cron trigger.
      // TanStack Start leaves Nitro's scanDirs empty, so the root is added
      // explicitly for the tasks/ scan to find anything.
      experimental: { tasks: true },
      // The Static Assets routing (pages answered without invoking the Worker)
      // is applied in scripts/sync-dist.mjs AFTER prerendering. If it were part
      // of the generated wrangler.json here, the prerender server would answer
      // every page from the SPA fallback instead of rendering it, and every
      // static page would silently become the shell (observed 2026-11-30).
      cloudflare: {
        wrangler: {
          ai: { binding: "AI" },
          // Pinned, not derived from the build date. Nitro stamps "today",
          // which makes the artefact non-reproducible and, once the clock
          // rolled to 2026-12-01, made wrangler reject the Worker outright
          // ("Compatibility date is in the future and unsupported") so the
          // prerender step could not start at all.
          compatibility_date: "2026-11-30",
        },
      },
      scanDirs: ["."],
      scheduledTasks: {
        // 06:00 HKT — after the ECB reference-rate fix.
        "0 22 * * *": "fx-refresh",
        // #543: hourly materials checkout hold release (72h cut-off).
        // #796 §2.6 rides the same hourly trigger: the plan allows only three
        // cron expressions, and the digest task self-gates to Sunday 20:00 HKT
        // (`isWeeklyDigestSlot`), so it no-ops on the other 167 hours.
        // #717 tutor suggestions also self-gate (Tue / Thu 11:00 HKT) and stay
        // off until app_settings.tutor_suggestion_emails_enabled is true.
        // Instant match: expire 12h-old invites, then match or hand to staff.
        "0 * * * *": ["materials-release", "weekly-digest", "tutor-suggestions", "instant-match"],
        // #561: daily Action Required reminder sweep, 09:00 HKT.
        "0 1 * * *": "action-reminders",
      },
    }),
  ],
});
