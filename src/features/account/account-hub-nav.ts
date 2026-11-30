/**
 * Issue #907: the Account hub's navigation model. Three primary modes
 * (Profile / Notes / Manage), each with Instagram-style content-type tabs.
 * Pure so the route, the header and tests share one source of truth.
 * Content types only: no feeds, followers or community timelines.
 */

export const HUB_MODES = ["profile", "notes", "manage"] as const;
export type HubMode = (typeof HUB_MODES)[number];

export const HUB_TABS = {
  profile: ["featured", "card", "saved", "about"],
  notes: ["featured", "selling", "bought", "studio"],
  manage: ["cases", "rosters", "schedule"],
} as const satisfies Record<HubMode, readonly string[]>;

export type HubTab = (typeof HUB_TABS)[HubMode][number];

export function parseHubMode(value: unknown): HubMode {
  return HUB_MODES.includes(value as HubMode) ? (value as HubMode) : "profile";
}

/**
 * The active tab for a mode. Unknown / missing values fall back to the
 * mode's default: a buyer-only account (no listings, no tutor card) opens
 * Notes on Bought, per #907 §5.
 */
export function resolveHubTab(
  mode: HubMode,
  value: unknown,
  ctx: { isSeller: boolean } = { isSeller: true },
): HubTab {
  const tabs = HUB_TABS[mode] as readonly string[];
  if (typeof value === "string" && tabs.includes(value)) return value as HubTab;
  if (mode === "notes" && !ctx.isSeller) return "bought";
  return tabs[0] as HubTab;
}

/** i18n key for a tab label; the parent-side "Card" tab reads "Overview". */
export function hubTabLabelKey(mode: HubMode, tab: HubTab, isTutor: boolean): string {
  if (mode === "profile" && tab === "card" && !isTutor) return "account_hub.tab_overview";
  return `account_hub.tab_${tab}`;
}

/** Old #594 deep links (?section=…) and bare /me land on a sensible tab. */
export function hubLocationFromLegacy(hash: string): { tab?: HubMode; sub?: string } {
  switch (hash.replace(/^#/, "")) {
    case "notes":
    case "my-notes":
      return { tab: "notes", sub: "selling" };
    case "bought":
      return { tab: "notes", sub: "bought" };
    case "cases":
      return { tab: "manage", sub: "cases" };
    case "rosters":
      return { tab: "manage", sub: "rosters" };
    default:
      return {};
  }
}
