import { useCallback, useEffect, useMemo, type ComponentType } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import {
  Bell,
  BookOpen,
  Bookmark,
  CalendarClock,
  Database,
  Gift,
  GraduationCap,
  Home,
  KeyRound,
  LogOut,
  Settings2,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { useAuth } from "@/features/auth/useAuth";
import { LESSONS_ANCHOR_ID } from "@/features/cases/calendar-anchors";
import { SettingsUtilityRows } from "./settings-utility-rows";
import { MyTutorPerformanceCard } from "@/features/cases/case-manager/my-tutor-performance";
import { TutorStatusSplitBanner } from "@/features/tutors/split-status-banner";
import { AccountSection } from "@/features/settings/sections/account-section";
import { AvailabilitySection } from "@/features/settings/sections/availability-section";
import { AvailabilityGridEditor } from "@/features/settings/sections/availability-grid-editor";
import { CalendarWindowsEditor } from "@/features/cases/tutor/calendar-windows-editor";
import { TutorCasesSection } from "@/features/cases/tutor/tutor-cases-section";
import { TutorHomeSection } from "@/features/cases/tutor/tutor-home";
import { TutorWeekView } from "@/features/cases/tutor/week-view";
import { DangerZoneSection } from "@/features/settings/sections/danger-zone-section";
import { GeneralSection } from "@/features/settings/sections/general-section";
import { GroupClassesSection } from "@/features/settings/sections/group-classes-section";
import { MyTutorProfileSection } from "@/features/settings/sections/my-tutor-profile-section";
import { AchievementProofsSection } from "@/features/settings/sections/achievement-proofs-section";
import { NotificationsSection } from "@/features/settings/sections/notifications-section";
import { PrivacySection } from "@/features/settings/sections/privacy-section";
import { ReferralsSection } from "@/features/settings/sections/referrals-section";
import { SafetySection } from "@/features/safety/safety-section";
import { StudyMaterialsSection } from "@/features/settings/sections/study-materials-section";
import {
  categoryFromHash,
  type SettingsCategory,
  type SettingsProfile,
  type SettingsProfileUpdate,
  type SettingsSectionProps,
} from "@/features/settings/types";
import { supabase } from "@/integrations/supabase/client";
import { TutorCoachTour } from "@/features/tours/TutorCoachTour";
import { cn } from "@/lib/utils";

const CATEGORY_META: Record<SettingsCategory, { labelKey: string; icon: typeof Settings2 }> = {
  home: { labelKey: "settings.nav.home", icon: Home },
  general: { labelKey: "settings.nav.general", icon: Settings2 },
  "my-tutor": { labelKey: "settings.nav.my_tutor", icon: GraduationCap },
  availability: { labelKey: "settings.nav.availability", icon: CalendarClock },
  "group-classes": { labelKey: "settings.nav.group_classes", icon: Users },
  lessons: { labelKey: "settings.nav.lessons", icon: CalendarClock },
  materials: { labelKey: "settings.nav.materials", icon: BookOpen },
  account: { labelKey: "settings.nav.account", icon: UserCog },
  safety: { labelKey: "settings.nav.safety", icon: ShieldCheck },
  notifications: { labelKey: "settings.nav.notifications", icon: Bell },
  referrals: { labelKey: "settings.nav.referrals", icon: Gift },
  privacy: { labelKey: "settings.nav.privacy", icon: Database },
  "danger-zone": { labelKey: "settings.nav.danger", icon: Trash2 },
};

/**
 * Issue #116: the Availability tab holds the existing start-date/capacity card
 * plus the new self-serve weekly availability grid beneath it.
 */
function AvailabilityTab(_props: SettingsSectionProps) {
  return (
    <div className="space-y-6">
      {/* AvailabilitySection takes no props (it reads auth + queries itself). */}
      <AvailabilitySection />
      <AvailabilityGridEditor />
      {/* #204: bookable weekly windows + blackout dates (separate from the display grid above). */}
      <CalendarWindowsEditor />
    </div>
  );
}

/**
 * Issue #202: the Tutor home tab, today's next lesson, pending confirms,
 * admin-fee status and the notes summary. Tutor-only, default landing tab.
 */
function HomeTab(_props: SettingsSectionProps) {
  return (
    <>
      <TutorHomeSection />
      {/* #736: the tutor's own 12-week record (hours, homework, rating). */}
      <MyTutorPerformanceCard />
    </>
  );
}

/**
 * Issue #650: the Safety tab — ONE optional trusted contact per account
 * (CEO lock, max 1). The section reads the signed-in user id itself.
 */
function SafetyTab(props: SettingsSectionProps) {
  return <SafetySection userId={props.user.id} />;
}

/**
 * #201/#204: the Lessons tab, SoR cases with lesson actions, the 14-day week
 * view and the Tutor Plus banner. Tutor-only (same gate as availability).
 */
function LessonsTab(_props: SettingsSectionProps) {
  return (
    // #828: the Calendar hub deep-links here with #lessons; keep the id in sync
    // via LESSONS_ANCHOR_ID so the hash has a target to land on.
    <div id={LESSONS_ANCHOR_ID} className="space-y-6">
      <TutorCasesSection />
      <TutorWeekView />
    </div>
  );
}

const SECTION_COMPONENTS: Record<SettingsCategory, ComponentType<SettingsSectionProps>> = {
  home: HomeTab,
  general: GeneralSection,
  "my-tutor": MyTutorTab,
  availability: AvailabilityTab,
  "group-classes": GroupClassesSection,
  lessons: LessonsTab,
  materials: StudyMaterialsSection,
  account: AccountSection,
  safety: SafetyTab,
  notifications: NotificationsSection,
  referrals: ReferralsSection,
  privacy: PrivacySection,
  "danger-zone": DangerZoneSection,
};

/** #575: the my-tutor tab shows the profile editor plus the public photo
 * proofs block (own save path, so the big form stays untouched). */
function MyTutorTab(_props: SettingsSectionProps) {
  return (
    <>
      <MyTutorProfileSection />
      <AchievementProofsSection />
    </>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { user, signOut, hasAnyRole, hasRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isInternal = hasAnyRole(["admin", "staff", "super_admin"]);

  const userId = user?.id;

  // The referral program is tutor-only: the tab appears once the signed-in
  // account is linked to a tutor card (tutors.user_id, set by admins).
  // Issue #658: the query also feeds the 1-tap status-split banner.
  const tutorLinkQuery = useQuery({
    queryKey: ["settings", "tutor-link", userId],
    queryFn: async () => {
      if (!userId) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("tutors")
        .select("id, tutor_status")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string; tutor_status: string | null } | null;
    },
    enabled: Boolean(userId),
  });
  const hasLinkedTutor = Boolean(tutorLinkQuery.data);

  // #202: tutors land on their Home tab when the URL has no explicit hash;
  // everyone else (and every deep link) keeps the hashed category.
  const activeCategory = location.hash
    ? categoryFromHash(location.hash)
    : hasLinkedTutor
      ? ("home" as SettingsCategory)
      : categoryFromHash("");

  // Issue #131: the Study Materials upload tab is Verified-only
  // (verification_tier = 'tier_2_verified' on the linked tutor card).
  // is_published drives the once-only coach-mark tour (issue #397), it must
  // fire after approval + publication, not on a merely submitted application.
  const tutorVerifiedQuery = useQuery({
    queryKey: ["settings", "tutor-verified", userId],
    queryFn: async () => {
      if (!userId) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("tutors")
        .select("id, verification_tier, is_published")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data as {
        id: string;
        verification_tier: string | null;
        is_published: boolean | null;
      } | null;
    },
    enabled: Boolean(userId),
  });
  const isVerifiedTutor = tutorVerifiedQuery.data?.verification_tier === "tier_2_verified";

  const categories = useMemo(() => {
    const all = Object.keys(CATEGORY_META) as SettingsCategory[];
    return all.filter((category) => {
      if (category === "account" && isInternal) return false;
      // #202: the Tutor home tab is tutor-only (same gate as the other
      // tutor tabs, the account must be linked to a tutor card).
      if (category === "home") return hasLinkedTutor;
      // Availability, referrals and my-tutor are tutor-only: all need the
      // signed-in account to be linked to a tutor card (tutors.user_id,
      // set by admins in the editor's Assigned Account section).
      if (
        category === "availability" ||
        category === "referrals" ||
        category === "my-tutor" ||
        category === "group-classes" ||
        category === "lessons"
      ) {
        return hasLinkedTutor;
      }
      // Materials upload is Verified-only (issue #131's access moat).
      if (category === "materials") return isVerifiedTutor;
      return true;
    });
  }, [isInternal, hasLinkedTutor, isVerifiedTutor]);

  const profileQuery = useQuery({
    queryKey: ["settings", "profile", userId],
    queryFn: async () => {
      if (!userId) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "display_name, handle, phone, locale, notification_preferences, tos_accepted_at, date_of_birth, marketing_email_opt_in",
        )
        .eq("id", userId)
        .maybeSingle();
      if (error) throw error;
      return data as SettingsProfile;
    },
    enabled: Boolean(userId),
  });

  useEffect(() => {
    if (profileQuery.isError) {
      toast.error(t("settings.load_error"));
    }
  }, [profileQuery.isError, t]);

  const updateProfile = useCallback(
    async (fields: SettingsProfileUpdate) => {
      if (!userId) return false;
      const { error } = await supabase.from("profiles").update(fields).eq("id", userId);
      if (error) {
        toast.error(error.message);
        return false;
      }
      await queryClient.invalidateQueries({ queryKey: ["settings", "profile", userId] });
      return true;
    },
    [queryClient, userId],
  );

  // Issue #198: jump to the top on mount only (covers deep links like
  // /dashboard#security). Switching tabs must keep the scroll position —
  // the sidebar sits mid-page, so resetting it on every click yanked the
  // user's viewport back to the header on each switch.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // #501: Settings no longer hosts profile editing. Legacy /dashboard#profile
  // deep links (old bookmarks, older app versions) retarget to the Account
  // home, where the edit-profile dialog now lives.
  useEffect(() => {
    if (location.hash === "#profile") {
      void navigate({ to: "/account", replace: true });
    }
  }, [location.hash, navigate]);

  if (!user) return null;

  const sectionProps: SettingsSectionProps = {
    user,
    profile: profileQuery.data,
    updateProfile,
  };
  const ActiveSection = SECTION_COMPONENTS[activeCategory];

  const navButtonClass = (active: boolean) =>
    cn(
      "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ring)]",
      active
        ? "bg-[color:var(--ink)]/5 font-semibold text-[color:var(--ink)]"
        : "font-medium text-muted-foreground hover:bg-[color:var(--ink)]/5 hover:text-[color:var(--ink)]",
    );

  function selectCategory(category: SettingsCategory) {
    if (category === activeCategory) return;
    void navigate({ to: "/dashboard", hash: category });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[color:var(--surface-subtle)] text-[color:var(--ink)]">
      {/* Issue #397: once-only coach-mark tour for published tutors. */}
      <TutorCoachTour enabled={hasLinkedTutor && tutorVerifiedQuery.data?.is_published === true} />
      <SiteHeader />
      <main className="flex-1">
        <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
          <header className="border-b border-[color:var(--ink)]/10 pb-8">
            <h1 className="text-3xl font-bold tracking-tight text-[color:var(--ink)] sm:text-4xl">
              {t("settings.title")}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
              {t("settings.subtitle")}
            </p>
          </header>

          <div className="grid gap-6 pt-8 lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-14 lg:pt-10">
            <div className="min-w-0 lg:col-span-2 lg:max-w-3xl">
              {/* Issue #658 §2.2: 1-tap split banner for legacy bundled
                  profiles (self-disappears once the tutor picks FT or PT). */}
              {hasLinkedTutor ? (
                <div className="mb-6">
                  <TutorStatusSplitBanner tutorStatus={tutorLinkQuery.data?.tutor_status ?? null} />
                </div>
              ) : null}
              {/* #907 CEO lock: no "Suggested for you" promo grid in Settings. */}
            </div>
          </div>

          <div className="grid gap-6 pt-8 lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-14 lg:pt-10">
            {/* min-w-0: without it the grid track stretches to the pills row's
                max-content width, widening the whole page on mobile (#146). */}
            <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
              {/* Mobile: horizontally scrollable category pills */}
              <nav
                aria-label={t("settings.title")}
                className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden"
              >
                {categories.map((category) => {
                  const { labelKey, icon: Icon } = CATEGORY_META[category];
                  const active = category === activeCategory;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => selectCategory(category)}
                      aria-current={active ? "true" : undefined}
                      data-tour={category === "materials" ? "tutor-materials" : undefined}
                      className={cn(
                        "flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--ring)]",
                        active
                          ? "border-[color:var(--ink)]/20 bg-[color:var(--ink)]/5 font-bold text-[color:var(--ink)]"
                          : "border-[color:var(--ink)]/10 bg-[color:var(--surface)] font-medium text-[color:var(--ink)]/65 hover:bg-[color:var(--ink)]/5",
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {t(labelKey)}
                    </button>
                  );
                })}
              </nav>

              {/* Desktop: sidebar category list */}
              <nav className="hidden space-y-1 lg:block" aria-label={t("settings.title")}>
                <Link
                  to="/saved-posts"
                  className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-[color:var(--ink)]/5 hover:text-[color:var(--ink)]"
                >
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                  {t("settings.nav.saved_posts")}
                </Link>
                <div className="my-2 border-t border-[color:var(--ink)]/10" aria-hidden />
                {categories.map((category) => {
                  const { labelKey, icon: Icon } = CATEGORY_META[category];
                  const active = category === activeCategory;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => selectCategory(category)}
                      aria-current={active ? "true" : undefined}
                      data-tour={category === "materials" ? "tutor-materials" : undefined}
                      className={cn("w-full text-left", navButtonClass(active))}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {t(labelKey)}
                    </button>
                  );
                })}
                <div className="my-2 border-t border-[color:var(--ink)]/10" aria-hidden />
                <Button
                  variant="outline"
                  onClick={() => void signOut()}
                  className="w-full justify-start gap-2 border-[color:var(--ink)]/15 text-sm font-semibold text-[color:var(--ink)] hover:bg-[color:var(--destructive)]/10 hover:text-[color:var(--destructive)]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {t("settings.nav.sign_out")}
                </Button>
              </nav>
            </aside>

            <div className="min-w-0 max-w-3xl">
              <ActiveSection {...sectionProps} />
              {/* #907 §6: utility rows relocated from the old phone /me list. */}
              <SettingsUtilityRows />
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
