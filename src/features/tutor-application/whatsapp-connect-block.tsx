/**
 * #926: required "Connect on WhatsApp" block at the end of tutor signup.
 *
 * A: message the Business WhatsApp (prefilled #189 greeting with the
 *    application reference), B: follow the official Channel, C: unmute it.
 * The tutor ticks each step; the primary button unlocks once all three are
 * ticked, stamps wa_connect_confirmed_at and collapses into a green
 * Connected state. Nothing here claims WhatsApp verified the steps.
 */

import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { WhatsAppIcon } from "@/components/layout/WhatsAppFloatButton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useWhatsAppNumberState } from "@/lib/use-whatsapp-number";
import {
  EMPTY_WA_CONNECT,
  WA_CONNECT_STEPS,
  WHATSAPP_CHANNEL_URL,
  allStepsTicked,
  parseWaConnectState,
  waConnectStorageKey,
  type WaConnectState,
  type WaConnectStep,
} from "@/features/tutor-application/wa-connect";
import { confirmWhatsAppConnect } from "@/features/tutor-application/wa-connect.functions";

function readStored(key: string): WaConnectState {
  try {
    return parseWaConnectState(window.localStorage.getItem(key));
  } catch {
    return EMPTY_WA_CONNECT;
  }
}

function writeStored(key: string, state: WaConnectState) {
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Private mode or blocked storage: ticks then live for this view only.
  }
}

export function WhatsAppConnectBlock({
  applicationRef,
  greeting,
  liveTutorCode,
}: {
  applicationRef: string;
  greeting: string;
  liveTutorCode: string;
}) {
  const { t } = useTranslation();
  const hotline = useWhatsAppNumberState(true);
  const confirm = useServerFn(confirmWhatsAppConnect);
  const storageKey = waConnectStorageKey(applicationRef);
  const [state, setState] = useState<WaConnectState>(EMPTY_WA_CONNECT);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setState(readStored(storageKey));
  }, [storageKey]);

  const update = (next: WaConnectState) => {
    setState(next);
    writeStored(storageKey, next);
  };

  const toggle = (step: WaConnectStep, value: boolean) =>
    update({ ...state, ticks: { ...state.ticks, [step]: value } });

  const onConfirm = async () => {
    if (!allStepsTicked(state)) return;
    setSaving(true);
    try {
      if (applicationRef) await confirm({ data: { applicationId: applicationRef } });
    } catch (err) {
      // The application is already saved; a failed stamp never blocks the
      // tutor. The local ticks still record the confirmation on this device.
      console.warn("[wa-connect] confirm failed:", err);
    } finally {
      setSaving(false);
      update({ ...state, confirmed: true });
    }
  };

  const businessHref = hotline.digits
    ? `https://wa.me/${hotline.digits}?text=${encodeURIComponent(greeting)}`
    : "";

  const nextLinks = (
    <div className="mt-5 flex flex-wrap gap-3">
      {liveTutorCode ? (
        <Button asChild variant="outline" size="lg" className="rounded-[var(--radius-control)]">
          <Link to="/tutors/$tutorCode" params={{ tutorCode: liveTutorCode }}>
            {t("join.view_live_card")}
          </Link>
        </Button>
      ) : null}
      <Button asChild variant="outline" size="lg" className="rounded-[var(--radius-control)]">
        <Link to="/account">{t("join.wa_connect.go_account")}</Link>
      </Button>
    </div>
  );

  if (state.confirmed) {
    return (
      <section
        aria-live="polite"
        className="rounded-[var(--radius-panel)] border border-[color:var(--success)] bg-[color:var(--surface)] p-6 sm:p-8"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2
            className="mt-0.5 h-6 w-6 shrink-0 text-[color:var(--success)]"
            aria-hidden
          />
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[color:var(--ink)]">
              {t("join.wa_connect.connected_title")}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {t("join.wa_connect.connected_body")}
            </p>
          </div>
        </div>
        {nextLinks}
      </section>
    );
  }

  const steps: { step: WaConnectStep; n: number }[] = WA_CONNECT_STEPS.map((step, i) => ({
    step,
    n: i + 1,
  }));

  return (
    <section className="rounded-[var(--radius-panel)] border border-border bg-[color:var(--surface)] p-6 sm:p-10">
      <div className="flex items-center gap-3">
        <WhatsAppIcon className="h-8 w-8 shrink-0 text-[color:var(--brand-whatsapp)]" aria-hidden />
        <h2 className="text-2xl font-bold text-[color:var(--ink)] sm:text-3xl">
          {t("join.wa_connect.title")}
        </h2>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {t("join.wa_connect.lead")}
      </p>

      <ol className="mt-6 grid gap-5">
        {steps.map(({ step, n }) => (
          <li key={step} className="flex items-start gap-3">
            <span
              aria-hidden
              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[color:var(--ink)] text-sm font-bold text-[color:var(--ink)]"
            >
              {n}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-[color:var(--ink)]">
                {t(`join.wa_connect.${step}_title`)}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t(`join.wa_connect.${step}_help`)}
              </p>
              {step === "message" ? (
                <div className="mt-3">
                  {hotline.status === "ready" ? (
                    <Button
                      asChild
                      size="lg"
                      className="h-11 rounded-[var(--radius-control)] bg-[color:var(--brand-whatsapp)] px-5 font-semibold text-white hover:bg-[color:var(--brand-whatsapp-hover)]"
                    >
                      <a href={businessHref} target="_blank" rel="noreferrer">
                        <WhatsAppIcon className="mr-2 h-5 w-5" aria-hidden />
                        {t("join.wa_connect.message_cta")}
                      </a>
                    </Button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        size="lg"
                        disabled
                        className="h-11 rounded-[var(--radius-control)] bg-[color:var(--brand-whatsapp)] px-5 font-semibold text-white"
                      >
                        <WhatsAppIcon className="mr-2 h-5 w-5" aria-hidden />
                        {t("join.wa_connect.message_cta")}
                      </Button>
                      {hotline.status === "failed" ? (
                        <p className="text-sm text-muted-foreground">
                          {t("join.wa_connect.hotline_failed")}{" "}
                          <button
                            type="button"
                            onClick={hotline.retry}
                            className="font-semibold text-[color:var(--brand-link)] underline underline-offset-4"
                          >
                            {t("join.wa_connect.retry")}
                          </button>
                        </p>
                      ) : null}
                    </div>
                  )}
                  <p className="mt-3 rounded-[var(--radius-control)] border border-border bg-[color:var(--surface-subtle)] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                    {t("join.wa_connect.preview", { text: greeting })}
                  </p>
                </div>
              ) : null}
              {step === "follow" ? (
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="mt-3 h-11 rounded-[var(--radius-control)] px-5 font-semibold"
                >
                  <a href={WHATSAPP_CHANNEL_URL} target="_blank" rel="noreferrer">
                    <WhatsAppIcon
                      className="mr-2 h-5 w-5 text-[color:var(--brand-whatsapp)]"
                      aria-hidden
                    />
                    {t("join.wa_connect.follow_cta")}
                  </a>
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      <fieldset className="mt-6 grid gap-3 border-t border-border pt-5">
        <legend className="sr-only">{t("join.wa_connect.checks_legend")}</legend>
        {steps.map(({ step }) => {
          const id = `wa-connect-${step}`;
          return (
            <label key={step} htmlFor={id} className="flex cursor-pointer items-start gap-3">
              <Checkbox
                id={id}
                checked={state.ticks[step]}
                onCheckedChange={(value) => toggle(step, value === true)}
                className="mt-0.5"
              />
              <span className="text-sm leading-relaxed text-[color:var(--ink)]">
                {t(`join.wa_connect.check_${step}`)}
              </span>
            </label>
          );
        })}
      </fieldset>

      <Button
        type="button"
        size="lg"
        disabled={!allStepsTicked(state) || saving}
        onClick={onConfirm}
        className="mt-6 h-12 w-full rounded-[var(--radius-control)] font-semibold sm:w-auto sm:px-8"
      >
        {t("join.wa_connect.confirm")}
      </Button>
      <p className="mt-3 text-xs text-muted-foreground">{t("join.wa_connect.self_confirm")}</p>
    </section>
  );
}
