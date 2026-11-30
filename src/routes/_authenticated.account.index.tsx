import { createFileRoute, Link } from "@tanstack/react-router";
import { ProfileStrengthBanner } from "@/features/profile-strength/profile-strength-banner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getMyBell } from "@/features/cases/bus.functions";
import { EducationCvSection } from "@/features/account/education-cv-section";
import { WeeklyDigestCard } from "@/features/cases/weekly-digest-card";
import { DashboardSuggestedTutors } from "@/features/dashboard/suggested-tutors-panel";
import { X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CalendarCheck2,
  CalendarClock,
  Download,
  Eye,
  FilePlus2,
  Inbox,
  Loader2,
  PackageCheck,
  Pencil,
  Plus,
  ScanEye,
  ShoppingCart,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/useAuth";
import { SignupChecklistCard } from "@/features/account/signup-checklist";
import {
  AccountHubHeader,
  CentreContextPill,
  HubModeBar,
  HubTabBar,
  RoleContextPill,
} from "@/features/account/account-hub-header";
import {
  parseHubMode,
  resolveHubTab,
  type HubMode,
  type HubTab,
} from "@/features/account/account-hub-nav";
import { ProfileEditDialog } from "@/features/account/profile-edit-dialog";
import { CHILDREN_QUERY_KEY, MyChildrenSection } from "@/features/children/my-children-section";
import { LearnerPills } from "@/features/children/learner-pills";
import { listMyChildren } from "@/features/children/children.functions";
import {
  filterCasesByLearner,
  hiddenChildIds,
  type LearnerFilter,
} from "@/features/children/children";
import { VerifiedHoursLine } from "@/features/tutors/verified-hours-line";
import { ProfileConnectionsCard } from "@/features/connections/profile-connections-card";
import { getMyApplicationStatus } from "@/features/tutor-application/application-status.functions";
import { ApplicationStatusPanel } from "@/features/tutor-application/application-status-card";
import {
  formatAvailabilityDate,
  getTutorAvailabilityReadiness,
  getTutorAvailabilityState,
} from "@/features/tutors/tutor-display";
import {
  getMyMaterials,
  setNoteHidden,
  type MyMaterialsRow,
} from "@/features/materials/note-drafts.functions";
import { getBoughtMaterials } from "@/features/materials/checkout.functions";
import { getOwnedMaterialUrl } from "@/features/materials/orders.functions";
import { gigDeliveryLabelKey, MAX_GIG_FILE_BYTES } from "@/features/gigs/gig";
import { getMyGigs, type MyGigRow } from "@/features/gigs/gig-drafts.functions";
import {
  getMyGigOrders,
  deliverGigOrder,
  getGigBuyerSourceUrl,
  type MyGigOrderRow,
} from "@/features/gigs/gig-fulfillment.functions";
import { fileToBase64 } from "@/features/gigs/gig-files";

/**
 * Epic #280 P6: Account is the store page, Carousell order. Top is identity
 * and rating; below, the public profile in blocks (each with its Edit link);
 * then the marketplace blocks (P8 notes, P13 bought) and the parent's cases.
 * Saved waits for P10; reviews they wrote wait for P7/#205.
 */

export const Route = createFileRoute("/_authenticated/account/")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Account | MatchMax" }, { name: "robots", content: "noindex" }],
  }),
  // #907: ?tab=profile|notes|manage and ?sub=<content tab>, no full reload.
  validateSearch: (search: Record<string, unknown>): { tab?: string; sub?: string } => ({
    tab: typeof search.tab === "string" ? search.tab : undefined,
    sub: typeof search.sub === "string" ? search.sub : undefined,
  }),
  component: AccountPage,
});

const TEACH_PROMPT_KEY = "matchmax.account_teach_prompt_dismissed";

const shortcutClass =
  "flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4 transition-[transform,border-color] duration-150 hover:border-[color:var(--brand-link)] active:scale-[0.99]";

function ShortcutRow({ title, desc }: { title: string; desc: string }) {
  return (
    <>
      <span className="min-w-0">
        <span className="block text-base font-bold text-[color:var(--ink)]">{title}</span>
        <span className="block text-sm text-muted-foreground">{desc}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </>
  );
}

/** #907 Profile → Saved: the saved surfaces that already exist. */
function SavedShortcuts() {
  const { t } = useTranslation();
  return (
    <div className="mt-6 grid gap-3">
      <Link to="/saved-posts" className={shortcutClass}>
        <ShortcutRow title={t("account_hub.saved_all")} desc={t("account_hub.saved_all_desc")} />
      </Link>
    </div>
  );
}

/** #907 Notes → Studio: #585 earnings and payout details live in Creator Studio. */
function StudioShortcut() {
  const { t } = useTranslation();
  return (
    <div className="mt-6 grid gap-3">
      <Link to="/account/studio" className={shortcutClass}>
        <ShortcutRow title={t("studio.title")} desc={t("account_hub.studio_desc")} />
      </Link>
      <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
        {t("account.notes_hold_note")}
      </p>
    </div>
  );
}

/** #907 Manage → Schedule: the Case Manager calendar. */
function ScheduleShortcut() {
  const { t } = useTranslation();
  return (
    <div className="mt-3 grid gap-3">
      <Link to="/calendar" className={shortcutClass}>
        <ShortcutRow title={t("nav.tab_calendar")} desc={t("account_hub.schedule_desc")} />
      </Link>
    </div>
  );
}

/**
 * #907 Notes → Featured: real counts only (0 when empty), never demo numbers.
 */
function NotesFeatured({
  listings,
  sold,
  services,
  bought,
}: {
  listings: number;
  sold: number;
  services: number;
  bought: number;
}) {
  const { t } = useTranslation();
  const stats = [
    { label: t("account_hub.stat_listings"), value: listings },
    { label: t("account_hub.stat_sold"), value: sold },
    { label: t("account_hub.stat_services"), value: services },
    { label: t("account_hub.stat_bought"), value: bought },
  ];
  return (
    <section className="mt-6 space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-border bg-card p-4">
            <dt className="text-xs font-semibold text-muted-foreground">{stat.label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-[color:var(--ink)]">
              {stat.value.toLocaleString()}
            </dd>
          </div>
        ))}
      </dl>
      {listings === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">{t("account_hub.notes_empty")}</p>
          <Button variant="solid" color="accent" className="font-bold" asChild>
            <Link to="/account/notes/new">
              <Plus className="mr-2 h-4 w-4" aria-hidden />
              {t("account_hub.add_note")}
            </Link>
          </Button>
        </div>
      ) : null}
    </section>
  );
}

const STATUS_BADGE: Record<string, string> = {
  draft: "bg-slate-500/10 text-muted-foreground",
  pending_review: "bg-amber-500/10 text-amber-700",
  published: "bg-emerald-500/10 text-emerald-700",
  hidden: "bg-slate-500/10 text-muted-foreground",
  rejected: "bg-[#F4212E]/10 text-destructive",
};

const CASE_STATUS_BADGE: Record<string, string> = {
  pending: "bg-amber-500/10 text-amber-700",
  matched: "bg-emerald-500/10 text-emerald-700",
  closed: "bg-slate-500/10 text-muted-foreground",
  rejected: "bg-[#F4212E]/10 text-destructive",
};

const CASE_STATUS_KEY: Record<string, string> = {
  pending: "account.case_status_pending",
  matched: "account.case_status_matched",
  closed: "account.case_status_closed",
  rejected: "account.case_status_rejected",
};

const MY_TUTOR_BLOCK_COLS =
  "id, display_name, tutor_code, photo_url, rating, review_count, hourly_rate, pricing_tiers, currency, subjects, self_introduction, lesson_mode, verification_tier, remaining_student_slots, is_accepting_students, start_immediately, earliest_start_date, is_published";

/** P6 identity/profile block row, a slice of the tutors table (owner read). */
type MyTutorCard = {
  id: string;
  display_name: string;
  tutor_code: string;
  photo_url: string | null;
  rating: number | null;
  review_count: number | null;
  hourly_rate: number;
  pricing_tiers: unknown;
  currency: string | null;
  subjects: string[] | null;
  self_introduction: string | null;
  lesson_mode: "online" | "in_person" | "either";
  verification_tier: string | null;
  remaining_student_slots: number | null;
  is_accepting_students: boolean | null;
  start_immediately: boolean | null;
  earliest_start_date: string | null;
  is_published: boolean;
};

type MyCaseRow = {
  id: string;
  title: string;
  subjects: string[] | null;
  status: string;
  created_at: string;
  student_id: string | null;
  who_for: string | null;
};

function AccountPage() {
  const { t, i18n } = useTranslation();
  const { user, activeRole } = useAuth();
  const queryClient = useQueryClient();
  // #501: Edit profile now opens an on-page dialog instead of /dashboard.
  const [profileEditOpen, setProfileEditOpen] = useState(false);

  const materialsQuery = useQuery({
    queryKey: ["account", "my-materials", user?.id],
    queryFn: () => getMyMaterials(),
    enabled: Boolean(user),
  });

  const boughtQuery = useQuery({
    queryKey: ["account", "bought", user?.id],
    queryFn: () => getBoughtMaterials(),
    enabled: Boolean(user),
  });

  // Freestyle gigs (#326/#328): my service listings + orders waiting on me.
  const gigsQuery = useQuery({
    queryKey: ["account", "my-gigs", user?.id],
    queryFn: () => getMyGigs(),
    enabled: Boolean(user),
  });

  // #561: open Action Required count, deep-links to the filtered list.
  const bellQuery = useQuery({
    queryKey: ["bell", "account"],
    queryFn: getMyBell,
    staleTime: 30_000,
  });
  const openActionCount = bellQuery.data?.openActions ?? 0;

  // #522: legacy users get a non-blocking DOB collection banner (never a
  // lockout) until the birthday is on file.
  const profileQuery = useQuery({
    queryKey: ["account", "dob", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("date_of_birth")
        .eq("id", user?.id ?? "")
        .maybeSingle();
      if (error) throw error;
      return data as { date_of_birth: string | null } | null;
    },
    enabled: Boolean(user),
  });
  const dobMissing = profileQuery.data !== undefined && profileQuery.data?.date_of_birth == null;

  const gigOrdersQuery = useQuery({
    queryKey: ["account", "my-gig-orders", user?.id],
    queryFn: () => getMyGigOrders(),
    enabled: Boolean(user),
  });

  // Issue #477: the applicant status panel replaces the become-tutor CTA
  // while this account's /join application is still the live state.
  const applicationStatusQuery = useQuery({
    queryKey: ["account", "application-status", user?.id],
    queryFn: getMyApplicationStatus,
    enabled: Boolean(user),
  });

  // P6: the signed-in account's own card (RLS tutors_owner_select, includes
  // an unpublished card, so the owner still sees it here).
  const myTutorQuery = useQuery({
    queryKey: ["account", "my-tutor-card", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tutors")
        .select(MY_TUTOR_BLOCK_COLS)
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data as MyTutorCard | null) ?? null;
    },
    enabled: Boolean(user),
  });

  // P6 parent block: cases this account created (guest legacy rows have no
  // parent_id, they stay on the concierge path).
  const myCasesQuery = useQuery({
    queryKey: ["account", "my-cases", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tutoring_cases")
        .select("id, title, subjects, status, created_at, student_id, who_for")
        .eq("parent_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return (data as MyCaseRow[]) ?? [];
    },
    enabled: Boolean(user),
  });

  // #503: completed (ended + fee-settled) case count for the parent's own
  // profile block — self-only SECURITY DEFINER RPC (auth.uid() inside), so no
  // other account's number is reachable. Tolerant: a pre-migration deploy
  // hides the count, never breaks the page.
  const completedCasesQuery = useQuery({
    queryKey: ["account", "completed-cases", user?.id],
    queryFn: async () => {
      const client = supabase as unknown as {
        rpc: (fn: string) => Promise<{ data: unknown; error: { message: string } | null }>;
      };
      const { data, error } = await client.rpc("get_my_completed_case_count");
      if (error || data == null) return 0;
      const n = Number(Array.isArray(data) ? data[0] : data);
      return Number.isFinite(n) ? n : 0;
    },
    enabled: Boolean(user),
  });

  const hideMutation = useMutation({
    mutationFn: (input: { materialId: string; hidden: boolean }) => setNoteHidden({ data: input }),
    onSuccess: () => {
      toast.success(t("account.notes_updated"));
      void queryClient.invalidateQueries({ queryKey: ["account", "my-materials"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t("account.notes_update_failed")),
  });

  const downloadMutation = useMutation({
    mutationFn: (materialId: string) => getOwnedMaterialUrl({ data: { materialId } }),
    onSuccess: (result) => window.open(result.signedUrl, "_blank", "noopener"),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t("orders.download_failed")),
  });

  // #459 §C + §4.4: Who-is-learning filter, minus claimed children whose
  // parent turned schedule view off.
  const childrenQuery = useQuery({
    queryKey: CHILDREN_QUERY_KEY,
    queryFn: () => listMyChildren(),
    enabled: Boolean(user) && activeRole === "parent",
  });
  const [learner, setLearner] = useState<LearnerFilter>("all");

  // #907: hub location lives in the URL so tabs deep-link and survive reloads.
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const isSeller =
    (materialsQuery.data ?? []).length > 0 ||
    (gigsQuery.data ?? []).length > 0 ||
    Boolean(myTutorQuery.data);
  const mode = parseHubMode(search.tab);
  const tab = resolveHubTab(mode, search.sub, { isSeller });
  const setHub = (nextMode: HubMode, nextTab: HubTab | undefined) =>
    void navigate({
      search: { tab: nextMode, sub: nextTab },
      replace: true,
      resetScroll: false,
    });

  const handleQuery = useQuery({
    queryKey: ["account", "hub-handle", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("handle")
        .eq("id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return (data as { handle: string | null } | null)?.handle?.trim() || null;
    },
  });

  const [teachPromptDismissed, setTeachPromptDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(TEACH_PROMPT_KEY) === "1";
    } catch {
      return false;
    }
  });
  const dismissTeachPrompt = () => {
    setTeachPromptDismissed(true);
    try {
      window.localStorage.setItem(TEACH_PROMPT_KEY, "1");
    } catch {
      // per-device convenience only
    }
  };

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

  const tutor = myTutorQuery.data;
  const materials: MyMaterialsRow[] = materialsQuery.data ?? [];
  const bought = boughtQuery.data ?? [];
  const cases = myCasesQuery.data ?? [];
  const hiddenChildren = hiddenChildIds(childrenQuery.data ?? []);
  const visibleLearners = (childrenQuery.data ?? []).filter(
    (child) => !hiddenChildren.has(child.id),
  );
  const shownCases = filterCasesByLearner(
    cases.filter((row) => !row.student_id || !hiddenChildren.has(row.student_id)),
    learner,
  );
  const gigs: MyGigRow[] = gigsQuery.data ?? [];
  const gigOrders: MyGigOrderRow[] = gigOrdersQuery.data ?? [];
  const parentName =
    (user.user_metadata?.display_name as string | undefined)?.trim() ||
    (user.user_metadata?.name as string | undefined) ||
    user.email?.split("@")[0] ||
    "";
  const roleLine = [
    t(activeRole === "tutor" ? "account_hub.role_tutor" : "account_hub.role_parent"),
    tutor && activeRole !== "tutor" ? t("account_hub.role_tutor") : null,
  ]
    .filter(Boolean)
    .join(" & ");
  const availabilityState = tutor ? getTutorAvailabilityState(tutor) : null;
  const readiness =
    tutor != null
      ? getTutorAvailabilityReadiness({
          start_immediately: tutor.start_immediately,
          earliest_start_date: tutor.earliest_start_date,
        })
      : null;

  return (
    <div className="flex min-h-screen flex-col bg-[color:var(--background)]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
        {/* #907: one Account hub for /me and /account, phone and desktop. */}
        <CentreContextPill />
        <AccountHubHeader
          name={tutor?.display_name ?? parentName}
          handle={handleQuery.data ?? null}
          photoUrl={tutor?.photo_url ?? null}
          roleLine={roleLine}
          bio={tutor?.self_introduction?.trim() || null}
          verified={tutor?.verification_tier === "tier_2_verified"}
          shareUrl={tutor?.is_published ? `/tutors/${tutor.tutor_code}` : null}
          openActionCount={openActionCount}
          onEdit={() => setProfileEditOpen(true)}
        />
        <HubModeBar mode={mode} onMode={(next) => setHub(next, undefined)} />
        <HubTabBar
          mode={mode}
          tab={tab}
          isTutor={Boolean(tutor)}
          onTab={(next) => setHub(mode, next)}
        />

        <div className="pt-2">
          {mode === "profile" && tab === "featured" ? (
            <>
              <RoleContextPill />
              <div className="mt-4">
                <ProfileStrengthBanner />
              </div>
              {/* #522: non-blocking DOB collection banner for legacy users. */}
              {dobMissing && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3">
                  <p className="text-sm text-muted-foreground">{t("account.dob_banner")}</p>
                  <Link
                    to="/dashboard"
                    hash="general"
                    className="text-sm font-semibold text-[color:var(--brand-link)] hover:underline"
                  >
                    {t("account.dob_banner_cta")}
                  </Link>
                </div>
              )}
              {/* #141: post-signup checklist, first block, dismissible, hidden once done */}
              <SignupChecklistCard />
              {/* #897: one prominent signed-in entry to My MatchMax (/activity). */}
              <Link
                to="/activity"
                className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4 transition-colors hover:border-[color:var(--brand-link)]"
              >
                <span>
                  <span className="block text-base font-bold text-[color:var(--ink)]">
                    {t("activity.title")}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {t("account.activity_entry_desc")}
                  </span>
                </span>
                <span aria-hidden className="text-lg text-muted-foreground">
                  →
                </span>
              </Link>
              {/* P6: parent CTA, no card linked yet — but when this account has a
                /join application in flight (#477), the read-only applicant status
                panel takes its place. Settled only (no CTA flash while the
                application check is in flight). */}
              {!tutor &&
              !myTutorQuery.isLoading &&
              (applicationStatusQuery.isSuccess || applicationStatusQuery.isError) ? (
                applicationStatusQuery.data ? (
                  <section className="mt-6">
                    <ApplicationStatusPanel />
                  </section>
                ) : teachPromptDismissed ? null : (
                  <section className="relative mt-6 rounded-2xl border border-dashed border-border bg-card p-6">
                    {/* #907 §5: compact, dismissible Teach on MatchMax prompt. */}
                    <button
                      type="button"
                      aria-label={t("account_hub.dismiss")}
                      onClick={dismissTeachPrompt}
                      className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-[color:var(--foreground)]/[0.06]"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                    <p className="pr-8 text-sm font-semibold text-[color:var(--ink)]">
                      {t("account.tutor_cta_title")}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t("account.tutor_cta_body")}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button variant="solid" color="blue" className="font-bold" asChild>
                        <Link to="/join">{t("account.become_tutor")}</Link>
                      </Button>
                    </div>
                  </section>
                )
              ) : null}
              {/* #716: the landing page's "Suggested for you" row for signed-in
                parents, above their own cases. Same component, same query, same
                card: it stays hidden for guests and when fewer than two honest
                picks exist. */}
              {activeRole === "parent" ? (
                <section className="mt-12">
                  <DashboardSuggestedTutors />
                </section>
              ) : null}
            </>
          ) : null}

          {mode === "profile" && tab === "card" ? (
            tutor ? (
              <>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="outline" className="font-semibold" asChild>
                    <Link
                      to="/tutors/$tutorCode"
                      params={{ tutorCode: tutor.tutor_code }}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Eye className="mr-2 h-4 w-4" aria-hidden />
                      {t("account.view_public")}
                    </Link>
                  </Button>
                  <Button variant="outline" className="font-semibold" asChild>
                    <Link to="/account/preview">
                      <ScanEye className="mr-2 h-4 w-4" aria-hidden />
                      {t("account.preview_cta")}
                    </Link>
                  </Button>
                </div>
                {/* P6 tutor block: the public profile summary */}
                {tutor ? (
                  <section className="mt-8 rounded-2xl border border-border bg-card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-lg font-bold">{t("account.profile_block")}</h2>
                      <Button variant="ghost" size="sm" className="font-semibold" asChild>
                        <Link to="/dashboard" hash="my-tutor">
                          <Pencil className="mr-2 h-4 w-4" aria-hidden />
                          {t("account.edit")}
                        </Link>
                      </Button>
                    </div>
                    {/* #459 §15.8: verified teaching hours + Rising/Azure badges on
                        the account home too — same ledger sum as the public card. */}
                    {tutor.id ? <VerifiedHoursLine tutorId={tutor.id} className="mt-3" /> : null}
                    <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs font-semibold text-muted-foreground">
                          {t("account.block_rate")}
                        </dt>
                        <dd className="mt-0.5 font-semibold text-[color:var(--ink)]">
                          {t("notes.price", { amount: tutor.hourly_rate })}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted-foreground">
                          {t("account.block_subjects")}
                        </dt>
                        <dd className="mt-0.5 font-semibold text-[color:var(--ink)]">
                          {(tutor.subjects ?? []).slice(0, 5).join(", ") || "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted-foreground">
                          {t("settings.my_tutor.lesson_mode")}
                        </dt>
                        <dd className="mt-0.5 font-semibold text-[color:var(--ink)]">
                          {tutor.lesson_mode === "online"
                            ? t("settings.my_tutor.mode_online")
                            : tutor.lesson_mode === "in_person"
                              ? t("settings.my_tutor.mode_in_person")
                              : t("settings.my_tutor.mode_either")}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold text-muted-foreground">
                          {t("account.block_bio")}
                        </dt>
                        <dd className="mt-0.5 line-clamp-2 text-[color:var(--ink)]">
                          {tutor.self_introduction || "—"}
                        </dd>
                      </div>
                    </dl>
                  </section>
                ) : null}
                {/* P6 tutor block: status + capacity */}
                {tutor ? (
                  <section className="mt-6 rounded-2xl border border-border bg-card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="flex items-center gap-2 text-lg font-bold">
                        <CalendarClock className="h-5 w-5" aria-hidden />
                        {t("account.status_block")}
                      </h2>
                      <Button variant="ghost" size="sm" className="font-semibold" asChild>
                        <Link to="/dashboard" hash="availability">
                          <Pencil className="mr-2 h-4 w-4" aria-hidden />
                          {t("account.edit")}
                        </Link>
                      </Button>
                    </div>
                    <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[color:var(--ink)]">
                      <span className="font-semibold">
                        {availabilityState === "taking"
                          ? t("account.state_taking")
                          : availabilityState === "full"
                            ? t("account.state_full")
                            : t("account.state_inactive")}
                      </span>
                      {availabilityState === "taking" ? (
                        <span className="text-muted-foreground">
                          {t("account.slots_left", { count: tutor.remaining_student_slots ?? 0 })}
                        </span>
                      ) : null}
                      {readiness === "pre_booking" && tutor.earliest_start_date ? (
                        <span className="text-muted-foreground">
                          {t("settings.availability.status_pre_booking", {
                            date: formatAvailabilityDate(tutor.earliest_start_date, i18n.language),
                          })}
                        </span>
                      ) : null}
                    </p>
                  </section>
                ) : null}
                {/* #617: Airbnb-style 2-up square grid — Cases & Rosters +
                    Connections (hub). Tutor profile surface only. */}
                {tutor ? (
                  <ProfileConnectionsCard
                    tutorVerified={tutor.verification_tier === "tier_2_verified"}
                  />
                ) : null}
              </>
            ) : (
              <>
                {/* #459: parent-managed child sub-profiles */}
                {activeRole === "parent" ? <MyChildrenSection /> : null}
                {/* #742 / #796 §2.6: weekly learning digest above the case list. One
                    card per case, newest three (the query already orders newest first)
                    so a multi-child account never fans out unbounded; a card hides
                    itself on a quiet week, so nothing is shown without a real recap. */}
                {activeRole === "parent" && shownCases.length > 0 ? (
                  <div className="mt-12 space-y-3">
                    {shownCases.slice(0, 3).map((row) => (
                      <WeeklyDigestCard key={row.id} caseId={row.id} caseTitle={row.title} />
                    ))}
                  </div>
                ) : null}
              </>
            )
          ) : null}

          {mode === "profile" && tab === "saved" ? <SavedShortcuts /> : null}

          {mode === "profile" && tab === "about" ? (
            <section className="mt-6 space-y-4">
              <div className="rounded-2xl border border-border bg-card p-5 text-sm">
                <p className="font-semibold text-[color:var(--ink)]">
                  {t("account_hub.about_title")}
                </p>
                <p className="mt-2 whitespace-pre-line text-muted-foreground">
                  {tutor?.self_introduction?.trim() || t("account_hub.about_empty")}
                </p>
              </div>
              {activeRole === "parent" ? (
                <LearnerPills learners={visibleLearners} value={learner} onChange={setLearner} />
              ) : null}
              {/* #545: Education CV & Academic Records for the selected learner */}
              {learner !== "all" && activeRole === "parent" ? (
                <EducationCvSection
                  childProfileId={learner === "myself" ? null : learner}
                  learnerName={
                    learner === "myself"
                      ? (tutor?.display_name ?? parentName)
                      : ((childrenQuery.data ?? []).find((c) => c.id === learner)?.nickname ?? "")
                  }
                />
              ) : null}
            </section>
          ) : null}

          {mode === "notes" && tab === "featured" ? (
            <NotesFeatured
              listings={materials.filter((m) => m.status === "published").length}
              sold={materials.reduce((sum, m) => sum + (m.soldCount ?? 0), 0)}
              services={gigs.filter((g) => g.status === "published").length}
              bought={bought.length}
            />
          ) : null}
          {mode === "notes" && tab === "selling" ? (
            <>
              {/* My notes (tutor side, P8), drafts included */}
              <section className="mt-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-lg font-bold">
                    <BookOpen className="h-5 w-5" aria-hidden />
                    {t("account.my_notes")}
                  </h2>
                  <Button variant="outline" className="font-semibold" asChild>
                    <Link to="/account/notes/new">
                      <Plus className="mr-2 h-4 w-4" aria-hidden />
                      {t("account.add_note")}
                    </Link>
                  </Button>
                </div>

                {/* #709: sellers must see the 48h/72h payout hold and the
                  refunds-only-from-held-funds boundary on their dashboard. */}
                {materials.length > 0 && (
                  <p className="rounded-lg border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                    {t("account.notes_hold_note")}
                  </p>
                )}

                {materialsQuery.isLoading ? (
                  <div className="flex h-32 items-center justify-center rounded-xl border border-border bg-card">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
                  </div>
                ) : materials.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card p-10 text-center">
                    <FilePlus2 className="h-8 w-8 text-muted-foreground" aria-hidden />
                    <p className="text-sm text-muted-foreground">{t("account.no_notes")}</p>
                    <Button variant="solid" color="accent" className="font-bold" asChild>
                      <Link to="/account/notes/new">
                        <Plus className="mr-2 h-4 w-4" aria-hidden />
                        {t("account.add_note")}
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {materials.map((material) => (
                      <li
                        key={material.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card p-4"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-semibold">{material.title}</p>
                            <span
                              className={`rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[material.status] ?? "bg-slate-500/10 text-muted-foreground"}`}
                            >
                              {t(`account.status_${material.status}`)}
                            </span>
                            {material.editStatus === "pending_review" && (
                              <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-bold text-amber-700">
                                {t("account.edit_pending")}
                              </span>
                            )}
                          </div>
                          {material.status === "rejected" && material.rejectionReason && (
                            <p className="mt-1 text-xs text-destructive">
                              {t("account.rejection_reason", { reason: material.rejectionReason })}
                            </p>
                          )}
                          <p className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                            <span>{t("notes.price", { amount: material.priceHkd })}</span>
                            <span className="inline-flex items-center gap-1">
                              <Eye className="h-3 w-3" aria-hidden />
                              {material.viewCount}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <ShoppingCart className="h-3 w-3" aria-hidden />
                              {material.soldCount}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={t("account.edit_note")}
                            asChild
                          >
                            <Link
                              to="/account/notes/$materialId/edit"
                              params={{ materialId: material.id }}
                            >
                              <Pencil className="h-4 w-4" aria-hidden />
                            </Link>
                          </Button>
                          {(material.status === "published" || material.status === "hidden") && (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={
                                material.status === "published"
                                  ? t("account.hide_note")
                                  : t("account.unhide_note")
                              }
                              onClick={() =>
                                hideMutation.mutate({
                                  materialId: material.id,
                                  hidden: material.status === "published",
                                })
                              }
                            >
                              <Eye className="h-4 w-4" aria-hidden />
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {/* Freestyle gigs (tutor side, #326/#328), my services + fulfillment */}
              <section className="mt-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-lg font-bold">
                    <Briefcase className="h-5 w-5" aria-hidden />
                    {t("account.my_services")}
                  </h2>
                  <Button variant="outline" className="font-semibold" asChild>
                    <Link to="/account/services/new">
                      <Plus className="mr-2 h-4 w-4" aria-hidden />
                      {t("account.add_service")}
                    </Link>
                  </Button>
                </div>

                {gigsQuery.isLoading ? (
                  <div className="flex h-32 items-center justify-center rounded-xl border border-border bg-card">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
                  </div>
                ) : gigs.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card p-10 text-center">
                    <FilePlus2 className="h-8 w-8 text-muted-foreground" aria-hidden />
                    <p className="text-sm text-muted-foreground">{t("account.no_services")}</p>
                    <Button variant="solid" color="accent" className="font-bold" asChild>
                      <Link to="/account/services/new">
                        <Plus className="mr-2 h-4 w-4" aria-hidden />
                        {t("account.add_service")}
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {gigs.map((gig) => (
                      <li
                        key={gig.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card p-4"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-semibold">{gig.title}</p>
                            <span
                              className={`rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[gig.status] ?? "bg-slate-500/10 text-muted-foreground"}`}
                            >
                              {t(`account.status_${gig.status}`)}
                            </span>
                          </div>
                          {gig.status === "rejected" && gig.rejectionReason && (
                            <p className="mt-1 text-xs text-destructive">
                              {t("account.rejection_reason", { reason: gig.rejectionReason })}
                            </p>
                          )}
                          <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                            <span>{t("notes.price", { amount: gig.priceHkd })}</span>
                            {gig.deliveryType ? (
                              <span>{t(gigDeliveryLabelKey(gig.deliveryType))}</span>
                            ) : null}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={t("account.edit_service")}
                            asChild
                          >
                            <Link
                              to="/account/services/$materialId/edit"
                              params={{ materialId: gig.id }}
                            >
                              <Pencil className="h-4 w-4" aria-hidden />
                            </Link>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {/* #328: open orders waiting on this tutor (swept server-side). */}
                {gigOrders.length > 0 ? (
                  <div className="space-y-3">
                    <h3 className="flex items-center gap-2 text-sm font-bold">
                      <PackageCheck className="h-4 w-4" aria-hidden />
                      {t("account.orders_to_fulfill")}
                    </h3>
                    {gigOrdersQuery.isLoading ? (
                      <div className="flex h-24 items-center justify-center rounded-xl border border-border bg-card">
                        <Loader2
                          className="h-5 w-5 animate-spin text-muted-foreground"
                          aria-hidden
                        />
                      </div>
                    ) : (
                      <ul className="space-y-3">
                        {gigOrders.map((order) => (
                          <GigFulfillRow key={order.orderId} order={order} />
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </section>
            </>
          ) : null}
          {mode === "notes" && tab === "bought" ? (
            <>
              {/* Bought (parent side, P13) */}
              <section className="mt-12 space-y-4">
                <h2 className="flex items-center gap-2 text-lg font-bold">
                  <Download className="h-5 w-5" aria-hidden />
                  {t("account.bought")}
                </h2>
                {boughtQuery.isLoading ? (
                  <div className="flex h-32 items-center justify-center rounded-xl border border-border bg-card">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
                  </div>
                ) : bought.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
                    {t("account.no_bought")}{" "}
                    <Link
                      to="/tutors"
                      search={{ view: "materials" }}
                      className="text-[color:var(--brand-link)] hover:underline"
                    >
                      {t("account.browse_notes")}
                    </Link>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {bought.map((row) => (
                      <li
                        key={row.orderId}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card p-4"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{row.title}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {new Date(row.createdAt).toLocaleDateString()}
                            {" · "}
                            {t("notes.price", { amount: row.grossHkd })}
                          </p>
                        </div>
                        {row.action === "download" && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="font-semibold"
                            disabled={downloadMutation.isPending}
                            onClick={() => downloadMutation.mutate(row.materialId)}
                          >
                            {downloadMutation.isPending ? (
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                            ) : (
                              <Download className="mr-2 h-4 w-4" aria-hidden />
                            )}
                            {t("orders.download_button")}
                          </Button>
                        )}
                        {row.action === "refunded" && (
                          <span className="rounded-md bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-700">
                            {t("orders.refunded_badge")}
                          </span>
                        )}
                        {/* #429 escrow badges on the Bought rows. */}
                        {row.status === "held" && (
                          <span className="rounded-md bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-700">
                            {t("account.order_held")}
                          </span>
                        )}
                        {row.status === "released" && (
                          <span className="rounded-md bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-700">
                            {t("account.order_released")}
                          </span>
                        )}
                        {row.status === "refunded_from_hold" && (
                          <span className="rounded-md bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-700">
                            {t("orders.refunded_from_hold_badge")}
                          </span>
                        )}
                        {row.action === "preparing" && (
                          <span className="rounded-md bg-accent px-2.5 py-1 text-xs font-bold text-accent-foreground">
                            {t("orders.preparing_badge")}
                          </span>
                        )}
                        {row.action === "awaiting_delivery" && (
                          <span className="rounded-md bg-accent px-2.5 py-1 text-xs font-bold text-accent-foreground">
                            {t("account.order_awaiting_delivery")}
                          </span>
                        )}
                        {row.action === "request_refund" && (
                          <Link
                            to="/orders/$orderId"
                            params={{ orderId: row.orderId }}
                            className="text-xs font-semibold text-rose-600 hover:underline"
                          >
                            {t("account.order_past_due")}
                          </Link>
                        )}
                        {row.action === "pay" && (
                          <Link
                            to="/orders/$orderId"
                            params={{ orderId: row.orderId }}
                            className="text-xs font-semibold text-[color:var(--brand-link)] hover:underline"
                          >
                            {t("account.finish_payment")}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
          {mode === "notes" && tab === "studio" ? <StudioShortcut /> : null}

          {mode === "manage" && tab === "cases" ? (
            <>
              <RoleContextPill />
              {/* P6 parent block: my cases */}
              <section className="mt-12 space-y-4">
                <h2 className="flex flex-wrap items-center gap-3 text-lg font-bold">
                  <span className="flex items-center gap-2">
                    <Inbox className="h-5 w-5" aria-hidden />
                    {t("account.cases_block")}
                  </span>
                  {(completedCasesQuery.data ?? 0) > 0 ? (
                    <span className="rounded-full bg-[color:var(--foreground)]/[0.06] px-3 py-1 text-xs font-medium text-muted-foreground">
                      {t("account.completed_cases_count", { count: completedCasesQuery.data ?? 0 })}
                    </span>
                  ) : null}
                </h2>
                {activeRole === "parent" ? (
                  <LearnerPills learners={visibleLearners} value={learner} onChange={setLearner} />
                ) : null}
                {myCasesQuery.isLoading ? (
                  <div className="flex h-24 items-center justify-center rounded-xl border border-border bg-card">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden />
                  </div>
                ) : shownCases.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
                    {t("account.no_cases")}{" "}
                    <Link
                      to="/case-request"
                      className="text-[color:var(--brand-link)] hover:underline"
                    >
                      {t("account.create_case")}
                    </Link>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {shownCases.map((row) => (
                      <li
                        key={row.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card p-4"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{row.title}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {(row.subjects ?? []).join(", ")} ·{" "}
                            {new Date(row.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-medium ${CASE_STATUS_BADGE[row.status] ?? "bg-slate-500/10 text-muted-foreground"}`}
                        >
                          {t(CASE_STATUS_KEY[row.status] ?? "account.case_status_other")}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
          {mode === "manage" && tab === "rosters" ? (
            <>
              {/* #613: Rosters & Attendance (點名及學生名單) — educator rosters,
                1-tap attendance and parent claim links live on /account/rosters. */}
              <section className="mt-8">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                      <CalendarCheck2 className="h-5 w-5" aria-hidden />
                      {t("rosters.title")}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">{t("rosters.subtitle")}</p>
                  </div>
                  <Button variant="outline" className="font-semibold" asChild>
                    <Link to="/account/rosters">
                      {t("rosters.manage")}
                      <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                    </Link>
                  </Button>
                </div>
              </section>
            </>
          ) : null}
          {mode === "manage" && tab === "schedule" ? (
            <>
              {/* #897: one prominent signed-in entry to My MatchMax (/activity). */}
              <Link
                to="/activity"
                className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4 transition-colors hover:border-[color:var(--brand-link)]"
              >
                <span>
                  <span className="block text-base font-bold text-[color:var(--ink)]">
                    {t("activity.title")}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {t("account.activity_entry_desc")}
                  </span>
                </span>
                <span aria-hidden className="text-lg text-muted-foreground">
                  →
                </span>
              </Link>
              <ScheduleShortcut />
            </>
          ) : null}
        </div>
      </main>
      {user ? (
        <ProfileEditDialog
          open={profileEditOpen}
          onOpenChange={setProfileEditOpen}
          userId={user.id}
        />
      ) : null}
      <SiteFooter />
    </div>
  );
}

/**
 * #328: one open gig order with its delivery action, file_back uploads a
 * return file (PDF/DOCX); session/package mark complete with an optional
 * note. Buyer identity never appears here (the server fn never returns it).
 */
function GigFulfillRow({ order }: { order: MyGigOrderRow }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const isFileBack = order.deliveryType === "file_back";
  const fileTooLarge = file != null && file.size > MAX_GIG_FILE_BYTES;

  // #328 file_back: the tutor must be able to READ the buyer's source
  // before annotating it (grok re-review 2026-10-17: upload-only flow).
  const sourceUrl = useMutation({
    mutationFn: () => getGigBuyerSourceUrl({ data: { orderId: order.orderId } }),
    onSuccess: (result) => window.open(result.signedUrl, "_blank", "noopener"),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t("account.source_file_unavailable")),
  });

  const deliver = useMutation({
    mutationFn: async () => {
      const base64 = file ? await fileToBase64(file) : undefined;
      return deliverGigOrder({
        data: {
          orderId: order.orderId,
          completionNote: isFileBack ? undefined : note.trim() || undefined,
          base64Data: base64,
          fileName: file?.name,
        },
      });
    },
    onSuccess: () => {
      toast.success(t("account.fulfill_done"));
      void queryClient.invalidateQueries({ queryKey: ["account", "my-gig-orders"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : t("account.fulfill_failed")),
  });

  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold">{order.title}</p>
            {order.status === "past_due" ? (
              <span className="rounded-md bg-[#F4212E]/10 px-2 py-0.5 text-xs font-bold text-destructive">
                {t("account.order_past_due")}
              </span>
            ) : (
              <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-bold text-amber-700">
                {t("account.order_awaiting_delivery")}
              </span>
            )}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            {order.deliveryType ? <span>{t(gigDeliveryLabelKey(order.deliveryType))}</span> : null}
            <span>{t("notes.price", { amount: order.grossHkd })}</span>
            {order.fulfillmentDueAt ? (
              <span>
                {t("account.order_due", {
                  date: new Date(order.fulfillmentDueAt).toLocaleDateString(),
                })}
              </span>
            ) : null}
          </p>
        </div>
      </div>
      <div className="mt-3 space-y-2 border-t border-border pt-3">
        {isFileBack ? (
          <div className="space-y-1.5">
            {order.hasSourceFile ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="font-semibold"
                disabled={sourceUrl.isPending}
                onClick={() => sourceUrl.mutate()}
              >
                {sourceUrl.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Download className="mr-2 h-4 w-4" aria-hidden />
                )}
                {t("account.source_file_download")}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">{t("account.source_file_waiting")}</p>
            )}
            <Label htmlFor={`return-file-${order.orderId}`}>{t("account.return_file_label")}</Label>
            <Input
              id={`return-file-${order.orderId}`}
              type="file"
              accept=".pdf,.docx"
              className="h-11 cursor-pointer"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            {fileTooLarge ? (
              <p className="text-xs text-destructive">{t("gigs.form.return_too_large")}</p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor={`completion-note-${order.orderId}`}>
              {t("account.fulfillment_note_label")}
            </Label>
            <Input
              id={`completion-note-${order.orderId}`}
              value={note}
              maxLength={300}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("account.fulfillment_note_placeholder")}
              className="h-11"
            />
          </div>
        )}
        <div>
          <Button
            variant="outline"
            className="font-semibold"
            disabled={deliver.isPending || fileTooLarge || (isFileBack && !file)}
            onClick={() => deliver.mutate()}
          >
            {deliver.isPending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            ) : null}
            {isFileBack ? t("account.fulfill_deliver") : t("account.fulfill_complete")}
          </Button>
        </div>
      </div>
    </li>
  );
}
