import { useState } from "react";
import { DemandSidePanel } from "@/features/cases/demand-side/demand-side-panel";
import { LearnerSnapshotCard } from "@/features/cases/tutor/learner-snapshot-card";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Clock,
  Copy,
  ShieldAlert,
  ExternalLink,
  Loader2,
  MessageCircle,
  NotebookPen,
  Pencil,
  Phone,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/useAuth";
import { SorCasePanel } from "@/features/cases/admin/sor-desk";
import {
  normalizePriorityTier,
  PRIORITY_TIERS,
  type PriorityTier,
} from "@/features/cases/priority-tier";
import {
  copyTextToClipboard,
  QUICK_REPLIES,
  type QuickReply,
} from "@/features/cases/quick-replies";
import { Button } from "@/components/ui/button";
import { RiskFlagBadge } from "@/features/admin/risk-flag-badge";
import { RiskFlagEditor } from "@/features/admin/risk-flag-editor";
import { listRiskFlags } from "@/features/admin/risk-flags.functions";
import {
  DESK_LEVEL_LABELS,
  L1_DROPOFF_REVIEW_THRESHOLD,
  TUTOR_SERVICE_GUIDE_URL,
  type DeskTrackRow,
} from "@/features/admin/desk-track";
import { getDeskTracks } from "@/features/admin/desk-track.functions";
import { resolveCaseType } from "@/features/cases/case-type";
import { setRiskFlag } from "@/features/admin/risk-flags.functions";
import {
  findTutorForPin,
  getShortlistPin,
  setShortlistPin,
} from "@/features/cases/shortlist.functions";
import {
  SHORTLIST_LIMIT,
  pinAvailability,
  sortPinnedFirst,
  strongMatchCount,
  whyLabels,
} from "@/features/cases/shortlist";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TagInput } from "@/components/ui/tag-input";
import { CaseEditDialog } from "@/features/cases/admin/CaseEditDialog";
import { CaseApplicationsCard } from "@/features/cases/admin/CaseApplicationsCard";
import { MatchFeePanel } from "@/features/cases/admin/MatchFeePanel";
import { CaseSupportTicketsPanel } from "@/features/cases/admin/CaseSupportTicketsPanel";
import { MeetingLinkDeskPanel } from "@/features/cases/admin/MeetingLinkDeskPanel";
import { TrialLockDeskPanel } from "@/features/cases/trial-lock-card";
import { DeskCockpitPanel } from "@/features/cases/admin/DeskCockpitPanel";
import { ShortCasePanel } from "@/features/cases/admin/ShortCasePanel";
import { DropProtectionPanel } from "@/features/cases/admin/DropProtectionPanel";
import { CaseFitPanel } from "@/features/cases/admin/CaseFitPanel";
import { CaseMatchWavesPanel } from "@/features/cases/admin/CaseMatchWavesPanel";
import { CsBackupsPanel } from "@/features/cases/admin/CsBackupsPanel";
import { AcademyPanel } from "@/features/cases/admin/AcademyPanel";
import { EngagementSummaryCard } from "@/features/cases/engagement-summary-card";
import { formatStudentLevel } from "@/features/cases/display";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ConsolePanel } from "@/components/ui/console-panel";
import { InstantMatchDeskPanel } from "@/features/cases/admin/instant-match-desk-panel";
import { InitialAvatar } from "@/components/ui/initial-avatar";
import { cn } from "@/lib/utils";
import { BehaviourReportPanel } from "@/features/trust/behaviour-report-panel";
import { CaseReviewsDeskPanel } from "@/features/cases/admin/CaseReviewsDeskPanel";
import { OutcomeLedgerPanel } from "@/features/cases/admin/OutcomeLedgerPanel";
import { StaffProgressPanel } from "@/features/cases/case-manager/staff-progress-panel";
import { DeskReportsPanel } from "@/features/cases/admin/DeskReportsPanel";
import { ImpactDeskPanel } from "@/features/cases/admin/ImpactDeskPanel";
import { UsefulnessPulsePanel } from "@/features/cases/admin/UsefulnessPulsePanel";
import {
  CASE_STATUSES,
  DESK_LANGUAGE_LABEL,
  FEE_WAIVED_PILL_CLASS,
  GENDER_LABEL,
  MODE_LABEL,
  PRIORITY_PILL_CLASS,
  START_LABEL,
  STATUS_LABEL,
  STATUS_PILL_CLASS,
  STUDENT_GENDER_LABEL,
  WHO_FOR_LABEL,
  caseBudgetHkdBounds,
  caseFeeWaived,
  formatBudget,
  whatsappUrl,
  type CaseNoteRow,
  type CaseRow,
  type CaseStatus,
} from "./shared";

type SuggestedTutor = {
  id: string;
  tutor_code: string;
  display_name: string;
  headline: string | null;
  subjects: string[] | null;
  district: string | null;
  hourly_rate: number;
  badge: string | null;
  photo_url: string | null;
  experience_years: number | null;
  languages: string[] | null;
  score: number;
  /** #816 §2.7: machine tokens from match_tutors_for_case (labelled in the UI). */
  why: string[] | null;
};

/** #448: internal desk-track chips on the matchmaking shortlist (admin-only). */
function DeskTrackChips({ track }: { track: DeskTrackRow | undefined }) {
  if (!track) return null;
  return <DeskTrackChipRow track={track} />;
}

/**
 * AC-816-DT-1: the shortlist row carries the same three desk actions as the
 * tutor editor — Guide link copy, guide-sent stamp and the #441 REVIEW path —
 * without opening the editor. Split from the wrapper so the mutation hook is
 * never called conditionally.
 */
function DeskTrackChipRow({ track }: { track: DeskTrackRow }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const dropoffs = track.l1_early_dropoffs;
  const needsReview = dropoffs >= L1_DROPOFF_REVIEW_THRESHOLD;
  const chipClass =
    "rounded-md bg-[color:var(--foreground)]/[0.06] px-1.5 py-0.5 text-[11px] font-bold text-[color:var(--foreground)]";

  const reviewFlag = useMutation({
    mutationFn: () =>
      setRiskFlag({ data: { entity: "tutor", id: track.tutor_id, flag: "REVIEW" } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "risk-flags"] });
      toast.success(t("deskTrack.review_set", { defaultValue: "REVIEW flag set" }));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const copyGuide = async () => {
    try {
      await navigator.clipboard.writeText(TUTOR_SERVICE_GUIDE_URL);
      toast.success("Guide link copied");
    } catch {
      toast.error("Copy failed. Select the link text instead.");
    }
  };

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <span className={chipClass}>{DESK_LEVEL_LABELS[track.tutor_level]}</span>
      {track.guide_sent_at ? (
        <span className={cn(chipClass, "inline-flex items-center gap-0.5")}>
          <Check className="h-3 w-3" aria-hidden="true" />
          {t("deskTrack.chip_guide_sent", { defaultValue: "Guide sent" })}{" "}
          {formatDistanceToNow(new Date(track.guide_sent_at), { addSuffix: true })}
        </span>
      ) : null}
      {dropoffs > 0 ? (
        <span
          className={cn(
            "rounded-md px-1.5 py-0.5 text-[11px] font-bold",
            needsReview ? "bg-destructive/10 text-destructive" : chipClass,
          )}
        >
          {t("deskTrack.chip_dropoffs", {
            defaultValue: "L1 drop-offs: {{count}}",
            count: dropoffs,
          })}
        </span>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-6 gap-1 px-1.5 text-[11px] font-medium"
        onClick={() => void copyGuide()}
      >
        <Copy className="h-3 w-3" aria-hidden="true" />
        {t("deskTrack.guide_copy", { defaultValue: "Copy link" })}
      </Button>
      {needsReview ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-6 px-1.5 text-[11px] font-medium"
          disabled={reviewFlag.isPending}
          onClick={() => reviewFlag.mutate()}
        >
          Set REVIEW
        </Button>
      ) : null}
    </div>
  );
}

/** #412: readable labels for the stored triage answers (staff re-screen). */
const TRIAGE_LABELS: Record<string, string> = {
  scope: "Triage scope",
  engagementCategory: "Engagement category",
  contractingEntity: "Contracting entity",
  feeStructure: "Fee structure",
  feeAmount: "Fee amount",
  feeOpenToCounter: "Open to counter-proposal",
  premisesProvider: "Premises provider",
  scopeDescription: "Scope of services",
  adminDutiesRequired: "Admin/reception duties required",
  replacesVacancy: "Replaces a staff vacancy",
  methodologyOwner: "Teaching methodology owner",
  otherClientsAllowed: "Other clients allowed",
  substitutionAllowed: "Substitution / delegation",
  engager: "Who is engaging",
  nonTutoringDuties: "Non-tutoring duties required",
};

function TriageSummary({ triage }: { triage: Record<string, unknown> }) {
  const rows = Object.entries(triage).filter(([, v]) => v !== null && v !== undefined);
  if (rows.length === 0) return null;
  return (
    <dl className="mt-2 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
      {rows.map(([key, value]) => (
        <div key={key} className="min-w-0">
          <dt className="text-[11px] font-medium text-muted-foreground">
            {TRIAGE_LABELS[key] ?? key}
          </dt>
          <dd className="truncate text-sm font-medium text-[color:var(--ink)]">
            {typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-[color:var(--ink)]">{value}</dd>
    </div>
  );
}

/**
 * Issue #438: one insert-only quick reply. Copies the EXACT CS-005 string
 * to the clipboard (navigator.clipboard with a textarea fallback) and
 * flips to a "Copied!" state — the agent then pastes it into the WhatsApp
 * chat and sends it themselves. Never auto-sends.
 */
function QuickReplyRow({ reply }: { reply: QuickReply }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  const copy = async () => {
    const ok = await copyTextToClipboard(reply.text);
    if (!ok) {
      setFailed(true);
      toast.error(t("desk.quick.copy_failed"));
      window.setTimeout(() => setFailed(false), 1600);
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="rounded-xl border border-[color:var(--ink)]/[0.07] bg-[color:var(--surface-subtle)]/40 px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-medium text-muted-foreground">{t(reply.key)}</span>
        <Button
          size="sm"
          variant="outline"
          className="h-7 shrink-0 px-2 text-xs font-medium"
          onClick={copy}
        >
          {copied ? (
            <Check className="mr-1 h-3 w-3" aria-hidden="true" />
          ) : (
            <Copy className="mr-1 h-3 w-3" aria-hidden="true" />
          )}
          {copied ? t("desk.quick.copied") : t("desk.quick.copy")}
        </Button>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-[color:var(--ink)]">
        {reply.text}
      </p>
      {failed ? (
        <p className="mt-1 text-[11px] text-destructive">{t("desk.quick.copy_failed")}</p>
      ) : null}
    </div>
  );
}

export function CaseDetailView({
  caseRow,
  allTags,
  onBack,
}: {
  caseRow: CaseRow;
  allTags: string[];
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // #816 §2.7 / AC-428-3: centre cases stay manual until the centre flow is
  // stable, so the ranked shortlist is never rendered for them.
  const isCentreCase =
    resolveCaseType({ caseType: caseRow.case_type, centre: caseRow.organisation_id }) === "centre";
  const [noteBody, setNoteBody] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Closed/Rejected (and board unpublish) are one-click irreversible from a
  // Select, unlike the batch flows which confirm. Stage them here.
  const [pendingDestructive, setPendingDestructive] = useState<
    { kind: "status"; value: CaseStatus } | { kind: "unpublish" } | null
  >(null);
  const [editOpen, setEditOpen] = useState(false);

  const invalidateCase = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "cases"] });
  };

  // Issue #441: this case's staff risk flag (badge + editor below). Same
  // query key the editor saves through.
  const { data: riskFlagRows } = useQuery({
    queryKey: ["admin", "risk-flags", "case"],
    queryFn: () => listRiskFlags({ data: { entity: "case" } }),
  });
  const riskFlagRow = riskFlagRows?.find((row) => row.case_id === caseRow.id) ?? null;

  const { data: profile } = useQuery({
    queryKey: ["admin", "profile", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name, email")
        .eq("id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as { display_name: string | null; email: string | null } | null;
    },
  });

  const authorName =
    profile?.display_name || profile?.email?.split("@")[0] || user?.email || "Admin";

  const { data: notes = [], isLoading: notesLoading } = useQuery({
    queryKey: ["admin", "case-notes", caseRow.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("case_notes")
        .select("id, case_id, author_id, author_name, body, created_at")
        .eq("case_id", caseRow.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as CaseNoteRow[];
    },
  });

  const { data: suggestions = [], isLoading: suggestionsLoading } = useQuery({
    queryKey: ["admin", "case-matches", caseRow.id],
    enabled: !isCentreCase,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("match_tutors_for_case", {
        _case_id: caseRow.id,
        _limit: SHORTLIST_LIMIT,
      });
      if (error) throw error;
      return (data ?? []) as unknown as SuggestedTutor[];
    },
  });

  // Issue #448: desk-track chips for the suggested rows (staff-only server
  // fn — the RPC itself never returns desk data, so case owners stay clean).
  const suggestionIds = suggestions.map((s) => s.id);
  const { data: deskTracks = [] } = useQuery({
    queryKey: ["admin", "desk-track", "case", caseRow.id, suggestionIds],
    queryFn: () => getDeskTracks({ data: { tutorIds: suggestionIds } }),
    enabled: suggestionIds.length > 0,
  });
  const deskTrackById = new Map(deskTracks.map((row) => [row.tutor_id, row]));

  // #816 §2.7: staff pin/override. Read through the service-role fn, never
  // from ADMIN_CASE_SELECT_COLUMNS: before the migration lands this returns
  // available:false and the panel hides its controls instead of 400ing the
  // whole admin case list. The write also records the funnel + audit rows.
  const { data: pinState } = useQuery({
    queryKey: ["admin", "case-pin", caseRow.id],
    queryFn: () => getShortlistPin({ data: { caseId: caseRow.id } }),
  });
  const { pinnedTutorId: pinnedId, showControls: pinControlsAvailable } = pinAvailability(pinState);
  const [pinCode, setPinCode] = useState("");
  const [pinLookupError, setPinLookupError] = useState<string | null>(null);

  const pinMutation = useMutation({
    mutationFn: (tutorId: string | null) =>
      setShortlistPin({ data: { caseId: caseRow.id, tutorId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "cases"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "case-matches", caseRow.id] });
      queryClient.invalidateQueries({ queryKey: ["admin", "case-pin", caseRow.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const pinByCodeMutation = useMutation({
    mutationFn: (tutorCode: string) => findTutorForPin({ data: { caseId: caseRow.id, tutorCode } }),
    onSuccess: (candidate) => {
      if (!candidate) {
        setPinLookupError("No published tutor with that code.");
        return;
      }
      setPinLookupError(null);
      setPinCode("");
      pinMutation.mutate(candidate.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: async (patch: Partial<CaseRow>) => {
      const { error } = await supabase
        .from("tutoring_cases")
        .update(patch as never)
        .eq("id", caseRow.id);
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateCase();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const noteMutation = useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase.from("case_notes").insert({
        case_id: caseRow.id,
        author_id: user?.id ?? null,
        author_name: authorName,
        body,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      setNoteBody("");
      queryClient.invalidateQueries({ queryKey: ["admin", "case-notes", caseRow.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("tutoring_cases").delete().eq("id", caseRow.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`Case ${caseRow.case_code} deleted`);
      invalidateCase();
      onBack();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Issue #412: a compliance-hold request is locked, no tutor recommend,
  // no circulate (board publish), no contact flow until staff re-screen.
  const complianceLocked = caseRow.status === "compliance_hold";
  // The only allowed exits from a hold are clearing it (new), closing, or
  // rejecting; escalate-to-contacted/matched must go through the unlock.
  const handleStatusChange = (next: CaseStatus) => {
    if (complianceLocked && (next === "contacted" || next === "matched")) {
      toast.error("Compliance hold: re-screen this request before contacting or matching.");
      return;
    }
    // Irreversible exits confirm first, matching the batch close/reject flows.
    if (next === "closed" || next === "rejected") {
      setPendingDestructive({ kind: "status", value: next });
      return;
    }
    commitStatusChange(next);
  };

  const commitStatusChange = (next: CaseStatus) => {
    const patch: Partial<CaseRow> = { status: next };
    if (next === "contacted" && !caseRow.last_contacted_at) {
      patch.last_contacted_at = new Date().toISOString();
    }
    // Issue #449: entering the failed-trial pivot pulls the failed case off
    // the public board; the rematch is a new case that circulates instead.
    if (next === "failed_trial_pivot") {
      patch.board_published_at = null;
    }
    updateMutation.mutate(patch);
  };

  const boardPublishMutation = useMutation({
    mutationFn: async (publish: boolean) => {
      // Issue #412: held requests never circulate, even a stale Public
      // selection cannot publish a compliance_hold case to the board.
      if (publish && caseRow.status === "compliance_hold") {
        throw new Error("Compliance hold: this request cannot be published until re-screened.");
      }
      // Issue #449: a failed-trial pivot is desk-driven (next ≤2 from the
      // original criteria); the public board only sees the rematch case.
      if (publish && caseRow.status === "failed_trial_pivot") {
        throw new Error("Failed-trial pivot: the rematch case is published instead.");
      }
      const { error } = await supabase
        .from("tutoring_cases")
        .update({
          board_published_at: publish ? new Date().toISOString() : null,
        } as never)
        .eq("id", caseRow.id);
      if (error) throw error;
    },
    onSuccess: (_data, publish) => {
      toast.success(
        publish
          ? `Case ${caseRow.case_code} published to the tutor request board`
          : `Case ${caseRow.case_code} removed from the board`,
      );
      invalidateCase();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleAddNote = () => {
    const trimmed = noteBody.trim();
    if (!trimmed) return;
    noteMutation.mutate(trimmed);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 pb-6 border-b border-[color:var(--ink)]/10">
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="mb-3 -ml-2 h-8 text-xs font-bold text-muted-foreground hover:text-[color:var(--ink)]"
          >
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> All cases
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg bg-[color:var(--ink)]/[0.06] px-2.5 py-1 font-mono text-sm font-bold text-[color:var(--ink)]">
              {caseRow.case_code}
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-[color:var(--ink)] sm:text-3xl">
              {caseRow.title}
            </h1>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_PILL_CLASS[caseRow.status]}`}
            >
              {STATUS_LABEL[caseRow.status]}
            </span>
            {caseFeeWaived(caseRow) ? (
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  FEE_WAIVED_PILL_CLASS,
                )}
                title={t("caseDesk.fee_waived_detail", {
                  defaultValue: "Admin fee waived for a bring-your-own student",
                })}
              >
                {t("caseDesk.fee_waived_badge", { defaultValue: "Fee waived" })}
              </span>
            ) : null}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Received {formatDistanceToNow(new Date(caseRow.created_at), { addSuffix: true })} via{" "}
            {caseRow.source}
            {caseRow.last_contacted_at
              ? ` · last contacted ${formatDistanceToNow(new Date(caseRow.last_contacted_at), { addSuffix: true })}`
              : ""}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* SoR panel (#201): status machine, lessons 1–2, admin fee, audit */}
        <div className="space-y-6 lg:col-span-3">
          <SorCasePanel caseId={caseRow.id} />
        </div>
        {/* Issue #441: manual staff risk flag (REVIEW/BLOCKED + note). */}
        <div className="space-y-6 lg:col-span-3">
          <ConsolePanel>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-muted-foreground">Risk flag</h2>
              <RiskFlagBadge flag={riskFlagRow?.risk_flag} note={riskFlagRow?.risk_note} />
            </div>
            <div className="mt-4">
              <RiskFlagEditor entity="case" entityId={caseRow.id} />
            </div>
          </ConsolePanel>
        </div>
        {/* Left column: requirements + contact + notes */}
        <div className="space-y-6 lg:col-span-2">
          <ConsolePanel>
            <h2 className="text-xs font-semibold text-muted-foreground">Requirements</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <DetailRow
                label="Student level"
                value={formatStudentLevel(caseRow.student_level) || caseRow.student_level}
              />
              <DetailRow
                label="Current grade"
                value={caseRow.student_grade_current ?? "Not provided"}
              />
              <DetailRow label="School" value={caseRow.student_school ?? "Not provided"} />
              <DetailRow
                label="Subjects"
                value={
                  caseRow.subjects.length > 0 ? (
                    <span className="flex flex-wrap gap-1">
                      {caseRow.subjects.map((s) => (
                        <span
                          key={s}
                          className="inline-flex items-center rounded-md bg-[color:var(--ink)]/[0.06] px-2 py-0.5 text-[11px] font-medium"
                        >
                          {s}
                        </span>
                      ))}
                    </span>
                  ) : (
                    "Not provided"
                  )
                }
              />
              <DetailRow label="Curriculum" value={caseRow.exam_system ?? "Not specified"} />
              <DetailRow label="District" value={caseRow.district ?? "Any"} />
              <DetailRow label="Lesson mode" value={MODE_LABEL[caseRow.mode] ?? caseRow.mode} />
              <DetailRow
                label="Lessons"
                value={`${caseRow.sessions_per_week}x / week, ${caseRow.session_length_minutes} min`}
              />
              <DetailRow
                label="Tutor gender"
                value={GENDER_LABEL[caseRow.preferred_gender] ?? caseRow.preferred_gender}
              />
              {/* Issue #437: case-level demographics (legacy rows pre-date
                  the columns, show a quiet placeholder, never a crash). */}
              <DetailRow
                label="Who is this for"
                value={caseRow.who_for ? (WHO_FOR_LABEL[caseRow.who_for] ?? caseRow.who_for) : "—"}
              />
              <DetailRow
                label="Student gender"
                value={
                  caseRow.student_gender
                    ? (STUDENT_GENDER_LABEL[caseRow.student_gender] ?? caseRow.student_gender)
                    : "—"
                }
              />
            </div>
            {caseRow.description ? (
              <div className="mt-5 border-t border-[color:var(--ink)]/[0.07] pt-4">
                <h3 className="text-[11px] font-medium text-muted-foreground">Parent notes</h3>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-[color:var(--ink)]">
                  {caseRow.description}
                </p>
              </div>
            ) : null}
            {caseRow.schedule_note ? (
              <div className="mt-4 border-t border-[color:var(--ink)]/[0.07] pt-4">
                <h3 className="text-[11px] font-medium text-muted-foreground">Schedule notes</h3>
                <p className="mt-1.5 text-sm text-[color:var(--ink)]">{caseRow.schedule_note}</p>
              </div>
            ) : null}
          </ConsolePanel>

          <ConsolePanel>
            <h2 className="text-xs font-semibold text-muted-foreground">Parent contact</h2>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-[color:var(--ink)]">
                  {caseRow.contact_name}
                </p>
                <p className="text-sm text-muted-foreground">{caseRow.contact_phone}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" asChild className="h-9">
                  <a href={whatsappUrl(caseRow.contact_phone)} target="_blank" rel="noreferrer">
                    <MessageCircle className="mr-1.5 h-3.5 w-3.5" /> WhatsApp
                  </a>
                </Button>
                <Button size="sm" variant="outline" asChild className="h-9">
                  <a href={`tel:${caseRow.contact_phone.replace(/[^\d+]/g, "")}`}>
                    <Phone className="mr-1.5 h-3.5 w-3.5" /> Call
                  </a>
                </Button>
              </div>
            </div>
            {/* Issue #438: CS-005 insert-only quick replies. COPY ONLY — the
                agent pastes into the WhatsApp chat and hits Send themselves;
                nothing here auto-sends (CEO lock). */}
            <div className="mt-4 border-t border-[color:var(--ink)]/[0.07] pt-4">
              <p className="text-[11px] font-medium text-muted-foreground">
                {t("desk.quick.title")}
              </p>
              <div className="mt-2 space-y-2">
                {QUICK_REPLIES.map((reply) => (
                  <QuickReplyRow key={reply.key} reply={reply} />
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                {t("desk.quick.hint")}
              </p>
            </div>
          </ConsolePanel>

          <ConsolePanel>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-muted-foreground">Internal notes</h2>
              <NotebookPen className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>
            <div className="mt-3 space-y-2">
              <Textarea
                rows={3}
                placeholder="Add an internal note. Only visible to the MatchMax team."
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                className="w-full rounded-sm"
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={!noteBody.trim() || noteMutation.isPending}
                  onClick={() => noteMutation.mutate(noteBody.trim())}
                  className="font-bold"
                >
                  {noteMutation.isPending ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  Add note
                </Button>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {notesLoading ? (
                <>
                  <Skeleton className="h-16 w-full rounded-xl" />
                  <Skeleton className="h-16 w-full rounded-xl" />
                </>
              ) : notes.length === 0 ? (
                <p className="rounded-lg bg-[color:var(--surface-subtle)]/60 px-3 py-4 text-center text-xs text-muted-foreground">
                  No notes yet. Log calls and follow-ups here so the team stays aligned.
                </p>
              ) : (
                notes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-xl border border-[color:var(--ink)]/[0.07] bg-[color:var(--surface-subtle)]/40 px-3.5 py-3"
                  >
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[color:var(--ink)]">
                      {note.body}
                    </p>
                    <p className="mt-1.5 text-[11px] font-medium text-muted-foreground">
                      {note.author_name ?? "Admin"} ·{" "}
                      {formatDistanceToNow(new Date(note.created_at), { addSuffix: true })}
                    </p>
                  </div>
                ))
              )}
            </div>
          </ConsolePanel>
        </div>

        {/* Right column: handling */}
        <div className="space-y-6">
          {/* #794 §2.1: private participant reports (pre-lesson stops). */}
          <DeskReportsPanel caseId={caseRow.id} />
          {/* #794 AC-649-2: ratings the desk can read and act on (private note, held row). */}
          <CaseReviewsDeskPanel caseId={caseRow.id} />
          {/* #794 AC-400-4: give an unsold seat to a referred child; mark the account Impact. */}
          <ImpactDeskPanel caseId={caseRow.id} />
          {/* #816 §2.7: the outcome ledger has been write-only since #428;
              this is its first reader. */}
          <OutcomeLedgerPanel caseId={caseRow.id} />
          {/* #816 §2.7 / #736 AC6: read-only staff view of the case's progress graph. */}
          <StaffProgressPanel caseId={caseRow.id} />
          {/* #796 §2.4: private lesson usefulness pulses (desk-only, read-only). */}
          <UsefulnessPulsePanel caseId={caseRow.id} />
          {/* Issue #412: compliance hold banner, the case is locked out of
              matching/circulation until staff re-screen the triage answers. */}
          {caseRow.status === "compliance_hold" ? (
            <div className="rounded-xl border border-purple-500/30 bg-purple-500/[0.06] px-4 py-3.5">
              <p className="flex items-center gap-2 text-sm font-bold text-purple-700 dark:text-purple-300">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                Compliance hold, matching, circulation, and contact release are locked
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Triage flagged this request. Review the answers below, contact the requester if
                needed, then set the status back to New to release the hold (or Close/Reject).
              </p>
              {caseRow.compliance_note ? (
                <p className="mt-2 rounded-md bg-card px-3 py-2 text-xs text-[color:var(--ink)]">
                  “{caseRow.compliance_note}”
                </p>
              ) : null}
              {caseRow.compliance_triage && Object.keys(caseRow.compliance_triage).length > 0 ? (
                <TriageSummary triage={caseRow.compliance_triage} />
              ) : null}
            </div>
          ) : null}
          <ConsolePanel>
            <h2 className="text-xs font-semibold text-muted-foreground">Handling</h2>
            <div className="mt-3 space-y-3">
              <Select
                value={caseRow.status}
                onValueChange={(v) => handleStatusChange(v as CaseStatus)}
              >
                <SelectTrigger className="h-9 w-full text-sm font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CASE_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {/* Issue #438: manual priority dropdown — humans decide the
                  tier; P3/P4 land the case on Hold/Review. */}
              <div>
                <Label className="mb-1.5 block text-[11px] font-medium text-muted-foreground">
                  {t("desk.priority_label")}
                </Label>
                <Select
                  value={normalizePriorityTier(caseRow.priority_tier)}
                  disabled={updateMutation.isPending}
                  onValueChange={(v) => {
                    const tier = v as PriorityTier;
                    if (!tier || tier === normalizePriorityTier(caseRow.priority_tier)) return;
                    updateMutation.mutate(
                      { priority_tier: tier },
                      {
                        onSuccess: () => toast.success(t("desk.priority_updated")),
                      },
                    );
                  }}
                >
                  <SelectTrigger className="h-9 w-full text-sm font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PRIORITY_TIERS.map((tier) => (
                      <SelectItem key={tier} value={tier}>
                        <span className="flex items-center gap-2">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                              PRIORITY_PILL_CLASS[tier],
                            )}
                          >
                            {tier === "UNASSIGNED" ? t("desk.priority.UNASSIGNED") : tier}
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-9 w-full"
                disabled={
                  updateMutation.isPending || caseRow.status === "contacted" || complianceLocked
                }
                onClick={() =>
                  updateMutation.mutate({
                    status: "contacted",
                    last_contacted_at: new Date().toISOString(),
                  })
                }
              >
                <Clock className="mr-1.5 h-3.5 w-3.5" />
                {caseRow.last_contacted_at ? "Mark contacted again" : "Mark as contacted"}
              </Button>
              {/* #451: desk language flag — macros insert this language first */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground">Desk language</p>
                <Select
                  value={caseRow.desk_language}
                  onValueChange={(v) =>
                    updateMutation.mutate({
                      desk_language: v as CaseRow["desk_language"],
                    })
                  }
                >
                  <SelectTrigger className="h-9 w-full text-sm font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(DESK_LANGUAGE_LABEL) as Array<CaseRow["desk_language"]>).map(
                      (lang) => (
                        <SelectItem key={lang} value={lang}>
                          {DESK_LANGUAGE_LABEL[lang]}
                        </SelectItem>
                      ),
                    )}
                  </SelectContent>
                </Select>
                <p className="text-[11px] leading-snug text-muted-foreground">
                  WhatsApp macros insert this language block first.
                </p>
              </div>
            </div>
            <div className="mt-4 space-y-2 border-t border-[color:var(--ink)]/[0.07] pt-4 text-xs">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                {START_LABEL[caseRow.start_timing ?? ""] ?? "Start timing not set"}
              </div>
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                {formatBudget(caseBudgetHkdBounds(caseRow).min, caseBudgetHkdBounds(caseRow).max)}
              </div>
            </div>
          </ConsolePanel>

          {/* #443 short-case fee toggle — 20% package rule + confirm gate. */}
          <ShortCasePanel caseId={caseRow.id} />

          {/* #772 Part 1: 1-active-trial anti-shopping lock (mutex + 3rd
              rematch ops gate + confirmed-trial Busy emission). */}
          <TrialLockDeskPanel caseId={caseRow.id} />

          <MatchFeePanel caseRow={caseRow} onPatched={invalidateCase} />
          {/* Fee conversation lives here, so the fee/no-show ticket belongs beside it. */}
          <CaseSupportTicketsPanel caseId={caseRow.id} />
          {/* #785 AC-CONV-1: the desk saves the same online-lesson link as the
              tutor. Read through the server fn — the column has no SELECT grant
              for `authenticated`, so it is not on the admin case row. */}
          <ConsolePanel padding="sm" className="pt-0">
            <MeetingLinkDeskPanel caseId={caseRow.id} mode={caseRow.mode} />
          </ConsolePanel>
          {/* #454: matching cockpit (fee/FPS, macros, pins, Parallel Ping). */}
          <DeskCockpitPanel caseId={caseRow.id} />

          {/* Epic #537: Drop-Protection, ownership window, trust flags (#536 engine). */}
          <DropProtectionPanel caseId={caseRow.id} />
          {/* #782 §2.5: private pre-lesson behaviour reports + concierge strikes. */}
          <BehaviourReportPanel caseId={caseRow.id} />

          {/* #657: ranked match alert waves and staff overrides. */}
          <CaseMatchWavesPanel caseId={caseRow.id} />
          {/* #825: 3 backup lookalikes for NO / ghost / rematch. */}
          <CsBackupsPanel caseId={caseRow.id} />

          {/* #528: soft fit tags, matching hint, L1 signals. */}
          <CaseFitPanel caseId={caseRow.id} />

          {/* #533: optional Managed tier — credits, attendance, parent summary. */}
          <AcademyPanel caseId={caseRow.id} />

          {/* Issue #81: 1-click applications from the tutor board, triaged here. */}
          <CaseApplicationsCard caseId={caseRow.id} />

          {/* Issue #412 F: engagement summary + open change reports with
              staff resolve actions. */}
          <EngagementSummaryCard caseId={caseRow.id} party="customer" staff />

          {/* #545: the learner's shared academic snapshot (staff view). */}
          <LearnerSnapshotCard caseId={caseRow.id} />
          <DemandSidePanel caseId={caseRow.id} />

          <ConsolePanel>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-muted-foreground">Board listing</h2>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                onClick={() => setEditOpen(true)}
              >
                <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit request
              </Button>
            </div>
            <div className="mt-3 rounded-xl border border-[color:var(--ink)]/[0.07] bg-[color:var(--surface-subtle)]/40 px-3.5 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <Label className="text-sm font-bold text-foreground">Board visibility</Label>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {caseRow.board_published_at
                      ? `Live at /tutor-requests since ${format(new Date(caseRow.board_published_at), "d MMM yyyy")}. Matched or closed cases are hidden automatically.`
                      : "Not published. Tutors can't see this case yet."}
                  </p>
                </div>
                <Select
                  value={caseRow.board_published_at !== null ? "public" : "private"}
                  onValueChange={(v) => {
                    if (v === "public") {
                      boardPublishMutation.mutate(true);
                      return;
                    }
                    // Unpublishing pulls a live listing off the public board
                    // instantly; confirm like the batch flows do.
                    if (caseRow.board_published_at !== null) {
                      setPendingDestructive({ kind: "unpublish" });
                    } else {
                      boardPublishMutation.mutate(false);
                    }
                  }}
                  disabled={
                    boardPublishMutation.isPending ||
                    (complianceLocked && caseRow.board_published_at === null)
                  }
                >
                  <SelectTrigger className="h-9 w-[110px] shrink-0 text-sm font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="public">Public</SelectItem>
                    <SelectItem value="private">Private</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {caseRow.board_published_at ? (
              <a
                href="/tutor-requests"
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[color:var(--brand-link)] hover:underline"
              >
                View board <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : null}
          </ConsolePanel>

          <ConsolePanel>
            <h2 className="text-xs font-semibold text-muted-foreground">Tags</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Track pipeline state: follow-up, premium, matched-source.
            </p>
            <div className="mt-3">
              <TagInput
                value={caseRow.tags ?? []}
                onChange={(tags) => updateMutation.mutate({ tags })}
                suggestions={allTags}
                placeholder="Add tag…"
                maxTags={10}
              />
            </div>
          </ConsolePanel>

          <ConsolePanel>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-muted-foreground">Suggested tutors</h2>
              <Sparkles
                className="h-4 w-4 text-[color:var(--muted-foreground)]"
                aria-hidden="true"
              />
            </div>
            {isCentreCase ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Manual matching for centre cases. The ranked shortlist stays off until the centre
                flow is stable.
              </p>
            ) : (
              <>
                <div className="mt-3 space-y-2">
                  {suggestionsLoading ? (
                    <>
                      <Skeleton className="h-14 w-full rounded-xl" />
                      <Skeleton className="h-14 w-full rounded-xl" />
                    </>
                  ) : suggestions.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No published tutors to suggest yet.
                    </p>
                  ) : (
                    sortPinnedFirst(suggestions, pinnedId).map((tutor) => {
                      const pinned = tutor.id === pinnedId;
                      const labels = whyLabels(tutor.why);
                      return (
                        <div
                          key={tutor.id}
                          className="flex items-center gap-3 rounded-xl border border-[color:var(--ink)]/[0.07] px-3 py-2.5"
                        >
                          {tutor.photo_url ? (
                            <img
                              src={tutor.photo_url}
                              alt=""
                              className="h-9 w-9 rounded-lg object-cover ring-1 ring-[color:var(--ink)]/10"
                            />
                          ) : (
                            // Issue #437: branded deterministic initial avatar.
                            <InitialAvatar
                              stableId={tutor.tutor_code || tutor.id}
                              name={tutor.display_name}
                              className="h-9 w-9 text-[11px]"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-bold text-[color:var(--ink)]">
                                {tutor.display_name}
                              </p>
                              {pinned ? (
                                <span className="shrink-0 rounded-md border border-[color:var(--ink)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[color:var(--ink)]">
                                  Pinned
                                </span>
                              ) : null}
                            </div>
                            <p className="truncate text-[11px] text-muted-foreground">
                              HK${tutor.hourly_rate}/hr
                              {tutor.district ? ` · ${tutor.district}` : ""}
                            </p>
                            {labels.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {labels.map((label) => (
                                  <span
                                    key={label}
                                    className="rounded-md bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                                  >
                                    {label}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                            <DeskTrackChips track={deskTrackById.get(tutor.id)} />
                          </div>
                          <span className="rounded-md bg-[color:var(--foreground)]/[0.06] px-1.5 py-0.5 text-[11px] font-bold text-[color:var(--foreground)]">
                            {Number(tutor.score).toFixed(0)}
                          </span>
                          {pinControlsAvailable ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 shrink-0 px-2 text-[11px]"
                              disabled={pinMutation.isPending}
                              onClick={() => pinMutation.mutate(pinned ? null : tutor.id)}
                            >
                              {pinned ? "Unpin" : "Pin"}
                            </Button>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>
                {!suggestionsLoading &&
                suggestions.length > 0 &&
                strongMatchCount(suggestions) < 5 ? (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Fewer than 5 strong matches. Try the backups panel or widen the case filters.
                  </p>
                ) : null}
                {!suggestionsLoading && pinControlsAvailable ? (
                  <div className="mt-3 border-t border-border pt-3">
                    <Label
                      htmlFor="shortlist-pin-code"
                      className="text-[11px] text-muted-foreground"
                    >
                      Pin another tutor
                    </Label>
                    <div className="mt-1 flex items-center gap-2">
                      <Input
                        id="shortlist-pin-code"
                        value={pinCode}
                        onChange={(event) => {
                          setPinCode(event.target.value);
                          setPinLookupError(null);
                        }}
                        placeholder="Tutor code e.g. MM-T001"
                        className="h-8 text-xs"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 shrink-0 px-3 text-[11px]"
                        disabled={
                          !pinCode.trim() || pinMutation.isPending || pinByCodeMutation.isPending
                        }
                        onClick={() => pinByCodeMutation.mutate(pinCode.trim())}
                      >
                        Pin
                      </Button>
                    </div>
                    {pinLookupError ? (
                      <p className="mt-1 text-[11px] text-destructive">{pinLookupError}</p>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </ConsolePanel>

          <InstantMatchDeskPanel caseId={caseRow.id} />

          <section className="rounded-2xl border border-destructive/20 bg-[color:var(--surface)] p-5">
            <h2 className="text-xs font-semibold text-muted-foreground">Danger zone</h2>
            <Button
              variant="destructive"
              size="sm"
              className="mt-3"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete case
            </Button>
          </section>
        </div>
      </div>

      <CaseEditDialog caseRow={caseRow} open={editOpen} onOpenChange={setEditOpen} />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete case {caseRow.case_code}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the case request and its internal notes. This action cannot
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteMutation.mutate()}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete case
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingDestructive !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDestructive(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDestructive?.kind === "unpublish"
                ? `Remove case ${caseRow.case_code} from the board?`
                : pendingDestructive?.kind === "status"
                  ? `Set case ${caseRow.case_code} to ${STATUS_LABEL[pendingDestructive.value]}?`
                  : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDestructive?.kind === "unpublish"
                ? "Tutors will no longer see this case on the request board. You can publish it again later."
                : pendingDestructive?.kind === "status" && pendingDestructive.value === "rejected"
                  ? "A rejected request is final for the parent and cannot be reopened."
                  : "This ends the case pipeline. The desk keeps the record but no further matching happens."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDestructive?.kind === "unpublish") {
                  boardPublishMutation.mutate(false);
                } else if (pendingDestructive?.kind === "status") {
                  commitStatusChange(pendingDestructive.value);
                }
                setPendingDestructive(null);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {pendingDestructive?.kind === "unpublish" ? "Remove from board" : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
