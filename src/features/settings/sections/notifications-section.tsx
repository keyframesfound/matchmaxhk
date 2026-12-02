import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { SettingsCard } from "@/features/settings/option-card";
import {
  sanitizeNotificationPrefs,
  type NotificationPrefs,
  type SettingsSectionProps,
} from "@/features/settings/types";
import { useAuth } from "@/features/auth/useAuth";

export function NotificationsSection({ profile, updateProfile }: SettingsSectionProps) {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  // #783 §2.3: explicit, unchecked-by-default marketing email opt-in.
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    if (profile) {
      setPrefs(sanitizeNotificationPrefs(profile.notification_preferences));
      setMarketing(profile.marketing_email_opt_in === true);
    }
  }, [profile]);

  async function toggleMarketing(next: boolean) {
    setMarketing(next);
    const ok = await updateProfile({ marketing_email_opt_in: next });
    if (!ok) {
      setMarketing(!next);
      toast.error(t("settings.notifications.save_error"));
      return;
    }
    toast.success(t("settings.notifications.saved"));
  }

  async function togglePref(key: keyof NotificationPrefs, next: boolean) {
    if (!prefs) return;
    const optimistic: NotificationPrefs = { ...prefs, [key]: next };
    setPrefs(optimistic);
    const ok = await updateProfile({ notification_preferences: optimistic });
    if (!ok) {
      setPrefs(prefs);
      toast.error(t("settings.notifications.save_error"));
      return;
    }
    toast.success(t("settings.notifications.saved"));
  }

  const rows: {
    key: keyof NotificationPrefs;
    titleKey: string;
    descKey: string;
  }[] = [
    {
      key: "case_updates",
      titleKey: "settings.notifications.case_updates",
      descKey: "settings.notifications.case_updates_desc",
    },
    {
      key: "match_suggestions",
      titleKey: "settings.notifications.match_suggestions",
      descKey: "settings.notifications.match_suggestions_desc",
    },
    ...(hasRole("tutor")
      ? [
          {
            key: "tutor_leads" as const,
            titleKey: "settings.notifications.tutor_leads",
            descKey: "settings.notifications.tutor_leads_desc",
          },
          {
            key: "case_match_alerts" as const,
            titleKey: "settings.notifications.case_match_alerts",
            descKey: "settings.notifications.case_match_alerts_desc",
          },
        ]
      : []),
    {
      key: "product_news",
      titleKey: "settings.notifications.product_news",
      descKey: "settings.notifications.product_news_desc",
    },
  ];

  return (
    <SettingsCard
      title={t("settings.notifications.title")}
      description={t("settings.notifications.description")}
    >
      <p className="mb-5 rounded-xl border border-[color:var(--ink)]/10 bg-[color:var(--surface-subtle)] px-4 py-3 text-xs leading-5 text-[color:var(--ink)]/65">
        {t("settings.notifications.hint")}
      </p>
      {prefs ? (
        <div className="divide-y divide-[color:var(--ink)]/10">
          {rows.map((row) => (
            <div
              key={row.key}
              className="flex items-center justify-between gap-6 py-4 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <Label
                  htmlFor={`notif-${row.key}`}
                  className="text-sm font-bold text-[color:var(--ink)]"
                >
                  {t(row.titleKey)}
                </Label>
                <p className="mt-0.5 text-xs leading-5 text-[color:var(--ink)]/60">
                  {t(row.descKey)}
                </p>
              </div>
              <Switch
                id={`notif-${row.key}`}
                checked={prefs[row.key]}
                onCheckedChange={(checked) => void togglePref(row.key, checked)}
              />
            </div>
          ))}
          <div className="flex items-center justify-between gap-6 py-4 last:pb-0">
            <div className="min-w-0">
              <Label
                htmlFor="notif-marketing-email"
                className="text-sm font-bold text-[color:var(--ink)]"
              >
                {t("settings.notifications.marketing_email")}
              </Label>
              <p className="mt-0.5 text-xs leading-5 text-[color:var(--ink)]/60">
                {t("settings.notifications.marketing_email_desc")}
              </p>
            </div>
            <Switch
              id="notif-marketing-email"
              checked={marketing}
              onCheckedChange={(checked) => void toggleMarketing(checked)}
            />
          </div>
        </div>
      ) : (
        // Shape of a loaded notification row: leading icon circle, two text
        // lines of different widths, trailing timestamp stub.
        <div className="divide-y divide-[color:var(--ink)]/10">
          {rows.map((row) => (
            <div
              key={row.key}
              className="flex items-center justify-between gap-6 py-4 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
              </div>
              <Skeleton className="h-3 w-12 shrink-0" />
            </div>
          ))}
        </div>
      )}
    </SettingsCard>
  );
}
