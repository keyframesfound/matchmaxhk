// Prerender step for the Workers Free CPU budget (2026-11-30).
//
// Workers Free allows 10 ms of CPU per invocation, and a page render costs
// 23-360 ms (production measurement), so every page request that reached the
// Worker was killed with error 1102. Pages are served by Workers Static Assets
// instead, which means the HTML has to exist at build time.
//
// This deliberately does NOT use TanStack Start's built-in `prerender` option.
// That option drives the renderer through the plugin with no per-page or total
// time budget, and a single loader that never settles hangs the whole build:
// the first Workers Builds run of this change sat "in_progress" for 38 minutes
// and failed with no output. Here every page has its own timeout and the whole
// step has a wall-clock budget, so a slow or unreachable page is skipped and
// the build still finishes: that page then falls back to the app shell.
//
// Pages that fail are not an error. The shell fallback
// (assets.not_found_handling = "single-page-application") still serves them.
import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const PUBLIC_DIR = resolve(ROOT, ".output/public");
const WRANGLER_CONFIG = resolve(ROOT, ".output/server/wrangler.json");
const PORT = Number(process.env.PRERENDER_PORT ?? 8788);
const BASE = `http://127.0.0.1:${PORT}`;

/** Written to internal.html (see SHELL_PATH). */
const SHELL_SOURCE = "/en/dashboard";
const SHELL_PATH = "index.html";

/** Rendered to public/<path>/index.html. Order matters: first is the shell. */
const PAGES = [
  // Locale homepages carry the localized copy and the metadata crawlers read.
  "/en",
  "/zh",
  "/cn",
  // Directory and marketing surfaces.
  "/en/tutors",
  "/zh/tutors",
  "/cn/tutors",
  "/en/how-it-works",
  "/en/guide",
  "/en/help",
  "/en/pricing",
  "/en/search",
  "/en/join",
  "/en/business/join",
  "/en/feedback",
  "/en/group-classes",
  "/en/courses",
  "/en/tutor-playbook",
  "/en/impact",
  "/en/tos",
  "/en/privacy-policy",
  "/en/data-deletion",
  "/en/cookies",
  "/en/copyright",
  "/en/legal/notes-terms",
  // Bare legal URLs, rendered as real files rather than left to the _redirects
  // rewrite. A reviewer (or a cached response from before the rewrite existed)
  // must never be able to reach an empty app shell at the URL Google grades.
  "/privacy-policy",
  "/tos",
  "/data-deletion",
  "/cookies",
  "/copyright",
];

/** Server routes whose response is not HTML; written at the path itself. */
const FILES = ["/sitemap.xml"];

const PAGE_TIMEOUT_MS = 30_000;
const SHELL_TIMEOUT_MS = 30_000;
// Booting workerd behind a loaded machine can take well over a minute; this is
// only the "is it listening yet" gate, not a render budget.
const READY_TIMEOUT_MS = 180_000;
const TOTAL_BUDGET_MS = 8 * 60_000;

function log(message) {
  console.log(`[prerender] ${message}`);
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function startServer() {
  // detached: the child becomes a process-group leader, so it can be killed as
  // a group. npx -> wrangler -> workerd is a chain: signalling only the npx
  // wrapper leaves workerd holding the port and, in a build container that
  // waits for every child, keeps the whole Workers Builds run alive even after
  // the step finished.
  const child = spawn(
    "npx",
    ["wrangler", "dev", "--config", WRANGLER_CONFIG, "--port", String(PORT), "--ip", "127.0.0.1"],
    { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: process.env, detached: true },
  );
  let output = "";
  const collect = (chunk) => {
    output += chunk.toString();
    if (output.length > 200_000) output = output.slice(-100_000);
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  return { child, output: () => output };
}

async function waitForServer(served) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (served.child.exitCode !== null) {
      throw new Error(`wrangler dev exited early:\n${served.output().slice(-2000)}`);
    }
    try {
      const response = await fetch(`${BASE}/en`, { signal: AbortSignal.timeout(5000) });
      if (response.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(
    `wrangler dev did not answer within ${READY_TIMEOUT_MS}ms:\n${served.output().slice(-1500)}`,
  );
}

/**
 * QA 2026-12-01: a single flaky fetch used to be enough to stop the deploy.
 * The shell fetch is the only hard requirement (sync-dist fails closed without
 * index.html), and on a loaded machine or a cold Supabase hop it timed out —
 * reproduced locally, one failed build in three, with "fetch failed" /
 * "The operation was aborted due to timeout" across the board. Retry before
 * believing a page is unreachable; keep every other guarantee as it was.
 */
async function fetchWithRetry(url, timeoutMs, attempts) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fetchPage(url, timeoutMs);
    } catch (error) {
      lastError = error;
      // A 4xx is the page's answer, not a flake: /en/pricing and /en/courses
      // are held behind feature flags and answer 404 on purpose.
      const definitive = /HTTP 4\d\d/.test(error.message);
      if (!definitive && attempt < attempts) {
        log(`${url} attempt ${attempt} failed (${error.message}); retrying`);
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
      }
    }
  }
  throw lastError;
}

async function fetchPage(url, timeoutMs) {
  const response = await fetch(`${BASE}${url}`, {
    headers: { "user-agent": "matchmax-prerender" },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { body: await response.text(), contentType: response.headers.get("content-type") ?? "" };
}

async function write(path, body) {
  const target = resolve(PUBLIC_DIR, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, body);
}

async function main() {
  if (!(await exists(WRANGLER_CONFIG))) {
    log("no built worker, skipping");
    return;
  }

  const startedAt = Date.now();
  const served = startServer();
  const stop = async () => {
    const pid = served.child.pid;
    if (pid === undefined) return;
    const signal = (sig) => {
      try {
        process.kill(-pid, sig);
      } catch {
        try {
          served.child.kill(sig);
        } catch {
          /* already gone */
        }
      }
    };
    signal("SIGTERM");
    await new Promise((r) => setTimeout(r, 2000));
    signal("SIGKILL");
  };

  let written = 0;
  const skipped = [];
  try {
    await waitForServer(served);
    log("worker is up");

    // The shell must exist even if every other page fails: it is what
    // not_found_handling serves for the whole app.
    try {
      const { body } = await fetchWithRetry(SHELL_SOURCE, SHELL_TIMEOUT_MS, 3);
      await write(SHELL_PATH, body);
      written += 1;
    } catch (error) {
      log(`shell failed (${error.message}); the deploy will have no app shell`);
    }

    // Files before pages: sitemap.xml is small and the only non-HTML route, and
    // a slower page earlier in the list must not starve it. A missing sitemap
    // is worse than a missing marketing page, because the shell would be served
    // in its place (HTML at an .xml URL).
    for (const path of FILES) {
      if (Date.now() - startedAt > TOTAL_BUDGET_MS) {
        skipped.push(`${path} (budget)`);
        continue;
      }
      try {
        const { body } = await fetchWithRetry(path, PAGE_TIMEOUT_MS, 2);
        await write(path.replace(/^\//, ""), body);
        written += 1;
      } catch (error) {
        skipped.push(`${path} (${error.message})`);
      }
    }

    for (const path of PAGES) {
      if (Date.now() - startedAt > TOTAL_BUDGET_MS) {
        skipped.push(`${path} (budget)`);
        continue;
      }
      try {
        const { body } = await fetchWithRetry(path, PAGE_TIMEOUT_MS, 2);
        await write(`${path.replace(/^\//, "")}/index.html`, body);
        written += 1;
      } catch (error) {
        skipped.push(`${path} (${error.message})`);
      }
    }
  } finally {
    await stop();
  }

  log(`wrote ${written} file(s) in ${Math.round((Date.now() - startedAt) / 1000)}s`);
  if (skipped.length) {
    log(`skipped ${skipped.length} (${skipped.join(", ")}) — these fall back to the shell`);
  }
}

// Never fail the build. A site without prerendered pages is degraded (every
// route falls back to the app shell) but still correct and deployable; a build
// that dies because a preview server would not start is not.
try {
  await main();
} catch (error) {
  log(`skipped entirely (${error instanceof Error ? error.message.split("\n")[0] : error})`);
  log("every page will fall back to the app shell");
}

// Hard stop. A lingering workerd, socket or timer must never keep the build
// container alive; the build only needs the files this script has written.
process.exit(0);
