import { describe, expect, it } from "vitest";

import {
  dueThisWeek,
  isConfirmableSequence,
  nextActionFor,
  parentConfirmState,
  type NextActionLesson,
} from "../../src/features/cases/next-action";
import { lessonConfirmedEvent } from "../../src/features/cases/next-action.functions";

const now = new Date("2026-12-01T04:00:00Z");
const inHours = (h: number) => new Date(now.getTime() + h * 3_600_000).toISOString();

const lesson = (over: Partial<NextActionLesson>): NextActionLesson => ({
  id: "l1",
  sequence: 1,
  startsAt: inHours(48),
  status: "planned",
  confirmedByParentAt: null,
  confirmedByTutorAt: null,
  parentChangeRequestedAt: null,
  parentConfirmChannel: null,
  lessonTopic: null,
  ...over,
});

describe("#896 confirm scope", () => {
  it("only the intro / L1 and L2 are confirmable", () => {
    expect(isConfirmableSequence(1)).toBe(true);
    expect(isConfirmableSequence(2)).toBe(true);
    expect(isConfirmableSequence(3)).toBe(false);
    expect(isConfirmableSequence(null)).toBe(false);
  });

  it("tracks pending / confirmed / change_requested", () => {
    expect(parentConfirmState(lesson({}))).toBe("pending_confirm");
    expect(parentConfirmState(lesson({ confirmedByParentAt: inHours(-1) }))).toBe("confirmed");
    expect(parentConfirmState(lesson({ parentChangeRequestedAt: inHours(-1) }))).toBe(
      "change_requested",
    );
    expect(parentConfirmState(lesson({ sequence: 3 }))).toBeNull();
  });
});

describe("#896 next action priority", () => {
  it("parent: confirm the proposed intro time first", () => {
    const action = nextActionFor("parent", { lessons: [lesson({})], now });
    expect(action).toMatchObject({ kind: "confirm_time", lessonId: "l1", sequence: 1 });
  });

  it("no confirmation gate on L3+ lessons", () => {
    const action = nextActionFor("parent", {
      lessons: [lesson({ id: "l3", sequence: 3 })],
      now,
    });
    expect(action).toMatchObject({ kind: "next_lesson", lessonId: "l3" });
  });

  it("parent: homework due within 7 days beats the plain next lesson", () => {
    const action = nextActionFor("parent", {
      lessons: [lesson({ sequence: 4, status: "confirmed" })],
      homework: [{ id: "h1", title: "Paper 1", dueAt: inHours(72), submittedAt: null }],
      now,
    });
    expect(action).toMatchObject({ kind: "homework_due", homeworkId: "h1" });
  });

  it("tutor: confirm outstanding, then log an unrecorded past lesson", () => {
    expect(nextActionFor("tutor", { lessons: [lesson({})], now })).toMatchObject({
      kind: "tutor_confirm",
    });
    const past = lesson({ id: "past", startsAt: inHours(-30), status: "confirmed", sequence: 5 });
    expect(nextActionFor("tutor", { lessons: [past], now })).toMatchObject({
      kind: "log_lesson",
      lessonId: "past",
    });
  });

  it("staff see the parent-confirm state; nothing due hides the strip", () => {
    const changed = lesson({ parentChangeRequestedAt: inHours(-2) });
    expect(nextActionFor("staff", { lessons: [changed], now })).toMatchObject({
      kind: "staff_confirm_state",
      state: "change_requested",
    });
    expect(nextActionFor("parent", { lessons: [], now })).toBeNull();
  });

  it("due this week skips submitted and far-off homework", () => {
    const list = dueThisWeek(
      [
        { id: "a", title: "A", dueAt: inHours(24), submittedAt: null },
        { id: "b", title: "B", dueAt: inHours(24), submittedAt: inHours(-1) },
        { id: "c", title: "C", dueAt: inHours(24 * 10), submittedAt: null },
      ],
      now,
    );
    expect(list.map((h) => h.id)).toEqual(["a"]);
  });

  it("milestones are sequence-aware", () => {
    expect(lessonConfirmedEvent(1)).toBe("lesson_1_confirmed");
    expect(lessonConfirmedEvent(2)).toBe("lesson_2_confirmed");
    expect(lessonConfirmedEvent(3)).toBeNull();
  });
});
