import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Check } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  getInstantMatch,
  submitTutorPicks,
  type InstantTutorCard,
  type ParentInviteView,
} from "@/features/cases/instant-match.functions";
import { REPLY_WINDOW_HOURS } from "@/features/cases/instant-match";

/** Static maps so the i18n guard sees every key. */
const WHY_KEYS: Record<string, string> = {
  subject: "instant_match.why_subject",
  district: "instant_match.why_district",
  rate_full: "instant_match.why_rate_full",
  rate_partial: "instant_match.why_rate_partial",
  mode: "instant_match.why_mode",
  gender: "instant_match.why_gender",
  background: "instant_match.why_background",
  language: "instant_match.why_language",
  experience: "instant_match.why_experience",
};

const STATUS_KEYS: Record<ParentInviteView["status"], string> = {
  pending: "instant_match.status_pending",
  interested: "instant_match.status_interested",
  declined: "instant_match.status_declined",
  expired: "instant_match.status_expired",
  cancelled: "instant_match.status_cancelled",
};

const STATE_KEYS: Record<string, string> = {
  awaiting_tutors: "instant_match.state_awaiting",
  matched: "instant_match.state_matched",
  handed_to_staff: "instant_match.state_handed",
  undone: "instant_match.state_handed",
};

/**
 * Instant match, parent side: the 3 best-fit tutors for this request. The
 * parent ticks 1-3 and orders them; the picked tutors are asked at once and
 * the highest-ranked "yes" is matched. Renders nothing while the switch is
 * off or the case cannot take picks.
 */
export function InstantMatchPicker({ caseId }: { caseId: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [order, setOrder] = useState<string[]>([]);

  const view = useQuery({
    queryKey: ["instant-match", caseId],
    queryFn: () => getInstantMatch({ data: { caseId } }),
    staleTime: 60_000,
  });

  const submit = useMutation({
    mutationFn: () => submitTutorPicks({ data: { caseId, tutorIds: order } }),
    onSuccess: () => {
      toast.success(t("instant_match.sent_toast"));
      void queryClient.invalidateQueries({ queryKey: ["instant-match", caseId] });
    },
    onError: () => toast.error(t("instant_match.send_error")),
  });

  const data = view.data;
  if (!data || data.mode === "off" || data.mode === "unavailable") return null;

  if (data.mode === "status") {
    return (
      <section className="rounded-[var(--radius-panel)] border border-border bg-card p-5 text-left">
        <h3 className="text-lg font-bold text-[color:var(--ink)]">
          {t("instant_match.status_title")}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {data.state === "matched" && data.matchedTutorName
            ? t("instant_match.state_matched_named", { name: data.matchedTutorName })
            : t(STATE_KEYS[data.state] ?? "instant_match.state_handed")}
        </p>
        <ol className="mt-4 space-y-2">
          {data.invites.map((invite) => (
            <li
              key={invite.priority}
              className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border px-3 py-2 text-sm"
            >
              <span className="font-semibold text-[color:var(--ink)]">
                {t("instant_match.choice_n", { n: invite.priority })} · {invite.displayName}
              </span>
              <span className="text-muted-foreground">{t(STATUS_KEYS[invite.status])}</span>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  const toggle = (id: string) =>
    setOrder((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const move = (id: string, delta: -1 | 1) =>
    setOrder((prev) => {
      const i = prev.indexOf(id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  return (
    <section className="rounded-[var(--radius-panel)] border border-border bg-card p-5 text-left">
      <h3 className="text-lg font-bold text-[color:var(--ink)]">{t("instant_match.title")}</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {t("instant_match.intro", { hours: REPLY_WINDOW_HOURS })}
      </p>
      <ul className="mt-4 space-y-3">
        {data.tutors.map((tutor) => (
          <TutorRow
            key={tutor.id}
            tutor={tutor}
            rank={order.indexOf(tutor.id) + 1}
            selectedCount={order.length}
            onToggle={() => toggle(tutor.id)}
            onMove={(delta) => move(tutor.id, delta)}
          />
        ))}
      </ul>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">{t("instant_match.order_hint")}</p>
        <Button
          type="button"
          disabled={order.length === 0 || submit.isPending}
          onClick={() => submit.mutate()}
        >
          {t("instant_match.send", { n: order.length })}
        </Button>
      </div>
    </section>
  );
}

function TutorRow({
  tutor,
  rank,
  selectedCount,
  onToggle,
  onMove,
}: {
  tutor: InstantTutorCard;
  rank: number;
  selectedCount: number;
  onToggle: () => void;
  onMove: (delta: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  const selected = rank > 0;
  const inputId = `instant-pick-${tutor.id}`;
  return (
    <li
      className={`rounded-[var(--radius-control)] border p-3 ${
        selected ? "border-[color:var(--ink)]" : "border-border"
      }`}
    >
      <div className="flex items-start gap-3">
        <Checkbox id={inputId} checked={selected} onCheckedChange={onToggle} className="mt-1" />
        <label htmlFor={inputId} className="min-w-0 flex-1 cursor-pointer">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[color:var(--ink)]">{tutor.displayName}</span>
            <span className="text-xs text-muted-foreground">{tutor.tutorCode}</span>
            {selected ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[color:var(--ink)]">
                <Check className="h-3 w-3" aria-hidden />
                {t("instant_match.choice_n", { n: rank })}
              </span>
            ) : null}
          </span>
          {tutor.headline ? (
            <span className="mt-0.5 block text-sm text-muted-foreground">{tutor.headline}</span>
          ) : null}
          <span className="mt-1 block text-xs text-muted-foreground">
            {[
              tutor.hourlyRate ? t("instant_match.rate", { rate: tutor.hourlyRate }) : null,
              tutor.experienceYears ? t("instant_match.years", { n: tutor.experienceYears }) : null,
              tutor.district,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {tutor.why.length > 0 ? (
            <span className="mt-2 flex flex-wrap gap-1.5">
              {tutor.why.map((token) =>
                WHY_KEYS[token] ? (
                  <span
                    key={token}
                    className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground"
                  >
                    {t(WHY_KEYS[token])}
                  </span>
                ) : null,
              )}
            </span>
          ) : null}
        </label>
        {selected && selectedCount > 1 ? (
          <span className="flex flex-col gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              disabled={rank === 1}
              aria-label={t("instant_match.move_up")}
              onClick={() => onMove(-1)}
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              disabled={rank === selectedCount}
              aria-label={t("instant_match.move_down")}
              onClick={() => onMove(1)}
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
          </span>
        ) : null}
      </div>
    </li>
  );
}
