import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  CalendarDays,
  ClipboardList,
  Download,
  IdCard,
  Info,
  LayoutGrid,
  Pencil,
  Settings,
  Share2,
  Star,
  Store,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { InitialAvatar } from "@/components/ui/initial-avatar";
import { useAuth } from "@/features/auth/useAuth";
import { useMyOrganization } from "@/features/business/useMyOrganization";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { HUB_MODES, HUB_TABS, hubTabLabelKey, type HubMode, type HubTab } from "./account-hub-nav";

const pressable =
  "transition-[transform,background-color,border-color] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * #907: profile block of the unified Account hub. Avatar, name, @handle,
 * role line, short bio, Edit profile / Share, and the Settings gear (the gear
 * only exists on this screen, so it never shows on other tabs).
 */
export function AccountHubHeader({
  name,
  handle,
  photoUrl,
  roleLine,
  bio,
  verified,
  shareUrl,
  openActionCount,
  onEdit,
}: {
  name: string;
  handle: string | null;
  photoUrl: string | null;
  roleLine: string;
  bio: string | null;
  verified: boolean;
  shareUrl: string | null;
  openActionCount: number;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();

  const share = async () => {
    if (!shareUrl) {
      toast.info(t("account_hub.share_unpublished"));
      return;
    }
    const url = `${window.location.origin}${shareUrl}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success(t("account_hub.share_copied"));
    } catch {
      // The user closed the share sheet; nothing to report.
    }
  };

  return (
    <section className="relative">
      <Link
        to="/dashboard"
        aria-label={t("nav.settings")}
        title={t("nav.settings")}
        className={cn(
          "absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-[color:var(--ink)] hover:bg-[color:var(--foreground)]/[0.06]",
          pressable,
        )}
      >
        <Settings className="h-6 w-6" aria-hidden />
      </Link>
      <div className="flex items-center gap-4 pr-12">
        {photoUrl ? (
          <img src={photoUrl} alt="" className="h-20 w-20 shrink-0 rounded-full object-cover" />
        ) : (
          <InitialAvatar
            stableId={user?.id ?? name}
            name={name}
            className="h-20 w-20 shrink-0 border-0 text-2xl"
          />
        )}
        <div className="min-w-0">
          <h1 className="flex items-center gap-1.5 text-2xl font-bold tracking-tight text-[color:var(--ink)]">
            <span className="truncate">{name}</span>
            {verified ? (
              <span
                aria-label={t("account_hub.verified")}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[color:var(--brand-link)] text-[11px] font-bold text-white"
              >
                ✓
              </span>
            ) : null}
          </h1>
          <p className="truncate text-sm text-muted-foreground">
            {handle ? `@${handle} · ` : ""}
            {roleLine}
          </p>
        </div>
      </div>
      {bio ? <p className="mt-3 line-clamp-3 text-sm text-[color:var(--ink)]">{bio}</p> : null}
      {openActionCount > 0 ? (
        <Link
          to="/notifications"
          className="mt-3 inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/[0.08] px-3.5 py-1.5 text-sm font-semibold text-amber-700"
        >
          <AlertCircle className="h-4 w-4" aria-hidden />
          {t("sor.account_actions_needed", { count: openActionCount })}
        </Link>
      ) : null}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="outline" className={cn("h-11 font-semibold", pressable)} onClick={onEdit}>
          <Pencil className="mr-2 h-4 w-4" aria-hidden />
          {t("account.edit_profile")}
        </Button>
        <Button
          variant="outline"
          className={cn("h-11 font-semibold", pressable)}
          onClick={() => void share()}
        >
          <Share2 className="mr-2 h-4 w-4" aria-hidden />
          {t("account_hub.share")}
        </Button>
      </div>
    </section>
  );
}

const MODE_ICON: Record<HubMode, LucideIcon> = {
  profile: UserRound,
  notes: BookOpen,
  manage: ClipboardList,
};

/** #907: exactly three primary mode buttons. */
export function HubModeBar({ mode, onMode }: { mode: HubMode; onMode: (mode: HubMode) => void }) {
  const { t } = useTranslation();
  return (
    <div
      role="tablist"
      aria-label={t("account_hub.modes_aria")}
      className="mt-5 grid grid-cols-3 gap-2"
    >
      {HUB_MODES.map((value) => {
        const Icon = MODE_ICON[value];
        const active = value === mode;
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onMode(value)}
            className={cn(
              "flex h-11 items-center justify-center gap-1.5 rounded-xl border text-sm font-bold",
              pressable,
              active
                ? "border-[color:var(--ink)] bg-[color:var(--ink)] text-[color:var(--surface)]"
                : "border-border bg-card text-[color:var(--ink)] hover:bg-[color:var(--surface-subtle)]",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {t(`account_hub.mode_${value}`)}
          </button>
        );
      })}
    </div>
  );
}

const TAB_ICON: Record<string, LucideIcon> = {
  featured: Star,
  card: IdCard,
  saved: Bookmark,
  about: Info,
  selling: Store,
  bought: Download,
  studio: Wallet,
  cases: LayoutGrid,
  rosters: Users,
  schedule: CalendarDays,
};

/** #907: Instagram-style content-type tabs (icon + short label). */
export function HubTabBar({
  mode,
  tab,
  isTutor,
  onTab,
}: {
  mode: HubMode;
  tab: HubTab;
  isTutor: boolean;
  onTab: (tab: HubTab) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="tablist"
      aria-label={t(`account_hub.mode_${mode}`)}
      className="mt-4 flex border-b border-border"
    >
      {(HUB_TABS[mode] as readonly HubTab[]).map((value) => {
        const Icon = TAB_ICON[value] ?? Star;
        const active = value === tab;
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onTab(value)}
            className={cn(
              "-mb-px flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 border-b-2 px-1 pb-2 pt-1.5 text-xs font-semibold",
              pressable,
              active
                ? "border-[color:var(--ink)] text-[color:var(--ink)]"
                : "border-transparent text-muted-foreground hover:text-[color:var(--ink)]",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span className="truncate">{t(hubTabLabelKey(mode, value, isTutor))}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * #907 §5: dual-role accounts switch Learning / Teaching with an inline
 * compact pill (replaces the old "Switch to Teaching" list row).
 */
export function RoleContextPill() {
  const { t } = useTranslation();
  const { hasRole, activeRole, refreshRoles } = useAuth();
  const [busy, setBusy] = useState(false);
  if (!hasRole("tutor")) return null;
  const switchTo = async (role: "parent" | "tutor") => {
    if (busy || role === activeRole) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("switch_role", { _role: role });
      if (error) throw error;
      await refreshRoles();
      toast.success(
        role === "tutor" ? t("nav.mode_switched_teaching") : t("nav.mode_switched_learning"),
      );
    } catch {
      toast.error(t("nav.mode_switch_error"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      role="group"
      aria-label={t("nav.mode_label")}
      className="mt-4 inline-flex rounded-full border border-border p-0.5"
    >
      {(["parent", "tutor"] as const).map((role) => (
        <button
          key={role}
          type="button"
          disabled={busy}
          aria-pressed={activeRole === role}
          onClick={() => void switchTo(role)}
          className={cn(
            "min-h-9 rounded-full px-4 text-xs font-bold",
            pressable,
            activeRole === role
              ? "bg-[color:var(--ink)] text-[color:var(--surface)]"
              : "text-[color:var(--ink)]/70",
          )}
        >
          {t(role === "tutor" ? "account_hub.context_teaching" : "account_hub.context_learning")}
        </button>
      ))}
    </div>
  );
}

/**
 * #907 §5 / #550: members of an approved centre workspace get a
 * Personal / {Centre} context switch. The centre side opens the existing
 * internal workspace; it never publishes /business/:slug (flag stays off).
 */
export function CentreContextPill() {
  const { t } = useTranslation();
  const { membership, organization } = useMyOrganization();
  if (!membership || membership.status !== "active" || !organization) return null;
  const centreName = organization.name || t("nav.my_business");
  return (
    <div className="mb-4 inline-flex rounded-full border border-border p-0.5 text-xs font-bold">
      <span className="rounded-full bg-[color:var(--ink)] px-4 py-2 text-[color:var(--surface)]">
        {t("account_hub.context_personal")}
      </span>
      <Link
        to="/business"
        search={{ tab: undefined }}
        className={cn("rounded-full px-4 py-2 text-[color:var(--ink)]/70", pressable)}
      >
        {centreName}
      </Link>
    </div>
  );
}
