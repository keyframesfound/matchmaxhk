# WhatsApp AI intake and automatic tutor invites

Denise, 4 Dec 2026. Built behind switches that are all **off**. Nothing reads, stores or sends WhatsApp messages until the owner turns them on.

## What happens

1. A parent messages the official MatchMax WhatsApp Business number in their own words.
2. Cloudflare Workers AI reads the message into case fields: subjects, level, exam system, mode, nearest MTR station and budget. Every value must exist in the live tutor subject list or the MTR station list, otherwise it is dropped. No other AI provider is used.
3. If something is missing (subject, level, mode, or area for in-person lessons), the parent is asked for it. A follow-up within 24 hours completes the same request.
4. A case is opened with source `whatsapp_ai` and gets the same blacklist and serial-hopper screen as a website request. A held case is not matched automatically.
5. The 3 tutors with the highest fit score (see `docs/meeting-2026-11-27-app-actions.md`) are invited at once, ranked by score. Each gets a WhatsApp invite with **Yes** and **Not this time** buttons, plus the bell and an email.
6. Tutors answer by tapping a button or typing yes or no. The highest-ranked yes is matched; a lower-ranked yes waits for everyone above. No reply within 12 hours counts as no. If nobody is left, the case goes to staff.
7. The parent is told the outcome on WhatsApp (parent switch on) or by staff from the desk (parent switch off).
8. Every step is written as a row in the Google Sheet log and pinged to the ops webhook.

**Limits:**

- At most 3 automatic cases per WhatsApp number per week. More goes to staff.
- The parent's original message stays in `whatsapp_intakes` (staff only). It is never copied into the case description, which tutors can see.
- Staff see the original message on the case desk next to the AI reading, because the AI can misread.

## Staff forwarding

Staff can also forward a parent's enquiry to the Business number from their own WhatsApp.

1. Add each staff number to `app_settings.whatsapp_staff_numbers`, as digits with the country code, e.g. `["85291234567"]`.
2. Staff forward the enquiry **with the parent's phone number in the text** (e.g. "Mrs Chan 9123 4567, IB Chem SL, online, $400").
3. The system replies to the staff member with one of these:
   - the case code and the 3 invited tutors (with fit scores);
   - what is missing (resend the full enquiry with it added);
   - "no parent phone found".
4. When a tutor accepts, or nobody does, the staff member gets a WhatsApp message too.
5. Forwarded enquiries skip the weekly cap and the 24-hour follow-up merge.

## Switches (`app_settings`)

| Key                                     | What it turns on                                                                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `whatsapp_ai_intake_enabled`            | Reading inbound WhatsApp messages, opening cases, inviting tutors, tutor button replies                                                                |
| `instant_match_parent_whatsapp_enabled` | Automatic WhatsApp messages to parents (questions, "we asked 3 tutors", outcome). Reverses the 27 Nov meeting decision, so it needs Hauzton's approval |
| `instant_match_enabled`                 | The website picker (parents rank the 3 tutors themselves)                                                                                              |

## Setup, step by step

### 1. Meta WhatsApp Cloud API

1. Go to Meta Business Suite, then WhatsApp Manager, and add the MatchMax number to the WhatsApp Cloud API. **Check first** whether the number can stay on the WhatsApp Business app at the same time (Meta's "coexistence" onboarding). If it cannot, staff can no longer reply from the phone app on that number.
2. Go to developers.facebook.com, create an app of type Business and add the WhatsApp product.
3. Create a System User with a **permanent** access token that has `whatsapp_business_messaging`.
4. Create these templates and wait for approval:
   - **Tutor invite.** Category Utility, 3 body variables (`{{1}}` tutor name, `{{2}}` case code, `{{3}}` link), and 2 quick-reply buttons in this order: "Yes, interested" and "Not this time".
   - **Parent update (optional).** Category Utility, 1 body variable (`{{1}}` the update text). Without it, parent updates only reach parents who wrote in the last 24 hours.
5. Under Webhooks:
   - Callback URL: `https://matchmax.hk/api/whatsapp/webhook`
   - Verify token: a long random string you choose
   - Subscribe to `messages`

### 2. Cloudflare Worker secrets

Add these in Cloudflare (Workers, `matchmaxhk`, Settings, Variables and Secrets), as **Secret**. Never paste them in chat or commit them.

| Name                            | Value                                               |
| ------------------------------- | --------------------------------------------------- |
| `WHATSAPP_CLOUD_TOKEN`          | the permanent System User token                     |
| `WHATSAPP_PHONE_NUMBER_ID`      | the number's ID in WhatsApp Manager                 |
| `WHATSAPP_APP_SECRET`           | App settings, Basic, App secret (signs the webhook) |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | the verify token from step 1.5                      |
| `WHATSAPP_INVITE_TEMPLATE`      | the tutor invite template name                      |
| `WHATSAPP_INVITE_HAS_BUTTONS`   | `true`                                              |
| `WHATSAPP_PARENT_TEMPLATE`      | the parent template name (optional)                 |
| `WHATSAPP_TEMPLATE_LANG`        | the template language code, e.g. `zh_HK` or `en`    |

### 3. Google Sheet log (optional)

1. In Google Cloud, create a service account and download a JSON key.
2. Enable the Google Sheets API.
3. Create a sheet with a tab called `Intake log` and headers in row 1: Time (HKT), Event, Case, Phone, Subjects, Level, Mode, Area, Budget, Detail.
4. Share the sheet with the service account email as **Editor**.
5. Add these Worker secrets:
   - `GOOGLE_SHEETS_CLIENT_EMAIL`
   - `GOOGLE_SHEETS_PRIVATE_KEY` (the `private_key` from the JSON)
   - `GOOGLE_SHEETS_SPREADSHEET_ID` (from the sheet URL)
   - optionally `GOOGLE_SHEETS_TAB`

The sheet is a log, not the trigger: rows written through the API do not fire Apps Script triggers.

### Tutor phone numbers from the Master Sheet

Most tutors' WhatsApp numbers are only in the team's Google Sheet. The sender uses the site profile phone first, then the sheet, matched by tutor code (MM-T…).

1. Share the tutor Master Sheet with the service account email from step 3, as **Viewer**.
2. Tell the developer:
   - the sheet's ID (from its URL)
   - the tab name
   - the exact header text of the tutor code column and the WhatsApp number column
3. The developer stores them in `app_settings.tutor_sheet_config`:

```json
{
  "spreadsheetId": "…",
  "range": "Tutors!A:AZ",
  "codeHeader": "Tutor Code",
  "phoneHeader": "WhatsApp"
}
```

### All Master Sheet tutors in automatic matching

A staff-only copy of the Master Sheet's Tutors tab (tutor code, name, phone number, and Open / Full / Inactive) lives in `public.tutor_sheet_contacts`. It was first imported on 4 Dec 2026.

- **Phone numbers:** the sender tries the profile phone first, then this copy, then the live sheet (when configured).
- **Website picker** (a parent viewing their own case): published tutors only, as before.
- **Staff desk and automatic WhatsApp flow:**
  - published tutors, plus unpublished tutors the sheet marks **Open**;
  - never tutors the sheet marks **Full** or **Inactive**.
- **To refresh:** ask the developer to re-import the Tutors tab. The copy does not update itself until the live sheet read above is configured.
- Tutors that are in the sheet but have no row in `public.tutors` cannot be scored yet: they have no structured subjects.

### 4. Before turning anything on

- Hauzton approves automatic WhatsApp to parents (`instant_match_parent_whatsapp_enabled`).
- Austin approves the Privacy Policy addition below, and it is published.
- Test with one staff phone acting as the parent and one test tutor account.

## Draft Privacy Policy addition (for Austin, not published)

> **WhatsApp enquiries.** If you message our official WhatsApp Business number, we read your message to understand your tutoring request (subject, school year, lesson mode, area and budget). This reading is done automatically by an AI model running on Cloudflare, our hosting provider; it is not sent to any other AI provider and is not used to train models. We keep your message so our staff can check the request, and we use your WhatsApp number to send you updates about that request. We share only the request details (never your name or number) with tutors we invite. WhatsApp and Meta process the messages under their own terms.

繁中摘要：如你經 WhatsApp 聯絡我們，我們會以 AI（於我們的託管商 Cloudflare 上運行，不會傳送至其他 AI 供應商，亦不會用作訓練模型）自動閱讀你的訊息以了解補習需求，並以你的 WhatsApp 號碼通知你個案進度。我們只會向獲邀導師提供需求內容，不會提供你的姓名或電話。
