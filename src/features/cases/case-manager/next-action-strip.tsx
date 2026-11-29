import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { hktClock, hktDayLabel } from "@/features/cases/case-schedule";
import { CHANGE_NOTE_MAX, type NextAction } from "@/features/cases/next-action";
import { getCaseNextAction, requestLessonChange } from "@/features/cases/next-action.functions";
import { confirmLessonParent } from "@/features/cases/parent.functions";
import { confirmLessonTutor } from "@/features/cases/tutor.functions";
import { lessonAdminConfirm } from "@/features/cases/admin-desk.functions";
import type { CaseTab } from "@/features/cases/case-schedule";

export const nextActionQueryKey = (caseId: string) => ["case", "next-action", caseId] as const;

const when = (iso: string, locale: string) => `${hktDayLabel(iso, locale)} ${hktClock(iso)} HKT`;

/** #896: the one-line label shared by the strip and the Active Case badge. */
function actionLabel(
  action: NextAction,
  t: (key: string, options?: Record<string, unknown>) => string,
  locale: string,
): string {
  switch (action.kind) {
    case "confirm_time":
      return t(action.sequence === 1 ? "next_action.confirm_intro" : "next_action.confirm_l2", {
        when: when(action.startsAt, locale),
      });
    case "tutor_confirm":
      return t("next_action.tutor_confirm", { when: when(action.startsAt, locale) });
    case "log_lesson":
      return t("next_action.log_lesson", { when: when(action.startsAt, locale) });
    case "homework_due":
      return t("next_action.homework_due", {
        title: action.title,
        day: hktDayLabel(action.dueAt, locale),
      });
    case "next_lesson":
      return action.topic
        ? t("next_action.next_lesson_topic", {
            when: when(action.startsAt, locale),
            topic: action.topic,
          })
        : t("next_action.next_lesson", { when: when(action.startsAt, locale) });
    case "staff_confirm_state":
      return t(
        action.state === "change_requested"
          ? "next_action.staff_change_requested"
          : "next_action.staff_waiting",
        { when: when(action.startsAt, locale) },
      );
  }
}

/**
 * #896 Next-step strip on the Case Drawer: at most one action for the
 * signed-in role, hidden when nothing is due. Reads lessons and homework
 * only; the "Due this week" cue lists unsubmitted homework (learner side).
 */
export function NextActionStrip({
  caseId,
  onChanged,
  onOpenTab,
}: {
  caseId: string;
  onChanged: () => void;
  onOpenTab: (tab: CaseTab) => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [changeOpen, setChangeOpen] = useState(false);
  const [note, setNote] = useState("");
  const query = useQuery({
    queryKey: nextActionQueryKey(caseId),
    queryFn: () => getCaseNextAction({ data: { caseId } }),
    staleTime: 30_000,
  });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: nextActionQueryKey(caseId) });
    onChanged();
  };
  const run = useMutation({
    mutationFn: async (op: "parent_confirm" | "tutor_confirm" | "staff_whatsapp" | "change") => {
      const action = query.data?.action;
      if (!action || !("lessonId" in action)) return;
      const lessonId = action.lessonId;
      if (op === "parent_confirm") await confirmLessonParent({ data: { lessonId } });
      if (op === "tutor_confirm") await confirmLessonTutor({ data: { lessonId } });
      if (op === "staff_whatsapp")
        await lessonAdminConfirm({
          data: { lessonId, side: "parent", channel: "whatsapp_staff" },
        });
      if (op === "change")
        await requestLessonChange({ data: { lessonId, note: note.trim() || undefined } });
    },
    onSuccess: (_data, op) => {
      toast.success(t(op === "change" ? "next_action.change_sent" : "next_action.confirmed"));
      setChangeOpen(false);
      setNote("");
      refresh();
    },
    onError: (error) =>
      toast.error(
        error instanceof Error && error.message === "CONTACT_DETAILS"
          ? t("next_action.no_contact_details")
          : t("next_action.failed"),
      ),
  });

  const data = query.data;
  if (!data) return null;
  const { action, dueThisWeek } = data;
  const extraDue = dueThisWeek.filter(
    (h) => !(action?.kind === "homework_due" && action.homeworkId === h.id),
  );
  if (!action && extraDue.length === 0) return null;
  const busy = run.isPending;

  return (
    <section
      aria-label={t("next_action.heading")}
      className="mt-4 rounded-2xl border border-[color:var(--brand-link)]/40 bg-[color:var(--brand-link)]/[0.06] p-4"
    >
      <p className="text-xs font-bold uppercase tracking-wide text-[color:var(--brand-link)]">
        {t("next_action.heading")}
      </p>
      {action ? (
        <>
          <p className="mt-1 text-sm font-semibold text-[color:var(--ink)]">
            {actionLabel(action, t, i18n.language)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {action.kind === "confirm_time" ? (
              <>
                <Button
                  size="sm"
                  variant="solid"
                  color="blue"
                  disabled={busy}
                  onClick={() => run.mutate("parent_confirm")}
                >
                  {t("next_action.confirm_cta")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setChangeOpen((open) => !open)}
                >
                  {t("next_action.change_cta")}
                </Button>
              </>
            ) : null}
            {action.kind === "tutor_confirm" ? (
              <Button
                size="sm"
                variant="solid"
                color="blue"
                disabled={busy}
                onClick={() => run.mutate("tutor_confirm")}
              >
                {t("next_action.tutor_confirm_cta")}
              </Button>
            ) : null}
            {action.kind === "log_lesson" ? (
              <Button size="sm" variant="outline" onClick={() => onOpenTab("schedule")}>
                {t("next_action.log_lesson_cta")}
              </Button>
            ) : null}
            {action.kind === "homework_due" ? (
              <Button size="sm" variant="outline" onClick={() => onOpenTab("homework")}>
                {t("next_action.homework_cta")}
              </Button>
            ) : null}
            {action.kind === "staff_confirm_state" ? (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => run.mutate("staff_whatsapp")}
              >
                {t("next_action.staff_whatsapp_cta")}
              </Button>
            ) : null}
          </div>
          {changeOpen && action.kind === "confirm_time" ? (
            <div className="mt-3 space-y-2">
              <Textarea
                value={note}
                maxLength={CHANGE_NOTE_MAX}
                onChange={(event) => setNote(event.target.value)}
                placeholder={t("next_action.change_placeholder")}
                aria-label={t("next_action.change_placeholder")}
                rows={2}
              />
              <Button size="sm" disabled={busy} onClick={() => run.mutate("change")}>
                {t("next_action.change_send")}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
      {extraDue.length > 0 ? (
        <div className="mt-3 border-t border-border pt-3">
          <p className="text-xs font-semibold text-muted-foreground">
            {t("next_action.due_this_week")}
          </p>
          <ul className="mt-1 space-y-0.5 text-sm">
            {extraDue.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  onClick={() => onOpenTab("homework")}
                  className="text-left hover:underline"
                >
                  {h.title} · {hktDayLabel(h.dueAt, i18n.language)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** #896: compact badge on the Active Case row (same cached query). */
export function NextActionBadge({ caseId }: { caseId: string }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: nextActionQueryKey(caseId),
    queryFn: () => getCaseNextAction({ data: { caseId } }),
    staleTime: 30_000,
  });
  const action = query.data?.action;
  if (!action || action.kind === "next_lesson") return null;
  const key =
    action.kind === "confirm_time"
      ? "next_action.badge_confirm"
      : action.kind === "homework_due"
        ? "next_action.badge_homework"
        : action.kind === "staff_confirm_state"
          ? "next_action.badge_waiting"
          : "next_action.badge_todo";
  return (
    <span className="rounded-full bg-[color:var(--brand-link)]/12 px-2 py-0.5 text-xs font-semibold text-[color:var(--brand-link)]">
      {t(key)}
    </span>
  );
}
