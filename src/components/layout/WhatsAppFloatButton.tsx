import { useRouterState } from "@tanstack/react-router";

import { useCompareBarVisible } from "@/lib/compare-bar";
import { useWhatsAppNumber } from "@/lib/use-whatsapp-number";
import { buildWhatsAppPrefill } from "@/features/tutors/tutor-display";
import { learnerCurriculumLabel } from "@/features/children/learner-context";
import i18n from "@/features/i18n/config";

// Custom SVG since Lucide doesn't include brand icons
export function WhatsAppIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 0 0-.57-.012c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  );
}

/**
 * Floating WhatsApp support button (#207, removed 2026-10-08 as a desktop
 * dead end, restored 2026-10-18 on Ryan's call: mobile-first traffic is the
 * audience and the wa.me link hands off to WhatsApp Web on desktop).
 * Hidden on /join (that flow has its own activation step) and while the
 * mobile tutor/case compare bar is up, both sit in the same 5rem bottom
 * band and the float (z-50) would paint over the bar's Compare/Clear
 * controls (mirrors BackToTopButton); the hotline
 * digits come from app_settings.whatsapp_number via the server value.
 * Also hidden on /help/* (issue #500): every help article renders its own
 * ungated WhatsApp contact band, so the float would duplicate it.
 */
export function WhatsAppFloatButton() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const compareBarVisible = useCompareBarVisible();
  const isHelpRoute = pathname === "/help" || pathname.startsWith("/help/");
  // #897: the request form carries its own WhatsApp promise and submit
  // button; the floating bubble must never cover it on a phone.
  const isRequestForm = pathname === "/case-request";
  // #907: never over the Account hub (gear, mode buttons) or Settings
  // (currency, Sign out); WhatsApp help lives in Settings → Help there.
  const isAccountSurface =
    pathname === "/me" || pathname === "/account" || pathname.startsWith("/dashboard");
  const digits = useWhatsAppNumber(
    !isHelpRoute && !isRequestForm && !isAccountSurface && pathname !== "/join",
  );
  // #759 Part 4 (was #751): the float rides along with any Explore search
  // filters the parent already applied (curriculum, subject(s), mode, MTR
  // station) — the same zero-retype contract the tutor-card CTAs honour.
  // No tutor identity: the float is the general help entry (#454 §1).
  const searchParams = useRouterState({ select: (state) => state.location.search }) as Record<
    string,
    unknown
  >;
  if (
    isHelpRoute ||
    isRequestForm ||
    isAccountSurface ||
    pathname === "/join" ||
    compareBarVisible ||
    !digits
  )
    return null;

  const category = typeof searchParams.category === "string" ? searchParams.category : "";
  const subject = typeof searchParams.subject === "string" ? searchParams.subject.trim() : "";
  const subjectsExtra =
    typeof searchParams.subjects_extra === "string" ? searchParams.subjects_extra : "";
  const mode = typeof searchParams.mode === "string" ? searchParams.mode : "";
  const station = typeof searchParams.station === "string" ? searchParams.station.trim() : "";
  const subjects = [subject, ...subjectsExtra.split("||")]
    .map((value) => value.trim())
    .filter(Boolean);
  const hasSearchContext = Boolean(category || subjects.length > 0 || mode || station);
  const message = buildWhatsAppPrefill({
    language: i18n.language,
    search: hasSearchContext
      ? {
          curriculum: category ? learnerCurriculumLabel(category) : null,
          subjects,
          mode: mode === "in_person" ? "in_person" : mode === "online" ? "online" : null,
          station: mode === "in_person" ? station : null,
        }
      : null,
  });
  const href = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label="Contact MatchMax support on WhatsApp"
      // #713 AC-ENT-2: no delayed entrance — the float is there with the
      // first paint (retired entrance choreography), in every motion setting.
      // #713 AC-RED-1: reduced motion keeps the hover fill, drops the scale.
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-50 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[color:var(--brand-whatsapp)] text-white transition-[scale,background-color] duration-200 hover:scale-105 hover:bg-[color:var(--brand-whatsapp-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ink)] focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:hover:scale-100 lg:bottom-6 lg:right-6"
    >
      <WhatsAppIcon className="h-7 w-7" aria-hidden="true" />
      <span className="sr-only">WhatsApp support</span>
    </a>
  );
}
