// Is the current deployment actually running the code in this commit?
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "https://matchmax.hk/en/case-request";
const needle = process.argv[3] ?? "data-case-form";

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(3500);

const result = await page.evaluate(async (needle) => {
  const urls = performance.getEntriesByType("resource").map((e) => e.name).filter((n) => n.endsWith(".js"));
  const hits = [];
  for (const u of urls) {
    try {
      const text = await (await fetch(u)).text();
      if (text.includes(needle)) hits.push(u.split("/").pop());
    } catch {}
  }
  return { checked: urls.length, hits };
}, needle);

console.log(JSON.stringify(result, null, 2));
await browser.close();
