import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import en from "../../src/features/i18n/locales/en.json";
import zh from "../../src/features/i18n/locales/zh-HK.json";

const get = (d: unknown, key: string): unknown =>
  key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], d);

const CANONICAL = [
  "nav.post_case",
  "profile.request_tutor",
  "profile.submit_case",
  "profile.request_via_team",
  "tutor_card.request_cta",
  "footer.request_tutor",
  "directory.empty_case",
  "case_manager.cta_post",
  "activity.empty_nba_case",
  "account.checklist.step_parent_case",
];

describe("#897 first-run direction", () => {
  it("every parent matching CTA uses one canonical label", () => {
    for (const key of CANONICAL) {
      expect(get(en, key), key).toBe("Request a tutor");
      expect(get(zh, key), key).toBe("申請導師");
    }
    expect(en.directory.empty_whatsapp).toBe("WhatsApp us");
    // #927 restored the #723 label.
    expect(en.nav.become_tutor).toBe("Join MatchMax");
    expect(zh.nav.become_tutor).toBe("加入 MatchMax");
  });

  it("guests reach the public request form, and /join has a parent escape", () => {
    const header = readFileSync(
      new URL("../../src/components/layout/SiteHeader.tsx", import.meta.url),
      "utf8",
    );
    expect(header).toContain('to={user ? "/tutor-requests" : "/case-request"}');
    const join = readFileSync(new URL("../../src/routes/join.tsx", import.meta.url), "utf8");
    expect(join).toContain('to="/case-request"');
  });

  it("study notes are an optional later step, not a primary checklist item", () => {
    const src = readFileSync(
      new URL("../../src/features/account/signup-checklist.tsx", import.meta.url),
      "utf8",
    );
    expect(src).toMatch(/OPTIONAL_STEPS[^;]*"tutor_listing", "parent_bought"/);
  });
});
