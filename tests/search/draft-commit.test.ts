import { describe, expect, it } from "vitest";

import { commitDraftToSearch } from "../../src/features/search/draft-commit";

const KEYS = ["category", "subject", "mode", "max_price", "verified", "q"];

describe("commitDraftToSearch", () => {
  it("reports no change when the draft already matches the URL", () => {
    const base = { category: "IB", subject: "Math AA SL" };
    expect(commitDraftToSearch(base, { ...base }, KEYS).changed).toBe(false);
  });

  it("adds a filter the visitor just picked", () => {
    const { next, changed } = commitDraftToSearch({ category: "IB" }, { category: "IB", subject: "Math AA SL" }, KEYS);
    expect(changed).toBe(true);
    expect(next).toEqual({ category: "IB", subject: "Math AA SL" });
  });

  it("removes a filter that was cleared — the URL must not keep the old value", () => {
    const { next, changed } = commitDraftToSearch(
      { category: "IB", subject: "Math AA SL" },
      { category: "IB" },
      KEYS,
    );
    expect(changed).toBe(true);
    expect(next).toEqual({ category: "IB" });
  });

  it("treats empty string, undefined, null, NaN and false as 'off'", () => {
    for (const off of ["", undefined, null, Number.NaN, false]) {
      const { next, changed } = commitDraftToSearch(
        { subject: "Physics", verified: true, q: "math" },
        { subject: off, verified: off, q: off },
        KEYS,
      );
      expect(next, String(off)).toEqual({});
      expect(changed, String(off)).toBe(true);
    }
  });

  it("leaves params the search bar does not own alone", () => {
    const { next } = commitDraftToSearch(
      { post: true, tag: "ia-review", category: "IB" },
      { category: "DSE" },
      KEYS,
    );
    expect(next).toEqual({ post: true, tag: "ia-review", category: "DSE" });
  });

  it("ignores draft keys outside the owned list", () => {
    const { next, changed } = commitDraftToSearch({ category: "IB" }, { category: "IB", post: false }, KEYS);
    expect(changed).toBe(false);
    expect(next).toEqual({ category: "IB" });
  });

  it("keeps numbers and booleans that are real values", () => {
    const { next } = commitDraftToSearch({}, { max_price: 500, verified: true }, KEYS);
    expect(next).toEqual({ max_price: 500, verified: true });
  });
});
