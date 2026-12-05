/**
 * #926: end-of-signup "Connect on WhatsApp" block, pure parts.
 *
 * The official case Channel has exactly one URL, shared by every locale.
 * Ticks are mirrored in localStorage keyed by the application reference so a
 * round trip to the WhatsApp app (iOS Safari, in-app browsers reload the tab)
 * does not lose them. Completion is self-attested: WhatsApp has no API that
 * proves a Channel follow or unmute.
 */

export const WHATSAPP_CHANNEL_URL = "https://whatsapp.com/channel/0029Vb9vkc3AzNbuIyiPCe3H";

export const WA_CONNECT_STEPS = ["message", "follow", "unmute"] as const;
export type WaConnectStep = (typeof WA_CONNECT_STEPS)[number];

export type WaConnectState = {
  ticks: Record<WaConnectStep, boolean>;
  confirmed: boolean;
};

export const EMPTY_WA_CONNECT: WaConnectState = {
  ticks: { message: false, follow: false, unmute: false },
  confirmed: false,
};

export function waConnectStorageKey(applicationRef: string): string {
  return `mm-wa-connect:${applicationRef || "pending"}`;
}

/** Tolerant parse: anything malformed reads as "nothing ticked yet". */
export function parseWaConnectState(raw: string | null | undefined): WaConnectState {
  if (!raw) return EMPTY_WA_CONNECT;
  try {
    const value = JSON.parse(raw) as Partial<WaConnectState> | null;
    const ticks = (value?.ticks ?? {}) as Partial<Record<WaConnectStep, unknown>>;
    return {
      ticks: {
        message: ticks.message === true,
        follow: ticks.follow === true,
        unmute: ticks.unmute === true,
      },
      confirmed: value?.confirmed === true,
    };
  } catch {
    return EMPTY_WA_CONNECT;
  }
}

export function allStepsTicked(state: WaConnectState): boolean {
  return WA_CONNECT_STEPS.every((step) => state.ticks[step]);
}
