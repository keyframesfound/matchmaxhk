import { Link } from "@tanstack/react-router";
import {
  Activity,
  BellRing,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  Gift,
  Globe,
  LogOut,
  Moon,
  Scale,
  ShieldCheck,
  Sun,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CurrencyToggle } from "@/components/brand/CurrencyToggle";
import { LanguageToggle } from "@/components/brand/LanguageToggle";
import { useAuth } from "@/features/auth/useAuth";
import { useMyOrganization } from "@/features/business/useMyOrganization";
import { useTheme } from "@/features/theme/ThemeProvider";
import { CENTRE_MARKET_ENABLED } from "@/lib/feature-flags";

const rowClass =
  "flex min-h-11 w-full items-center gap-3.5 px-1 py-3 text-[15px] font-medium text-[color:var(--ink)] transition-[transform,color] duration-150 hover:text-[color:var(--ink)]/80 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Row({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center">{icon}</span>
      <span className="min-w-0 flex-1 text-left">{label}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-1 text-xs font-semibold text-muted-foreground">{title}</h2>
      <div className="divide-y divide-border rounded-2xl border border-border bg-[color:var(--surface)] px-4">
        {children}
      </div>
    </section>
  );
}

/**
 * #907 §6: the utility rows that used to stack on the phone /me page now live
 * in Settings (opened from the Account hub's gear): Account · Preferences ·
 * MatchMax · Sign out. Privacy and Safety are Settings tabs already.
 */
export function SettingsUtilityRows() {
  const { t } = useTranslation();
  const { user, signOut, hasAnyRole } = useAuth();
  const { membership } = useMyOrganization();
  const { theme, setTheme } = useTheme();
  const useDarkTheme = theme !== "dark";
  const isAdmin = hasAnyRole(["admin", "super_admin"]);
  const icon = (Icon: typeof Activity) => <Icon className="h-5 w-5" aria-hidden />;

  return (
    <div className="mt-10 border-t border-[color:var(--ink)]/10 pt-2">
      <Group title={t("account_hub.settings_account")}>
        <Link to="/activity" className={rowClass}>
          <Row icon={icon(Activity)} label={t("account_hub.activity_row")} />
        </Link>
        <Link to="/notifications" className={rowClass}>
          <Row icon={icon(BellRing)} label={t("account_hub.notifications")} />
        </Link>
        <Link to="/account/studio" className={rowClass}>
          <Row icon={icon(Wallet)} label={t("studio.title")} />
        </Link>
        <Link to="/calendar" className={rowClass}>
          <Row icon={icon(CalendarDays)} label={t("nav.tab_calendar")} />
        </Link>
        {CENTRE_MARKET_ENABLED || membership ? (
          membership ? (
            <Link to="/business" search={{ tab: undefined }} className={rowClass}>
              <Row icon={icon(Building2)} label={t("nav.my_business")} />
            </Link>
          ) : (
            <Link to="/business/join" className={rowClass}>
              <Row icon={icon(Building2)} label={t("nav.for_business")} />
            </Link>
          )
        ) : null}
        {isAdmin ? (
          <Link to="/admin" className={rowClass}>
            <Row icon={icon(ShieldCheck)} label={t("nav.admin")} />
          </Link>
        ) : null}
      </Group>

      <Group title={t("account_hub.section_preferences")}>
        <button
          type="button"
          onClick={() => setTheme(useDarkTheme ? "dark" : "light")}
          className={rowClass}
        >
          <Row
            icon={icon(useDarkTheme ? Moon : Sun)}
            label={useDarkTheme ? t("nav.dark_mode") : t("nav.light_mode")}
          />
        </button>
        <div className="flex min-h-11 items-center gap-3.5 px-1 py-3">
          <span className="flex h-6 w-6 items-center justify-center">{icon(Globe)}</span>
          <span className="flex-1 text-[15px] font-medium text-[color:var(--ink)]">
            {t("nav.account_language")}
          </span>
          <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">
            <LanguageToggle />
            <CurrencyToggle />
          </span>
        </div>
      </Group>

      <Group title={t("account_hub.settings_matchmax")}>
        <Link to="/guide" className={rowClass}>
          <Row icon={icon(BookOpen)} label={t("nav.how")} />
        </Link>
        <Link to="/guide/refer" className={rowClass}>
          <Row icon={icon(Gift)} label={t("account_hub.refer")} />
        </Link>
        <Link to="/help" className={rowClass}>
          <Row icon={icon(CircleHelp)} label={t("nav.help")} />
        </Link>
        <Link to="/tos" className={rowClass}>
          <Row icon={icon(Scale)} label={t("account_hub.legal")} />
        </Link>
      </Group>

      {user ? (
        <button
          type="button"
          onClick={() => void signOut()}
          className="mt-6 flex min-h-11 items-center gap-2 text-[15px] font-semibold text-[color:var(--ink)] underline underline-offset-4 lg:hidden"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          {t("nav.sign_out")}
        </button>
      ) : null}
    </div>
  );
}
