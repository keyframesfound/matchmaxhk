import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { localeHref, setActiveUrlLocale } from "../../src/features/i18n/routing";
import en from "../../src/features/i18n/locales/en.json";
import zh from "../../src/features/i18n/locales/zh-HK.json";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("#898 /zh locale regressions", () => {
  it("raw hrefs stay inside the active locale segment", () => {
    setActiveUrlLocale("zh-HK");
    expect(localeHref("/account")).toBe("/zh/account");
    expect(localeHref("/")).toBe("/zh");
    setActiveUrlLocale("en");
    expect(localeHref("/account")).toBe("/en/account");
  });

  it("the case-request form has no hard-coded English field copy", () => {
    const src = read("src/features/cases/CaseRequestForm.tsx");
    expect(src).not.toMatch(/(?:placeholder|searchPlaceholder|emptyText|aria-label)="[A-Za-z]/);
    for (const literal of ["I am a", "Who is this for?", "Full name", "WhatsApp number"]) {
      expect(src).not.toContain(`>${literal}`);
    }
  });

  it("form and profile CTA strings exist in 繁中", () => {
    expect(zh.case_form.i_am_a).not.toBe(en.case_form.i_am_a);
    expect(zh.case_form.opt.requester.parent).toBe("家長");
    expect(zh.profile.request_via_team).not.toMatch(/Request/);
  });

  it("no raw unprefixed window.location page redirects remain", () => {
    for (const path of [
      "src/features/gigs/gig-editor-form.tsx",
      "src/features/folders/folder-editor.tsx",
      "src/features/courses/course-editor.tsx",
      "src/features/cases/group-classes-board.tsx",
    ]) {
      expect(read(path)).not.toMatch(/window\.location\.(assign\(|href = )"\//);
    }
  });
});
