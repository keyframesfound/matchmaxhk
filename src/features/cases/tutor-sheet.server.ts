/**
 * Reads the tutor phone column from the team's Google Sheet with the same
 * service account as the intake log (GOOGLE_SHEETS_CLIENT_EMAIL /
 * GOOGLE_SHEETS_PRIVATE_KEY). The sheet only has to be shared with that
 * email as Viewer. Which sheet and columns: app_settings.tutor_sheet_config.
 * Never throws; an empty map means "no sheet numbers".
 */

import { readSetting, selectRowsOrEmpty, type Db } from "@/features/cases/desk-db";
import { googleAccessToken } from "@/features/cases/google-sheet-log.server";
import {
  TUTOR_SHEET_SETTING,
  parseTutorSheetConfig,
  phonesFromSheetValues,
} from "@/features/cases/tutor-sheet";

/**
 * Tutor code → WhatsApp digits. The staff-imported copy of the Master Sheet
 * (public.tutor_sheet_contacts) is the base; a live sheet read, when the
 * service account is configured, overrides it with fresher numbers.
 */
export async function loadTutorSheetPhones(db: Db): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  try {
    const rows = await selectRowsOrEmpty<{ tutor_code: string; phone: string | null }>(
      db,
      "tutor_sheet_contacts",
      "tutor_code, phone",
      [],
    );
    for (const r of rows) if (r.phone) out.set(r.tutor_code.toUpperCase(), r.phone);
  } catch (err) {
    console.warn("[tutor-sheet] imported copy read failed:", err);
  }
  for (const [code, phone] of await loadLiveSheetPhones(db)) out.set(code, phone);
  return out;
}

async function loadLiveSheetPhones(db: Db): Promise<Map<string, string>> {
  try {
    const config = parseTutorSheetConfig(await readSetting(db, TUTOR_SHEET_SETTING));
    if (!config) return new Map();
    const token = await googleAccessToken();
    if (!token) return new Map();
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}/values/${encodeURIComponent(config.range)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) {
      console.warn(`[tutor-sheet] read failed: HTTP ${res.status}`);
      return new Map();
    }
    const body = (await res.json()) as { values?: unknown[][] };
    return phonesFromSheetValues(body.values ?? [], config.codeHeader, config.phoneHeader);
  } catch (err) {
    console.warn("[tutor-sheet] read failed:", err);
    return new Map();
  }
}
