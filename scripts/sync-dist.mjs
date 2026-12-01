// Mirrors the Nitro static output (.output/public) into ./dist so tooling that
// expects a conventional dist/index.html can find the built client assets, and
// applies the Workers Static Assets routing.
//
// Why the routing is applied here and not in the generated wrangler.json:
// TanStack Start's prerenderer boots the built Worker through miniflare using
// that same wrangler.json. With assets.not_found_handling in place, miniflare
// answers every prerender request from the SPA fallback ("using
// not_found_handling behavior"), so each "prerendered" page silently became the
// shell instead of real server-rendered HTML (observed 2026-11-30). Writing the
// config after the build keeps prerendering honest.
//
// The routing itself is the free-plan CPU fix: Workers Free gives 10 ms of CPU
// per invocation and a page render costs 23-360 ms, so any page that reaches
// the Worker is killed with error 1102. Pages are therefore served from the
// asset store, and only endpoints that must execute on the server are routed
// to the Worker.
import { cp, rm, access, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const source = resolve(process.cwd(), ".output/public");
const target = resolve(process.cwd(), "dist");
const wranglerPath = resolve(process.cwd(), ".output/server/wrangler.json");

const ASSET_ROUTING = {
  not_found_handling: "single-page-application",
  // Serve public/en/index.html for /en. The default ("auto-trailing-slash")
  // answers /en with a 307 to /en/, which fights the canonical no-slash form
  // the app has always used (getTrailingSlashRedirect in src/server.ts).
  html_handling: "drop-trailing-slash",
  run_worker_first: ["/_serverFn/*", "/api/*", "/lovable/*"],
};

async function applyAssetRouting() {
  let config;
  try {
    config = JSON.parse(await readFile(wranglerPath, "utf8"));
  } catch (error) {
    console.warn("[sync-dist] no .output/server/wrangler.json, skipping asset routing");
    return;
  }
  config.assets = { ...(config.assets ?? {}), ...ASSET_ROUTING };
  await writeFile(wranglerPath, JSON.stringify(config, null, 2) + "\n");
  console.log("[sync-dist] Applied Static Assets routing to .output/server/wrangler.json");
}

// The shell is prerendered from an ssr:false app route, so its <title> is that
// route's ("Settings | MatchMax"). It is served for every route that is not
// prerendered, so give it the root fallback title instead: the client replaces
// it on hydration, but a crawler or a slow load should not read "Settings".
const SHELL_TITLE = "MatchMax | Elite Tutors in Hong Kong";

async function fixShellTitle() {
  const shellPath = resolve(source, "index.html");
  let html;
  try {
    html = await readFile(shellPath, "utf8");
  } catch {
    return;
  }
  const next = html.replace(/<title>[^<]*<\/title>/, `<title>${SHELL_TITLE}</title>`);
  if (next === html) return;
  await writeFile(shellPath, next);
  console.log("[sync-dist] Normalized the shell document title");
}

/**
 * The app shell is what keeps every non-prerendered route off the Worker
 * (assets.not_found_handling). Without it those requests fall through to the
 * Worker, which is the exact 5,268-kills-a-day behaviour this build exists to
 * avoid — and it fails silently, as a working site that quietly burns CPU.
 *
 * So fail closed: a missing shell stops the build and the deploy instead of
 * shipping a site that will reproduce the free-plan CPU warnings.
 */
async function assertShellExists() {
  const shellPath = resolve(source, "index.html");
  let html;
  try {
    html = await readFile(shellPath, "utf8");
  } catch {
    throw new Error(
      [
        "No app shell at .output/public/index.html.",
        "scripts/prerender.mjs could not start the preview server (see its log above).",
        "Without the shell, every app route would be server-rendered by the Worker and",
        "Workers Free would start killing requests again (error 1102).",
        "Re-run: npm run build",
      ].join("\n"),
    );
  }
  if (html.length < 5_000 || !html.includes("/assets/")) {
    throw new Error(
      `The app shell looks wrong (${html.length} bytes, no /assets/ reference). Re-run: npm run build`,
    );
  }
}

try {
  await access(source);
} catch {
  console.warn("[sync-dist] .output/public not found, skipping.");
  await applyAssetRouting();
  process.exit(0);
}

await assertShellExists();

await fixShellTitle();
await rm(target, { recursive: true, force: true });
await cp(source, target, { recursive: true });
console.log("[sync-dist] Copied .output/public -> dist");
await applyAssetRouting();
