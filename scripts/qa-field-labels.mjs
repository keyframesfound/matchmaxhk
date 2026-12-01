// Throwaway QA probe: which tutor-application fields have a programmatic label?
// Usage: node scripts/qa-field-labels.mjs [url]
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3100/en/join?path=tutor";
const LABELS = [
  "Full Name",
  "Display name",
  "Email",
  "City / locality",
  "Time zone",
  "Phone / WhatsApp Number",
  "Graduation Year",
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(3500);

let named = 0;
for (const label of LABELS) {
  const count = await page.getByLabel(label, { exact: false }).count();
  if (count > 0) named += 1;
  console.log(`${count > 0 ? "LABELLED" : "unlabelled"}  ${label}  (matches: ${count})`);
}
console.log(`\n${named}/${LABELS.length} fields expose a programmatic label`);
await browser.close();
