// Does a failed "Next" move focus to the first flagged control, and is that
// control named in the accessibility tree?
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "https://matchmax.hk/en/case-request";
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(3500);

const next = page.getByRole("button", { name: /^Next$/ });
await next.click();
await page.waitForTimeout(1500);

const info = await page.evaluate(() => {
  const el = document.activeElement;
  return {
    tag: el ? el.tagName : null,
    id: el ? el.id || null : null,
    text: el ? (el.innerText || "").slice(0, 30) : null,
    ariaInvalid: el ? el.getAttribute("aria-invalid") : null,
    movedOffNext: el ? el.textContent.trim() !== "Next" : false,
    invalidCount: document.querySelectorAll("[data-case-form] [aria-invalid='true']").length,
  };
});
console.log(JSON.stringify(info, null, 2));
await browser.close();
