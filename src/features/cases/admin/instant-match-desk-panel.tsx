import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConsolePanel } from "@/components/ui/console-panel";
import {
  getInstantMatchDesk,
  markInviteWhatsAppSent,
  undoInstantMatch,
  type DeskInvite,
} from "@/features/cases/instant-match.functions";
import { FIT_WEIGHTS, type ExcludeReason, type WatchOut } from "@/features/cases/instant-match";

/** Staff desk copy (the desk is English-only, like the rest of CaseDetailView). */
const WATCH_OUT_LABELS: Record<WatchOut, string> = {
  overseas_timezone: "Overseas time zone: confirm HKT overlap",
  capacity_stale: "Capacity not confirmed in 30 days: check first",
  no_rate: "No rate on file",
};

const EXCLUDE_LABELS: Record<ExcludeReason | "ineligible", string> = {
  subject: "subject mismatch",
  over_budget: "over budget by more than HK$50/hr",
  not_accepting: "not accepting students",
  full: "no open slots",
  ineligible: "not eligible for new introductions (#782)",
};

const STATE_LABELS: Record<string, string> = {
  awaiting_tutors: "Waiting for the picked tutors (12h window)",
  matched: "Matched automatically",
  handed_to_staff: "Handed to staff: match by hand",
  undone: "Automatic match undone by staff",
};

const WEIGHTS_LINE = Object.entries(FIT_WEIGHTS)
  .map(([key, value]) => `${key} ${value}`)
  .join(" · ");

/**
 * Instant match on the staff desk: the weighted fit scores (top 3 shown to
 * the parent + 2 standbys), staff-only watch-outs, who was excluded and why,
 * the parent's ranked invites with a one-tap WhatsApp message, and the 24h
 * undo of an automatic match.
 */
export function InstantMatchDeskPanel({ caseId }: { caseId: string }) {
  const queryClient = useQueryClient();
  const key = ["instant-match-desk", caseId];
  const desk = useQuery({
    queryKey: key,
    queryFn: () => getInstantMatchDesk({ data: { caseId } }),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: key });

  const markSent = useMutation({
    mutationFn: (inviteId: string) => markInviteWhatsAppSent({ data: { inviteId } }),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const undo = useMutation({
    mutationFn: () => undoInstantMatch({ data: { caseId } }),
    onSuccess: () => {
      toast.success("Automatic match undone. The case is back in the queue.");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const data = desk.data;
  if (!data) return null;
  if (!data.enabled && !data.state) return null;

  return (
    <ConsolePanel>
      <h2 className="text-sm font-semibold text-[color:var(--ink)]">Instant match</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        {data.state ? (STATE_LABELS[data.state] ?? data.state) : "Parent has not picked yet"}
        {data.budgetMaxHkd ? ` · Budget HK$${data.budgetMaxHkd}/hr` : ""}
      </p>

      {data.intake ? (
        <div className="mt-3 rounded-[var(--radius-control)] border border-border p-2 text-xs">
          <p className="font-semibold text-[color:var(--ink)]">From WhatsApp (read by AI)</p>
          <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{data.intake.rawText}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Check the case fields against the message: the AI can misread.
          </p>
          {data.parentWhatsAppHref ? (
            <Button asChild size="sm" variant="outline" className="mt-2 h-7">
              <a href={data.parentWhatsAppHref} target="_blank" rel="noreferrer">
                WhatsApp the parent
              </a>
            </Button>
          ) : null}
        </div>
      ) : null}

      {data.canUndo ? (
        <Button
          size="sm"
          variant="outline"
          className="mt-3"
          disabled={undo.isPending}
          onClick={() => {
            if (window.confirm("Undo the automatic match and return the case to the queue?")) {
              undo.mutate();
            }
          }}
        >
          Undo automatic match (24h)
        </Button>
      ) : null}

      {data.invites.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-xs font-semibold text-muted-foreground">Parent's ranked picks</h3>
          <ul className="mt-2 space-y-2">
            {data.invites.map((invite) => (
              <InviteRow
                key={invite.id}
                invite={invite}
                onMarkSent={() => markSent.mutate(invite.id)}
                busy={markSent.isPending}
              />
            ))}
          </ul>
        </div>
      ) : null}

      {data.candidates.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-xs font-semibold text-muted-foreground">Fit score /100</h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Weights: {WEIGHTS_LINE}</p>
          <ol className="mt-2 space-y-2">
            {data.candidates.map((c) => (
              <li
                key={c.id}
                className="rounded-[var(--radius-control)] border border-border p-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[color:var(--ink)]">
                    {c.rank <= 3 ? `#${c.rank}` : `Standby ${c.rank - 3}`} · {c.displayName} (
                    {c.tutorCode})
                  </span>
                  <span className="font-semibold text-[color:var(--ink)]">
                    {c.fitScore}/100{c.hourlyRate ? ` · HK$${c.hourlyRate}/hr` : ""}
                  </span>
                </div>
                {c.watchOuts.length > 0 ? (
                  <p className="mt-1 text-muted-foreground">
                    Watch-out: {c.watchOuts.map((w) => WATCH_OUT_LABELS[w]).join("; ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {data.excluded.length > 0 ? (
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
          Excluded:{" "}
          {data.excluded
            .map((e) => `${e.tutorCode || "?"} (${EXCLUDE_LABELS[e.reason]})`)
            .join(", ")}
        </p>
      ) : null}
    </ConsolePanel>
  );
}

function InviteRow({
  invite,
  onMarkSent,
  busy,
}: {
  invite: DeskInvite;
  onMarkSent: () => void;
  busy: boolean;
}) {
  const deadline = new Date(invite.respondsBy).toLocaleString("en-HK", {
    timeZone: "Asia/Hong_Kong",
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <li className="rounded-[var(--radius-control)] border border-border p-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-[color:var(--ink)]">
          Choice {invite.priority} · {invite.displayName} ({invite.tutorCode})
        </span>
        <span className="text-muted-foreground">
          {invite.status}
          {invite.status === "pending" ? ` · reply by ${deadline}` : ""}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {invite.whatsappSentAt ? (
          <span className="text-muted-foreground">
            WhatsApp sent ({invite.whatsappChannel === "cloud_api" ? "automatic" : "by staff"})
          </span>
        ) : invite.status === "pending" ? (
          <>
            {invite.whatsappHref ? (
              <Button asChild size="sm" variant="outline" className="h-7">
                <a href={invite.whatsappHref} target="_blank" rel="noreferrer">
                  Open WhatsApp message
                </a>
              </Button>
            ) : (
              <span className="text-muted-foreground">No phone on file</span>
            )}
            <Button size="sm" variant="ghost" className="h-7" disabled={busy} onClick={onMarkSent}>
              Mark as sent
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}
