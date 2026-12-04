/**
 * WhatsApp AI intake: one row per step in a Google Sheet, so staff can follow
 * every enquiry in the sheet they already use. The database stays the source
 * of truth; the sheet is a log (rows written through the API do not fire
 * Apps Script triggers, so the sheet cannot be the trigger itself).
 *
 * Off until the owner configures the Worker secrets:
 *   GOOGLE_SHEETS_CLIENT_EMAIL   service account email
 *   GOOGLE_SHEETS_PRIVATE_KEY    its PEM private key ("\n" escapes are fine)
 *   GOOGLE_SHEETS_SPREADSHEET_ID the sheet shared with that email (Editor)
 * Optional: GOOGLE_SHEETS_TAB (default "Intake log").
 *
 * Never throws: a logging failure must not stop matching.
 */

import { getRuntimeEnv } from "@/lib/runtime-env";

const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

function base64Url(input: ArrayBuffer | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToPkcs8(pem: string): ArrayBuffer {
  const body = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function accessToken(email: string, privateKey: string): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: email,
      scope: SCOPE,
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToPkcs8(privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${base64Url(signature)}`,
    }),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { access_token?: string };
  return body.access_token ?? null;
}

export type IntakeLogRow = {
  event: string;
  caseCode?: string | null;
  phone?: string | null;
  subjects?: string[];
  level?: string | null;
  mode?: string | null;
  district?: string | null;
  budgetMaxHkd?: number | null;
  detail?: string | null;
};

/** Columns: time (HKT), event, case, phone, subjects, level, mode, area, budget, detail. */
export function intakeLogValues(row: IntakeLogRow, now: Date): string[] {
  return [
    now.toLocaleString("en-GB", { timeZone: "Asia/Hong_Kong" }),
    row.event,
    row.caseCode ?? "",
    row.phone ?? "",
    (row.subjects ?? []).join(", "),
    row.level ?? "",
    row.mode ?? "",
    row.district ?? "",
    row.budgetMaxHkd ? String(row.budgetMaxHkd) : "",
    row.detail ?? "",
  ];
}

/** A Sheets API token for the service account, or null when not configured. */
export async function googleAccessToken(): Promise<string | null> {
  const email = getRuntimeEnv("GOOGLE_SHEETS_CLIENT_EMAIL");
  const privateKey = getRuntimeEnv("GOOGLE_SHEETS_PRIVATE_KEY");
  if (!email || !privateKey) return null;
  try {
    return await accessToken(email, privateKey);
  } catch (err) {
    console.warn("[sheets] token failed:", err);
    return null;
  }
}

export async function appendIntakeLog(row: IntakeLogRow): Promise<void> {
  const sheetId = getRuntimeEnv("GOOGLE_SHEETS_SPREADSHEET_ID");
  if (!sheetId) return;
  try {
    const token = await googleAccessToken();
    if (!token) {
      console.warn("[sheet-log] could not get a Google access token");
      return;
    }
    const tab = getRuntimeEnv("GOOGLE_SHEETS_TAB") ?? "Intake log";
    const range = encodeURIComponent(`${tab}!A:J`);
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ values: [intakeLogValues(row, new Date())] }),
      },
    );
    if (!res.ok) console.warn(`[sheet-log] append failed: HTTP ${res.status}`);
  } catch (err) {
    console.warn("[sheet-log] append failed:", err);
  }
}
