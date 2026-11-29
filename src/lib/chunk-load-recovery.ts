/**
 * Stale-build recovery (customer report 2026-11-29: a tutor checking her
 * signup got an error page on /en/join; error_logs captured "Importing a
 * module script failed.").
 *
 * Cause: a browser can hold an old HTML shell whose <script> tags point at
 * hashed chunks that the current deployment no longer serves. The import 404s
 * and the app never boots — a dead end for the user.
 *
 * Fix: attempt ONE automatic reload when a chunk import fails, then stay put.
 * The guard flag is cleared shortly after a successful boot, so a genuine
 * broken deploy cannot become a reload loop.
 */

export const CHUNK_RELOAD_FLAG = "mm:chunk-reload-attempted";

/** Messages browsers/engines emit when a hashed chunk from an old build is gone. */
export function isStaleChunkMessage(message: string): boolean {
  return /Importing a module script failed|Failed to fetch dynamically imported module|Loading chunk \S+ failed|error loading dynamically imported module/i.test(
    message,
  );
}

export function installChunkLoadRecovery(win: Window = window): void {
  const reload = () => {
    try {
      if (win.sessionStorage.getItem(CHUNK_RELOAD_FLAG)) return; // already tried
      win.sessionStorage.setItem(CHUNK_RELOAD_FLAG, "1");
    } catch {
      return; // storage unavailable: never risk a reload loop
    }
    win.location.reload();
  };

  win.addEventListener("vite:preloadError", (event) => {
    (event as Event & { preventDefault?: () => void }).preventDefault?.();
    reload();
  });
  win.addEventListener("error", (event) => {
    const message = String((event as ErrorEvent).message ?? "");
    if (isStaleChunkMessage(message)) reload();
  });

  // A boot that reaches this point means the fresh shell loaded: clear the
  // guard so a later deploy can recover the same tab again.
  win.setTimeout(() => {
    try {
      win.sessionStorage.removeItem(CHUNK_RELOAD_FLAG);
    } catch {
      /* storage unavailable */
    }
  }, 5_000);
}
