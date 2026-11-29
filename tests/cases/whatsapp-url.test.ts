import { describe, expect, it } from "vitest";

import { whatsappUrl } from "../../src/features/cases/admin/shared";

/**
 * QA 2026-11-29: the admin desk built https://wa.me/<digits> straight from the
 * stored phone. Cases store local 8-digit HK numbers ("61991509"), and wa.me
 * reads a bare 8-digit number as an international one (+61 …), so staff opened
 * a chat with a stranger instead of the parent.
 */
describe("admin whatsappUrl", () => {
  it("adds the 852 country code to a local 8-digit number", () => {
    expect(whatsappUrl("61991509")).toBe("https://wa.me/85261991509");
  });

  it("keeps a number that already carries 852", () => {
    expect(whatsappUrl("+852 6199 1509")).toBe("https://wa.me/85261991509");
    expect(whatsappUrl("85261991509")).toBe("https://wa.me/85261991509");
  });

  it("leaves a foreign number alone", () => {
    expect(whatsappUrl("+61 412 345 678")).toBe("https://wa.me/61412345678");
  });

  it("returns an empty path for an empty phone", () => {
    expect(whatsappUrl("")).toBe("https://wa.me/");
  });
});
