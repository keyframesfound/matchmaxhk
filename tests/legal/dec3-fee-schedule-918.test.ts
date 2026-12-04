import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import en from "../../src/features/i18n/locales/en.json";
import zh from "../../src/features/i18n/locales/zh-HK.json";
import { tierBaseMultiplier } from "../../src/features/cases/fee-drop";
import { tierFromRetained } from "../../src/features/cases/ownership-window";
import { FEE_TERMS_VERSION } from "../../src/features/legal/terms";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const OLD_LADDER = /1\.5 ?→ ?1(\.0)?\b|2nd 1\.0|1\.0 lesson for the second|1\.5 \/ 1 \/ 0\.5/;

const walk = (node: unknown, out: string[] = []): string[] => {
  if (typeof node === "string") out.push(node);
  else if (node && typeof node === "object") Object.values(node).forEach((v) => walk(v, out));
  return out;
};

describe("#918 centre fee schedule (CEO lock 3 Dec 2026)", () => {
  it("engine: centre 1.5 / 0.5 / 0.5 / $0, private always 1.5", () => {
    expect([1, 2, 3, 4].map((t) => tierBaseMultiplier(t as 1 | 2 | 3 | 4))).toEqual([
      1.5, 0.5, 0.5, 0,
    ]);
    expect(tierFromRetained("parent", 3)).toBe("primary");
    expect(FEE_TERMS_VERSION).toBe("fee-2026-12-v4");
  });

  it("no public copy still teaches the old 1.5 / 1.0 / 0.5 ladder", () => {
    for (const s of [...walk(en), ...walk(zh)]) expect(s).not.toMatch(OLD_LADDER);
    for (const path of [
      "src/routes/tos.tsx",
      "src/routes/business.join.tsx",
      "src/features/help/content/admin-fee-structure.md",
      "src/features/help/content/partner-centre-fees.md",
      "src/features/help/content/understand-zero-parent-commission-and-tutor-admin-fees.md",
    ]) {
      expect(read(path), path).not.toMatch(OLD_LADDER);
    }
  });

  it("TOS §15 states the window, the logging rule and the day-181 boundary", () => {
    const tos = read("src/routes/tos.tsx");
    expect(tos).toContain("180-day ownership");
    expect(tos).toContain("still recorded as MatchMax cases");
    expect(tos).toContain("never the Tutor’s first MatchMax");
    expect(tos).toMatch(/HK\$1,000 in total/);
    expect(tos).toContain("official WhatsApp Channel");
  });

  it("Privacy §15 describes the Channel; §14 Google anchor unchanged", () => {
    const privacy = read("src/routes/privacy-policy.tsx");
    expect(privacy).toContain('id: "official-channels"');
    expect(privacy).toContain('id: "google-sign-in"');
    expect(privacy).toContain("not a group");
    expect(privacy).not.toMatch(/flood|Wave 1|parent-retention/i);
  });

  it("guards: no HK$50 referral floor, EA licence or Wave-1 promise in public copy", () => {
    for (const s of walk(en)) {
      expect(s).not.toMatch(/Employment Agency licen[cs]e application|Wave 1 tutors get priority/i);
    }
    expect(en.hiw.billing_faq.notes.a).toContain("72 hours");
    expect(en.hiw.billing_faq.notes.a).not.toMatch(/80%|48 hours/);
  });
});
