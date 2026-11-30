import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  HUB_MODES,
  HUB_TABS,
  hubTabLabelKey,
  parseHubMode,
  resolveHubTab,
} from "../../src/features/account/account-hub-nav";
import { MOBILE_NAV_SLOTS } from "../../src/components/layout/mobile-nav-slots";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("#907 Account hub navigation", () => {
  it("has exactly three modes with content-type tabs only", () => {
    expect(HUB_MODES).toEqual(["profile", "notes", "manage"]);
    expect(HUB_TABS.profile).toEqual(["featured", "card", "saved", "about"]);
    expect(HUB_TABS.notes).toEqual(["featured", "selling", "bought", "studio"]);
    expect(HUB_TABS.manage).toEqual(["cases", "rosters", "schedule"]);
    const all = Object.values(HUB_TABS).flat().join(",");
    expect(all).not.toMatch(/feed|follow|timeline/);
  });

  it("parses the URL and picks sensible defaults", () => {
    expect(parseHubMode("notes")).toBe("notes");
    expect(parseHubMode("bogus")).toBe("profile");
    expect(resolveHubTab("notes", undefined, { isSeller: false })).toBe("bought");
    expect(resolveHubTab("notes", undefined, { isSeller: true })).toBe("featured");
    expect(resolveHubTab("manage", "rosters")).toBe("rosters");
    expect(resolveHubTab("manage", "selling")).toBe("cases");
  });

  it("parents see Overview instead of Card", () => {
    expect(hubTabLabelKey("profile", "card", false)).toBe("account_hub.tab_overview");
    expect(hubTabLabelKey("profile", "card", true)).toBe("account_hub.tab_card");
  });

  it("/me and the bottom-nav Account tab converge on /account", () => {
    expect(MOBILE_NAV_SLOTS.find((slot) => slot.key === "account")?.to).toBe("/account");
    expect(read("src/routes/me.tsx")).toMatch(/redirect\(\{ to: "\/account"/);
  });

  it("Settings drops the promo grid and hosts the utility rows", () => {
    const settings = read("src/features/settings/settings-page.tsx");
    expect(settings).not.toContain("<SuggestedActionsSection");
    expect(settings).toContain("<SettingsUtilityRows />");
  });

  it("no Compare bar on Account; no WhatsApp bubble on Account or Settings", () => {
    expect(read("src/features/dashboard/suggested-tutors-panel.tsx")).not.toContain("<CompareBar");
    expect(read("src/components/layout/WhatsAppFloatButton.tsx")).toMatch(/isAccountSurface/);
  });
});
