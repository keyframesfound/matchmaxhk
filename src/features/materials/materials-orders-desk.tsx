import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Check,
  Download,
  Eye,
  MoreHorizontal,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ConsoleTable,
  ConsoleTableBody,
  ConsoleTableEmpty,
  ConsoleTableHead,
  ConsoleTableSkeletonRows,
  ConsoleRowHeader,
  ConsoleTh,
  ConsoleTd,
} from "@/components/ui/console-table";
import {
  listMaterialOrdersAdmin,
  markOrderPaid,
  releaseOrder,
  rejectOrder,
  getOrderScreenshotUrl,
  getDisputeEvidenceUrl,
  decideOrderDispute,
  type AdminOrderRow,
} from "@/features/materials/orders-desk.functions";
import {
  DISPUTE_RUBRIC_ITEMS,
  disputeReasonLabelKey,
  disputeRefundTarget,
  rubricComplete,
  rubricFindsSellerFault,
  validateDisputeRefundAmount,
  type DisputeRubric,
  type DisputeRubricItem,
} from "@/features/materials/lifecycle";

// Static locale map so the i18n guard sees every key.
const RUBRIC_LABEL_KEYS: Record<DisputeRubricItem, string> = {
  log_checked: "orders.desk_rubric_log_checked",
  matches_preview: "orders.desk_rubric_matches_preview",
  no_banned_content: "orders.desk_rubric_no_banned_content",
};
import {
  getGigOrderSourceUrl,
  listGigDeskOrders,
  listGhostStrikes,
  markGigOrderPaid,
  staffRefundGigOrder,
  type GigDeskOrder,
} from "@/features/gigs/gig-staff.functions";
import {
  DEFAULT_TURNAROUND_HOURS,
  gigCategoryLabelKey,
  gigDeliveryLabelKey,
} from "@/features/gigs/gig";

/**
 * #203 manual cashier queue on /admin/materials, split #328 into Notes and
 * Services. One row per order: reference, item, gross, status, screenshot
 * viewer, and the action ladder, notes keep mark-paid → release (or
 * reject); gig orders confirm FPS (→ in_fulfillment, the fail-safe clock
 * starts), show their fulfillment state (due date, past-due highlight,
 * parent refund request), and offer the staff refund (which ghost-strikes
 * past-due tutors server-side). The #328 sweep runs on every desk load via
 * listGigDeskOrders. No buyer contact is ever shown.
 */

type DeskTab = "all" | "notes" | "services";

/** What the FPS confirm dialog is marking paid: a notes order or a gig order. */
type FpsTarget = {
  kind: "notes" | "services";
  id: string;
  reference: string;
  item: string;
  amount: number;
};

const TAB_LABEL_KEYS: Record<DeskTab, string> = {
  all: "gigs.admin_desk_tab_all",
  notes: "gigs.admin_desk_tab_notes",
  services: "gigs.admin_desk_tab_services",
};

/** HKT timestamp for the fulfillment clock lines ("Due 19 Oct, 14:00"). */
function formatHkt(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-HK", {
    timeZone: "Asia/Hong_Kong",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function gigStatusChipClass(status: string): string {
  if (status === "delivered") {
    return "rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-700";
  }
  if (status === "in_fulfillment") {
    return "rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-bold text-amber-700";
  }
  if (status === "past_due") {
    return "rounded-md bg-rose-500/10 px-2 py-0.5 text-xs font-bold text-rose-700";
  }
  return "rounded-md bg-slate-500/10 px-2 py-0.5 text-xs font-medium text-muted-foreground";
}

/** #429: escrow-state chip for the notes rows. */
function notesStatusChipClass(status: string): string {
  if (status === "delivered" || status === "released") {
    return "rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-700";
  }
  if (status === "held" || status === "paid_held" || status === "delivered_held") {
    return "rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-bold text-amber-700";
  }
  if (status === "completed_released") {
    return "rounded-md bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-700";
  }
  if (status === "disputed_frozen") {
    return "rounded-md bg-rose-500/10 px-2 py-0.5 text-xs font-bold text-rose-700";
  }
  if (status === "refunded_from_hold") {
    return "rounded-md bg-rose-500/10 px-2 py-0.5 text-xs font-bold text-rose-700";
  }
  if (status === "awaiting_payment") {
    return "rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-bold text-amber-700";
  }
  return "rounded-md bg-slate-500/10 px-2 py-0.5 text-xs font-medium text-muted-foreground";
}

export function MaterialsOrdersDesk() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<DeskTab>("all");
  const [orderQuery, setOrderQuery] = useState("");
  // FPS confirmation lives in one dialog for both desks, never in a row.
  const [fpsTarget, setFpsTarget] = useState<FpsTarget | null>(null);
  const [fpsValue, setFpsValue] = useState("");
  const [rejectTarget, setRejectTarget] = useState<AdminOrderRow | null>(null);
  const [refundTarget, setRefundTarget] = useState<GigDeskOrder | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [strikeFilter, setStrikeFilter] = useState("");
  // #429 dispute decision dialog (notes orders).
  const [disputeTarget, setDisputeTarget] = useState<AdminOrderRow | null>(null);
  const [disputeAmount, setDisputeAmount] = useState("");
  // #783 §2.1: 3-point rubric answers + strike toggle for the open dispute.
  const [rubric, setRubric] = useState<DisputeRubric>({});
  const [recordStrike, setRecordStrike] = useState(false);
  const rubricDone = rubricComplete(rubric);
  const sellerFault = rubricFindsSellerFault(rubric);
  const refundAllowed = disputeTarget ? disputeRefundTarget(disputeTarget.status) !== null : false;

  const ordersQuery = useQuery({
    queryKey: ["admin", "material-orders"],
    queryFn: listMaterialOrdersAdmin,
  });

  // Loads the gig queue AND runs the #328 sweep server-side (lazy clock —
  // no cron dependency).
  const gigsQuery = useQuery({
    queryKey: ["admin", "gig-orders"],
    queryFn: listGigDeskOrders,
  });

  const strikesQuery = useQuery({
    queryKey: ["admin", "ghost-strikes"],
    queryFn: () => listGhostStrikes({ data: {} }),
  });

  // Surface what the sweep flipped, once per changed count.
  const sweptRef = useRef(0);
  useEffect(() => {
    const swept = gigsQuery.data?.swept ?? 0;
    if (swept > sweptRef.current) {
      toast.info(t("gigs.admin_desk_swept", { count: swept }));
    }
    sweptRef.current = Math.max(sweptRef.current, swept);
  }, [gigsQuery.data?.swept, t]);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["admin", "material-orders"] });
  const invalidateGigs = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "gig-orders"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "ghost-strikes"] });
  };

  const markPaidMutation = useMutation({
    mutationFn: (input: { orderId: string; fpsReference: string }) =>
      markOrderPaid({ data: input }),
    onSuccess: () => {
      toast.success("Marked paid.");
      setFpsTarget(null);
      setFpsValue("");
      void invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed."),
  });

  const releaseMutation = useMutation({
    mutationFn: (orderId: string) => releaseOrder({ data: { orderId } }),
    onSuccess: () => {
      toast.success("Released, the buyer can download now.");
      void invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Release failed."),
  });

  const rejectMutation = useMutation({
    mutationFn: (input: { orderId: string; reason: string }) => rejectOrder({ data: input }),
    onSuccess: () => {
      toast.success("Order rejected, the buyer can re-pay.");
      setRejectTarget(null);
      void invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed."),
  });

  const screenshotMutation = useMutation({
    mutationFn: (orderId: string) => getOrderScreenshotUrl({ data: { orderId } }),
    onSuccess: (result) => window.open(result.signedUrl, "_blank", "noopener"),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No screenshot attached."),
  });

  // #429: staff opens the buyer's dispute evidence (private bucket, signed).
  const disputeEvidenceMutation = useMutation({
    mutationFn: (orderId: string) => getDisputeEvidenceUrl({ data: { orderId } }),
    onSuccess: (result) => window.open(result.signedUrl, "_blank", "noopener"),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No evidence attached."),
  });

  // #429: staff decision on an open dispute — refund (full or partial, FROM
  // THE HOLD only) or reject (releases the hold normally).
  const decideDisputeMutation = useMutation({
    mutationFn: (input: {
      orderId: string;
      decision: "refund" | "reject";
      refundAmountHkd?: number;
      rubric: DisputeRubric;
      recordStrike: boolean;
    }) => decideOrderDispute({ data: input }),
    onSuccess: (result, variables) => {
      toast.success(
        variables.decision === "refund"
          ? t("orders.desk_dispute_decided_refund")
          : t("orders.desk_dispute_decided_reject"),
      );
      if (result.strikeCount != null) {
        toast.message(t("orders.desk_rubric_strike_recorded", { count: result.strikeCount }));
      }
      setDisputeTarget(null);
      void invalidate();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Decision failed."),
  });

  // #328 file_back (grok re-review 2026-10-17): staff can open the buyer's
  // uploaded source document, not just see that one exists.
  const sourceMutation = useMutation({
    mutationFn: (orderId: string) => getGigOrderSourceUrl({ data: { orderId } }),
    onSuccess: (result) => window.open(result.signedUrl, "_blank", "noopener"),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "No source file attached."),
  });

  // #328: staff confirm FPS on a gig order, awaiting_payment jumps to
  // in_fulfillment and the tutor's turnaround clock starts.
  const markGigPaidMutation = useMutation({
    mutationFn: (input: { orderId: string; fpsReference: string }) =>
      markGigOrderPaid({ data: input }),
    onSuccess: () => {
      toast.success(t("gigs.admin_desk_marked_paid"));
      setFpsTarget(null);
      setFpsValue("");
      void invalidateGigs();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Failed."),
  });

  // #328: staff refund at any pre-refunded gig stage; past-due refunds
  // ghost-strike the tutor server-side.
  const gigRefundMutation = useMutation({
    mutationFn: (input: { orderId: string; reason: string }) =>
      staffRefundGigOrder({ data: input }),
    onSuccess: () => {
      toast.success(t("gigs.admin_desk_refunded"));
      setRefundTarget(null);
      setRefundReason("");
      void invalidateGigs();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Refund failed."),
  });

  const orders = ordersQuery.data ?? [];
  const pending = orders.filter(
    (o) => o.status === "awaiting_payment" || o.status === "paid",
  ).length;
  const gigs = gigsQuery.data?.orders ?? [];
  const gigPending = gigs.filter((g) => g.status === "awaiting_payment").length;
  const counts: Record<DeskTab, number> = {
    all: orders.length + gigs.length,
    notes: orders.length,
    services: gigs.length,
  };
  const showNotes = tab === "all" || tab === "notes";
  const showServices = tab === "all" || tab === "services";

  // One search over both desks: reference, item and tutor. Notes rows carry
  // the FPS reference; gigs rows carry the tutor id until a name is joined.
  const orderNeedle = orderQuery.trim().toLowerCase();
  const matchesOrder = (...parts: Array<string | null | undefined>) =>
    !orderNeedle || parts.filter(Boolean).join(" ").toLowerCase().includes(orderNeedle);
  const filteredNotes = orders.filter((order) =>
    matchesOrder(order.reference, order.material_title, order.fps_reference),
  );
  const filteredGigs = gigs.filter((order) =>
    matchesOrder(order.reference, order.listingTitle, order.tutorId),
  );
  const filteredCount =
    (showNotes ? filteredNotes.length : 0) + (showServices ? filteredGigs.length : 0);
  const hasError = (showNotes && ordersQuery.isError) || (showServices && gigsQuery.isError);
  const isLoading = (showNotes && ordersQuery.isLoading) || (showServices && gigsQuery.isLoading);
  const emptyTitle =
    tab === "notes"
      ? "No notes orders yet"
      : tab === "services"
        ? "No services orders yet"
        : "No orders yet";
  const emptyDescription =
    tab === "notes"
      ? "Paid notes orders appear here after a buyer transfers."
      : tab === "services"
        ? "Gig orders appear here after a buyer requests one."
        : "Notes and gig orders appear here after a buyer pays.";

  const strikes = strikesQuery.data ?? [];
  const needle = strikeFilter.trim().toLowerCase();
  const filteredStrikes = needle
    ? strikes.filter((strike) =>
        `${strike.tutorName ?? ""} ${strike.tutorCode ?? ""} ${strike.orderReference ?? ""}`
          .toLowerCase()
          .includes(needle),
      )
    : strikes;

  const gigTurnaroundLabel = (order: GigDeskOrder): string => {
    if (order.turnaroundNote) return order.turnaroundNote;
    return t("gigs.admin_turnaround_hours", {
      hours: order.turnaroundHours ?? DEFAULT_TURNAROUND_HOURS,
    });
  };

  // One FPS dialog serves both desks; only the matching mutation is pending.
  const fpsPending =
    fpsTarget?.kind === "services" ? markGigPaidMutation.isPending : markPaidMutation.isPending;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold">Orders</h3>
        <p className="text-sm text-[color:var(--ink)]/65">
          {pending + gigPending > 0
            ? t("gigs.admin_desk_awaiting", { count: pending + gigPending })
            : t("gigs.admin_desk_none_waiting")}
        </p>
      </div>

      {/* Notes / Services split (#328): same table, two fulfilment worlds. */}
      <div
        className="flex flex-wrap items-center gap-1"
        role="tablist"
        aria-label={t("gigs.admin_desk_tablist_label")}
      >
        {(Object.keys(TAB_LABEL_KEYS) as DeskTab[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={
              tab === key
                ? "rounded-md border border-border bg-muted px-3 py-1 text-xs font-bold"
                : "rounded-md border border-transparent px-3 py-1 text-xs font-bold text-[color:var(--ink)]/60 hover:bg-muted/60"
            }
          >
            {t(TAB_LABEL_KEYS[key])}
            {counts[key] > 0 ? ` (${counts[key]})` : ""}
          </button>
        ))}
      </div>

      {/* Search rides above the table, one field for both desks. */}
      <div className="flex flex-wrap items-end justify-end gap-2">
        <div className="flex w-full items-center gap-1 sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[color:var(--ink)]/45"
              aria-hidden
            />
            <Label htmlFor="order-search" className="sr-only">
              Search orders
            </Label>
            <Input
              id="order-search"
              value={orderQuery}
              onChange={(event) => setOrderQuery(event.target.value)}
              placeholder="Search reference, item or tutor"
              className="h-9 pl-9 text-sm"
            />
          </div>
          {orderQuery ? (
            <Button variant="ghost" size="sm" onClick={() => setOrderQuery("")}>
              <X className="h-4 w-4" aria-hidden />
              {t("help.clear_search")}
            </Button>
          ) : null}
        </div>
      </div>

      <ConsoleTable label="Orders">
        <ConsoleTableHead>
          <ConsoleTh className="w-[12%]">Reference</ConsoleTh>
          <ConsoleTh className="w-[26%]">Item</ConsoleTh>
          <ConsoleTh align="right">Amount</ConsoleTh>
          <ConsoleTh>Status</ConsoleTh>
          <ConsoleTh align="right" className="w-[24%]">
            Actions
          </ConsoleTh>
        </ConsoleTableHead>
        <ConsoleTableBody>
          {isLoading ? (
            <ConsoleTableSkeletonRows columns={5} />
          ) : hasError ? (
            <ConsoleTableEmpty
              colSpan={5}
              icon={AlertTriangle}
              title="Could not load orders"
              description="The queue did not load. Check your connection and try again."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void ordersQuery.refetch();
                    void gigsQuery.refetch();
                  }}
                >
                  Try again
                </Button>
              }
            />
          ) : orderNeedle && filteredCount === 0 ? (
            <ConsoleTableEmpty
              colSpan={5}
              icon={Search}
              title={`No orders match “${orderQuery.trim()}”`}
              description="Try a reference, item or tutor."
              action={
                <Button variant="outline" size="sm" onClick={() => setOrderQuery("")}>
                  {t("help.clear_search")}
                </Button>
              }
            />
          ) : filteredCount === 0 ? (
            <ConsoleTableEmpty colSpan={5} title={emptyTitle} description={emptyDescription} />
          ) : (
            <>
              {showNotes &&
                filteredNotes.map((order: AdminOrderRow) => (
                  <tr key={order.id} className="border-b border-border/60">
                    <ConsoleRowHeader className="font-mono text-xs">
                      {order.reference || "—"}
                    </ConsoleRowHeader>
                    <ConsoleTd className="max-w-[16rem] truncate">{order.material_title}</ConsoleTd>
                    <ConsoleTd align="numeric">HK$${Number(order.gross_hkd).toFixed(0)}</ConsoleTd>
                    <ConsoleTd>
                      <span className={notesStatusChipClass(order.status)}>
                        {order.status.replace(/_/g, " ")}
                      </span>
                      {order.status === "held" && order.hold_until && (
                        <>
                          <span className="mt-1 block text-xs text-[color:var(--ink)]/65">
                            {t("orders.desk_hold_until", { date: formatHkt(order.hold_until) })}
                          </span>
                          <span className="mt-0.5 block text-xs font-bold text-amber-700">
                            {t("orders.desk_not_payable")}
                          </span>
                        </>
                      )}
                      {order.status === "released" && (
                        <span className="mt-1 block text-xs font-bold text-emerald-700">
                          {t("orders.desk_payable")}
                        </span>
                      )}
                      {order.status === "refunded_from_hold" && order.refund_amount != null && (
                        <span className="mt-1 block text-xs font-bold text-rose-700">
                          {t("orders.desk_refunded_amount", {
                            amount: Number(order.refund_amount).toFixed(0),
                          })}
                        </span>
                      )}
                      {(order.dispute_status === "open" ||
                        order.dispute_status === "seller_responded") && (
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-rose-700">
                          <AlertTriangle className="h-3 w-3" aria-hidden />
                          {order.dispute_status === "seller_responded"
                            ? "Seller replied · 賣家已回覆"
                            : t("orders.desk_dispute_badge")}
                          {order.dispute_seller_reply_due_at && order.dispute_status === "open" ? (
                            <span
                              className={
                                Date.parse(order.dispute_seller_reply_due_at) < Date.now()
                                  ? "font-semibold text-rose-800 underline"
                                  : "font-medium text-[color:var(--ink)]/60"
                              }
                            >
                              Reply due{" "}
                              {new Date(order.dispute_seller_reply_due_at).toLocaleString("en-HK")}{" "}
                              · 回覆期限
                            </span>
                          ) : null}
                        </span>
                      )}
                      {order.dispute_status === "rejected" && (
                        <span className="mt-1 block text-xs text-[color:var(--ink)]/55">
                          {t("orders.desk_dispute_rejected_note")}
                        </span>
                      )}
                    </ConsoleTd>
                    <ConsoleTd align="right">
                      <div className="flex items-center justify-end gap-1">
                        {(order.dispute_status === "open" ||
                          order.dispute_status === "seller_responded") && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setDisputeAmount(Number(order.gross_hkd).toFixed(2));
                              setRubric({});
                              setRecordStrike(false);
                              setDisputeTarget(order);
                            }}
                          >
                            <AlertTriangle className="mr-1 h-4 w-4" aria-hidden />
                            {t("orders.desk_dispute_review")}
                          </Button>
                        )}
                        {order.dispute_status !== "open" &&
                          order.dispute_status !== "seller_responded" &&
                          order.status === "awaiting_payment" && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setFpsValue("");
                                setFpsTarget({
                                  kind: "notes",
                                  id: order.id,
                                  reference: order.reference || order.id.slice(0, 8),
                                  item: order.material_title || "Notes order",
                                  amount: Number(order.gross_hkd),
                                });
                              }}
                            >
                              <Check className="mr-1 h-4 w-4" aria-hidden />
                              {t("sor.admin_mark_paid")}
                            </Button>
                          )}
                        {(order.status === "paid" || order.status === "stamp_failed") && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => releaseMutation.mutate(order.id)}
                            disabled={
                              releaseMutation.isPending && releaseMutation.variables !== order.id
                            }
                            loading={
                              releaseMutation.isPending && releaseMutation.variables === order.id
                            }
                          >
                            {releaseMutation.isPending &&
                            releaseMutation.variables === order.id ? null : (
                              <Check className="h-4 w-4" aria-hidden />
                            )}
                            {t("orders.desk_release")}
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`More actions for ${order.reference || "this order"}`}
                            >
                              <MoreHorizontal className="h-4 w-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem
                              className="cursor-pointer text-xs"
                              disabled={!order.has_screenshot}
                              onClick={() => screenshotMutation.mutate(order.id)}
                            >
                              <Eye className="mr-2 h-4 w-4" aria-hidden />
                              {t("gigs.admin_desk_view_screenshot")}
                            </DropdownMenuItem>
                            {order.status === "awaiting_payment" && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="cursor-pointer text-xs text-destructive focus:bg-destructive/10 focus:text-destructive"
                                  onClick={() => setRejectTarget(order)}
                                >
                                  <X className="mr-2 h-4 w-4" aria-hidden />
                                  {t("gigs.admin_desk_reject_order")}
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </ConsoleTd>
                  </tr>
                ))}
              {showServices &&
                filteredGigs.map((order) => (
                  <tr
                    key={order.id}
                    className={
                      order.status === "past_due"
                        ? "border-b border-border/60 bg-rose-500/5"
                        : "border-b border-border/60"
                    }
                  >
                    <ConsoleRowHeader className="font-mono text-xs">
                      {order.reference || "—"}
                    </ConsoleRowHeader>
                    <ConsoleTd className="max-w-[16rem]">
                      <span className="block truncate font-semibold text-[color:var(--ink)]">
                        {order.listingTitle}
                      </span>
                      <span className="block truncate text-xs text-[color:var(--ink)]/55">
                        {t(gigCategoryLabelKey(order.gigCategory ?? "other"))}
                        {" · "}
                        {t(gigDeliveryLabelKey(order.gigDeliveryType ?? "file_back"))}
                        {" · "}
                        {gigTurnaroundLabel(order)}
                      </span>
                    </ConsoleTd>
                    <ConsoleTd align="numeric">HK$${Number(order.grossHkd).toFixed(0)}</ConsoleTd>
                    <ConsoleTd>
                      <span className={gigStatusChipClass(order.status)}>
                        {order.status === "past_due"
                          ? t("gigs.admin_desk_past_due")
                          : order.status.replace(/_/g, " ")}
                      </span>
                      {order.status === "in_fulfillment" && order.fulfillmentDueAt && (
                        <span className="mt-1 block text-xs text-[color:var(--ink)]/65">
                          {t("gigs.admin_desk_due", { date: formatHkt(order.fulfillmentDueAt) })}
                        </span>
                      )}
                      {order.refundRequestedAt && (
                        <span className="mt-1 block text-xs font-bold text-rose-700">
                          {t("gigs.admin_desk_refund_requested", {
                            date: formatHkt(order.refundRequestedAt),
                          })}
                        </span>
                      )}
                      {order.status === "delivered" &&
                        order.gigDeliveryType === "file_back" &&
                        order.deliveredFilePath && (
                          <span className="mt-1 block truncate font-mono text-xs text-[color:var(--ink)]/55">
                            {t("gigs.admin_desk_return_file", { path: order.deliveredFilePath })}
                          </span>
                        )}
                      {order.completionNote && (
                        <span className="mt-1 block truncate text-xs text-[color:var(--ink)]/55">
                          {t("gigs.admin_desk_completion_note")}: {order.completionNote}
                        </span>
                      )}
                    </ConsoleTd>
                    <ConsoleTd align="right">
                      <div className="flex items-center justify-end gap-1">
                        {order.status === "awaiting_payment" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setFpsValue("");
                              setFpsTarget({
                                kind: "services",
                                id: order.id,
                                reference: order.reference || order.id.slice(0, 8),
                                item: order.listingTitle || "Gig order",
                                amount: Number(order.grossHkd),
                              });
                            }}
                          >
                            <Check className="mr-1 h-4 w-4" aria-hidden />
                            {t("sor.admin_mark_paid")}
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`More actions for ${order.reference || "this order"}`}
                            >
                              <MoreHorizontal className="h-4 w-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem
                              className="cursor-pointer text-xs"
                              disabled={!order.hasScreenshot}
                              onClick={() => screenshotMutation.mutate(order.id)}
                            >
                              <Eye className="mr-2 h-4 w-4" aria-hidden />
                              {t("gigs.admin_desk_view_screenshot")}
                            </DropdownMenuItem>
                            {order.gigDeliveryType === "file_back" && (
                              <DropdownMenuItem
                                className="cursor-pointer text-xs"
                                disabled={
                                  !order.buyerSourcePath ||
                                  (sourceMutation.isPending &&
                                    sourceMutation.variables !== order.id)
                                }
                                onClick={() => sourceMutation.mutate(order.id)}
                              >
                                <Download className="mr-2 h-4 w-4" aria-hidden />
                                {t("gigs.admin_desk_view_source")}
                              </DropdownMenuItem>
                            )}
                            {(order.status === "in_fulfillment" ||
                              order.status === "past_due" ||
                              order.status === "delivered") && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="cursor-pointer text-xs text-destructive focus:bg-destructive/10 focus:text-destructive"
                                  onClick={() => {
                                    setRefundReason("");
                                    setRefundTarget(order);
                                  }}
                                >
                                  <Undo2 className="mr-2 h-4 w-4" aria-hidden />
                                  {t("gigs.admin_desk_refund_button")}
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </ConsoleTd>
                  </tr>
                ))}
            </>
          )}
        </ConsoleTableBody>
      </ConsoleTable>

      {/* ---------------------------------------------------------------
          #328 ghost-strike ledger: staff/ops visibility only. Populated by
          staff refunds of past-due orders; never shown on the public card.
      ---------------------------------------------------------------- */}
      <div className="mt-6 space-y-2 rounded-md border border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold">{t("gigs.admin_strikes_title")}</h4>
          <Label htmlFor="ghost-strike-filter" className="sr-only">
            {t("gigs.admin_strikes_filter_label")}
          </Label>
          <Input
            id="ghost-strike-filter"
            value={strikeFilter}
            onChange={(event) => setStrikeFilter(event.target.value)}
            placeholder={t("gigs.admin_strikes_filter_label")}
            className="h-8 w-52 text-xs"
          />
        </div>
        {filteredStrikes.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("gigs.admin_strikes_empty")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {filteredStrikes.map((strike) => (
              <li
                key={strike.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-xs"
              >
                <span className="font-medium text-[color:var(--ink)]">
                  {strike.tutorName ?? strike.tutorId.slice(0, 8)}
                  {strike.tutorCode ? ` (${strike.tutorCode})` : ""}
                </span>
                <span className="font-mono text-[color:var(--ink)]/65">
                  {strike.orderReference ?? strike.orderId.slice(0, 8)}
                </span>
                <span className="max-w-[20rem] flex-1 truncate text-[color:var(--ink)]/65">
                  {strike.reason}
                </span>
                <span className="text-[color:var(--ink)]/45">{formatHkt(strike.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Staff refund dialog (#328): reason is required; a past-due refund
          ghost-strikes the tutor server-side. */}
      <Dialog
        open={Boolean(refundTarget)}
        onOpenChange={(open) => {
          if (!open) setRefundTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("gigs.admin_desk_refund_title")}</DialogTitle>
            <DialogDescription>
              {refundTarget?.reference || ""} · {refundTarget?.listingTitle || ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="gig-refund-reason">{t("gigs.admin_desk_refund_reason_label")}</Label>
            <Input
              id="gig-refund-reason"
              value={refundReason}
              onChange={(event) => setRefundReason(event.target.value)}
              maxLength={400}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefundTarget(null)}>
              {t("gigs.admin_desk_cancel")}
            </Button>
            <Button
              className="font-bold"
              disabled={refundReason.trim().length < 3 || gigRefundMutation.isPending}
              loading={gigRefundMutation.isPending}
              onClick={() =>
                refundTarget &&
                gigRefundMutation.mutate({
                  orderId: refundTarget.id,
                  reason: refundReason.trim(),
                })
              }
            >
              {t("gigs.admin_desk_refund_confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ---------------------------------------------------------------
          #429 dispute decision dialog: approve a refund FROM THE HOLD (full
          or partial — amount validated 0 < partial < gross) or reject,
          which releases the hold normally. The seller gets the remainder on
          the normal monthly payout run; MatchMax never pays from corporate
          cash.
      ---------------------------------------------------------------- */}
      <Dialog
        open={Boolean(disputeTarget)}
        onOpenChange={(open) => {
          if (!open) setDisputeTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("orders.desk_dispute_title")}</DialogTitle>
            <DialogDescription>
              {disputeTarget?.reference || ""} · {disputeTarget?.material_title || ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {t("orders.desk_dispute_reason_label")}
              </p>
              <p className="font-semibold">
                {disputeTarget?.dispute_reason
                  ? t(disputeReasonLabelKey(disputeTarget.dispute_reason))
                  : "—"}
              </p>
            </div>
            {disputeTarget?.dispute_detail ? (
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("orders.desk_dispute_detail_label")}
                </p>
                <p className="whitespace-pre-line text-[color:var(--ink)]/80">
                  {disputeTarget.dispute_detail}
                </p>
              </div>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              disabled={!disputeTarget?.has_dispute_evidence || disputeEvidenceMutation.isPending}
              onClick={() => disputeTarget && disputeEvidenceMutation.mutate(disputeTarget.id)}
            >
              <Eye className="mr-2 h-4 w-4" aria-hidden />
              {t("orders.desk_dispute_evidence")}
            </Button>
            <fieldset className="space-y-2 rounded-lg border border-[color:var(--ink)]/10 p-3">
              <legend className="px-1 text-xs font-semibold">
                {t("orders.desk_rubric_title")}
              </legend>
              {DISPUTE_RUBRIC_ITEMS.map((item) => (
                <div key={item} className="flex items-center justify-between gap-2">
                  <span className="text-sm">{t(RUBRIC_LABEL_KEYS[item])}</span>
                  <div
                    className="flex shrink-0 gap-1"
                    role="radiogroup"
                    aria-label={t(RUBRIC_LABEL_KEYS[item])}
                  >
                    {(["pass", "fail"] as const).map((answer) => (
                      <Button
                        key={answer}
                        type="button"
                        size="sm"
                        role="radio"
                        aria-checked={rubric[item] === answer}
                        variant={
                          rubric[item] === answer
                            ? answer === "fail"
                              ? "destructive"
                              : "default"
                            : "outline"
                        }
                        onClick={() => {
                          const next = { ...rubric, [item]: answer };
                          setRubric(next);
                          setRecordStrike(rubricFindsSellerFault(next));
                        }}
                      >
                        {answer === "pass"
                          ? t("orders.desk_rubric_pass")
                          : t("orders.desk_rubric_fail")}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
              {rubricDone ? (
                <p className="text-xs text-muted-foreground">
                  {sellerFault
                    ? t("orders.desk_rubric_seller_fault")
                    : t("orders.desk_rubric_all_pass")}
                </p>
              ) : null}
              {sellerFault ? (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={recordStrike}
                    onChange={(event) => setRecordStrike(event.target.checked)}
                  />
                  {t("orders.desk_rubric_record_strike")}
                </label>
              ) : null}
            </fieldset>
            {!refundAllowed ? (
              <p className="rounded-lg bg-[color:var(--ink)]/5 p-2 text-xs">
                {t("orders.desk_rubric_refund_locked")}
              </p>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="dispute-amount">{t("orders.desk_dispute_amount_label")}</Label>
              <Input
                id="dispute-amount"
                type="number"
                min={0}
                step="0.01"
                value={disputeAmount}
                onChange={(event) => setDisputeAmount(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t("orders.desk_dispute_amount_hint", {
                  gross: disputeTarget ? Number(disputeTarget.gross_hkd).toFixed(2) : "",
                })}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisputeTarget(null)}>
              {t("gigs.admin_desk_cancel")}
            </Button>
            <Button
              variant="outline"
              disabled={decideDisputeMutation.isPending || !rubricDone}
              onClick={() =>
                disputeTarget &&
                decideDisputeMutation.mutate({
                  orderId: disputeTarget.id,
                  decision: "reject",
                  rubric,
                  recordStrike: false,
                })
              }
            >
              {t("orders.desk_dispute_reject")}
            </Button>
            <Button
              className="font-bold"
              disabled={
                decideDisputeMutation.isPending ||
                !rubricDone ||
                !refundAllowed ||
                (() => {
                  if (!disputeTarget) return true;
                  const amount = Number(disputeAmount);
                  if (!Number.isFinite(amount)) return true;
                  return (
                    validateDisputeRefundAmount(amount, Number(disputeTarget.gross_hkd)) !== null
                  );
                })()
              }
              loading={decideDisputeMutation.isPending}
              onClick={() =>
                disputeTarget &&
                decideDisputeMutation.mutate({
                  orderId: disputeTarget.id,
                  decision: "refund",
                  refundAmountHkd: Number(Number(disputeAmount).toFixed(2)),
                  rubric,
                  recordStrike: sellerFault && recordStrike,
                })
              }
            >
              {t("orders.desk_dispute_approve")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* FPS confirm: marking an order paid always requires the transfer
          reference, so the entry lives here and never inside a row. */}
      <Dialog
        open={Boolean(fpsTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setFpsTarget(null);
            setFpsValue("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("sor.admin_mark_paid")}</DialogTitle>
            <DialogDescription>
              {fpsTarget
                ? `${fpsTarget.reference} · ${fpsTarget.item} · HK$${fpsTarget.amount.toFixed(2)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="fps-reference">{t("sor.admin_fps_placeholder")}</Label>
            <Input
              id="fps-reference"
              value={fpsValue}
              onChange={(event) => setFpsValue(event.target.value)}
              placeholder={t("sor.admin_fps_placeholder")}
              maxLength={64}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setFpsTarget(null);
                setFpsValue("");
              }}
            >
              {t("gigs.admin_desk_cancel")}
            </Button>
            <Button
              className="font-bold"
              disabled={fpsValue.trim().length < 3 || fpsPending}
              loading={fpsPending}
              onClick={() => {
                if (!fpsTarget) return;
                const fpsReference = fpsValue.trim();
                if (fpsTarget.kind === "services") {
                  markGigPaidMutation.mutate({ orderId: fpsTarget.id, fpsReference });
                } else {
                  markPaidMutation.mutate({ orderId: fpsTarget.id, fpsReference });
                }
              }}
            >
              {t("sor.admin_mark_paid")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject confirm: awaiting-payment notes orders only. Same reason the
          inline button passed before; the buyer can re-pay. */}
      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("gigs.admin_desk_reject_order")}</DialogTitle>
            <DialogDescription>
              {rejectTarget
                ? `${rejectTarget.reference || rejectTarget.id.slice(0, 8)} · ${rejectTarget.material_title} · HK$${Number(rejectTarget.gross_hkd).toFixed(0)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              {t("gigs.admin_desk_cancel")}
            </Button>
            <Button
              variant="destructive"
              disabled={rejectMutation.isPending}
              loading={rejectMutation.isPending}
              onClick={() =>
                rejectTarget &&
                rejectMutation.mutate({
                  orderId: rejectTarget.id,
                  reason: "Payment could not be verified.",
                })
              }
            >
              {t("gigs.admin_review_reject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
