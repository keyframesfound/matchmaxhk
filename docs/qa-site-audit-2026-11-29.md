# Live site audit — matchmax.hk, 2026-11-29

Playwright MCP run over production (browsers + curl + Supabase read-only SQL).
Every finding below was reproduced on https://matchmax.hk; the two fixed here
were re-verified against the local build.

Scope covered: public routes in all three locales, the 404s and flagged routes,
the tutors directory (search pill, subject/curriculum dialogs, filters, tour),
the case-request wizard (3 steps), the tutor application wizard (7 steps,
step 1 + validation), /join, /business/join, /feedback, /auth, /search,
/help (+ article search), the notes marketplace (listing → note → cart gate),
tutor profile actions (save/share), the cookie banner, language switching,
mobile 390×844, and 15 admin pages while signed in.

## P0 — fixed on this branch

### 1. /zh and /cn homepages were server-rendered in English (and React #418)
The two most important localized URLs served an English body under a Chinese
`<title>`, because the root `beforeLoad` fired `changeLanguage` without
awaiting it and the homepage has no awaited loader to delay the first render.
The client then hydrated to Chinese: hydration mismatch + English HTML for
crawlers.

Evidence (production, before):

```
$ curl -s https://matchmax.hk/zh | strip-tags | measure
/zh   cjk=26    eng_words=223   cjk_share= 10.4%     # == /en on the same measurement
/zh/tutors  cjk=2902  eng_words=46  cjk_share=98.4%  # routes with awaited loaders were fine
```

Browser, `/zh` and `/cn`:
`Error: Minified React error #418 (text mismatch)` on every load; `/en` clean.

Fix: `applyUrlLocale` returns the `changeLanguage` promise and the root
`beforeLoad` awaits it (`src/features/i18n/config.ts`,
`src/routes/__root.tsx`).

Verified locally after the fix:

```
$ python3 scripts/qa-ssr-locale-local.py
/zh            cjk=1639   eng_words=26     cjk_share= 98.4%
/cn            cjk=1639   eng_words=26     cjk_share= 98.4%
/en            cjk=0      eng_words=224    cjk_share=  0.0%
/zh/tutors     cjk=2946   eng_words=46     cjk_share= 98.5%
/en/tutors     cjk=0      eng_words=413    cjk_share=  0.0%
```

Browser against localhost:3001/zh, /cn, /en → **0 page errors** (the #418 is
gone) and the Chinese copy renders (cjk 1133 / 1278 chars in body text).

## P0 — 2 is fixed here; 3 and 4 need the deploy pipeline

### 2. Homepage social proof was dead: `supabase.rpc` called unbound (fixed)
Both homepage stats fetchers did `const rpc = supabase.rpc as unknown as …` and
then called `rpc(...)`. Detached from its client, supabase-js reaches
`this.rest` on `undefined`, so **every** homepage load threw and fell back:

```
[most-requested] get_tutor_public_stats unavailable; rail keeps existing ranking
  TypeError: Cannot read properties of undefined (reading 'rest')
[materials] get_material_public_counts unavailable; cards fall back to New release
  TypeError: Cannot read properties of undefined (reading 'rest')
```

Consequence: "Most Requested Tutors This Week" never used its demand ranking and
note cards never showed sales/save counts (always "New release").

Fix: `supabase.rpc.bind(supabase)` in `src/features/tutors/most-requested-stats.ts`
and `src/features/materials/material-social-proof-stats.ts`.

Verified: production still logs both warnings on every `/en` load; localhost
with the fix logs neither (only the expected local `SUPABASE_SERVICE_ROLE_KEY`
warning) and the rail renders.

### 3. Admin Case Desk is down: 403 on `tutoring_cases`, desk shows "No case requests found"
`/en/admin/cases` requests `case_type` via `ADMIN_CASE_SELECT_COLUMNS`, but the
per-column SELECT grant for `authenticated` never included it. PostgREST fails
the whole request when one column is unreadable, and there are 3 rows in the
table.

```
GET /rest/v1/tutoring_cases?select=...case_type,... => 403
information_schema.column_privileges: authenticated has 74 columns, 'case_type'
is the single requested column missing (verified by SQL diff).
UI text on /en/admin/cases: "No case requests found".
```

Fix: `supabase/migrations/20261129130000_fix_case_type_select_grant.sql`
(`GRANT SELECT (case_type) ... TO authenticated`). Additive; row access still
governed by `cases_admin_all` / `cases_owner_select`. **Not applied to
production** — this repo's migrations ship through the deploy pipeline.

### 4. Feedback form is broken — table missing, raw DB error shown to users
`POST /rest/v1/service_feedback` → 404. `public.service_feedback` does not
exist in the production database, although
`supabase/migrations/20260930140000_create_service_feedback.sql` is in the repo
and is absent from the applied-migration list. Submitting shows the raw error:

> Could not find the table 'public.service_feedback' in the schema cache

Fix: apply that migration (it already ships the INSERT-only grant), then re-test
`/feedback`.

## P1 — open

### 5. Every filter picked on /tutors filters results but never reaches the URL
Pick IB → DP 1, then Subject → Math AI SL: the count drops 67 → 11 and the
segment shows "Math AI SL", but the URL stays `?category=IB&grade=DP+1`, and the
applied-filter ribbon still lists only "IB, DP 1". Reload → back to 67 results.
Pressing the page's Search button does commit it (`?subject=Math+AI+SL`), so the
draft/applied states are out of sync on this surface. Same for the Filters
dialog: ticking "Online" moved the count 68 → 67 while the URL stayed put, so
the applied-filter ribbon disagrees with the results on screen.

### 6. Visiting a locale URL never adopts it as the saved language
Explicit switch to zh-HK, then hard-load https://matchmax.hk/en: the page renders
English but `matchmax.locale` still reads `zh-HK` (reproduced three times).
`persistUrlLocaleChoice` is documented to treat the URL as the newest intent;
on document loads it does not.

### 7. Tutor application: 7 of 23 step-1 fields have no programmatic label
Labels are siblings without `for`/id and inputs have no `aria-label`, so the
accessible name is the placeholder. The a11y tree shows:

```
textbox "Chan Hau Yui Hauzton"      # Full name
textbox "Dr Chan"                   # Display name
textbox "Fills automatically when you sign in with Google to submit"  # Email
```

Also affected: City/locality, Time zone, Phone/WhatsApp, Graduation Year.
`/en/business/join` has the same pattern: 6 of 17 fields unlabeled (its
validation summary at least uses `role="alert"`).

### 8. Case-request validation is invisible to screen readers
The error `<p>` has no id, no `role="alert"`, no `aria-live`, and the input has
no `aria-describedby`, so "Please enter a valid WhatsApp number" is never
announced. The "Required" marker is inside the `<label>`, so the field's name
becomes "Full nameRequired".

## P2 — open

9. **The Filters dialog has no accessible name** — `role="dialog"`
   `aria-modal="true"` with no `aria-label`/`aria-labelledby` and no heading, and
   its close button is labelled **"Close search"** inside a *Filters* sheet.
10. **Notes "Add to cart" is a silent no-op** until both legal checkboxes are
   ticked: the button stays enabled, nothing is highlighted, no toast. With the
   boxes ticked the sign-in gate appears correctly.
11. **Curriculum chips lack `aria-pressed`** in the Curriculum & Grade dialog
   (grade chips have it), so the selection is not programmatically determinable.
12. **Silent sign-out**: a 400 on `/auth/v1/token?grant_type=refresh_token`
    removes the stored session with no message; the user is dumped to the
    sign-in screen mid-session.
13. `_serverFn/60f9…` is aborted after ~5s on every authenticated page
    (200 on the wire). No user-visible impact found; worth a look.
14. **/en/auth renders the sign-in screen to signed-in users** instead of
    redirecting to /account ("Continue with Google" then just lands on /account).
15. /en/search only searches on Enter; `aria-expanded="false"` while
    `aria-controls` points at an element that is not rendered.
16. Marketplace → **Gigs** with no gigs shows "0 listings found" plus the
    *notes* empty state ("Study materials from this tutor are coming soon"),
    not a gig-specific message.
17. The first-run coach-mark tour can be open at the same time as another
    modal (seen with the mobile search sheet and the compare dialog): two
    stacked `role="dialog"` nodes, both `aria-modal`.

## Checked and working

Language cycle EN → zh-HK → zh-CN → EN (URL, `<html lang>`, persistence, zero
raw i18n keys across zh/cn pages); cookie banner + persistence; 404 page;
deliberate 404s behind flags (/pricing, /courses, /impact); mobile layout (no
horizontal overflow at 390 px); the 5-step tutors coach-mark tour and its
persistence; site search + empty state; help-centre search; notes listing →
note → cart gate; save-tutor and add-to-cart sign-in gates; case-request 3-step
validation; tutor application 7-step validation with field summary; 15 admin
pages.
