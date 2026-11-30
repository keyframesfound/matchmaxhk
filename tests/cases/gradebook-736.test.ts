import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ASSESSMENT_TOPIC_MAX } from "../../src/features/cases/case-progress";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("#736 gradebook follow-up", () => {
  it("topic tag limit matches the database check", () => {
    expect(ASSESSMENT_TOPIC_MAX).toBe(60);
    expect(
      read("supabase/migrations/20261130100000_issue_736_assessment_topic_verify.sql"),
    ).toMatch(/char_length\(syllabus_topic\) <= 60/);
  });

  it("only the case tutor can verify, and tutor-logged scores start verified", () => {
    const fns = read("src/features/cases/case-progress.functions.ts");
    expect(fns).toMatch(/export const verifyAssessment/);
    expect(fns).toMatch(/if \(role !== "tutor"\) throw new Error\("FORBIDDEN"\)/);
    expect(fns).toMatch(/const verifiedNow = role === "tutor"/);
  });

  it("the tutor sees their own 12-week record on the Tutor Dashboard, never publicly", () => {
    expect(read("src/features/settings/settings-page.tsx")).toContain("<MyTutorPerformanceCard />");
    const perf = read("src/features/cases/tutor-performance.functions.ts");
    expect(perf).toMatch(/export const getMyTutorPerformance/);
    expect(perf).toMatch(/col: "user_id", op: "eq", value: context\.userId/);
    expect(read("src/features/tutors/public-tutor-card.tsx")).not.toMatch(
      /getMyTutorPerformance|score lift/i,
    );
  });
});
