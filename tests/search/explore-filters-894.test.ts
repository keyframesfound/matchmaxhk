import { describe, expect, it } from "vitest";

import {
  experienceFit,
  gradeBand,
  gradeOptionsForCurriculum,
  matchesGradeBand,
  matchesTeachingLanguages,
  matchesTutorCode,
  parseExperienceParam,
  parseLanguagesParam,
  parseTutorCodeQuery,
  priceFit,
  serializeLanguages,
} from "../../src/features/tutors/explore-filters";
import { buildActiveFilterChips } from "../../src/features/tutors/active-filter-chips";

describe("#894 grade box", () => {
  it("scopes the year list by curriculum", () => {
    expect(gradeOptionsForCurriculum("DSE").map((g) => g.value)).toEqual([
      "S1",
      "S2",
      "S3",
      "S4",
      "S5",
      "S6",
    ]);
    expect(gradeOptionsForCurriculum("Primary").map((g) => g.value)).toContain("P5");
    expect(gradeOptionsForCurriculum("IB").map((g) => g.value)).toContain("DP 1");
    expect(gradeOptionsForCurriculum("IGCSE").map((g) => g.value)).toContain("Year 11");
    expect(gradeOptionsForCurriculum(undefined).length).toBeGreaterThan(20);
  });

  it("matches a year to its target_students band only", () => {
    expect(gradeBand("P5")).toBe("Primary");
    expect(gradeBand("S5")).toBe("Secondary");
    expect(matchesGradeBand("P5", ["Primary"])).toBe(true);
    expect(matchesGradeBand("P5", ["IBDP"])).toBe(false);
    expect(matchesGradeBand("Year 11", ["IGCSE"])).toBe(true);
    expect(matchesGradeBand("S5", ["Secondary"])).toBe(true);
    // Legacy profiles with no bands never vanish; no grade = everyone.
    expect(matchesGradeBand("S5", [])).toBe(true);
    expect(matchesGradeBand(undefined, ["Primary"])).toBe(true);
  });
});

describe("#894 price flex (SOP HK$50)", () => {
  it("lists ≤ cap first, +50 after, hides above", () => {
    expect(priceFit(400, 400)).toBe("in");
    expect(priceFit(430, 400)).toBe("flex");
    expect(priceFit(450, 400)).toBe("flex");
    expect(priceFit(451, 400)).toBe("out");
    expect(priceFit(500, 400)).toBe("out");
    expect(priceFit(9999, undefined)).toBe("in");
  });
});

describe("#894 language + experience", () => {
  it("OR-matches teaching languages against stored values", () => {
    expect(parseLanguagesParam("Cantonese||Klingon||English")).toEqual(["Cantonese", "English"]);
    expect(serializeLanguages(["English", "English"])).toBe("English");
    expect(serializeLanguages([])).toBeUndefined();
    expect(matchesTeachingLanguages(["Mandarin"], ["English", "Mandarin"])).toBe(true);
    expect(matchesTeachingLanguages(["Mandarin", "Cantonese"], ["Cantonese"])).toBe(true);
    expect(matchesTeachingLanguages(["Mandarin"], ["English"])).toBe(false);
    expect(matchesTeachingLanguages([], null)).toBe(true);
  });

  it("never fails blank years; they list last", () => {
    expect(parseExperienceParam("3")).toBe(3);
    expect(parseExperienceParam(2)).toBeUndefined();
    expect(experienceFit(4, 3)).toBe("match");
    expect(experienceFit(2, 3)).toBe("out");
    expect(experienceFit(null, 3)).toBe("unknown");
    expect(experienceFit(0, undefined)).toBe("match");
  });
});

describe("#894 tutor code in Subject", () => {
  it("accepts MM-T137 / mm-t137 / MM-137 and rejects tags", () => {
    expect(parseTutorCodeQuery("MM-T137")).toBe("137");
    expect(parseTutorCodeQuery("mm-t137")).toBe("137");
    expect(parseTutorCodeQuery("MM-137")).toBe("137");
    expect(parseTutorCodeQuery("#ia")).toBeNull();
    expect(parseTutorCodeQuery("Maths")).toBeNull();
    expect(matchesTutorCode("MM-T059", "59")).toBe(true);
    expect(matchesTutorCode("MM-T137", "13")).toBe(false);
  });
});

describe("#894 active filter ribbon", () => {
  it("adds removable chips for grade, language and experience", () => {
    const t = (key: string) => key;
    const chips = buildActiveFilterChips(
      { grade: "S5", languages: "Cantonese||English", exp_min: 3 },
      t,
    );
    expect(chips.map((chip) => chip.key)).toEqual([
      "grade",
      "language:Cantonese",
      "language:English",
      "exp_min",
    ]);
    expect(chips[1].patch).toEqual({ languages: "English" });
  });
});
