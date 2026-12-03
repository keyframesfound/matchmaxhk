import { Fragment, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, FileText } from "lucide-react";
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
  getProgressProofUrl,
  listProgressProofQueue,
  reviewProgressProof,
  type ProgressProofQueueItem,
} from "@/features/cases/progress-proofs.functions";

const QUEUE_KEY = ["admin", "progress-proof-queue"] as const;

/** Staff-facing wording for the checkpoint kinds. */
const ASSESSMENT_LABELS: Record<string, string> = {
  school_quiz: "School quiz",
  term_exam: "Term exam",
  mock: "Mock",
  predicted: "Predicted grade",
  public_exam: "Public exam",
};

const AUTHOR_LABELS: Record<ProgressProofQueueItem["authorSide"], string> = {
  parent: "Family",
  tutor: "Tutor",
};

/** Server codes become plain staff sentences; anything else stays as thrown. */
function reviewErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes("FORBIDDEN")) return "Admins only.";
  if (raw.includes("NOT_PENDING")) return "Another reviewer already decided this one.";
  if (raw.includes("NOT_FOUND")) return "This checkpoint is no longer in the queue.";
  return raw;
}

/**
 * #794 §2.6 — the desk half of Report Card Checked. A case party uploads one
 * report card or result slip against a progress checkpoint; staff approve or
 * reject it here and the document is destroyed either way. The queue never
 * carries the stored object key — each document opens through a 10-minute
 * signed link — and an upload never publishes a checkpoint on its own.
 *
 * The reject note only exists while a rejection is being composed: the resting
 * row keeps Approve and Reject visible and nothing else.
 */
export function ProgressEvidenceQueue() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const queueFn = useServerFn(listProgressProofQueue);
  const proofUrlFn = useServerFn(getProgressProofUrl);
  const reviewFn = useServerFn(reviewProgressProof);

  const queueQuery = useQuery({
    queryKey: QUEUE_KEY,
    queryFn: () => queueFn(),
    refetchInterval: 60_000,
  });

  const review = useMutation({
    mutationFn: (input: { checkpointId: string; decision: "approve" | "reject"; note?: string }) =>
      reviewFn({ data: input }),
    onSuccess: async (_result, variables) => {
      toast.success(
        variables.decision === "approve"
          ? "Evidence approved. The checkpoint is desk-checked and the document is deleted."
          : "Evidence rejected. The checkpoint stays unconfirmed and the document is deleted.",
      );
      queryClient.setQueryData<ProgressProofQueueItem[]>(QUEUE_KEY, (current) =>
        (current ?? []).filter((row) => row.checkpointId !== variables.checkpointId),
      );
      setNotes((previous) => {
        const next = { ...previous };
        delete next[variables.checkpointId];
        return next;
      });
      setRejectingId((current) => (current === variables.checkpointId ? null : current));
      await queryClient.invalidateQueries({ queryKey: QUEUE_KEY });
    },
    onError: (error: unknown) => toast.error(reviewErrorMessage(error)),
  });

  const openProof = async (row: ProgressProofQueueItem) => {
    try {
      const { url } = await proofUrlFn({ data: { checkpointId: row.checkpointId } });
      window.open(url, "_blank", "noopener");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the document.");
    }
  };

  const rows = queueQuery.data ?? [];

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-sm font-bold text-[color:var(--ink)]">Progress evidence</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Families and tutors attach a report card or result slip to a progress checkpoint. Each
          document opens through a link that expires in 10 minutes.
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Approving desk-checks the checkpoint; the document is deleted on either decision, and any
          document still unreviewed after 14 days is deleted automatically.
        </p>
      </div>

      <div
        role={queueQuery.isLoading ? "status" : undefined}
        aria-busy={queueQuery.isLoading || undefined}
      >
        {queueQuery.isLoading ? (
          <span className="sr-only">{t("common.loading.content")}</span>
        ) : null}
        <ConsoleTable label="Progress evidence queue" minTableWidth="820px">
          <ConsoleTableHead>
            <tr>
              <ConsoleTh>Case</ConsoleTh>
              <ConsoleTh>Checkpoint</ConsoleTh>
              <ConsoleTh>Author</ConsoleTh>
              <ConsoleTh align="right">Age</ConsoleTh>
              <ConsoleTh align="right">Decision</ConsoleTh>
            </tr>
          </ConsoleTableHead>
          <ConsoleTableBody>
            {queueQuery.isLoading ? (
              <ConsoleTableSkeletonRows columns={5} />
            ) : queueQuery.isError ? (
              <QueueErrorRow
                colSpan={5}
                title="Progress evidence"
                retrying={queueQuery.isFetching}
                onRetry={() => void queueQuery.refetch()}
              />
            ) : rows.length === 0 ? (
              <ConsoleTableEmpty
                colSpan={5}
                icon={FileText}
                title="No progress evidence waiting"
                description="Report cards and result slips attached to a progress checkpoint appear here."
              />
            ) : (
              rows.map((row) => {
                const assessment = ASSESSMENT_LABELS[row.assessmentType] ?? row.assessmentType;
                const author = AUTHOR_LABELS[row.authorSide];
                const ref = row.checkpointId.slice(0, 8);
                const note = notes[row.checkpointId] ?? "";
                const composingRejection = rejectingId === row.checkpointId;
                return (
                  <Fragment key={row.checkpointId}>
                    <tr className="align-top">
                      <ConsoleRowHeader className="whitespace-nowrap align-top text-xs">
                        {row.caseCode ? (
                          <a
                            href={`/admin/cases?q=${encodeURIComponent(row.caseCode)}`}
                            className="font-semibold text-[color:var(--brand-link)] hover:underline"
                          >
                            {row.caseCode}
                          </a>
                        ) : (
                          <span className="text-muted-foreground">No case code</span>
                        )}
                      </ConsoleRowHeader>
                      <ConsoleTd className="max-w-[16rem] align-top">
                        <p className="font-medium text-[color:var(--ink)]">{assessment}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {row.scoreValue} · {row.scaleType}
                        </p>
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          className="mt-1 h-auto px-0"
                          aria-label={`Open evidence for checkpoint ${ref}`}
                          onClick={() => void openProof(row)}
                        >
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          Open document
                        </Button>
                      </ConsoleTd>
                      <ConsoleTd className="whitespace-nowrap align-top text-xs text-muted-foreground">
                        {author}
                      </ConsoleTd>
                      <ConsoleTd
                        align="numeric"
                        className="whitespace-nowrap align-top text-xs text-muted-foreground"
                      >
                        {row.ageDays === 0 ? "Today" : `${row.ageDays} d`}
                      </ConsoleTd>
                      <ConsoleTd align="right" className="align-top">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="solid"
                            color="blue"
                            disabled={review.isPending}
                            aria-label={`Approve evidence for checkpoint ${ref}`}
                            onClick={() =>
                              review.mutate({ checkpointId: row.checkpointId, decision: "approve" })
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={review.isPending}
                            aria-expanded={composingRejection}
                            aria-controls={
                              composingRejection ? `reject-note-${row.checkpointId}` : undefined
                            }
                            aria-label={`Reject evidence for checkpoint ${ref}`}
                            onClick={() =>
                              setRejectingId((current) =>
                                current === row.checkpointId ? null : row.checkpointId,
                              )
                            }
                          >
                            Reject
                          </Button>
                        </div>
                      </ConsoleTd>
                    </tr>
                    {composingRejection ? (
                      <tr id={`reject-note-${row.checkpointId}`}>
                        <td colSpan={5} className="px-5 pb-5 pt-0">
                          <form
                            className="flex max-w-xl flex-col gap-2"
                            onSubmit={(event) => {
                              event.preventDefault();
                              review.mutate({
                                checkpointId: row.checkpointId,
                                decision: "reject",
                                note: note.trim() || undefined,
                              });
                            }}
                          >
                            <p className="text-xs font-semibold text-[color:var(--ink)]">
                              Reject this evidence
                            </p>
                            <Input
                              value={note}
                              placeholder="Reason (optional)"
                              aria-label={`Reviewer note for checkpoint ${ref}`}
                              className="h-9 text-xs"
                              maxLength={500}
                              onChange={(event) =>
                                setNotes((previous) => ({
                                  ...previous,
                                  [row.checkpointId]: event.target.value,
                                }))
                              }
                            />
                            <p className="text-xs text-muted-foreground">
                              Optional. Saved as the rejection note on the checkpoint.
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="submit"
                                size="sm"
                                variant="solid"
                                color="destructive"
                                disabled={review.isPending}
                              >
                                Reject evidence
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={review.isPending}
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
