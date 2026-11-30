/**
 * Keep the URL in step with the filters on screen (QA 2026-11-30).
 *
 * The directory and the case board filter from a local `draft` that updates on
 * every control change, which is what makes the result count move without a
 * page reload. The URL, however, only used to change when the visitor pressed
 * Search — so the pill said "IB · Math AA SL" while the URL, the applied-filter
 * ribbon, reload, Back and any shared link still described the previous search.
 *
 * The pages now commit the draft to the URL shortly after a change settles, and
 * this helper is the pure part of that: given the current search params, the
 * draft, and the keys the search bar owns, work out the params to navigate to
 * (and whether anything actually changed, so we never navigate in a loop).
 */

/** Values that mean "this filter is off" and must disappear from the URL. */
function isEmptyFilterValue(value: unknown): boolean {
  if (value === "" || value === undefined || value === null) return true;
  // Toggles in this app are removed when off, never stored as false; writing
  // "?open=false" would be noise the schemas then have to re-parse.
  if (value === false) return true;
  return typeof value === "number" && Number.isNaN(value);
}

export function commitDraftToSearch<T extends Record<string, unknown>>(
  base: T,
  draft: Record<string, unknown>,
  keys: readonly string[],
): { next: T; changed: boolean } {
  const next: Record<string, unknown> = { ...base };

  for (const key of keys) {
    const value = draft[key];
    if (isEmptyFilterValue(value)) delete next[key];
    else next[key] = value;
  }

  let changed = false;
  for (const key of keys) {
    if (!Object.is(base[key], next[key])) {
      changed = true;
      break;
    }
  }

  return { next: next as T, changed };
}

/**
 * How long the draft has to sit still before it is written to the URL. Short
 * enough that a click feels applied, long enough that typing a subject does not
 * push a history entry per keystroke (navigations are replace-only anyway).
 */
export const FILTER_URL_COMMIT_MS = 350;
