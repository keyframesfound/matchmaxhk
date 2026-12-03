import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Flag, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";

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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { useAuth } from "@/features/auth/useAuth";
import { formatPostedAgo } from "@/lib/relative-time";
import {
  listReportsAdmin,
  resolveReport,
  type AdminReportRow,
} from "@/features/reports/reports.functions";
import { emergencySuspendAccount } from "@/features/trust/quarantine.functions";
import { FreezeAccountDialog } from "@/features/trust/freeze-account-dialog";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/reports")({
  head: () => ({
    meta: [
      { title: "Reports, MatchMax Admin" },
      {
        name: "description",
        content: "Staff queue for user reports on cards, photos, introductions and notes.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminReports,
});

const REASON_LABELS: Record<string, string> = {
  urgent_safety: "URGENT safety / illegal activity",
  contact_details: "Contact details",
  inappropriate_image: "Inappropriate image",
  copyright: "Copyright",
  fake_credentials: "Fake credentials",
  not_as_described: "Not as described / fraud",
  harassment: "Harassment or hate",
  spam: "Spam",
  impersonation: "Impersonation",
  other: "Other",
};

const TARGET_LABELS: Record<string, string> = {
  tutor_card: "Tutor card",
  tutor_photo: "Photo",
  tutor_introduction: "Introduction",
  material: "Note",
  material_review: "Notes review",
};

/** Safety reports are the only ones that carry an immediate, irreversible action. */
type OpenFilter = "all" | "urgent" | "standard";

const OPEN_FILTERS: { value: OpenFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "urgent", label: "Urgent" },
  { value: "standard", label: "Standard" },
];

function isUrgentReport(row: AdminReportRow): boolean {
  return row.reason === "urgent_safety";
}

/** Human name for the reported item, reused by every control that acts on it. */
function reportTargetName(row: AdminReportRow): string {
  const type = TARGET_LABELS[row.target_type] ?? row.target_type;
  return row.target_label ? `${type}, ${row.target_label}` : type;
}

/**
 * Issue #216: staff reports queue. Open reports first (oldest at the top so
 * nothing sinks), then resolved history. Uphold hides the reported item and
 * the second uphold on one tutor pauses the card (resolveReport handles both
 * server-side and flags the threshold in its result); reject closes the
 * report without touching the item. Reporter identity + email are shown here
 * anonymity is tutor-facing only; staff need it to catch serial false
 * reporters.
 *
 * #782 §2.4 Emergency Suspend is rare, so it lives behind the trailing ⋯ menu
 * while the two frequent decisions stay inline.
 */
function AdminReports() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [openFilter, setOpenFilter] = useState<OpenFilter>("all");
  const [pending, setPending] = useState<{
    row: AdminReportRow;
    action: "uphold" | "reject";
  } | null>(null);

  const reportsQuery = useQuery({
    queryKey: ["admin", "reports"],
    queryFn: () => listReportsAdmin(),
    enabled: Boolean(user),
  });

  const resolveMutation = useMutation({
    mutationFn: (input: { reportId: string; action: "uphold" | "reject" }) =>
      resolveReport({ data: input }),
    onSuccess: (_data, variables) => {
      toast.success(
        variables.action === "uphold" ? "Report upheld, the item is hidden." : "Report rejected.",
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "reports"] });
      setResolvingId(null);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to resolve report.");
      setResolvingId(null);
    },
  });

  const rows = reportsQuery.data ?? [];
  const open = rows.filter((row) => row.status === "open");
  const resolved = rows.filter((row) => row.status !== "open");

  const counts = useMemo(
    () => ({
      all: open.length,
      urgent: open.filter(isUrgentReport).length,
      standard: open.filter((row) => !isUrgentReport(row)).length,
    }),
    [open],
  );

  const visibleOpen = useMemo(() => {
    if (openFilter === "urgent") return open.filter(isUrgentReport);
    if (openFilter === "standard") return open.filter((row) => !isUrgentReport(row));
    return open;
  }, [open, openFilter]);

  const isError = reportsQuery.isError;

  return (
    <div className="mx-auto w-full max-w-7xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Reports</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            User reports on tutor cards, photos, introductions and notes. Upholding hides the item;
            a second uphold on one tutor pauses the card.
          </p>
        </div>
      </div>

      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <h3 className="text-sm font-semibold tracking-tight">
            {isError ? "Open" : `Open (${open.length})`}
          </h3>
          {!reportsQuery.isLoading && !isError && open.length > 0 ? (
            <div
              role="group"
              aria-label="Filter open reports"
              className="flex items-center gap-1.5"
            >
              {OPEN_FILTERS.map((option) => {
                const active = openFilter === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setOpenFilter(option.value)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)] focus-visible:ring-offset-2",
                      active
                        ? "border-transparent bg-[color:var(--accent)] text-[color:var(--ink)]"
                        : "border-[color:var(--ink)]/15 bg-[color:var(--surface)] text-muted-foreground hover:border-[color:var(--ink)]/25 hover:text-[color:var(--ink)]",
                    )}
                  >
                    {option.label}
                    <span className="tabular-nums text-[color:var(--muted-foreground)]">
                      {counts[option.value]}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
        <ConsoleTable label="Open reports" minTableWidth="900px">
          <ConsoleTableHead>
            <tr>
              <ConsoleTh>Reported</ConsoleTh>
              <ConsoleTh>Target</ConsoleTh>
              <ConsoleTh>Reason</ConsoleTh>
              <ConsoleTh>Details</ConsoleTh>
              <ConsoleTh>Reporter</ConsoleTh>
              <ConsoleTh align="right">Actions</ConsoleTh>
            </tr>
          </ConsoleTableHead>
          <ConsoleTableBody>
            {reportsQuery.isLoading ? (
              <ConsoleTableSkeletonRows columns={6} />
            ) : isError ? (
              <ReportsErrorRow
                colSpan={6}
                title="Open reports"
                retrying={reportsQuery.isFetching}
                onRetry={() => void reportsQuery.refetch()}
              />
            ) : open.length === 0 ? (
              <ConsoleTableEmpty
                colSpan={6}
                icon={Flag}
                title="No open reports"
                description="New reports from the report buttons land here."
              />
            ) : visibleOpen.length === 0 ? (
              <ConsoleTableEmpty
                colSpan={6}
                icon={Flag}
                title={openFilter === "urgent" ? "No urgent reports" : "No standard reports"}
                description="The rest of the queue is still waiting under All."
                action={
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setOpenFilter("all")}
                  >
                    Show all open reports
                  </Button>
                }
              />
            ) : (
              visibleOpen.map((row) => (
                <ReportRowView
                  key={row.id}
                  row={row}
                  busy={resolvingId === row.id}
                  onAct={(action) => setPending({ row, action })}
                />
              ))
            )}
          </ConsoleTableBody>
        </ConsoleTable>
      </section>

      {!isError && resolved.length > 0 ? (
        <section className="mt-8">
          <h3 className="pb-3 text-sm font-semibold tracking-tight">
            Resolved ({resolved.length})
          </h3>
          <ConsoleTable label="Resolved reports" minTableWidth="900px">
            <ConsoleTableHead>
              <tr>
                <ConsoleTh>Reported</ConsoleTh>
                <ConsoleTh>Target</ConsoleTh>
                <ConsoleTh>Reason</ConsoleTh>
                <ConsoleTh>Reporter</ConsoleTh>
                <ConsoleTh>Status</ConsoleTh>
              </tr>
            </ConsoleTableHead>
            <ConsoleTableBody>
              {resolved.map((row) => (
                <tr key={row.id}>
                  <ConsoleTd className="whitespace-nowrap text-xs text-muted-foreground">
                    {new Date(row.created_at).toLocaleString()}
                  </ConsoleTd>
                  <ConsoleRowHeader className="text-xs">
                    <span className="font-semibold">
                      {TARGET_LABELS[row.target_type] ?? row.target_type}
                    </span>
                    {row.target_label ? (
                      <span className="block max-w-[200px] truncate text-muted-foreground">
                        {row.target_label}
                      </span>
                    ) : null}
                  </ConsoleRowHeader>
                  <ConsoleTd className="text-xs">
                    {REASON_LABELS[row.reason] ?? row.reason}
                  </ConsoleTd>
                  <ConsoleTd className="max-w-[220px] truncate text-xs text-muted-foreground">
                    {row.reporter_email ?? row.reporter_id}
                  </ConsoleTd>
                  <ConsoleTd>
                    <StatusPill status={row.status} />
                  </ConsoleTd>
                </tr>
              ))}
            </ConsoleTableBody>
          </ConsoleTable>
        </section>
      ) : null}

      {pending ? (
        <AlertDialog open onOpenChange={(open) => (!open ? setPending(null) : null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {pending.action === "uphold" ? "Uphold this report?" : "Reject this report?"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {pending.action === "uphold"
                  ? `The ${TARGET_LABELS[pending.row.target_type] ?? pending.row.target_type}${
                      pending.row.target_label ? ` "${pending.row.target_label}"` : ""
                    } is hidden for everyone, and a second uphold on this tutor pauses the card. This cannot be undone from this desk.`
                  : `The ${
                      TARGET_LABELS[pending.row.target_type] ?? pending.row.target_type
                    } stays visible and the report closes. The reporter is not notified.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setResolvingId(pending.row.id);
                  resolveMutation.mutate({ reportId: pending.row.id, action: pending.action });
                  setPending(null);
                }}
              >
                {pending.action === "uphold" ? "Uphold report" : "Reject report"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  );
}

function ReportRowView({
  row,
  busy,
  onAct,
}: {
  row: AdminReportRow;
  busy: boolean;
  onAct: (action: "uphold" | "reject") => void;
}) {
  const targetName = reportTargetName(row);

  return (
    <tr>
      <ConsoleTd
        className="whitespace-nowrap text-xs text-muted-foreground"
        title={new Date(row.created_at).toLocaleString()}
      >
        {formatPostedAgo(row.created_at)}
      </ConsoleTd>
      <ConsoleRowHeader className="text-xs">
        <span className="font-semibold">{TARGET_LABELS[row.target_type] ?? row.target_type}</span>
        {row.target_label ? (
          <span className="block max-w-[200px] truncate text-muted-foreground">
            {row.target_label}
          </span>
        ) : null}
      </ConsoleRowHeader>
      <ConsoleTd className="text-xs">{REASON_LABELS[row.reason] ?? row.reason}</ConsoleTd>
      <ConsoleTd className="max-w-[240px] text-xs text-muted-foreground">
        {row.note ? <span className="line-clamp-3">{row.note}</span> : "—"}
      </ConsoleTd>
      <ConsoleTd className="max-w-[220px] truncate text-xs text-muted-foreground">
        {row.reporter_email ?? row.reporter_id}
      </ConsoleTd>
      <ConsoleTd align="right">
        <div className="flex items-center justify-end gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="font-semibold"
            aria-label={`Reject report on ${targetName}`}
            disabled={busy}
            onClick={() => onAct("reject")}
          >
            Reject
          </Button>
          <Button
            type="button"
            variant="solid"
            color="blue"
            size="sm"
            className="font-semibold"
            aria-label={busy ? undefined : `Uphold report on ${targetName}`}
            disabled={busy}
            onClick={() => onAct("uphold")}
          >
            {busy ? "Working…" : "Uphold"}
          </Button>
          {isUrgentReport(row) && row.tutor_id ? (
            <EmergencySuspendMenu
              tutorId={row.tutor_id}
              reportId={row.id}
              targetName={targetName}
            />
          ) : null}
        </div>
      </ConsoleTd>
    </tr>
  );
}

/**
 * #782 §2.4: staff 1-click Freeze & Suspend (Emergency Suspend). Suspends the
 * account, unpublishes the card(s), hides live listings; audited and
 * reversible from Trust & Safety.
 *
 * The confirmation dialog owns its trigger, so the menu item activates that
 * trigger rather than nesting a button inside a menuitem.
 */
function EmergencySuspendMenu({
  tutorId,
  reportId,
  targetName,
}: {
  tutorId: string;
  reportId: string;
  targetName: string;
}) {
  const queryClient = useQueryClient();
  // The row menu owns the trigger, so the confirm dialog runs controlled.
  const [freezeOpen, setFreezeOpen] = useState(false);
  const suspend = useMutation({
    mutationFn: (note: string) => emergencySuspendAccount({ data: { tutorId, reportId, note } }),
    onSuccess: (res) => {
      toast.success(`Account frozen. ${res.hiddenListings} listing(s) hidden.`);
      void queryClient.invalidateQueries({ queryKey: ["admin", "reports"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "safety-quarantines"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Suspend failed."),
  });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`More actions for ${targetName}`}
            disabled={suspend.isPending}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="max-w-[14rem] truncate text-xs font-medium text-muted-foreground">
            {targetName}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="cursor-pointer text-xs text-destructive focus:bg-destructive/10 focus:text-destructive"
            disabled={suspend.isPending}
            onSelect={() => setFreezeOpen(true)}
          >
            <AlertTriangle className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
            Freeze and suspend
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FreezeAccountDialog
        open={freezeOpen}
        onOpenChange={setFreezeOpen}
        hideTrigger
        pending={suspend.isPending}
        onConfirm={(note) => suspend.mutate(note)}
      />
    </>
  );
}

/**
 * An outage must never read as "nothing to do", so load failures get a
 * destructive, left-aligned panel with a retry, not the muted empty state.
 */
function ReportsErrorRow({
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

function StatusPill({ status }: { status: string }) {
  const styles =
    status === "upheld"
      ? "border-[color:var(--ink)]/20 bg-muted text-[color:var(--ink)]"
      : "border-border bg-[color:var(--surface)] text-muted-foreground";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${styles}`}
    >
      {status === "upheld" ? "Upheld" : "Rejected"}
    </span>
  );
}
