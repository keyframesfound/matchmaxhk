// Read the real accessibility tree over CDP (aria-hidden is honoured here,
// unlike a getByLabel text match) and print field names.
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3100/en/case-request";
const filter = process.argv[3] ? new RegExp(process.argv[3], "i") : /name|phone|whatsapp/i;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(url, { waitUntil: "load", timeout: 90000 });
await page.waitForTimeout(2500);

const next = page.getByRole("button", { name: /^Next$/ });
if (await next.count()) {
  await next.click();
  await page.waitForTimeout(1000);
}

const client = await page.context().newCDPSession(page);
await client.send("Accessibility.enable");
const { nodes } = await client.send("Accessibility.getFullAXTree");

const editable = nodes.filter((n) => {
  const role = n.role?.value;
  return role === "textbox" || role === "combobox";
});
const names = editable.map((n) => n.name?.value).filter(Boolean);
const relevant = names.filter((n) => filter.test(n));
console.log(
  JSON.stringify(
    {
      count: names.length,
      matching: relevant.slice(0, 10),
      polluted: names.filter((n) => /required/i.test(n)),
    },
    null,
    2,
  ),
);
await browser.close();
