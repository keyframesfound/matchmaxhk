import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CircleDashed,
  Download,
  Loader2,
  MessageCircle,
  PlayCircle,
  Receipt,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/features/auth/useAuth";
import {
  getMyOrder,
  uploadPaymentScreenshot,
  getOrderWhatsAppUrl,
  type MyOrder,
} from "@/features/materials/checkout.functions";
import { getOwnedMaterialUrl } from "@/features/materials/orders.functions";
import { confirmOrderReceived, openOrderDispute } from "@/features/materials/escrow.functions";
import {
  DISPUTE_REASONS,
  canOpenDispute,
  disputeReasonLabelKey,
} from "@/features/materials/lifecycle";
import { gigTimelineSteps } from "@/features/gigs/gig";
import { GigOrderPanels } from "@/features/gigs/gig-order-view";
import { ReportMenuButton } from "@/features/reports/report-button";
import { startStripeCheckout } from "@/features/materials/stripe-checkout.functions";
import { NOTES_OPTION_A_LIVE } from "@/features/materials/marketplace-policy";
import { orderGrantsAccess } from "@/features/materials/lifecycle";

/**
 * #203 checkout + order status page. Manual cashier: the parent sees the
 * order reference and MatchMax FPS instructions, attaches an optional
 * screenshot, and taps the purchase button, which opens WhatsApp with a
 * prefilled message stating what they are buying (Ryan, 2026-10-11). Staff
 * mark the payment; the status timeline flips to delivered and Download
 * appears (10-minute signed link, delivered orders only).
 */

export const Route = createFileRoute("/orders/$orderId")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Your order | MatchMax" }, { name: "robots", content: "noindex" }],
  }),
  component: OrderPage,
});

const WHATSAPP_FALLBACK = ""; // no number configured → the WhatsApp button hides

/**
 * Placeholder for the order fetch. It builds the real page frame at the real
 * heights (heading, reference card, status block, timeline, summary rail) so
 * the page does not jump when the order lands. It never states an order status:
 * the status timeline settles only when the server answers.
 */
function OrderPageSkeleton({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen flex-col bg-[color:var(--background)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <div role="status" aria-busy="true" aria-label={label}>
          <Skeleton className="h-8 w-64" />
          <Skeleton className="mt-1 h-5 w-32" />

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
            <section className="space-y-6">
              {/* Reference card: reference and amount label/value rows + hint. */}
              <div className="rounded-2xl border border-border bg-card p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-2">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-6 w-40" />
                  </div>
                  <div className="space-y-2">
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="h-6 w-20" />
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  <Skeleton className="h-4 w-full max-w-md" />
                  <Skeleton className="h-4 w-56" />
                </div>
              </div>

              {/* Next action (continue payment / delivery). */}
              <div className="space-y-3 rounded-2xl border border-border bg-card p-6">
                <Skeleton className="h-4 w-full max-w-sm" />
                <Skeleton className="h-11 w-full" />
              </div>

              {/* Status timeline rows. */}
              <div className="rounded-2xl border border-border bg-card p-6">
                <Skeleton className="h-6 w-28" />
                <div className="mt-4 space-y-3">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <div key={index} className="flex items-center gap-3">
                      <Skeleton className="h-6 w-6 rounded-full" />
                      <Skeleton className="h-4 w-48" />
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <aside className="space-y-4">
              <div className="rounded-2xl border border-border bg-card p-5">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="mt-2 h-5 w-4/5" />
                <div className="mt-3 space-y-2 border-t border-border pt-3">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
                <div className="mt-4 flex items-baseline justify-between gap-4 border-t border-border pt-3">
                  <Skeleton className="h-3 w-14" />
                  <Skeleton className="h-5 w-16" />
                </div>
              </div>
              <Skeleton className="h-11 w-full rounded-[var(--radius-control)]" />
            </aside>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function OrderPage() {
  const { orderId } = Route.useParams() as { orderId: string };
  const navigate = Route.useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  // #784 §2.1: back from Stripe Checkout. The webhook can land a few
  // seconds after the redirect, so poll briefly until delivery shows.
  const [fromCheckout] = useState(
    () => typeof window !== "undefined" && window.location.search.includes("checkout=success"),
  );
  const orderQuery = useQuery({
    queryKey: ["order", orderId, user?.id],
    queryFn: () => getMyOrder({ data: { orderId } }),
    enabled: Boolean(user),
    refetchInterval: (query) =>
      fromCheckout && (query.state.data as { action?: string } | undefined)?.action !== "download"
        ? 3000
        : false,
  });
  const continuePayment = useMutation({
    mutationFn: () => startStripeCheckout({ data: { orderId } }),
    onSuccess: (res) => {
      if ("alreadyPaid" in res) {
        void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
        return;
      }
      void navigate({ to: "/checkout", search: { order: orderId } });
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : t("notes_option_a.checkout_unavailable")),
  });

  const orderData = orderQuery.data;
  const whatsappQuery = useQuery({
    queryKey: [
      "order-whatsapp",
      orderData?.reference,
      orderData?.materialTitle,
      orderData?.grossHkd,
    ],
    queryFn: () =>
      getOrderWhatsAppUrl({
        data: {
          reference: orderData!.reference,
          title: orderData!.materialTitle,
          grossHkd: orderData!.grossHkd,
        },
      }),
    enabled: Boolean(orderData),
  });

  const screenshotMutation = useMutation({
    mutationFn: async (file: File) => {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error("Could not read the file."));
        reader.readAsDataURL(file);
      });
      const contentType =
        file.type === "image/png"
          ? "image/png"
          : file.type === "image/webp"
            ? "image/webp"
            : "image/jpeg";
      return uploadPaymentScreenshot({ data: { orderId, base64Data: base64, contentType } });
    },
    onSuccess: () => {
      toast.success(t("orders.screenshot_uploaded"));
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t("orders.screenshot_failed")),
    onSettled: () => setUploading(false),
  });

  const downloadMutation = useMutation({
    mutationFn: () => getOwnedMaterialUrl({ data: { materialId: order!.materialId } }),
    onSuccess: (result) => window.open(result.signedUrl, "_blank", "noopener"),
    onError: (error) => toast.error(error instanceof Error ? error.message : "Download failed."),
  });

  // #429: buyer taps "Received / No issue" — the held funds release early.
  const receivedMutation = useMutation({
    mutationFn: () => confirmOrderReceived({ data: { orderId } }),
    onSuccess: () => {
      toast.success(t("orders.received_done"));
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t("orders.update_failed")),
  });

  // #429: dispute form state + open mutation (evidence rides the same call,
  // same private bucket as the FPS proof).
  const [disputeDialogOpen, setDisputeDialogOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState<string>("");
  const [disputeDetail, setDisputeDetail] = useState("");
  const [disputeEvidence, setDisputeEvidence] = useState<File | null>(null);
  const [disputeUploading, setDisputeUploading] = useState(false);
  const disputeFileRef = useRef<HTMLInputElement>(null);

  const disputeMutation = useMutation({
    mutationFn: async (input: { reason: string; detail: string; file: File | null }) => {
      let base64Data: string | undefined;
      let contentType: "image/jpeg" | "image/png" | "image/webp" | undefined;
      if (input.file) {
        base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
          reader.onerror = () => reject(new Error("Could not read the file."));
          reader.readAsDataURL(input.file as File);
        });
        contentType =
          input.file.type === "image/png"
            ? "image/png"
            : input.file.type === "image/webp"
              ? "image/webp"
              : "image/jpeg";
      }
      return openOrderDispute({
        data: {
          orderId,
          reason: input.reason as (typeof DISPUTE_REASONS)[number],
          detail: input.detail,
          base64Data,
          contentType,
        },
      });
    },
    onSuccess: () => {
      toast.success(t("orders.dispute_submitted"));
      setDisputeDialogOpen(false);
      setDisputeReason("");
      setDisputeDetail("");
      setDisputeEvidence(null);
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t("orders.dispute_failed")),
    onSettled: () => setDisputeUploading(false),
  });

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col bg-[color:var(--background)]">
        <SiteHeader />
        <main className="mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-4">
          <p className="text-sm text-muted-foreground">{t("orders.sign_in_required")}</p>
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (orderQuery.isLoading || !orderData) {
    return <OrderPageSkeleton label={t("common.loading.content")} />;
  }

  const order: MyOrder = orderData;
  const buyUrl = whatsappQuery.data?.url ?? WHATSAPP_FALLBACK;
  // #328: gig orders run the service timeline (awaiting_payment ->
  // in_fulfillment -> delivered) instead of the notes stamping pipeline; the
  // shared reference card + FPS pay block below stay identical.
  const isGig = order.materialType === "gig";
  // #392: course and folder purchases open on the product page (lesson
  // embeds / child unlocks), there is no per-order file to download.
  const isShopProduct =
    order.materialType === "video_course" ||
    order.materialType === "general_course" ||
    order.materialType === "topic_folder";

  // #784 §2.1: a card order walks the Stripe escrow states, not the cashier's
  // paid → stamping → delivered → held → released. Delivery already happened
  // when it reads paid_held, so treat the card states as paid + delivered and
  // the hold as running; without this every step rendered unfinished on a
  // freshly paid order.
  const releasedLike = ["released", "refunded_from_hold", "completed_released"];
  const deliveredLike = [
    "delivered",
    "held",
    "paid_held",
    "delivered_held",
    "disputed_frozen",
  ].concat(releasedLike);
  const paidLike = ["stamping"].concat(deliveredLike);
  const holdRunning = ["held", "paid_held", "delivered_held", "disputed_frozen"];

  const steps: { key: string; done: boolean; current: boolean }[] = isGig
    ? gigTimelineSteps(order.status)
    : [
        {
          key: "orders.step_awaiting_payment",
          done: !["awaiting_payment", "rejected"].includes(order.status),
          current: order.status === "awaiting_payment",
        },
        {
          key: "orders.step_paid",
          done: paidLike.includes(order.status),
          current: order.status === "paid",
        },
        {
          key: "orders.step_stamping",
          done: deliveredLike.includes(order.status),
          current: order.status === "stamping",
        },
        {
          key: "orders.step_delivered",
          done: deliveredLike.includes(order.status),
          current: false,
        },
        {
          key: "orders.step_held",
          done: releasedLike.includes(order.status),
          current: holdRunning.includes(order.status),
        },
        {
          key: "orders.step_released",
          done: releasedLike.includes(order.status) && order.status !== "refunded_from_hold",
          current: false,
        },
      ];

  return (
    <div className="flex min-h-screen flex-col bg-[color:var(--background)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-medium tracking-normal">
          {orderGrantsAccess(order.status)
            ? isGig
              ? t("gigs.delivered_title")
              : t("orders.delivered_title")
            : t("orders.checkout_title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          <Link to="/account" className="text-[color:var(--brand-link)] hover:underline">
            {t("orders.back_to_account")}
          </Link>
        </p>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
          <section className="space-y-6">
            {/* Reference card */}
            <div className="rounded-2xl border border-border bg-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("orders.reference_label")}
                  </p>
                  <p className="font-mono text-xl font-bold tracking-wide">{order.reference}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("orders.amount_label")}
                  </p>
                  <p className="text-xl font-bold">
                    {t("notes.price", { amount: order.grossHkd })}
                  </p>
                </div>
              </div>
              {/* #784 §2.1: a card order is already paid, so the FPS cashier's
                  "send your payment" line would be wrong here. */}
              <p className="mt-3 text-sm text-muted-foreground">
                {NOTES_OPTION_A_LIVE && !isGig
                  ? t("notes_option_a.receipt_hint")
                  : t("orders.reference_hint")}
              </p>
            </div>

            {/* #328 gig fulfillment panels (in_fulfillment upload + due date,
                past_due refund, delivered completion note). */}
            {isGig && <GigOrderPanels order={order} />}

            {/* #784 §2.1: Stripe confirmation after Checkout. */}
            {fromCheckout ? (
              <p className="rounded-xl border border-success/40 bg-success/5 p-4 text-sm font-semibold">
                {order.action === "download"
                  ? t("notes_option_a.checkout_success")
                  : t("notes_option_a.checkout_confirming")}
              </p>
            ) : null}

            {/* #784 §2.1: once Option A is live, an unpaid order continues to
                Stripe; the public 20% FPS cashier is never shown. */}
            {NOTES_OPTION_A_LIVE && !isGig && order.action === "pay" && !fromCheckout ? (
              <div className="space-y-3 rounded-2xl border border-border bg-card p-6">
                <p className="text-sm text-muted-foreground">{t("notes_option_a.trust_callout")}</p>
                <Button
                  className="w-full font-bold"
                  loading={continuePayment.isPending}
                  onClick={() => continuePayment.mutate()}
                >
                  {t("notes_option_a.continue_payment")}
                </Button>
              </div>
            ) : null}

            {/* FPS instructions */}
            {!(NOTES_OPTION_A_LIVE && !isGig) && order.action === "pay" && (
              <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <Receipt className="h-4 w-4" aria-hidden />
                  {t("orders.fps_title")}
                </h2>
                <ol className="list-decimal space-y-2 pl-5 text-sm text-foreground/90">
                  <li>{t("orders.fps_step_1")}</li>
                  <li>{t("orders.fps_step_2", { reference: order.reference })}</li>
                  <li>{t("orders.fps_step_3")}</li>
                </ol>
                <div className="space-y-1.5">
                  <Label htmlFor="screenshot" className="text-sm font-medium">
                    {t("orders.screenshot_label")}
                  </Label>
                  <Input
                    id="screenshot"
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="h-11 cursor-pointer"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      if (file.size > 5 * 1024 * 1024) {
                        toast.error(t("orders.screenshot_too_large"));
                        return;
                      }
                      setUploading(true);
                      screenshotMutation.mutate(file);
                    }}
                  />
                  {uploading && (
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                      {t("orders.screenshot_uploading")}
                    </p>
                  )}
                  {order.hasScreenshot && !uploading && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-success">
                      <Check className="h-3.5 w-3.5" aria-hidden />
                      {t("orders.screenshot_attached")}
                    </p>
                  )}
                </div>
                {/* The purchase handoff (Ryan): WhatsApp opens with the order stated. */}
                <a
                  href={buyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-10 w-full items-center justify-center rounded-md bg-[#25D366] text-sm font-bold text-white transition-colors hover:bg-[#1EBE57]"
                >
                  <MessageCircle className="mr-2 h-4 w-4" aria-hidden />
                  {t("orders.pay_whatsapp_button")}
                </a>
                <p className="text-xs text-muted-foreground">{t("orders.sla_note")}</p>
              </div>
            )}

            {order.status === "rejected" && (
              <div className="flex items-start gap-3 rounded-2xl border border-[#F4212E]/30 bg-[#F4212E]/5 p-5 text-sm">
                <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
                <p>{t("orders.rejected_note")}</p>
              </div>
            )}

            {/* #709: the 48h/72h escrow-hold rule + held-funds refund boundary,
                surfaced on the post-purchase order/download page (the amber
                banner below is the order-specific countdown + early release). */}
            {!isGig && ["delivered", "held"].includes(order.status) && (
              <div className="space-y-2 rounded-2xl border border-border bg-card p-5">
                <h2 className="flex items-center gap-2 text-base font-bold">
                  <ShieldCheck className="h-4 w-4 text-success" aria-hidden />
                  {t("orders.protection_title")}
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {t("orders.protection_body")}
                </p>
              </div>
            )}
            {/* #709: zero-CAC upsell — convert the Notes buyer into a 1-on-1
                trial with the author via the normal match intake. Only the
                public tutor code rides the URL; no contact data is exposed. */}
            {!isGig &&
              order.materialType === "notes" &&
              order.action === "download" &&
              order.authorTutorCode && (
                <div className="space-y-3 rounded-2xl border border-border bg-[color:var(--surface-header)] p-5">
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {t("orders.trial_upsell_body", { code: order.authorTutorCode })}
                  </p>
                  <Button asChild variant="solid" color="blue" className="w-full font-bold">
                    <Link to="/case-request" search={{ tutor: order.authorTutorCode }}>
                      <ShieldCheck className="mr-2 h-4 w-4" aria-hidden />
                      {t("orders.trial_upsell_cta")}
                    </Link>
                  </Button>
                </div>
              )}

            {/* #429 escrow: while held, the payment is protected and can be
                refunded in full from the held funds; the buyer can end the
                hold early with Received / No issue. */}
            {!isGig && order.status === "held" && (
              <div className="space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-5">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <ShieldCheck className="h-4 w-4" aria-hidden />
                  {t("orders.escrow_banner_title")}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("orders.escrow_banner_held", {
                    date: order.holdUntil
                      ? new Date(order.holdUntil).toLocaleString("en-HK", {
                          timeZone: "Asia/Hong_Kong",
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                        })
                      : "—",
                  })}
                </p>
                <div>
                  {/* An open dispute freezes the hold — staff decide it, the
                      buyer cannot self-release the funds mid-dispute. */}
                  {order.disputeStatus !== "open" && (
                    <Button
                      variant="outline"
                      loading={receivedMutation.isPending}
                      onClick={() => receivedMutation.mutate()}
                    >
                      {!receivedMutation.isPending ? (
                        <Check className="mr-2 h-4 w-4" aria-hidden />
                      ) : null}
                      {t("orders.received_button")}
                    </Button>
                  )}
                </div>
              </div>
            )}
            {!isGig && order.status === "released" && (
              <div className="flex items-start gap-3 rounded-2xl border border-[#17BF63]/30 bg-[#17BF63]/5 p-5 text-sm">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                <div className="space-y-1">
                  <p>{t("orders.escrow_banner_released")}</p>
                  {/* #784 AC-543-6: the locked "window closed" copy on the
                      state where the dispute window really has ended. */}
                  <p className="text-muted-foreground">{t("notes_option_a.window_closed")}</p>
                </div>
              </div>
            )}

            {/* #429 dispute (notes orders only — gigs keep their #330 report
                hook): open while delivered/held; window = the hold period. */}
            {!isGig && canOpenDispute(order.status) && !order.disputeStatus && (
              <div className="rounded-2xl border border-border bg-card p-6">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <AlertTriangle className="h-4 w-4" aria-hidden />
                  {t("orders.dispute_title")}
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {t(
                    order.status === "delivered"
                      ? "orders.dispute_note_delivered"
                      : "orders.dispute_note",
                  )}
                </p>
                <div className="mt-3">
                  <Button variant="outline" onClick={() => setDisputeDialogOpen(true)}>
                    {t("orders.dispute_open_button")}
                  </Button>
                </div>
              </div>
            )}
            {!isGig && order.disputeStatus === "open" && (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-5 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />
                <div>
                  <p className="font-semibold">{t("orders.dispute_open_badge")}</p>
                  <p className="mt-1 text-muted-foreground">
                    {t("orders.dispute_open_note", {
                      date: order.disputeOpenedAt
                        ? new Date(order.disputeOpenedAt).toLocaleDateString("en-HK")
                        : "—",
                    })}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {t(disputeReasonLabelKey(order.disputeReason ?? ""))}
                  </p>
                </div>
              </div>
            )}

            {/* Timeline */}
            <div className="rounded-2xl border border-border bg-card p-6">
              <h2 className="text-lg font-bold">{t("orders.timeline_title")}</h2>
              <ol className="mt-4 space-y-3">
                {steps.map((step) => (
                  <li key={step.key} className="flex items-center gap-3 text-sm">
                    {step.done ? (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#17BF63]/15">
                        <Check className="h-3.5 w-3.5 text-success" aria-hidden />
                      </span>
                    ) : step.current ? (
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent">
                        <CircleDashed className="h-3.5 w-3.5 text-accent-foreground" aria-hidden />
                      </span>
                    ) : (
                      <span className="h-6 w-6 rounded-full border border-border" />
                    )}
                    <span
                      className={
                        step.done || step.current ? "font-semibold" : "text-muted-foreground"
                      }
                    >
                      {t(step.key)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* Summary rail */}
          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-border bg-card p-5">
              <p className="text-xs font-medium text-muted-foreground">{t("orders.item_label")}</p>
              {order.materialSlug ? (
                <Link
                  to="/notes/$slug"
                  params={{ slug: order.materialSlug }}
                  className="mt-1 block font-semibold text-[color:var(--brand-link)] hover:underline"
                >
                  {order.materialTitle}
                </Link>
              ) : (
                <p className="mt-1 font-semibold">{order.materialTitle}</p>
              )}
              <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground">
                {t("orders.licence_note")}
              </p>
            </div>
            {order.action === "download" && isShopProduct && order.materialSlug ? (
              <Button asChild variant="solid" color="accent" className="w-full font-bold">
                <Link to="/notes/$slug" params={{ slug: order.materialSlug }}>
                  <PlayCircle className="mr-2 h-4 w-4" aria-hidden />
                  {t("orders.open_course_button")}
                </Link>
              </Button>
            ) : null}
            {order.action === "download" &&
              !isShopProduct &&
              (!isGig || order.hasDeliveredFile) && (
                <Button
                  variant="solid"
                  color="accent"
                  className="w-full font-bold"
                  loading={downloadMutation.isPending}
                  onClick={() => downloadMutation.mutate()}
                >
                  {!downloadMutation.isPending ? (
                    <Download className="mr-2 h-4 w-4" aria-hidden />
                  ) : null}
                  {t("orders.download_button")}
                </Button>
              )}
            {order.action === "request_refund" && (
              <p className="rounded-md bg-[#F4212E]/10 px-3 py-2 text-center text-xs font-bold text-destructive">
                {t("gigs.past_due_badge")}
              </p>
            )}
            {order.action === "refunded" && (
              <p className="rounded-md bg-amber-500/10 px-3 py-2 text-center text-xs font-bold text-amber-700">
                {t("orders.refunded_badge")}
              </p>
            )}
            {order.status === "refunded_from_hold" && order.refundAmountHkd != null && (
              <p className="rounded-md bg-amber-500/10 px-3 py-2 text-center text-xs font-bold text-amber-700">
                {t("orders.refund_amount_line", {
                  amount: Number(order.refundAmountHkd).toFixed(0),
                })}
              </p>
            )}
            {/* #330: post-delivery quality disputes go through the #216 report
                hook, operator-reviewed, refunds stay self-serve for past_due
                non-delivery only, never auto-clawed back after delivery. */}
            {isGig && order.action === "download" && (
              <div className="rounded-2xl border border-border bg-card p-5">
                <p className="text-xs font-medium text-muted-foreground">
                  {t("gigs.dispute_title")}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">{t("gigs.dispute_note")}</p>
                <div className="mt-3 flex justify-end">
                  <ReportMenuButton
                    targets={[
                      {
                        targetType: "material",
                        targetId: order.materialId,
                        label: order.materialTitle,
                      },
                    ]}
                    menuLabel={t("gigs.dispute_report_label")}
                  />
                </div>
              </div>
            )}
            {order.action === "preparing" && (
              <p className="rounded-md bg-accent px-3 py-2 text-center text-xs font-bold text-accent-foreground">
                {t("orders.preparing_badge")}
              </p>
            )}
          </aside>
        </div>
      </main>

      {/* #429: the buyer's dispute form (reason + detail + optional evidence
          image into the private orders-screenshots bucket). */}
      <Dialog open={disputeDialogOpen} onOpenChange={setDisputeDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("orders.dispute_dialog_title")}</DialogTitle>
            <DialogDescription>{t("orders.dispute_note")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t("orders.dispute_reason_label")}</Label>
              <div className="space-y-2">
                {DISPUTE_REASONS.map((reason) => (
                  <label key={reason} className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name="dispute-reason"
                      value={reason}
                      checked={disputeReason === reason}
                      onChange={() => setDisputeReason(reason)}
                      className="h-4 w-4 accent-[color:var(--brand-link)]"
                    />
                    {t(disputeReasonLabelKey(reason))}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dispute-detail">{t("orders.dispute_detail_label")}</Label>
              <Textarea
                id="dispute-detail"
                value={disputeDetail}
                onChange={(event) => setDisputeDetail(event.target.value)}
                maxLength={1000}
                rows={4}
                placeholder={t("orders.dispute_detail_placeholder")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dispute-evidence">{t("orders.dispute_evidence_label")}</Label>
              <Input
                id="dispute-evidence"
                ref={disputeFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="h-11 cursor-pointer"
                onChange={(event) => setDisputeEvidence(event.target.files?.[0] ?? null)}
              />
              {disputeEvidence && disputeEvidence.size > 5 * 1024 * 1024 && (
                <p className="text-xs font-medium text-destructive">
                  {t("orders.screenshot_too_large")}
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisputeDialogOpen(false)}>
              {t("gigs.admin_desk_cancel")}
            </Button>
            <Button
              className="font-bold"
              loading={disputeUploading}
              disabled={
                disputeReason === "" ||
                disputeDetail.trim().length < 10 ||
                Boolean(disputeEvidence && disputeEvidence.size > 5 * 1024 * 1024)
              }
              onClick={() => {
                setDisputeUploading(true);
                disputeMutation.mutate({
                  reason: disputeReason,
                  detail: disputeDetail.trim(),
                  file: disputeEvidence,
                });
              }}
            >
              {t("orders.dispute_submit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SiteFooter />
    </div>
  );
}
