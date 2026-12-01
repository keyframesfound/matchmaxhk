// Throwaway QA probe for /business/join: do the labels resolve to their controls?
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3100/en/business/join";
const LABELS = [
  "Public / listing name",
  "Legal entity name",
  "Trading name",
  "Business Registration number",
  "Charity registration number",
  "EDB school registration number",
  "Full name",
  "Title / role",
  "Tagline",
  "About your organization",
  "Website",
  "WhatsApp number",
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(3500);

// The charity / EDB identifier fields only exist for certain org types, so
// pick one that renders them before asking about their labels.
await page.getByRole("combobox", { name: /Organisation type/i }).click();
await page.waitForTimeout(600);
const orgTypePattern = process.argv[3] ? new RegExp(process.argv[3], "i") : /NGO/i;
const charity = page.getByRole("option", { name: orgTypePattern });
if (await charity.count()) {
  await charity.first().click();
  await page.waitForTimeout(800);
}

let named = 0;
for (const label of LABELS) {
  const count = await page.getByLabel(label, { exact: false }).count();
  if (count > 0) named += 1;
  console.log(`${count > 0 ? "LABELLED" : "unlabelled"}  ${label}  (matches: ${count})`);
}
console.log(`\n${named}/${LABELS.length} labels resolve to a control`);
await browser.close();
