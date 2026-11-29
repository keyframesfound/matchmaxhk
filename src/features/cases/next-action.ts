/**
 * Issue #896: the single "Next step" for an open case, derived only from data
 * that already exists (lessons, homework). Pure, so the server fn, the strip
 * and the tests share one rule set.
 *
 * Priority (first match wins):
 *   1. parent  — confirm a proposed intro / L1 time, or a newly proposed L2 time
 *   2. tutor   — confirm the next lesson if the tutor's confirmation is outstanding
 *   3. tutor   — log a past lesson that was never recorded
 *   4. parent  — homework due within 7 days (not yet submitted)
 *   5. anyone  — the next lesson (HKT), with its topic when set
 * Staff see the confirm state of the intro / L1 / L2 instead.
 *
 * No confirmation gate ever applies to L3+ lessons (#896 CEO lock).
 */

export const CONFIRMABLE_MAX_SEQUENCE = 2;
export const HOMEWORK_DUE_WINDOW_DAYS = 7;
export const CHANGE_NOTE_MAX = 280;

const DAY_MS = 24 * 60 * 60 * 1000;

export type NextActionRole = "parent" | "tutor" | "staff";

export type NextActionLesson = {
  id: string;
  sequence: number | null;
  startsAt: string;
  status: string;
  confirmedByParentAt: string | null;
  confirmedByTutorAt: string | null;
  parentChangeRequestedAt: string | null;
  parentConfirmChannel: string | null;
  lessonTopic?: string | null;
};

export type NextActionHomework = {
  id: string;
  title: string;
  dueAt: string;
  submittedAt: string | null;
};

export type ParentConfirmState = "pending_confirm" | "confirmed" | "change_requested";

export type NextAction =
  | { kind: "confirm_time"; lessonId: string; startsAt: string; sequence: number }
  | { kind: "tutor_confirm"; lessonId: string; startsAt: string }
  | { kind: "log_lesson"; lessonId: string; startsAt: string }
  | { kind: "homework_due"; homeworkId: string; title: string; dueAt: string }
  | { kind: "next_lesson"; lessonId: string; startsAt: string; topic: string | null }
  | {
      kind: "staff_confirm_state";
      lessonId: string;
      startsAt: string;
      sequence: number;
      state: ParentConfirmState;
    };

const LIVE = new Set(["planned", "confirmed"]);

/** Only the intro / L1 and L2 ever ask the parent to confirm. */
export function isConfirmableSequence(sequence: number | null | undefined): boolean {
  return typeof sequence === "number" && sequence >= 1 && sequence <= CONFIRMABLE_MAX_SEQUENCE;
}

export function parentConfirmState(lesson: NextActionLesson): ParentConfirmState | null {
  if (!isConfirmableSequence(lesson.sequence) || !LIVE.has(lesson.status)) return null;
  if (lesson.confirmedByParentAt) return "confirmed";
  if (lesson.parentChangeRequestedAt) return "change_requested";
  return "pending_confirm";
}

const byStart = (a: NextActionLesson, b: NextActionLesson) => a.startsAt.localeCompare(b.startsAt);

export function nextActionFor(
  role: NextActionRole,
  input: {
    lessons: readonly NextActionLesson[];
    homework?: readonly NextActionHomework[];
    now: Date;
  },
): NextAction | null {
  const now = input.now.getTime();
  const future = input.lessons
    .filter((l) => LIVE.has(l.status) && Date.parse(l.startsAt) > now)
    .sort(byStart);

  if (role === "staff") {
    const open = future.find((l) => {
      const state = parentConfirmState(l);
      return state === "pending_confirm" || state === "change_requested";
    });
    if (!open) return null;
    return {
      kind: "staff_confirm_state",
      lessonId: open.id,
      startsAt: open.startsAt,
      sequence: open.sequence ?? 1,
      state: parentConfirmState(open) as ParentConfirmState,
    };
  }

  // 1. parent confirms a proposed intro / L1 / L2 time.
  if (role === "parent") {
    const pending = future.find((l) => parentConfirmState(l) === "pending_confirm");
    if (pending) {
      return {
        kind: "confirm_time",
        lessonId: pending.id,
        startsAt: pending.startsAt,
        sequence: pending.sequence ?? 1,
      };
    }
  }

  if (role === "tutor") {
    // 2. tutor confirmation still outstanding on the next lesson.
    const next = future[0];
    if (next && next.status === "planned" && !next.confirmedByTutorAt) {
      return { kind: "tutor_confirm", lessonId: next.id, startsAt: next.startsAt };
    }
    // 3. a past lesson that was never logged (still live after it started).
    const unlogged = input.lessons
      .filter((l) => LIVE.has(l.status) && Date.parse(l.startsAt) <= now)
      .sort(byStart)[0];
    if (unlogged) {
      return { kind: "log_lesson", lessonId: unlogged.id, startsAt: unlogged.startsAt };
    }
  }

  // 4. homework due within 7 days (learner side).
  if (role === "parent") {
    const due = (input.homework ?? [])
      .filter(
        (h) =>
          !h.submittedAt &&
          Date.parse(h.dueAt) >= now &&
          Date.parse(h.dueAt) <= now + HOMEWORK_DUE_WINDOW_DAYS * DAY_MS,
      )
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
    if (due)
      return { kind: "homework_due", homeworkId: due.id, title: due.title, dueAt: due.dueAt };
  }

  // 5. the next lesson.
  const next = future[0];
  if (next) {
    return {
      kind: "next_lesson",
      lessonId: next.id,
      startsAt: next.startsAt,
      topic: next.lessonTopic?.trim() || null,
    };
  }
  return null;
}

/** #896 "Due this week" cue: unsubmitted homework due in the next 7 days. */
export function dueThisWeek(
  homework: readonly NextActionHomework[],
  now: Date,
): NextActionHomework[] {
  const t = now.getTime();
  return homework
    .filter(
      (h) =>
        !h.submittedAt &&
        Date.parse(h.dueAt) >= t &&
        Date.parse(h.dueAt) <= t + HOMEWORK_DUE_WINDOW_DAYS * DAY_MS,
    )
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}
