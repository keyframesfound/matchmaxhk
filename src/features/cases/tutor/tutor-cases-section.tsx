import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { dateFnsLocale } from "@/lib/relative-time";
import {
  formatInTutorZone,
  isDefaultTutorZone,
  timezoneLabel,
} from "@/features/cases/tutor-timezone";
import { useMyTutorTimezone } from "@/features/cases/use-my-tutor-timezone";
import { CaseContactLine } from "@/features/cases/case-contact-line";
import { Bell, CalendarClock, Check, Sparkles, Star, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import i18n from "@/features/i18n/config";

import { isTimeClashError } from "@/features/cases/schedule-lesson";
import { Button } from "@/components/ui/button";
import { DatePicker, dateToIso, isoToDate } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConsolePanel } from "@/components/ui/console-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  cancelLessonTutor,
  confirmLessonTutor,
  declineLessonTutor,
  getMyTutorCases,
  getTutorPlusState,
  registerTutorPlusInterest,
  submitTutorReview,
  type TutorCaseItem,
} from "@/features/cases/tutor.functions";
import { logTutorSession, undoCompleteSession } from "@/features/cases/experience.functions";
import { EndCaseControl } from "@/features/cases/end-case-control";
import { AttendanceForm } from "@/features/academy/attendance-form";
import { ReviewStepHeader } from "@/features/cases/review-step-header";
import { ratingPromptDue } from "@/features/cases/case-reviews";
import { getCaseRatingState } from "@/features/cases/rating.functions";
import { RatingSheet, DeskReportSheet } from "@/features/cases/rating-sheet";
import { getTutorCaseNeedBadges } from "@/features/impact/need-verification.functions";
import { badgeKeyFor } from "@/features/impact/need-verification";
import { EngagementSummaryCard } from "@/features/cases/engagement-summary-card";
import { ShortCaseChip } from "@/features/cases/tutor/short-case-chip";
import { SCHEDULABLE_SOR_STATUSES } from "@/features/cases/schedule-lesson";
import { NextLessonLine } from "@/features/cases/case-manager/next-lesson-line";
import { ScheduleNextLessonDialog } from "@/features/cases/tutor/schedule-next-lesson-dialog";
import { FeePayPanel } from "@/features/cases/tutor/fee-pay-panel";
import { SuperDrawerControl } from "@/features/cases/super-drawer/super-drawer-trigger";
import { DemandSidePanel } from "@/features/cases/demand-side/demand-side-panel";
import { LearnerSnapshotCard } from "@/features/cases/tutor/learner-snapshot-card";
import { lessonActionsFor } from "@/features/cases/tutor/week-model";
import { REVIEW_COMMENT_MAX_TUTOR } from "@/features/cases/case-reviews";
import { canMarkDone, hktDateKey } from "@/features/cases/sor";
import {
  canUndoSession,
  formatExperienceHours,
  validateSessionLogInput,
  type ExperienceGuardReason,
} from "@/features/tutors/experience";
import { formatMoneyFromCents } from "@/lib/money";

/** #387: 0.5h–4.0h in 0.5h steps. */
const LOG_DURATION_CHOICES_MIN = [30, 60, 90, 120, 150, 180, 210, 240];

function feePillHkd(amount: number | null): string {
  if (amount === null) return "";
  // case_fees amounts are HKD numeric (not cents), render directly.
  return `HK$${Number(amount).toFixed(0)}`;
}

/**
 * #794 §2.1: the tutor's private review of the family. Same 1-tap sheet as the
 * parent side, but tutor→parent stars/text never publish — the other party and
 * the desk only (family / child privacy).
 *
 * AC-649-6: before the first eligible lesson there is no review to give, but
 * the tutor must still be able to report a no-show / unsafe / never-confirmed
 * case privately to the desk. Same DeskReportSheet the parent route mounts.
 */
function TutorReviewParentForm({
  caseId,
  promptDue,
  t,
}: {
  caseId: string;
  /** ratingPromptDue(c.lessons): a public review opens at the first eligible lesson. */
  promptDue: boolean;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const [open, setOpen] = useState(false);
  const [deskOpen, setDeskOpen] = useState(false);
  const rate = useQuery({
    queryKey: ["case-rating", caseId, "tutor_to_parent"],
    queryFn: () => getCaseRatingState({ data: { caseId, direction: "tutor_to_parent" } }),
    enabled: promptDue,
  });
  const existing = rate.data?.existing ?? null;

  return (
    <>
      {promptDue ? (
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => setOpen(true)}>
          <Star className="h-4 w-4" />
          {existing ? t("sor.rate_edit_private") : t("sor.parent_tutor_reviews_title")}
        </Button>
      ) : (
        <section className="mt-3 space-y-2">
          <p className="text-sm font-medium text-[color:var(--ink)]">
            {t("sor.rate_no_lesson_title")}
          </p>
          <p className="text-xs text-muted-foreground">{t("sor.rate_no_lesson_body")}</p>
          <Button size="sm" variant="outline" onClick={() => setDeskOpen(true)}>
            {t("sor.desk_report_cta")}
          </Button>
        </section>
      )}
      <RatingSheet
        open={open}
        onOpenChange={setOpen}
        caseId={caseId}
        direction="tutor_to_parent"
        onSaved={() => void rate.refetch()}
      />
      <DeskReportSheet open={deskOpen} onOpenChange={setDeskOpen} caseId={caseId} />
    </>
  );
}

function LessonRow({
  caseId,
  lesson,
  managed,
  timezone,
  t,
}: {
  caseId: string;
  lesson: TutorCaseItem["lessons"][number];
  managed: boolean;
  /** #798: the tutor's stored zone; lesson instants read in it. */
  timezone: string;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  const queryClient = useQueryClient();
  const [showAttendance, setShowAttendance] = useState(false);
  // #794 §2.1: Mark done opens the 1-tap rating sheet immediately.
  const [rateOpen, setRateOpen] = useState(false);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["sor", "tutor-cases"] });
    void queryClient.invalidateQueries({ queryKey: ["sor", "earnings"] });
  };

  const confirm = useMutation({
    mutationFn: () => confirmLessonTutor({ data: { lessonId: lesson.id } }),
    onSuccess: () => {
      toast.success(t("sor.tutor_confirmed"));
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const decline = useMutation({
    mutationFn: () => declineLessonTutor({ data: { lessonId: lesson.id } }),
    onSuccess: () => {
      toast.success(t("sor.tutor_declined"));
      invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const cancel = useMutation({
    mutationFn: () => cancelLessonTutor({ data: { lessonId: lesson.id } }),
    onSuccess: (res) => {
      toast.success(
        t(res.status === "late_cancel" ? "sor.tutor_late_cancelled" : "sor.tutor_cancelled"),
      );
      invalidate();
    },
    onError: (e) =>
      toast.error(
        isTimeClashError(e.message)
          ? t("sor.err_TIME_CLASH")
          : t(`sor.err_${e.message}`, { defaultValue: e.message }),
      ),
  });

  const actions = lessonActionsFor(lesson, new Date(), canMarkDone);
  const busy = confirm.isPending || decline.isPending || cancel.isPending;
  // A lesson instant is absolute; a bare format() would render the DEVICE
  // zone, so a tutor abroad saw the wrong clock on their own lessons. #798:
  // read in the tutor's own stored zone, same as the week view.
  const startLabel = formatInTutorZone(
    lesson.starts_at,
    timezone,
    { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
    i18n.language,
  );

  return (
    <li className="rounded-lg border border-[color:var(--ink)]/10 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-[color:var(--ink)]">
          {t("sor.tutor_lesson_n", { n: lesson.sequence })} · {startLabel}
        </span>
        <span className="rounded-full bg-[color:var(--foreground)]/[0.06] px-2 py-0.5 text-xs text-muted-foreground">
          {t(`sor.tutor_lesson_status_${lesson.status}`)}
        </span>
        {(lesson.confirmed_by_parent_at !== null || lesson.confirmed_by_tutor_at !== null) && (
          <span className="text-xs text-muted-foreground">
            {lesson.confirmed_by_parent_at !== null ? t("sor.tutor_parent_confirmed") : null}
            {lesson.confirmed_by_parent_at !== null && lesson.confirmed_by_tutor_at !== null
              ? " · "
              : null}
            {lesson.confirmed_by_tutor_at !== null ? t("sor.tutor_you_confirmed") : null}
          </span>
        )}
      </div>

      {showAttendance && actions.done && (
        <AttendanceForm
          lessonId={lesson.id}
          managed={managed}
          onSaved={(result) => {
            setShowAttendance(false);
            invalidate();
            // #794 §2.1: a completed lesson opens the rating sheet right away.
            if (result.status === "done") setRateOpen(true);
          }}
        />
      )}
      {/* #794 §2.1: tutor→parent sheet (private: other party + desk only). */}
      <RatingSheet
        open={rateOpen}
        onOpenChange={setRateOpen}
        caseId={caseId}
        direction="tutor_to_parent"
      />

      {(actions.confirm || actions.decline || actions.done || actions.cancel) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {actions.confirm && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              loading={confirm.isPending}
              onClick={() => confirm.mutate()}
            >
              <Check className="h-4 w-4" />
              {t("sor.tutor_confirm")}
            </Button>
          )}
          {actions.decline && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => decline.mutate()}>
              <X className="h-4 w-4" />
              {t("sor.tutor_decline")}
            </Button>
          )}
          {actions.done && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setShowAttendance((open) => !open)}
            >
              <Check className="h-4 w-4" />
              {t("academy.mark_attendance")}
            </Button>
          )}
          {actions.cancel && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                // #461 addendum §2: bilateral cancel confirm — the
                // counterparty is notified immediately on cancel.
                if (window.confirm(t("sor.tutor_cancel_confirm"))) {
                  cancel.mutate();
                }
              }}
            >
              {t("sor.tutor_cancel")}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * #387, log a completed ongoing session (Date / Start / Duration in 0.5h
 * steps). Guardrails validated inline client-side AND server-side; pending
 * rows auto-verify after the shared 24h clock (#828 AC-A5) unless disputed.
 */
function SessionLogForm({ item }: { item: TutorCaseItem }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["sor", "tutor-cases"] });

  const today = hktDateKey(new Date());
  const [open, setOpen] = useState(false);
  const [logDate, setLogDate] = useState(today);
  const [start, setStart] = useState("18:00");
  const [durationMin, setDurationMin] = useState(60);
  const [tuitionUnpaid, setTuitionUnpaid] = useState(false);
  // #428 §1.2: optional 1-tap focus chip — never blocks the log.
  const [sessionFocus, setSessionFocus] = useState("");
  // #828 AC-A1: tutor-only note, never shown to the family.
  const [privateNote, setPrivateNote] = useState("");
  // #828 AC-A1: stable per submission, so a retry cannot log the session twice.
  const [clientRequestId, setClientRequestId] = useState(() => crypto.randomUUID());

  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(start);
  const startMinute = timeMatch ? Number(timeMatch[1]) * 60 + Number(timeMatch[2]) : -1;
  const guard: ExperienceGuardReason | null = validateSessionLogInput(
    { logDate, startMinute, durationMin },
    today,
  );

  // #828 AC-A6: undo a just-logged session (2-hour window).
  const undo = useMutation({
    mutationFn: (logId: string) => undoCompleteSession({ data: { logId } }),
    onSuccess: () => {
      toast.success(t("experience.undo_done"));
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["sor", "earnings"] });
    },
    onError: (e) => toast.error(t(`experience.err_${e.message}`, { defaultValue: e.message })),
  });

  const log = useMutation({
    mutationFn: () =>
      logTutorSession({
        data: {
          caseId: item.id,
          logDate,
          startMinute,
          durationMin,
          tuitionUnpaid,
          privateNote: privateNote.trim() || undefined,
          clientRequestId,
          sessionFocus: (sessionFocus || undefined) as
            | "Concept Building"
            | "Past Paper"
            | "IA/EE/SBA"
            | "Homework"
            | "Skill Practice"
            | undefined,
        },
      }),
    onSuccess: () => {
      toast.success(t("experience.log_success"));
      setOpen(false);
      setTuitionUnpaid(false);
      setSessionFocus("");
      setPrivateNote("");
      setClientRequestId(crypto.randomUUID());
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["sor", "earnings"] });
    },
    onError: (e) => toast.error(t(`experience.err_${e.message}`, { defaultValue: e.message })),
  });

  const minutesLabel = (min: number) =>
    t("experience.duration_hours", { hours: formatExperienceHours(min / 60) });
  const timeLabel = (min: number) =>
    `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

  if (!item.can_log_session && item.session_logs.length === 0) return null;

  return (
    <div className="mt-3 border-t border-[color:var(--ink)]/10 pt-3">
      {item.session_logs.length > 0 && (
        <p className="text-xs font-medium text-muted-foreground">
          {t("experience.log_sessions_title")}
        </p>
      )}
      <ul className="mt-1 space-y-1">
        {item.session_logs.map((l) => (
          <li
            key={l.id}
            className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          >
            <span className="font-medium text-[color:var(--ink)]">
              {format(new Date(`${l.log_date}T00:00:00Z`), "d MMM", {
                locale: dateFnsLocale(i18n.language),
              })}{" "}
              · {timeLabel(l.start_minute)}
            </span>
            <span>{minutesLabel(l.duration_min)}</span>
            <span className="rounded-full bg-[color:var(--foreground)]/[0.06] px-2 py-0.5">
              {t(`experience.log_status_${l.status}`)}
            </span>
            {/* #828 AC-A6: undo within 2 hours of logging. */}
            {canUndoSession(l.status, l.created_at, new Date()) ? (
              <button
                type="button"
                className="font-semibold text-[color:var(--brand-link)] hover:underline disabled:opacity-60"
                disabled={undo.isPending}
                onClick={() => {
                  if (window.confirm(t("experience.undo_confirm"))) undo.mutate(l.id);
                }}
              >
                {t("experience.undo")}
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      {item.can_log_session &&
        (open ? (
          <div className="mt-2 rounded-lg border border-[color:var(--ink)]/10 p-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="grid gap-1 text-xs text-muted-foreground">
                {t("experience.log_date")}
                <DatePicker
                  label={t("experience.log_date")}
                  value={isoToDate(logDate)}
                  max={isoToDate(today)}
                  min={isoToDate(
                    new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86400000)
                      .toISOString()
                      .slice(0, 10),
                  )}
                  onChange={(date) => setLogDate(dateToIso(date))}
                />
              </label>
              <label className="grid gap-1 text-xs text-muted-foreground">
                {t("experience.log_start")}
                <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label className="grid gap-1 text-xs text-muted-foreground">
                {t("experience.log_duration")}
                <Select
                  value={String(durationMin)}
                  onValueChange={(v) => setDurationMin(Number(v))}
                >
                  <SelectTrigger className="h-9 min-h-9 w-auto px-2.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LOG_DURATION_CHOICES_MIN.map((min) => (
                      <SelectItem key={min} value={String(min)}>
                        {minutesLabel(min)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            </div>
            {guard ? (
              <p className="mt-2 text-xs text-destructive">{t(`experience.err_${guard}`)}</p>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">{t("experience.log_hint")}</p>
            )}
            {/* #461 3b: tuition the family still owes the tutor (not the admin fee). */}
            <label className="mt-2 flex items-center gap-2 text-xs text-[color:var(--ink)]">
              <input
                type="checkbox"
                checked={tuitionUnpaid}
                onChange={(e) => setTuitionUnpaid(e.target.checked)}
              />
              {t("experience.log_tuition_unpaid")}
            </label>
            {/* #428 §1.2: optional 1-tap focus chip, never blocks logging. */}
            <select
              value={sessionFocus}
              onChange={(e) => setSessionFocus(e.target.value)}
              className="mt-2 h-8 rounded-lg border border-border bg-transparent px-2 text-xs"
              aria-label={t("experience.log_focus")}
            >
              <option value="">{t("experience.log_focus_none")}</option>
              {["Concept Building", "Past Paper", "IA/EE/SBA", "Homework", "Skill Practice"].map(
                (focus) => (
                  <option key={focus} value={focus}>
                    {focus}
                  </option>
                ),
              )}
            </select>
            {/* #828 AC-A1: private note to yourself. Never rendered to the family. */}
            <label className="mt-2 grid gap-1 text-xs text-muted-foreground">
              {t("experience.log_private_note")}
              <textarea
                value={privateNote}
                onChange={(e) => setPrivateNote(e.target.value.slice(0, 500))}
                rows={2}
                maxLength={500}
                placeholder={t("experience.log_private_note_hint")}
                className="w-full rounded-lg border border-border bg-transparent px-2 py-1.5 text-xs text-[color:var(--ink)]"
              />
            </label>
            <div className="mt-2 flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                {t("sor.admin_cancel")}
              </Button>
              <Button
                size="sm"
                disabled={Boolean(guard)}
                loading={log.isPending}
                onClick={() => log.mutate()}
              >
                {t("experience.log_submit")}
              </Button>
            </div>
          </div>
        ) : (
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setOpen(true)}>
            <CalendarClock className="h-4 w-4" />
            {t("experience.log_open")}
          </Button>
        ))}
    </div>
  );
}

function TutorPlusBanner({ t }: { t: ReturnType<typeof useTranslation>["t"] }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["sor", "tutor-plus"],
    queryFn: getTutorPlusState,
  });
  const interest = useMutation({
    mutationFn: () => registerTutorPlusInterest(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sor", "tutor-plus"] }),
    onError: (e) => toast.error(e.message),
  });

  if (!data?.showBanner) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[color:var(--ink)]/10 p-4">
      <Sparkles className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
      <p className="flex-1 text-sm text-[color:var(--ink)]">
        {t("sor.tutor_plus_banner", { count: data.activeStudents })}
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={interest.isPending}
        loading={interest.isPending}
        onClick={() => interest.mutate()}
      >
        <Bell className="h-4 w-4" />
        {t("sor.tutor_plus_interested")}
      </Button>
    </div>
  );
}

/** #201 tutor list + lesson actions + #204 Tutor Plus banner. No parent phone, no WhatsApp. */
export function TutorCasesSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  // #798: one read of the tutor's own zone, shared by every lesson row.
  const timezone = useMyTutorTimezone();
  const invalidateTutorCases = () =>
    queryClient.invalidateQueries({ queryKey: ["sor", "tutor-cases"] });
  const { data, isPending } = useQuery({
    queryKey: ["sor", "tutor-cases"],
    queryFn: getMyTutorCases,
    placeholderData: (previous) => previous,
  });
  // #794 §2.3: one batched read of the private need badge per pro-bono case.
  const { data: needBadges = {} } = useQuery({
    queryKey: ["sor", "tutor-need-badges"],
    queryFn: () => getTutorCaseNeedBadges(),
  });

  return (
    <div className="space-y-4">
      <ConsolePanel title={t("sor.tutor_cases_title")}>
        {/* #798: name the zone only when it is not the HKT default, so the
            existing roster reads exactly as before. */}
        {!isDefaultTutorZone(timezone) ? (
          <p className="px-4 pt-3 text-xs text-muted-foreground">
            {t("sor.lesson_zone_tutor", { zone: timezoneLabel(timezone) })}
          </p>
        ) : null}
        {isPending ? (
          <div className="space-y-4 p-4" aria-busy="true">
            <span className="sr-only">{t("common.loading.content")}</span>
            {[0, 1].map((card) => (
              <div
                key={card}
                className="rounded-xl border border-[color:var(--ink)]/10 p-4"
                aria-hidden="true"
              >
                <div className="space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-64" />
                  <Skeleton className="h-3 w-40" />
                </div>
              </div>
            ))}
          </div>
        ) : (data?.length ?? 0) === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">{t("sor.tutor_cases_empty")}</p>
        ) : (
          <ul className="space-y-4">
            {data?.map((c) => (
              <li key={c.id} className="rounded-xl border border-[color:var(--ink)]/10 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[color:var(--ink)]">
                      {c.case_code} · {c.student_first_name}
                      {c.subject ? ` · ${c.subject}` : ""}
                      {c.exam_system ? ` (${c.exam_system})` : ""}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {/* #548 + #794 §2.3: private pro-bono request badge, now
                          carrying the verification verdict. That verdict is the
                          only thing a tutor ever learns; the proof document
                          never leaves the desk. */}
                      {c.pro_bono_request && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          🌱 {t(badgeKeyFor(needBadges[c.id] ?? "self_declared"))}
                        </span>
                      )}
                      <ShortCaseChip
                        isShortCase={c.is_short_case}
                        scheduledLessonCount={c.scheduled_lesson_count}
                      />
                      <span>
                        {c.station ? `${t("sor.tutor_station")}: ${c.station} · ` : ""}
                        {t("sor.tutor_status_label")}: {t(`sor.status_${c.sor_status}`)}
                      </span>
                    </p>
                  </div>
                  {c.fee_status && (
                    <span className="rounded-full bg-[color:var(--foreground)]/[0.06] px-3 py-1 text-xs text-muted-foreground">
                      {t(`sor.fee_status_${c.fee_status}`)}
                      {c.fee_amount_hkd !== null ? ` · ${feePillHkd(c.fee_amount_hkd)}` : ""}
                    </span>
                  )}
                </div>
                {/* #259: invoice + company FPS details + one payment screenshot. */}
                {c.fee_status === "invoiced" && c.fee_id && c.fee_amount_hkd !== null && (
                  <FeePayPanel
                    feeId={c.fee_id}
                    caseCode={c.case_code}
                    amountHkd={c.fee_amount_hkd}
                    dueAt={c.fee_due_at}
                    hasScreenshot={c.fee_has_screenshot}
                    proofStatus={c.fee_proof_status}
                    proofRejectNote={c.fee_proof_reject_note}
                  />
                )}
                {/* #767 Super-Drawer: the sole tutor post-lesson write surface
                    (Log Lesson & Sync CTA + the Add Recap & Tags badge). */}
                <SuperDrawerControl
                  caseId={c.id}
                  caseCode={c.case_code}
                  studentName={c.student_first_name}
                  subject={c.subject}
                  sorStatus={c.sor_status}
                />
                {/* #783 §2.5: the parent's phone on this case, after the fee is paid. */}
                <CaseContactLine contact={c.parent_contact} counterparty="parent" />
                {c.lessons.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {c.lessons.map((l) => (
                      <LessonRow
                        key={l.id}
                        caseId={c.id}
                        lesson={l}
                        managed={c.managed}
                        timezone={timezone}
                        t={t}
                      />
                    ))}
                  </ul>
                )}
                {/* #794 AC-649-6: the private report to the desk stays reachable
                    before the first eligible lesson, so the gate below only
                    chooses which entry renders, never whether the tutor has one. */}
                {c.sor_status !== "closed" && c.sor_status !== "replaced" && (
                  <TutorReviewParentForm
                    caseId={c.id}
                    promptDue={ratingPromptDue(c.lessons)}
                    t={t}
                  />
                )}
                {/* #387: logged sessions + logging form (fee-paid cases). */}
                <SessionLogForm item={c} />
                {/* #636: Next Lesson + deep link into Case Manager. */}
                {c.sor_status && SCHEDULABLE_SOR_STATUSES.has(c.sor_status) && (
                  <NextLessonLine caseCode={c.case_code} lessons={c.lessons} />
                )}
                {/* #461 3c: one-slot schedule on fee-paid / active cases. */}
                <ScheduleNextLessonDialog caseId={c.id} sorStatus={c.sor_status} />
                {/* #503: bilateral End Case — the tutor marks the case
                    finished; it ends when both sides (or staff) confirm. */}
                <div className="mt-3">
                  <EndCaseControl
                    caseId={c.id}
                    sorStatus={c.sor_status}
                    endedByParentAt={c.ended_by_parent_at}
                    endedByTutorAt={c.ended_by_tutor_at}
                    actorRole="tutor"
                    onDone={invalidateTutorCases}
                  />
                </div>
                {/* Issue #412 F: engagement summary, the tutor confirms the
                    agreed arrangements before contact/lessons finalise. */}
                <EngagementSummaryCard caseId={c.id} party="tutor" />
                {/* #545: the learner's shared academic snapshot. */}
                <LearnerSnapshotCard caseId={c.id} />
                {/* #637: read-only for the tutor. */}
                <div className="mt-3">
                  <DemandSidePanel caseId={c.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </ConsolePanel>
      <TutorPlusBanner t={t} />
    </div>
  );
}
