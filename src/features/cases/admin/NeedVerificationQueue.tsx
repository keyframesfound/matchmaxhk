import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, FileText } from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  ConsoleRowHeader,
  ConsoleTable,
  ConsoleTableBody,
  ConsoleTableEmpty,
  ConsoleTableHead,
  ConsoleTableSkeletonRows,
  ConsoleTd,
  ConsoleTh,
} from "@/components/ui/console-table";
import { Input } from "@/components/ui/input";
import {
  decideNeedVerification,
  listNeedVerificationQueue,
  type NeedVerificationQueueItem,
} from "@/features/impact/need-verification.functions";
import type { ProofKind } from "@/features/impact/need-verification";

const QUEUE_KEY = ["admin", "need-verification-queue"] as const;

/** Staff-facing wording for the nine accepted proof types (AC-560-3). */
const PROOF_LABELS: Record<ProofKind, string> = {
  cssa: "CSSA",
  wfsfaa_full: "WFSFAA Full Grant",
  wfsfaa_half: "WFSFAA Half Grant",
  working_family_allowance: "Working Family Allowance",
  public_housing: "Public housing",
  ngo_letter: "NGO referral letter",
  social_worker_letter: "Social worker letter",
  school_letter: "School letter",
  other: "Other proof",
};

function formatSubmittedAt(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("en-HK", { dateStyle: "medium", timeStyle: "short" });
}

/** Server codes become plain staff sentences; anything else stays as thrown. */
function decideErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes("ALREADY_REVIEWED")) return "Another reviewer already decided this one.";
  if (raw.includes("FORBIDDEN")) return "Staff only.";
  if (raw.includes("VERIFICATION_NOT_FOUND")) return "This request is no longer in the queue.";
  return raw;
}

/**
 * #794 §2.3 (AC-560-3) — the desk half of Verified Need. A family uploads one
 * proof document; staff approve or reject it here and the document is destroyed
 * on the decision. The queue only ever hands out a 10-minute signed URL, never
 * the stored object key, so there is no path to render as a link.
 *
 * The reject note only exists while a rejection is being composed: the resting
 * row keeps Approve and Reject visible and nothing else.
 */
export function NeedVerificationQueue() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const queueQuery = useQuery({
    queryKey: QUEUE_KEY,
    queryFn: () => listNeedVerificationQueue(),
    refetchInterval: 60_000,
  });

  const decide = useMutation({
    // No cascade flag: an account-level pass already covers the household, so
    // the server keeps `cascade_to_household` false and the column stays
    // reserved for a child-scoped model rather than pretending to act.
    mutationFn: (input: { id: string; decision: "approve" | "reject"; note?: string }) =>
      decideNeedVerification({
        data: { id: input.id, decision: input.decision, note: input.note },
      }),
    onSuccess: async (_result, variables) => {
      toast.success(
        variables.decision === "approve"
          ? "Proof approved. The family is verified for 12 months and the document is deleted."
          : "Proof rejected. The family keeps its self-declared request and the document is deleted.",
      );
      // Drop the row before the refetch lands so a fast second click has no target.
      queryClient.setQueryData<NeedVerificationQueueItem[]>(QUEUE_KEY, (current) =>
        (current ?? []).filter((row) => row.id !== variables.id),
      );
      setNotes((previous) => {
        const next = { ...previous };
        delete next[variables.id];
        return next;
      });
      setRejectingId((current) => (current === variables.id ? null : current));
      await queryClient.invalidateQueries({ queryKey: QUEUE_KEY });
    },
    onError: (error: unknown) => toast.error(decideErrorMessage(error)),
  });

  const rows = queueQuery.data ?? [];

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-bold text-[color:var(--ink)]">
          Access and pro-bono verifications
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Families submit one proof of need for a verified pro-bono rate. Each document opens
          through a link that expires in 10 minutes.
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          A verified pass covers every child on the account. The document is deleted when the
          decision is saved.
        </p>
      </div>

      <div
        role={queueQuery.isLoading ? "status" : undefined}
        aria-busy={queueQuery.isLoading || undefined}
      >
        {queueQuery.isLoading ? (
          <span className="sr-only">{t("common.loading.content")}</span>
        ) : null}
        <ConsoleTable label="Access and pro-bono verification queue" minTableWidth="640px">
          <ConsoleTableHead>
            <tr>
              <ConsoleTh>Proof</ConsoleTh>
              <ConsoleTh>Submitted</ConsoleTh>
              <ConsoleTh align="right">Decision</ConsoleTh>
            </tr>
          </ConsoleTableHead>
          <ConsoleTableBody>
            {queueQuery.isLoading ? (
              <ConsoleTableSkeletonRows columns={3} />
            ) : queueQuery.isError ? (
              <QueueErrorRow
                colSpan={3}
                title="Access and pro-bono verifications"
                retrying={queueQuery.isFetching}
                onRetry={() => void queueQuery.refetch()}
              />
            ) : rows.length === 0 ? (
              <ConsoleTableEmpty
                colSpan={3}
                icon={BadgeCheck}
                title="No verifications waiting"
                description="A proof of need appears here with its proof type, the family's context note and a link to the document."
              />
            ) : (
              rows.map((row) => {
                const label = PROOF_LABELS[row.proofKind];
                const ref = row.id.slice(0, 8);
                const note = notes[row.id] ?? "";
                const composingRejection = rejectingId === row.id;
                return (
                  <Fragment key={row.id}>
                    <tr className="align-top">
                      <ConsoleRowHeader className="max-w-xs align-top">
                        <p className="font-semibold text-[color:var(--ink)]">{label}</p>
                        {row.contextNote ? (
                          <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
                            {row.contextNote}
                          </p>
                        ) : null}
                        {row.fileUrl ? (
                          <a
                            href={row.fileUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[color:var(--brand-link)] hover:underline"
                          >
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            Open document
                          </a>
                        ) : (
                          <p className="mt-1.5 text-xs text-muted-foreground">No document</p>
                        )}
                      </ConsoleRowHeader>
                      <ConsoleTd className="whitespace-nowrap align-top text-xs text-muted-foreground">
                        {formatSubmittedAt(row.createdAt)}
                      </ConsoleTd>
                      <ConsoleTd align="right" className="align-top">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="solid"
                            color="blue"
                            disabled={decide.isPending}
                            aria-label={`Approve ${label} submission ${ref}`}
                            onClick={() => decide.mutate({ id: row.id, decision: "approve" })}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={decide.isPending}
                            aria-expanded={composingRejection}
                            aria-controls={composingRejection ? `reject-note-${row.id}` : undefined}
                            aria-label={`Reject ${label} submission ${ref}`}
                            onClick={() =>
                              setRejectingId((current) => (current === row.id ? null : row.id))
                            }
                          >
                            Reject
                          </Button>
                        </div>
                      </ConsoleTd>
                    </tr>
                    {composingRejection ? (
                      <tr id={`reject-note-${row.id}`}>
                        <td colSpan={3} className="px-5 pb-5 pt-0">
                          <form
                            className="flex max-w-xl flex-col gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              decide.mutate({
                                id: row.id,
                                decision: "reject",
                                note: note.trim() || undefined,
                              });
                            }}
                          >
                            <p className="text-xs font-semibold text-[color:var(--ink)]">
                              Reject this submission
                            </p>
                            <Input
                              value={note}
                              placeholder="Reason (optional)"
                              aria-label={`Reviewer note for ${label} submission ${ref}`}
                              className="h-9 text-xs"
                              maxLength={500}
                              onChange={(event) =>
                                setNotes((previous) => ({
                                  ...previous,
                                  [row.id]: event.target.value,
                                }))
                              }
                            />
                            <p className="text-xs text-muted-foreground">
                              Optional. Saved with the decision as a staff note.
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="submit"
                                size="sm"
                                variant="solid"
                                color="destructive"
                                disabled={decide.isPending}
                              >
                                Reject submission
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={decide.isPending}
                                onClick={() => setRejectingId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })
            )}
          </ConsoleTableBody>
        </ConsoleTable>
      </div>
    </div>
  );
}

/**
 * An outage must never read as "nothing to do", so load failures get a
 * destructive, left-aligned row with a retry, not the muted empty state.
 */
function QueueErrorRow({
  colSpan,
  title,
  retrying,
  onRetry,
}: {
  colSpan: number;
  title: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-10">
        <div className="flex max-w-md flex-col items-start gap-1.5 text-left">
          <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            {title} did not load.
          </p>
          <p className="text-xs text-muted-foreground">
            The fetch failed, so this is not an empty queue. Nothing was changed.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2"
            disabled={retrying}
            onClick={onRetry}
          >
            {retrying ? "Retrying" : "Try again"}
          </Button>
        </div>
      </td>
    </tr>
  );
}
