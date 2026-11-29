/**
 * Issue #896: server half of the Case "Next step" strip and the thin parent
 * confirm. State lives on the existing case_lessons row; the approval itself
 * is written once to case_funnel_events as parent_approved_ok (the #891 hook),
 * never to a second events table.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asAdminDb } from "@/features/materials/storage-helpers";
import {
  insertAudit,
  requireDeskStaff,
  selectRows,
  selectRowsOrEmpty,
  type Db,
  type Row,
} from "@/features/cases/desk-db";
import { partyCase } from "@/features/cases/case-schedule.functions";
import { contactFilterError } from "@/lib/contact-filter";
import {
  CHANGE_NOTE_MAX,
  dueThisWeek,
  isConfirmableSequence,
  nextActionFor,
  type NextAction,
  type NextActionHomework,
  type NextActionLesson,
  type NextActionRole,
} from "@/features/cases/next-action";

type LessonRow = {
  id: string;
  case_id: string;
  sequence: number | null;
  starts_at: string;
  status: string;
  confirmed_by_parent_at: string | null;
  confirmed_by_tutor_at: string | null;
  parent_change_requested_at: string | null;
  parent_confirm_channel: string | null;
  lesson_topic: string | null;
};

const LESSON_COLS =
  "id, case_id, sequence, starts_at, status, confirmed_by_parent_at, confirmed_by_tutor_at, parent_change_requested_at, parent_confirm_channel, lesson_topic";

const toLesson = (r: LessonRow): NextActionLesson => ({
  id: r.id,
  sequence: r.sequence,
  startsAt: r.starts_at,
  status: r.status,
  confirmedByParentAt: r.confirmed_by_parent_at,
  confirmedByTutorAt: r.confirmed_by_tutor_at,
  parentChangeRequestedAt: r.parent_change_requested_at,
  parentConfirmChannel: r.parent_confirm_channel,
  lessonTopic: r.lesson_topic,
});

/**
 * #896 → #891: one ledger write per parent approval of an intro / L1 / L2
 * time, tagged with the channel (web vs whatsapp_staff). Failure never blocks
 * the confirm itself.
 */
export async function recordParentApproval(
  db: Db,
  lesson: { id: string; case_id: string; sequence: number | null },
  channel: "web" | "whatsapp_staff",
  actorId: string | null,
): Promise<void> {
  if (!isConfirmableSequence(lesson.sequence)) return;
  const { logFunnelEvent } = await import("@/features/cases/funnel-events");
  await logFunnelEvent(
    db,
    {
      case_id: lesson.case_id,
      event_type: "parent_approved_ok",
      metadata: { lesson_id: lesson.id, sequence: lesson.sequence, channel },
    },
    actorId,
  );
}

/** The `lesson_N_confirmed` milestone for a lesson that just became bilateral. */
export function lessonConfirmedEvent(
  sequence: number | null,
): "lesson_1_confirmed" | "lesson_2_confirmed" | null {
  if (sequence === 1) return "lesson_1_confirmed";
  if (sequence === 2) return "lesson_2_confirmed";
  return null;
}

async function isDeskStaff(db: Db, userId: string): Promise<boolean> {
  try {
    await requireDeskStaff(db, userId);
    return true;
  } catch {
    return false;
  }
}

export type CaseNextAction = {
  role: NextActionRole;
  action: NextAction | null;
  dueThisWeek: NextActionHomework[];
};

export const getCaseNextAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ caseId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }): Promise<CaseNextAction> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = asAdminDb(supabaseAdmin);
    let role: NextActionRole;
    try {
      role = (await partyCase(db, data.caseId, context.userId)).role;
    } catch (error) {
      if (!(await isDeskStaff(db, context.userId))) throw error;
      role = "staff";
    }
    const lessons = (
      await selectRowsOrEmpty<LessonRow>(db, "case_lessons", LESSON_COLS, [
        { col: "case_id", op: "eq", value: data.caseId },
      ])
    ).map(toLesson);
    const homework = (
      await selectRowsOrEmpty<{
        id: string;
        title: string;
        due_at: string;
        submitted_at: string | null;
      }>(db, "case_homework", "id, title, due_at, submitted_at", [
        { col: "case_id", op: "eq", value: data.caseId },
      ])
    ).map((h) => ({ id: h.id, title: h.title, dueAt: h.due_at, submittedAt: h.submitted_at }));
    const now = new Date();
    return {
      role,
      action: nextActionFor(role, { lessons, homework, now }),
      dueThisWeek: role === "tutor" ? [] : dueThisWeek(homework, now),
    };
  });

/**
 * Parent / student: "Request a change" on a pending intro / L1 / L2 time.
 * Flags the desk on the case (audit row + lesson state); not a self-serve
 * reschedule.
 */
export const requestLessonChange = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        lessonId: z.string().uuid(),
        note: z.string().trim().max(CHANGE_NOTE_MAX).optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = asAdminDb(supabaseAdmin);
    const rows = await selectRows<LessonRow>(db, "case_lessons", LESSON_COLS, [
      { col: "id", op: "eq", value: data.lessonId },
    ]);
    const lesson = rows[0];
    if (!lesson) throw new Error("LESSON_NOT_FOUND");
    const { role } = await partyCase(db, lesson.case_id, context.userId);
    if (role !== "parent") throw new Error("LESSON_NOT_FOUND");
    if (!isConfirmableSequence(lesson.sequence)) throw new Error("NOT_CONFIRMABLE");
    if (lesson.status !== "planned" || lesson.confirmed_by_parent_at) {
      throw new Error("NOT_PENDING");
    }
    const note = data.note?.trim() || null;
    if (note && contactFilterError(note)) throw new Error("CONTACT_DETAILS");

    const { error } = await db
      .from<Row>("case_lessons")
      .update({ parent_change_requested_at: new Date().toISOString(), parent_change_note: note })
      .eq("id", lesson.id);
    if (error) throw new Error(error.message);
    await insertAudit(
      db,
      lesson.case_id,
      context.userId,
      "lesson_change_requested",
      note ? `Parent requested a time change: ${note}` : "Parent requested a time change",
    );
    return { ok: true };
  });
