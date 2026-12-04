import { describe, expect, it } from "vitest";

import { compareRecommended, isHongKongTime } from "../../src/features/tutors/recommended-order";

type T = {
  tutor_code: string;
  is_fast_responder?: boolean | null;
  timezone?: string | null;
  experience_years?: number | null;
  rate: number;
};
const t = (code: string, over: Partial<T> = {}): T => ({ tutor_code: code, rate: 400, ...over });
const order = (list: T[]) =>
  [...list].sort((a, b) => compareRecommended(a, b, (x) => x.rate)).map((x) => x.tutor_code);

describe("Explore recommended order (matching SOP, 27 Nov 2026)", () => {
  it("fast responders lead, then Hong Kong time, then experience, then rate", () => {
    expect(
      order([
        t("A", { experience_years: 10, timezone: "Europe/London" }),
        t("B", { experience_years: 1, is_fast_responder: true }),
        t("C", { experience_years: 5 }),
        t("D", { experience_years: 5, rate: 300 }),
      ]),
    ).toEqual(["B", "D", "C", "A"]);
  });

  it("no timezone on file counts as Hong Kong; new tutors still appear", () => {
    expect(isHongKongTime(null)).toBe(true);
    expect(isHongKongTime("Asia/Hong_Kong")).toBe(true);
    expect(isHongKongTime("America/New_York")).toBe(false);
    expect(
      order([t("NEW", { experience_years: null }), t("OLD", { experience_years: 3 })]),
    ).toEqual(["OLD", "NEW"]);
  });
});
