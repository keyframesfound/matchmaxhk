/**
 * Explain an involuntary sign-out (QA 2026-11-30).
 *
 * supabase-js clears the stored session when a refresh fails — a rotated
 * refresh token, a token older than the project's lifetime, an offline hop. To
 * the app that is indistinguishable from "the user signed out", so the visitor
 * landed on /auth with no explanation and, if they were mid-task, no idea what
 * happened. Wall-clock repro: a signed-in browser dropped to
 * `/en/auth#` twice in one afternoon, each time with a `400` on
 * `/auth/v1/token?grant_type=refresh_token` in the console and nothing on screen.
 *
 * We cannot stop the token from expiring, but we can say so: the provider marks
 * an involuntary end here, and /auth reads it once to show "your session
 * expired" above the sign-in button. A deliberate sign-out (the Sign out menu,
 * a banned account) sets the voluntary flag first so no notice appears.
 */

const STORAGE_KEY = "mm.session-expired";

/** A notice older than this is stale — don't explain a session that ended days ago. */
export const SESSION_EXPIRED_MAX_AGE_MS = 15 * 60 * 1000;

export type SessionExpiredNotice = { email: string | null; at: number };

let voluntarySignOut = false;

/** Set immediately before an intentional sign-out so the listener stays quiet. */
export function markVoluntarySignOut(): void {
  voluntarySignOut = true;
}

/** Read-and-reset; true when the sign-out we just saw was the user's own. */
export function consumeVoluntarySignOut(): boolean {
  const wasVoluntary = voluntarySignOut;
  voluntarySignOut = false;
  return wasVoluntary;
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    // Storage blocked (private mode, embedded webview) — the notice is a nicety.
    return null;
  }
}

export function markSessionExpired(email: string | null, now = Date.now()): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ email, at: now } satisfies SessionExpiredNotice));
  } catch {
    // Quota or blocked storage: nothing to do.
  }
}

export function clearSessionExpired(): void {
  try {
    storage()?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function readSessionExpired(now = Date.now()): SessionExpiredNotice | null {
  const store = storage();
  if (!store) return null;
  let raw: string | null = null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SessionExpiredNotice>;
    const at = typeof parsed.at === "number" ? parsed.at : 0;
    if (!at || now - at > SESSION_EXPIRED_MAX_AGE_MS) {
      clearSessionExpired();
      return null;
    }
    return { email: typeof parsed.email === "string" ? parsed.email : null, at };
  } catch {
    clearSessionExpired();
    return null;
  }
}
