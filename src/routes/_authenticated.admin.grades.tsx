import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, ExternalLink, FileText, RefreshCw, ShieldCheck } from "lucide-react";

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/features/auth/useAuth";
import {
  fetchCredentialEditQueue,
  getCredentialEvidenceUrl,
  reviewCredentialEdit,
  type CredentialEditQueueRow,
} from "@/features/tutors/credential-edit.functions";
import { isCredentialEditField, valueSnapshotToText } from "@/features/tutors/credential-edits";
import {
  fetchGradeQueue,
  getGradeSlipUrl,
  reviewTutorGrade,
  type GradeQueueRow,
} from "@/features/tutors/admin/grade-review.functions";
import { GRADE_REJECTION_REASONS, type GradeRejectionReason } from "@/features/tutors/grades";
import { NeedVerificationQueue } from "@/features/cases/admin/NeedVerificationQueue";
import { ProgressEvidenceQueue } from "@/features/cases/admin/ProgressEvidenceQueue";

export const Route = createFileRoute("/_authenticated/admin/grades")({
  head: () => ({
    meta: [
      { title: "Grade review queue, MatchMax Admin" },
      {
        name: "description",
        content:
          "Review tutor grade slips and verified-tutor credential changes: approve or reject each with its document. Approved grades power the public Verified badge; approved credentials swap the value onto the card.",
      },
      { property: "og:url", content: "https://matchmax.hk/admin/grades" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "https://matchmax.hk/admin/grades" }],
  }),
  component: AdminGrades,
});

const REASON_LABELS: Record<GradeRejectionReason, string> = {
  name_does_not_match: "Name does not match",
  unreadable: "Unreadable",
  not_a_result_slip: "Not a result slip",
  looks_altered: "Looks altered",
  wrong_document: "Wrong document",
};

/** Issue #284: staff-facing labels for the 11 credential-edit fields. */
const CRED_FIELD_LABELS: Record<string, string> = {
  secondary_school: "Secondary school",
  highschool: "High school",
  undergrad_university: "Undergrad university",
  undergrad_degree: "Undergrad degree",
  undergrad_graduation_year: "Graduation year",
  has_postgrad: "Has postgrad",
  postgrad_university: "Postgrad university",
  postgrad_degree: "Postgrad degree",
  qualifications_summary: "Qualifications",
  exam_results: "Exam results",
  achievements: "Achievements",
};

function formatSubmittedAt(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("en-HK", { dateStyle: "medium", timeStyle: "short" });
}

function AdminGrades() {
  const { hasAnyRole, loading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const queueFn = useServerFn(fetchGradeQueue);
  const slipUrlFn = useServerFn(getGradeSlipUrl);
  const reviewFn = useServerFn(reviewTutorGrade);
  const credQueueFn = useServerFn(fetchCredentialEditQueue);
  const credEvidenceUrlFn = useServerFn(getCredentialEvidenceUrl);
  const credReviewFn = useServerFn(reviewCredentialEdit);

  /** The rejection form is rare, so it opens only for the row the staff member is rejecting. */
  const [rejectingGrade, setRejectingGrade] = useState<GradeQueueRow | null>(null);
  const [gradeReason, setGradeReason] = useState<GradeRejectionReason | "">("");
  const [gradeNote, setGradeNote] = useState("");
  const [rejectingCred, setRejectingCred] = useState<CredentialEditQueueRow | null>(null);
  const [credReason, setCredReason] = useState("");

  useEffect(() => {
    if (!loading && !hasAnyRole(["admin", "super_admin"])) {
      navigate({ to: "/dashboard", replace: true });
    }
  }, [loading, hasAnyRole, navigate]);

  const queueQuery = useQuery({
    queryKey: ["admin", "grade-queue"],
    queryFn: () => queueFn(),
    refetchInterval: 60_000,
  });

  const review = useMutation({
    mutationFn: async (input: {
      gradeId: string;
      decision: "approve" | "reject";
      reason?: GradeRejectionReason;
      note?: string;
    }) => {
      await reviewFn({ data: input });
    },
    onSuccess: async (_result, variables) => {
      toast.success(
        variables.decision === "approve"
          ? "Grade approved, the Verified badge updates on the tutor's card."
          : "Grade rejected, the tutor has been notified in app.",
      );
      setRejectingGrade(null);
      setGradeReason("");
      setGradeNote("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "grade-queue"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const openSlip = async (row: GradeQueueRow) => {
    try {
      const { url } = (await slipUrlFn({ data: { gradeId: row.id } })) as { url: string };
      window.open(url, "_blank", "noopener");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the slip.");
    }
  };

  const credQueueQuery = useQuery({
    queryKey: ["admin", "credential-edit-queue"],
    queryFn: () => credQueueFn(),
    refetchInterval: 60_000,
  });

  const credReview = useMutation({
    mutationFn: async (input: {
      editId: string;
      decision: "approve" | "reject";
      staffReason?: string;
    }) => {
      await credReviewFn({
        data: {
          editId: input.editId,
          decision: input.decision,
          staffReason: input.staffReason || undefined,
        },
      });
    },
    onSuccess: async (_result, variables) => {
      toast.success(
        variables.decision === "approve"
          ? "Credential approved, the card now shows the new value."
          : "Credential rejected, the old value stays public and the tutor has been notified in app.",
      );
      setRejectingCred(null);
      setCredReason("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "credential-edit-queue"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const openEvidence = async (row: CredentialEditQueueRow) => {
    try {
      const { url } = (await credEvidenceUrlFn({ data: { editId: row.id } })) as { url: string };
      window.open(url, "_blank", "noopener");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open the document.");
    }
  };

  if (loading) return null;
  if (!hasAnyRole(["admin", "super_admin"])) {
    navigate({ to: "/dashboard", replace: true });
    return null;
  }

  const rows = queueQuery.data ?? [];
  const credRows = credQueueQuery.data ?? [];

  const closeGradeReject = () => {
    setRejectingGrade(null);
    setGradeReason("");
    setGradeNote("");
  };

  const closeCredReject = () => {
    setRejectingCred(null);
    setCredReason("");
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-[color:var(--ink)]">
            <ShieldCheck className="h-5 w-5 text-[color:var(--brand-link)]" aria-hidden="true" />
            Grade review queue
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Approve or reject tutor grade slips and verified-tutor credential changes. Approving a
            grade puts its label on the public card with the Verified badge; approving a credential
            change swaps the new value onto the card. Slip and evidence files are staff-only
            (short-lived signed links).
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => queueQuery.refetch()}
          disabled={queueQuery.isRefetching}
        >
          <RefreshCw
            className={queueQuery.isRefetching ? "mr-1.5 h-4 w-4 animate-spin" : "mr-1.5 h-4 w-4"}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      <ConsoleTable label="Grade review queue" minTableWidth="720px">
        <ConsoleTableHead>
          <tr>
            <ConsoleTh>Tutor</ConsoleTh>
            <ConsoleTh>Grade</ConsoleTh>
            <ConsoleTh>Submitted</ConsoleTh>
            <ConsoleTh align="right">Actions</ConsoleTh>
          </tr>
        </ConsoleTableHead>
        <ConsoleTableBody>
          {queueQuery.isLoading ? (
            <ConsoleTableSkeletonRows columns={4} rows={4} />
          ) : queueQuery.isError ? (
            <QueueErrorRow
              colSpan={4}
              title="Grade queue"
              retrying={queueQuery.isFetching}
              onRetry={() => void queueQuery.refetch()}
            />
          ) : rows.length === 0 ? (
            <ConsoleTableEmpty
              colSpan={4}
              icon={FileText}
              title="No pending grades"
              description="New slips submitted by tutors appear here, oldest first."
            />
          ) : (
            rows.map((row) => (
              <tr key={row.id} className="align-top">
                <ConsoleRowHeader>
                  {row.tutor_code ? (
                    <a
                      href={`/tutors/${row.tutor_code}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[color:var(--brand-link)] hover:underline"
                    >
                      {row.tutor_code}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : (
                    "—"
                  )}
                </ConsoleRowHeader>
                <ConsoleTd>
                  <p className="text-[color:var(--ink)]">{row.grade_label}</p>
                  {row.has_file ? (
                    <button
                      type="button"
                      onClick={() => void openSlip(row)}
                      className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-[color:var(--brand-link)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] focus-visible:ring-offset-2"
                    >
                      <FileText className="h-3 w-3" aria-hidden="true" />
                      View slip
                    </button>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">No slip uploaded</p>
                  )}
                </ConsoleTd>
                <ConsoleTd className="whitespace-nowrap text-xs text-muted-foreground">
                  {formatSubmittedAt(row.submitted_at)}
                </ConsoleTd>
                <ConsoleTd align="right">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={review.isPending}
                      onClick={() => review.mutate({ gradeId: row.id, decision: "approve" })}
                    >
                      Approve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={review.isPending}
                      onClick={() => {
                        setGradeReason("");
                        setGradeNote("");
                        setRejectingGrade(row);
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                </ConsoleTd>
              </tr>
            ))
          )}
        </ConsoleTableBody>
      </ConsoleTable>

      {/* Issue #284: document-backed credential changes from verified tutors. */}
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-bold text-[color:var(--ink)]">Credential edits</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Verified tutors request credential changes with a supporting document. The old value
            stays public until you approve; rejecting requires a reason and keeps it.
          </p>
        </div>
        <ConsoleTable label="Credential edit requests" minTableWidth="860px">
          <ConsoleTableHead>
            <tr>
              <ConsoleTh>Tutor</ConsoleTh>
              <ConsoleTh>Field</ConsoleTh>
              <ConsoleTh>Change</ConsoleTh>
              <ConsoleTh>Submitted</ConsoleTh>
              <ConsoleTh align="right">Actions</ConsoleTh>
            </tr>
          </ConsoleTableHead>
          <ConsoleTableBody>
            {credQueueQuery.isLoading ? (
              <ConsoleTableSkeletonRows columns={5} rows={4} />
            ) : credQueueQuery.isError ? (
              <QueueErrorRow
                colSpan={5}
                title="Credential edits"
                retrying={credQueueQuery.isFetching}
                onRetry={() => void credQueueQuery.refetch()}
              />
            ) : credRows.length === 0 ? (
              <ConsoleTableEmpty
                colSpan={5}
                icon={ShieldCheck}
                title="No pending credential edits"
                description="Requests from verified tutors appear here, oldest first."
              />
            ) : (
              credRows.map((row) => {
                const fieldLabel = isCredentialEditField(row.field)
                  ? (CRED_FIELD_LABELS[row.field] ?? row.field)
                  : row.field;
                return (
                  <tr key={row.id} className="align-top">
                    <ConsoleRowHeader>
                      {row.tutor_code ? (
                        <a
                          href={`/tutors/${row.tutor_code}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[color:var(--brand-link)] hover:underline"
                        >
                          {row.tutor_code}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : (
                        (row.tutor_name ?? "—")
                      )}
                    </ConsoleRowHeader>
                    <ConsoleTd>
                      <p className="text-[color:var(--ink)]">{fieldLabel}</p>
                      <button
                        type="button"
                        onClick={() => void openEvidence(row)}
                        className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs text-[color:var(--brand-link)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] focus-visible:ring-offset-2"
                      >
                        <FileText className="h-3 w-3" aria-hidden="true" />
                        View document
                      </button>
                    </ConsoleTd>
                    <ConsoleTd>
                      <CredentialChange
                        current={valueSnapshotToText(row.old_value) || "—"}
                        requested={valueSnapshotToText(row.new_value) || "—"}
                      />
                    </ConsoleTd>
                    <ConsoleTd className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatSubmittedAt(row.created_at)}
                    </ConsoleTd>
                    <ConsoleTd align="right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={credReview.isPending}
                          onClick={() => credReview.mutate({ editId: row.id, decision: "approve" })}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={credReview.isPending}
                          onClick={() => {
                            setCredReason("");
                            setRejectingCred(row);
                          }}
                        >
                          Reject
                        </Button>
                      </div>
                    </ConsoleTd>
                  </tr>
                );
              })
            )}
          </ConsoleTableBody>
        </ConsoleTable>
      </div>

      {/* Issue #794 §2.6: desk verification of case progress evidence (Report Card
          Checked). The document is destroyed on either decision. */}
      <ProgressEvidenceQueue />

      {/* Issue #794 §2.3 (AC-560-3): proof-of-need review for the pro-bono rate. */}
      <NeedVerificationQueue />

      <Dialog
        open={rejectingGrade !== null}
        onOpenChange={(open) => {
          if (!open) closeGradeReject();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject this grade?</DialogTitle>
            <DialogDescription>
              {rejectingGrade
                ? `${rejectingGrade.grade_label} from ${rejectingGrade.tutor_code ?? "a tutor"} stays off the public card, and the tutor is notified in app.`
                : "The grade stays off the public card, and the tutor is notified in app."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="grade-reject-reason">Reason (required)</Label>
              <Select
                value={gradeReason}
                onValueChange={(value) => setGradeReason(value as GradeRejectionReason)}
              >
                <SelectTrigger id="grade-reject-reason">
                  <SelectValue placeholder="Choose a reason" />
                </SelectTrigger>
                <SelectContent>
                  {GRADE_REJECTION_REASONS.map((reason) => (
                    <SelectItem key={reason} value={reason}>
                      {REASON_LABELS[reason]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grade-reject-note">Note (optional)</Label>
              <Textarea
                id="grade-reject-note"
                rows={3}
                maxLength={500}
                value={gradeNote}
                placeholder="What the tutor should resubmit"
                onChange={(event) => setGradeNote(event.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={closeGradeReject}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={review.isPending || !gradeReason}
              onClick={() => {
                if (!rejectingGrade) return;
                review.mutate({
                  gradeId: rejectingGrade.id,
                  decision: "reject",
                  reason: gradeReason || undefined,
                  note: gradeNote.trim() || undefined,
                });
              }}
            >
              {review.isPending ? "Rejecting" : "Reject grade"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={rejectingCred !== null}
        onOpenChange={(open) => {
          if (!open) closeCredReject();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject this credential change?</DialogTitle>
            <DialogDescription>
              {rejectingCred
                ? `${rejectingCred.tutor_code ?? "This tutor"}'s current value stays public, and the tutor is notified in app.`
                : "The current value stays public, and the tutor is notified in app."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="credential-reject-reason">Reason (required)</Label>
            <Textarea
              id="credential-reject-reason"
              rows={3}
              maxLength={500}
              value={credReason}
              placeholder="Why the document does not support this change"
              onChange={(event) => setCredReason(event.target.value)}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={closeCredReject}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={credReview.isPending || !credReason.trim()}
              onClick={() => {
                if (!rejectingCred) return;
                credReview.mutate({
                  editId: rejectingCred.id,
                  decision: "reject",
                  staffReason: credReason.trim(),
                });
              }}
            >
              {credReview.isPending ? "Rejecting" : "Reject change"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <p className="text-[11px] leading-5 text-muted-foreground">
        Queue sorts by submitted time, oldest first. Reject requires a reason from the fixed list;
        the tutor gets one in-app notice either way, no WhatsApp, no email. Approving or rejecting
        one grade never changes any other approved grade. Credential edits are free-text rejected
        with a required reason; approving one swaps that field only.
      </p>
    </div>
  );
}

/**
 * An outage must never read as "nothing to do", so a failed fetch gets a
 * destructive, left-aligned panel with a retry, not the muted empty state.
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

/**
 * The before to after comparison is the reason staff open this queue, so the
 * requested value is primary and the live value sits under it. Long free-text
 * fields keep both values but switch to labelled lines instead of a run-on.
 */
function CredentialChange({ current, requested }: { current: string; requested: string }) {
  if (requested.length <= 60 && current.length <= 60) {
    return (
      <div className="max-w-[18rem] space-y-0.5">
        <p className="break-words text-xs font-medium text-[color:var(--ink)]">{requested}</p>
        <p className="break-words text-xs text-muted-foreground">Now {current}</p>
      </div>
    );
  }

  return (
    <div className="max-w-[20rem] space-y-1.5">
      <div>
        <p className="text-[11px] text-muted-foreground">Requested</p>
        <p className="break-words text-xs font-medium text-[color:var(--ink)]">{requested}</p>
      </div>
      <div>
        <p className="text-[11px] text-muted-foreground">Now</p>
        <p className="break-words text-xs text-muted-foreground">{current}</p>
      </div>
    </div>
  );
}
