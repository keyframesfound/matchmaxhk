/**
 * Tutor phone numbers from the team's Google Sheet (pure half). Most tutors'
 * WhatsApp numbers live in the Master Sheet, not on their site profile, so
 * the invite sender falls back to the sheet, matched by tutor code (MM-T…).
 */

export const TUTOR_SHEET_SETTING = "tutor_sheet_config";

export type TutorSheetConfig = {
  spreadsheetId: string;
  /** A1 range including the header row, e.g. "Tutors!A:AZ". */
  range: string;
  /** Header text of the tutor code column (case-insensitive). */
  codeHeader: string;
  /** Header text of the WhatsApp / phone column (case-insensitive). */
  phoneHeader: string;
};

export function parseTutorSheetConfig(value: unknown): TutorSheetConfig | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const str = (k: string) =>
    typeof v[k] === "string" && (v[k] as string).trim() ? (v[k] as string).trim() : null;
  const spreadsheetId = str("spreadsheetId");
  const range = str("range");
  const codeHeader = str("codeHeader");
  const phoneHeader = str("phoneHeader");
  if (!spreadsheetId || !range || !codeHeader || !phoneHeader) return null;
  return { spreadsheetId, range, codeHeader, phoneHeader };
}

/** Digits with country code; a bare 8-digit number is Hong Kong. */
function digits(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  if (d.length === 8) return `852${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/**
 * Sheet rows (first row = headers) → tutor code (upper case) → phone.
 * The header row is found as the first row that has both headers, so a
 * title row above it is fine.
 */
export function phonesFromSheetValues(
  values: readonly (readonly unknown[])[],
  codeHeader: string,
  phoneHeader: string,
): Map<string, string> {
  const out = new Map<string, string>();
  const norm = (v: unknown) =>
    String(v ?? "")
      .trim()
      .toLowerCase();
  const headerIndex = values.findIndex(
    (row) =>
      row.some((c) => norm(c) === norm(codeHeader)) &&
      row.some((c) => norm(c) === norm(phoneHeader)),
  );
  if (headerIndex < 0) return out;
  const header = values[headerIndex];
  const codeCol = header.findIndex((c) => norm(c) === norm(codeHeader));
  const phoneCol = header.findIndex((c) => norm(c) === norm(phoneHeader));
  for (const row of values.slice(headerIndex + 1)) {
    const code = String(row[codeCol] ?? "")
      .trim()
      .toUpperCase();
    const phone = digits(String(row[phoneCol] ?? ""));
    if (code && phone && !out.has(code)) out.set(code, phone);
  }
  return out;
}
