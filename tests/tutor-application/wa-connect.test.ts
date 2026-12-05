import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import en from "../../src/features/i18n/locales/en.json";
import zhCN from "../../src/features/i18n/locales/zh-CN.json";
import zh from "../../src/features/i18n/locales/zh-HK.json";
import {
  EMPTY_WA_CONNECT,
  WHATSAPP_CHANNEL_URL,
  allStepsTicked,
  parseWaConnectState,
  waConnectStorageKey,
} from "../../src/features/tutor-application/wa-connect";

describe("#926 WhatsApp connect", () => {
  it("uses the one official Channel URL", () => {
    expect(WHATSAPP_CHANNEL_URL).toBe("https://whatsapp.com/channel/0029Vb9vkc3AzNbuIyiPCe3H");
    const block = readFileSync(
      new URL("../../src/features/tutor-application/whatsapp-connect-block.tsx", import.meta.url),
      "utf8",
    );
    expect(block).not.toContain("whatsapp.com/channel/");
    for (const locale of [en, zh, zhCN]) {
      expect(JSON.stringify(locale)).not.toContain("whatsapp.com/channel/");
    }
  });

  it("keys ticks by application reference and reads junk as nothing ticked", () => {
    expect(waConnectStorageKey("abc")).toBe("mm-wa-connect:abc");
    expect(parseWaConnectState(null)).toEqual(EMPTY_WA_CONNECT);
    expect(parseWaConnectState("{not json")).toEqual(EMPTY_WA_CONNECT);
    expect(parseWaConnectState('{"ticks":{"message":"yes"}}')).toEqual(EMPTY_WA_CONNECT);
    const restored = parseWaConnectState(
      JSON.stringify({ ticks: { message: true, follow: true, unmute: false }, confirmed: false }),
    );
    expect(restored.ticks).toEqual({ message: true, follow: true, unmute: false });
  });

  it("unlocks the primary button only when all three are ticked", () => {
    expect(allStepsTicked(EMPTY_WA_CONNECT)).toBe(false);
    expect(
      allStepsTicked({ ticks: { message: true, follow: true, unmute: false }, confirmed: false }),
    ).toBe(false);
    expect(
      allStepsTicked({ ticks: { message: true, follow: true, unmute: true }, confirmed: false }),
    ).toBe(true);
  });

  it("ships the locked labels, required not recommended", () => {
    expect(zh.join.wa_connect.confirm).toBe("我做齊喇");
    expect(en.join.wa_connect.title).toBe("Connect on WhatsApp (required)");
    expect(zh.join.wa_connect.check_follow).toContain("MatchMax Tutor Cases | 導師個案");
    expect(zhCN.join.wa_connect.check_follow).toContain("MatchMax Tutor Cases | 导师个案");
    expect(JSON.stringify(zhCN.join.wa_connect)).not.toMatch(/[喺嘅咗喇]/);
    expect(JSON.stringify(en.join)).not.toContain("(recommended)");
  });
});
