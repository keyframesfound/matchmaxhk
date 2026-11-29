import { describe, expect, it } from "vitest";

import { isStaleChunkMessage } from "../../src/lib/chunk-load-recovery";
import { browserHtmlCacheControl } from "../../src/lib/edge-html-cache";

describe("stale-build recovery (customer report 2026-11-29)", () => {
  it("recognises the Chrome/Safari module import failure", () => {
    expect(isStaleChunkMessage("Importing a module script failed.")).toBe(true);
  });

  it("recognises dynamic-import and chunk-load failures", () => {
    expect(isStaleChunkMessage("Failed to fetch dynamically imported module: /assets/x.js")).toBe(
      true,
    );
    expect(isStaleChunkMessage("Loading chunk 1234 failed.")).toBe(true);
  });

  it("ignores ordinary runtime errors", () => {
    expect(isStaleChunkMessage("Cannot read properties of undefined (reading 'id')")).toBe(false);
  });

  it("forces HTML to revalidate, so a deploy can never leave a stale shell", () => {
    expect(browserHtmlCacheControl(null)).toBe("no-cache, must-revalidate");
    expect(browserHtmlCacheControl("public, max-age=3600")).toBe("no-cache, must-revalidate");
  });

  it("respects an explicit no-store from the page", () => {
    expect(browserHtmlCacheControl("no-store")).toBe("no-store");
  });
});
