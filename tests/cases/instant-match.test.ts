import { describe, expect, it } from "vitest";

import {
  BUDGET_TOLERANCE_HKD,
  FIT_WEIGHTS,
  canUndoInstantMatch,
  excludeReason,
  fitScore,
  parentWhyTokens,
  rankCandidates,
  resolveInvites,
  validatePicks,
  watchOuts,
  type FitCandidate,
  type InviteRow,
} from "../../src/features/cases/instant-match";

const NOW = new Date("2026-12-04T10:00:00Z");
const LATER = "2026-12-04T22:00:00Z";
const EARLIER = "2026-12-04T09:00:00Z";

const invite = (priority: number, status: InviteRow["status"], respondsBy = LATER): InviteRow => ({
  tutorId: `t${priority}`,
  priority,
  status,
  respondsBy,
});

describe("resolveInvites: the parent's ranking always wins", () => {
  it("matches choice 1 as soon as they say yes", () => {
    expect(resolveInvites([invite(1, "interested"), invite(2, "pending")], NOW)).toEqual({
      action: "match",
      tutorId: "t1",
      priority: 1,
    });
  });

  it("waits for choice 1 even when choice 2 already said yes", () => {
    expect(resolveInvites([invite(2, "interested"), invite(1, "pending")], NOW)).toEqual({
      action: "wait",
    });
  });

  it("matches choice 2 once choice 1 declines", () => {
    expect(resolveInvites([invite(1, "declined"), invite(2, "interested")], NOW)).toMatchObject({
      action: "match",
      tutorId: "t2",
    });
  });

  it("treats a pending reply past 12 hours as expired", () => {
    expect(
      resolveInvites([invite(1, "pending", EARLIER), invite(2, "interested")], NOW),
    ).toMatchObject({ action: "match", tutorId: "t2" });
  });

  it("hands the case to staff when nobody is left", () => {
    expect(resolveInvites([invite(1, "declined"), invite(2, "pending", EARLIER)], NOW)).toEqual({
      action: "handoff",
    });
  });
});

describe("validatePicks", () => {
  const offered = ["a", "b", "c"];
  it("accepts 1 to 3 distinct offered tutors", () => {
    expect(validatePicks(["b", "a"], offered)).toBe("ok");
  });
  it("rejects empty, too many, duplicates and outsiders", () => {
    expect(validatePicks([], offered)).toBe("EMPTY");
    expect(validatePicks(["a", "b", "c", "a"], offered)).toBe("TOO_MANY");
    expect(validatePicks(["a", "a"], offered)).toBe("DUPLICATE");
    expect(validatePicks(["z"], offered)).toBe("NOT_SUGGESTED");
  });
});

describe("undo window", () => {
  it("is open for 24 hours after the automatic match", () => {
    expect(canUndoInstantMatch("2026-12-03T11:00:00Z", NOW)).toBe(true);
    expect(canUndoInstantMatch("2026-12-03T09:00:00Z", NOW)).toBe(false);
    expect(canUndoInstantMatch(null, NOW)).toBe(false);
  });
});

const base: FitCandidate = {
  id: "x",
  factor_subject: 40,
  factor_rate: 15,
  factor_background: 15,
  factor_mode: 10,
  factor_district: 15,
  factor_language: 10,
  factor_gender: 10,
  experience_years: 10,
  hourly_rate: 400,
  is_fast_responder: true,
  timezone: "Asia/Hong_Kong",
  is_accepting_students: true,
  remaining_student_slots: 2,
  availability_confirmed_at: "2026-12-01T00:00:00Z",
};

describe("weighted fit score", () => {
  it("weights add up to 100", () => {
    expect(Object.values(FIT_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100);
  });

  it("a perfect fit scores 100", () => {
    expect(fitScore(base)).toBe(100);
  });

  it("an overseas, slow tutor with a partial rate fit loses those points", () => {
    const score = fitScore({
      ...base,
      timezone: "Europe/London",
      is_fast_responder: false,
      factor_rate: 5,
    });
    expect(score).toBe(100 - 5 - 5 - 10);
  });
});

describe("hard filters", () => {
  it("excludes subject mismatches and full or paused tutors", () => {
    expect(excludeReason({ ...base, factor_subject: 0 }, 400)).toBe("subject");
    expect(excludeReason({ ...base, is_accepting_students: false }, 400)).toBe("not_accepting");
    expect(excludeReason({ ...base, remaining_student_slots: 0 }, 400)).toBe("full");
  });

  it("allows up to HK$50/hr over budget, not more", () => {
    expect(excludeReason({ ...base, hourly_rate: 400 + BUDGET_TOLERANCE_HKD }, 400)).toBeNull();
    expect(excludeReason({ ...base, hourly_rate: 500 }, 400)).toBe("over_budget");
    expect(excludeReason({ ...base, hourly_rate: 500, min_hourly_rate_hkd: 420 }, 400)).toBeNull();
  });

  it("does not budget-filter when the parent gave no budget", () => {
    expect(excludeReason({ ...base, hourly_rate: 900 }, null)).toBeNull();
  });
});

describe("watch-outs (staff only)", () => {
  it("flags overseas time zones and stale capacity", () => {
    expect(
      watchOuts({ ...base, timezone: "Australia/Sydney", availability_confirmed_at: null }, NOW),
    ).toEqual(["overseas_timezone", "capacity_stale"]);
    expect(watchOuts(base, NOW)).toEqual([]);
  });
});

describe("rankCandidates", () => {
  it("drops excluded tutors and sorts the rest by fit score", () => {
    const rows = [
      { ...base, id: "low", factor_district: 0, factor_language: 0 },
      { ...base, id: "over", hourly_rate: 600 },
      { ...base, id: "top" },
    ];
    const { ranked, excluded } = rankCandidates(rows, 400, NOW);
    expect(ranked.map((r) => r.id)).toEqual(["top", "low"]);
    expect(excluded).toEqual([{ id: "over", reason: "over_budget" }]);
  });
});

describe("parentWhyTokens", () => {
  it("never shows desk-only tokens to parents", () => {
    expect(parentWhyTokens(["subject", "paid_fee", "easy_desk", "district"])).toEqual([
      "subject",
      "district",
    ]);
  });
});
