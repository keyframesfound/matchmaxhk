# Live site audit — matchmax.hk, 2026-11-29

Playwright MCP run over production (browsers + curl + Supabase SQL), plus a
signed-in pass and Cloudflare Workers observability.
Every finding below was reproduced on https://matchmax.hk; the fixes were
re-verified against the live site, the local build, or a unit test.

**Applied to production during this run:** `service_feedback` table + INSERT
policy (feedback form now submits and the row lands), and
`GRANT SELECT (case_type) … TO authenticated` (admin Case Desk lists its cases
again). Verified by SQL and by the UI afterwards.

Scope covered: public routes in all three locales, the 404s and flagged routes,
the tutors directory (search pill, subject/curriculum dialogs, filters, tour),
the case-request wizard (3 steps), the tutor application wizard (7 steps,
step 1 + validation), /join, /business/join, /feedback, /auth, /search,
/help (+ article search), the notes marketplace (listing → note → cart gate),
tutor profile actions (save/share), the cookie banner, language switching,
mobile 390×844, and 15 admin pages while signed in.

## P0 — Workers **Free** CPU limit (root cause found; mitigation landed)

Cloudflare notified the account on 2026-11-29: *"Your Workers hit the free tier
CPU time limit at least 1,000+ times in the past 24 hours."* **Workers Free
allows 10 ms CPU per invocation**, which a React server render does not fit in,
so any request that actually renders dies mid-flight:

```
Error 1102 Ray ID: a62288925a85e2e4 • 2026-11-29 15:09:26 UTC
Worker exceeded resource limits
```

It hits pages *and* server functions — a signed-in console log showed
`503` on `/en/tutor-requests`, `/en/me`, and on POSTs to
`/_serverFn/8f57…` and `/_serverFn/82ea…`, so the "slow/aborted server
function" seen earlier was the CPU kill, not latency.

**Why cached pages survive:** the edge HTML cache (`serveWithEdgeCache`) answers
from the Workers Cache API without rendering —

```
/en          x-mm-cache: MISS · HIT · HIT · HIT
/zh          x-mm-cache: MISS · HIT · HIT · HIT
/en/tutors   x-mm-cache: STALE (served continuously)
```

so a successful render keeps the page alive for FRESH 5 min + STALE 1 h. Failure
clusters happen when the cache entry expires and the refresh render is killed.

**Mitigation landed** (commit `perf(cache)`): app shells are no longer excluded
from the cache. Every `_authenticated` route is `ssr: false`, so its HTML is the
same anonymous shell for everyone; re-rendering it per request was a large slice
of the burnt CPU (admin, account, calendar, dashboard, notifications …). The
per-response guards keep that safe: anything with `Set-Cookie` or an explicit
`private`/`no-store` Cache-Control is never stored.

**The real fix is upgrading to Workers Paid** (5 min CPU per request). No amount
of tuning makes a React SSR fit in 10 ms; the cache only reduces how often we
pay it.

### Free-plan hardening (owner chose not to pay, 2026-11-30)

Three changes, all in `src/lib/edge-html-cache.ts` + `src/server.ts`:

1. **App shells are cached** (`PRIVATE_PREFIXES` emptied). Signed-in routes are
   `ssr: false`, so their HTML is identical for every visitor; re-rendering it
   was pure CPU burn. Per-response guards still block `Set-Cookie` and
   `private`/`no-store` responses.
2. **Never block a visitor on a re-render.** The old code awaited a fresh render
   once the cached copy passed one hour, so every page degraded to 503 an hour
   after its last successful render. Now the cached copy is served (up to
   `MAX_STALE_SECONDS`, 7 days) and the refresh runs in `waitUntil` — a killed
   background render is invisible to the visitor. Per-isolate debounce (5 min)
   stops a crawler burst from firing one render per request.
3. **One retry** when a cold render fails hard, so a transient Supabase/network
   error does not both 500 the visitor and leave the cache empty.

What this does NOT fix: the very first render of a URL after each deploy is
still exposed, because the cache key embeds the build id and Workers Free kills
any render that needs more than 10 ms. Straight after a deploy, expect a window
where some first-time URLs answer 503; they recover as soon as one render
succeeds, and after that the page stays up for the life of the deploy.

Measured after the deploy (`365fcc1e`, 2026-11-30):

```
/en/admin/cases      10/10 200   (was 7/15 failing)   x-mm-cache MISS → HIT → HIT
/en/account          10/10 200
/en/calendar         10/10 200
/en/dashboard        10/10 200   (was 2/12 failing)
/en/tutor-requests   10/10 200
12 never-seen tutor profiles      12/12 200   (cold renders)
8 distinct ?q= renders, no sleep  8/8 200     (burst)
```

Also verified live in the same deploy: the homepage logs **zero** console
warnings (the unbound `supabase.rpc` is gone), `/zh` is 98 % CJK in the server
HTML, and the admin case desk's parent link is `wa.me/85261991509`.

If that window becomes unacceptable the two honest options are (a) Workers Paid
at $5/mo, or (b) move to a static export: prerender the marketing pages into
`ASSETS` (free, no CPU) and move the few privileged server operations to
Supabase Edge Functions, which the existing Supabase plan already covers.
Attaching a `Cloudflare_One` account note is not needed for (b) — it is a
branch-sized migration, not a config flip.

## P0 — intermittent 503s on signed-in pages (same cause, measured)

```
$ for i in $(seq 1 8); do curl -o /dev/null -w '%{http_code} %{size_download}\n' \
    https://matchmax.hk/en/admin/cases; sleep 2; done
200 29171 · 200 29171 · 200 29171 · 503 17 · 503 17 · 200 29171 · 200 29171 · 200 29171
cf-ray: a62283866ce25783-HKG   # body: "error code: 1102"

$ bash scripts/qa-error-rate.sh /en 15           -> ok=15 fail=0
$ bash scripts/qa-error-rate.sh /en/tutors 15    -> ok=15 fail=0
$ bash scripts/qa-error-rate.sh /zh 15           -> ok=15 fail=0
$ bash scripts/qa-error-rate.sh /en/admin/cases 15 -> 7× 503/17 + 1× 200/0
$ bash scripts/qa-error-rate.sh /en/admin 12     -> 2× 503/17 + 1× 200/0
$ bash scripts/qa-error-rate.sh /en/admin/users 12 -> 1× 503/17 + 1× 200/0
$ bash scripts/qa-error-rate.sh /en/dashboard 12 -> 2× 503/17
```

Reproduced in the browser too: a real navigation to /en/admin/cases left
`document.documentElement.outerHTML.length === 39` — a blank tab.

Workers observability (`o11y_telemetry_query`, last hour) shows **zero
application error events** and the issue list only has an unrelated currency
rate timeout plus 3 older HTTP 500s — so this is the platform cutting the
invocation off, not an uncaught exception. Worth checking the Worker CPU
breakdown; the server bundle is a single 7 MB `router.mjs`, and the
authenticated tree also awaits a server function that took ~5 s
(`_serverFn/60f9…`, aborted client-side on every signed-in page).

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

## P0 — fixed and verified in production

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
governed by `cases_admin_all` / `cases_owner_select`.

**Applied to production.** Verified in the UI afterwards: /en/admin/cases shows
"Case Requests 3" with three rows (CR-0008, CR-0005, CR-0004), no 403, no
console errors.

### 4. Feedback form is broken — table missing, raw DB error shown to users
`POST /rest/v1/service_feedback` → 404. `public.service_feedback` does not
exist in the production database, although
`supabase/migrations/20260930140000_create_service_feedback.sql` is in the repo
and is absent from the applied-migration list. Submitting shows the raw error:

> Could not find the table 'public.service_feedback' in the schema cache

Fix: the table + INSERT policy are now **applied to production**. Re-tested
end-to-end: submitting /en/feedback lands on "Thank you for your feedback!" and
the row is in the table —

```
select role, speed_rating, smoothness_rating, service_rating, left(top_concern,60), locale
from public.service_feedback order by created_at desc limit 1;
-> parent_student | 5 | 5 | 5 | "QA TEST 2026-11-29 automated verification…" | en
```

(That QA row is still there — delete it when convenient.)

## P1 — fixed on this branch

### 4b. Admin WhatsApp links pointed at strangers
The desk built `https://wa.me/<digits>` from the stored phone. Cases store the
parent's number as typed — all three live rows are 8-digit HK numbers
("61991509") — and wa.me reads a bare 8-digit number as an international one, so
"Message parent" opened a chat with a random +61 number instead of the parent.

Fix: `whatsappUrl()` in `src/features/cases/admin/shared.ts` now uses
`normalizeWaDigits` (adds 852 to local 8-digit numbers, leaves prefixed ones
alone) — the helper the safety-share links already used.
Regression test: `tests/cases/whatsapp-url.test.ts` (4 cases, passing).

## P1 — open

### 5. Every filter picked on /tutors filters results but never reaches the URL — FIXED 2026-11-30
Pick IB → DP 1, then Subject → Math AI SL: the count drops 67 → 11 and the
segment shows "Math AI SL", but the URL stays `?category=IB&grade=DP+1`, and the
applied-filter ribbon still lists only "IB, DP 1". Reload → back to 67 results.
Pressing the page's Search button does commit it (`?subject=Math+AI+SL`), so the
draft/applied states are out of sync on this surface. Same for the Filters
dialog: ticking "Online" moved the count 68 → 67 while the URL stayed put, so
the applied-filter ribbon disagrees with the results on screen.

The tutor case board behaves the same way, and there Enter is a dead end:
typing `zzzqqq` into the Keyword dialog and pressing Enter left the pill showing
"zzzqqq · IB" **and all 4 cards still listed** (`url` unchanged). Only the
Search button commits — then `?q=zzzqqq&category=IB` and 0 cards. "Clear all"
does work and resets both.

```
keyword "zzzqqq" + Enter   -> pill "zzzqqq | IB", 4 cards, url /en/tutor-requests
keyword "zzzqqq" + Search  -> url ?q=zzzqqq&category=IB, 0 cards
```

**Fixed** (`a950016b`): both pages now commit the draft to the URL ~350 ms
after a change settles (`src/features/search/draft-commit.ts`, unit-tested).
The directory reads its key list from `searchSchema.shape`, so a new filter
param is covered automatically; the board lists its own keys explicitly
(`BOARD_FILTER_KEYS`) because its `validateSearch` is hand-written.

Verified on the dev server, tutors directory:

```
pick Subject -> Math AA SL   ->  url ?subject=Math+AA+SL, 26 cards
ribbon                       ->  "Math AA SL | Clear all"   (empty before)
reload                       ->  still 26 cards, pill "Math AA SL"
click the ribbon chip        ->  url /en/tutors, 98 cards
console                      ->  0 errors (no navigate loop)
```

### 6. Visiting a locale URL never adopts it as the saved language
Explicit switch to zh-HK, then hard-load https://matchmax.hk/en: the page renders
English but `matchmax.locale` still reads `zh-HK` (reproduced three times).
`persistUrlLocaleChoice` is documented to treat the URL as the newest intent;
on document loads it does not.

### 7. Tutor application: 7 of 23 step-1 fields have no programmatic label — FIXED 2026-12-01
Labels are siblings without `for`/id and inputs have no `aria-label`, so the
accessible name is the placeholder. The a11y tree shows:

```
textbox "Chan Hau Yui Hauzton"      # Full name
textbox "Dr Chan"                   # Display name
textbox "Fills automatically when you sign in with Google to submit"  # Email
```

Also affected: City/locality, Time zone, Phone/WhatsApp, Graduation Year.
`/en/business/join` had the same pattern: 6 of 17 fields unlabeled (its
validation summary at least uses `role="alert"`).

**Fixed** (`b0100092` tutor form, `7b429fad` case form). `Field` in the tutor
application now mints a `useId`, hands it to the control as `id`, points the
`<label htmlFor>` at it and wires `aria-describedby` to the error/hint; the
Required/Optional flags moved out of the `<label>` and the error paragraph is
`role="alert"`. `/business/join` got the seven missing input ids its `htmlFor`s
already pointed at.

Measured on the real accessibility tree (CDP `Accessibility.getFullAXTree`, not
a `getByLabel` text match — `aria-hidden` only shows up there):

```
tutor application, step 1      before 1/7  ->  after 7/7 labelled
business/join                  before 5/12 ->  after 11/12 (12th is the EDB
                                                field, day-school only; verified
                                                separately)
case form, after clicking Next "Full nameRequired" -> "Full name"
                               "WhatsApp numberRequired" -> "WhatsApp number"
```

Case form additionally: 13 error paragraphs carry `role="alert"`, and a failed
Next/submit now moves focus to the first flagged control (preferring its
`role="radiogroup"` wrapper so the question is announced, not just the option).
Re-run with `node scripts/qa-ax-names.mjs <url> <regex>`; a failed step's focus
hop is checked with `node scripts/qa-focus-after-invalid.mjs`.

Verified on the deployed site (2026-12-01, version `7b525fd8`):

```
/en/case-request   names "Full name", "WhatsApp number"  polluted: []
                   Next on an empty form -> focus lands on the first
                   aria-invalid control ("Select user type"), 5 flagged
/en/join?path=tutor  "Full Name", "Display name", "Email", "City / locality",
                     "Time zone", "Phone / WhatsApp Number"
/en/business/join    "Public / listing name *", "Legal entity name *",
                     "Trading name (optional)", "Tagline", "Website",
                     "WhatsApp number"
```

### Deploying this repo

Nothing auto-deploys: the worker has **no Workers Builds trigger**
(`builds_list` and `builds_triggers_list` both empty for `matchmaxhk`), so a
push is not a release. Build and ship explicitly:

```
npm run build
npx wrangler deploy --name matchmaxhk --config .output/server/wrangler.json
```

`--name` is required: the generated config names the worker
`keyframesfound-matchmaxhk`, while the live worker is `matchmaxhk` — without it
the deploy creates a second, unused worker instead of updating the site.

### 8. Case-request validation is invisible to screen readers — FIXED 2026-12-01
The error `<p>` has no id, no `role="alert"`, no `aria-live`, and the input has
no `aria-describedby`, so "Please enter a valid WhatsApp number" is never
announced. The "Required" marker is inside the `<label>`, so the field's name
becomes "Full nameRequired".

## P2 — open

9. **The Filters dialog has no accessible name** — `role="dialog"`
   `aria-modal="true"` with no `aria-label`/`aria-labelledby` and no heading, and
   its close button is labelled **"Close search"** inside a *Filters* sheet.
10. ~~Notes "Add to cart" is a silent no-op~~ — **corrected after re-testing**:
   clicking it with the legal boxes unticked does flag the first box
   (`aria-invalid="true"`, red border, "Required" appended to the label). The
   remaining gap is that nothing explains it in text and the box has no
   `aria-describedby`, so a screen-reader user hears "invalid" with no reason.
11. **Curriculum chips lack `aria-pressed`** in the Curriculum & Grade dialog
   (grade chips have it), so the selection is not programmatically determinable.
12. **Silent sign-out** — FIXED 2026-11-30. A 400 on
    `/auth/v1/token?grant_type=refresh_token` removes the stored session with no
    message; the user is dumped on `/auth` mid-session (reproduced twice in one
    afternoon of QA — it also kept killing the automated browser session).
    supabase-js clears storage itself, so the fix is to explain it:
    `src/features/auth/session-expiry.ts` records an involuntary sign-out (with
    the address and a 15-minute validity), `/auth` renders "Your session expired
    — we signed you out to keep your account safe…" above the sign-in button,
    and the `?redirect=` the layout already adds takes them back afterwards.
    Deliberate sign-outs (menu, banned account) set a flag first so no notice
    appears; a visitor who never had a session is never told one expired.
    Verified: notice renders in en and zh-HK, a 1-hour-old marker is ignored,
    and an anonymous visit writes nothing. Deployed in `4c018c45`.
13. `_serverFn/60f9…` is aborted after ~5s on every authenticated page
    (200 on the wire). No user-visible impact found; worth a look.
14. **/en/auth renders the sign-in screen to signed-in users** instead of
    redirecting to /account ("Continue with Google" then just lands on /account).
15. **Admin area can bounce a signed-in admin to /dashboard.** Once during this
    run `/en/admin/cases` redirected to `/en/dashboard` with a valid admin
    session, then loaded correctly on the next six attempts. The guard is
    `if (!loading && !hasAnyRole([...])) navigate("/dashboard")` — a roles query
    that is slow or fails reads as "no role".
16. /en/search only searches on Enter; `aria-expanded="false"` while
    `aria-controls` points at an element that is not rendered.
17. Marketplace → **Gigs** with no gigs shows "0 listings found" plus the
    *notes* empty state ("Study materials from this tutor are coming soon"),
    not a gig-specific message.
18. **The tutor case board reuses the tutors empty state**: filtering to 0
    matches says "No tutors match these filters yet / Widen the price range or
    clear a filter to see more profiles" — there are no profiles or price
    ranges on that page.
19. Saving an internal case note shows no confirmation toast (the note does
    save; verified in `case_notes` and then deleted).
19b. ~~Studio "Publish" is a silent no-op~~ — **corrected after re-testing**:
    the form carries `role="status"` copy listing exactly what is missing
    ("Before submitting, add: Title, Price (HKD), seller declarations, a file …").
    The only nit left is that the button is clickable rather than natively
    `disabled` (it has `aria-disabled` and 0.7 opacity).
19c. ~~Notifications has no empty state~~ — **corrected after re-testing**: it
    renders "Nothing needs your attention / Action items and updates about your
    cases, lessons and account will appear here." (`sor.nf_empty_*`). My first
    probe's keyword list just missed that copy.
19d. Admin → Users keeps the header count at "55 Users" while a search filters
    the table to 2 rows (a "2 of 55" would read better).
20. The first-run coach-mark tour can be open at the same time as another
    modal (seen with the mobile search sheet and the compare dialog): two
    stacked `role="dialog"` nodes, both `aria-modal`.

## Signed-in sweep (after re-authenticating the MCP browser)

24 account / tutor / business / admin routes loaded with no console errors, no
failed REST calls and no error boundaries: dashboard, calendar, account,
account/cases, notes|courses|folders|services new, connections, rosters, studio,
preview, notifications, saved-posts, activity, me, tutor-requests (+ a public
case detail CR-0005), business (+ team, settings, courses, cases/new), and the
admin console. The only 404s were URLs I invented (CR-0008 detail); the real
links from the board and the desk resolve.

## Signed-in functional pass — what actually worked

Exercised end to end with the session (then restored the account to how I found it):

- **Save tutor**: toggled MM-T035 off and back on via the profile button; the
  label flips "Save tutor" ↔ "Remove from saved posts" and /en/saved-posts shows
  "Tutors (1)" with the card. No dialog, no toast (see 19).
- **Case Manager** (/en/calendar): month grid with per-day labels
  ("2026-10-26, 0 lessons"), "December 2026" after Next month, Week view
  ("Nov 23 – Nov 29, 2026", today marked), and the weekly availability grid —
  tapping "Sun Evening" sets it to "Sun Evening Blocked" (`aria-pressed` true),
  survives a reload, and tapping again clears it.
- **Preferences** (/en/me): Dark mode → `html.dark`, body `#121212`,
  theme-color `#121212`, persisted to `matchmax-theme`, inline script in
  `<head>` so there is no flash. Currency HKD → USD persisted to
  `matchmax.display_currency` and MM-T035's rate re-rendered as **US$51**
  (was HK$400). Then both were set back to light/HKD.
- **Notifications**: All / Action needed / Unread / Cases / Schedule / Ratings /
  Account tabs render (0 items).
- **Admin → Users**: "55 Users"; searching `zzqqxx` filters to the empty row,
  `ryan` returns both matching accounts with email, id prefix, status and role.
- **Mobile 390×844** on an authenticated page: `scrollWidth` 375 < 390, no
  horizontal page scroll; top tabs and bottom bar both present.

## Checked and working

Language cycle EN → zh-HK → zh-CN → EN (URL, `<html lang>`, persistence, zero
raw i18n keys across zh/cn pages); cookie banner + persistence; 404 page;
deliberate 404s behind flags (/pricing, /courses, /impact); mobile layout (no
horizontal overflow at 390 px); the 5-step tutors coach-mark tour and its
persistence; site search + empty state; help-centre search; notes listing →
note → cart gate; save-tutor and add-to-cart sign-in gates; case-request 3-step
validation; tutor application 7-step validation with field summary; 15 admin
pages.

## P0 resolved — Workers Free CPU limit, 2026-11-30

The mitigation above (edge HTML cache) reduced how often a render was billed but
could not make a render fit: Workers Free allows **10 ms of CPU per invocation**,
and measurement showed no page could be rendered for that.

Measured per invocation with `wrangler tail` against production:

| request | CPU |
| --- | --- |
| Workers cache HIT | 1 ms |
| 301 redirect | 4 ms |
| 404 through the Worker | 6–13 ms |
| GET /en/help (small page) | 19–26 ms |
| GET /en/tos (static legal page) | 23 ms |
| GET /en (homepage) | 246 ms |
| GET /en/tutors | 362 ms |
| first request on a fresh isolate | 913 ms |

Account analytics (GraphQL `workersInvocationsAdaptive`) for the 24 h to
2026-11-30 15:00Z: **37,433 successful invocations with a p50 of 14.2 ms** —
the median request was already over budget — and **5,268 killed with
`exceededResources`**, every one of them capped at exactly 10,000 µs.

### The fix

Pages no longer reach the Worker at all.

- `scripts/prerender.mjs` writes the locale homepages, the tutor directory, the
  marketing/legal pages and `sitemap.xml` to static HTML after the build
  (22 files, ~2 min). Workers Static Assets answers them: no invocation, no CPU.
  The prerendered `/zh` and `/cn` match what production previously served
  (same 988,823 B payload, same CJK ratio), so localized SEO is unchanged.
- One `ssr:false` app route is prerendered to `index.html` and
  `assets.not_found_handling = "single-page-application"` serves it for every
  other route — which is exactly what those `ssr:false` routes rendered anyway.
- `assets.run_worker_first` sends only `/_serverFn/*`, `/api/*` and
  `/lovable/*` to the Worker. Warm they cost 1–5 ms; cold ~180 ms.
- The canonical `/` → `/en` 301 moved to `public/_redirects`, evaluated by the
  asset layer.
- `src/routes/$.tsx` matches unknown URLs: without it TanStack's hydration
  hits `matches[1]`/invariant and the 404 rendered blank from the shell.
- Two build hazards fixed on the way: Nitro stamped `compatibility_date` from
  today's date (wrangler rejected the Worker once the clock rolled to
  2026-12-01, which is what hung the first Workers Builds run for 38 minutes),
  and TanStack's own `prerender` has no time budget, so a slow loader could hang
  the build indefinitely.

### Measured after

GraphQL, `matchmaxhk`:

| window | invocations | killed (1102) | CPU p50 |
| --- | --- | --- | --- |
| BEFORE 13:00–15:25Z | 5,026 | 976 (19.4 %) | 2.7–10 ms |
| AFTER 17:24–20:23Z | **711** | **0 (0 %)** | **1.7 ms** |

Live checks:

```
/                301 -> /en
/en              200 1,000,770 b   prerendered (no x-mm-cache: asset, not Worker)
/zh              200 1,007,339 b   prerendered
/cn              200 1,007,361 b   prerendered
/en/tutors       200 1,592,270 b   prerendered
/en/tos          200    77,841 b   prerendered
/en/account      200    28,229 b   app shell
/en/<unknown>    200    28,229 b   shell, client renders the 404 page
/zh/<unknown>    200    28,229 b   shell, "404 / 搵唔到呢頁"
/sitemap.xml     200   259,680 b   application/xml, prerendered
POST /api/stripe/webhook  400      reaches the Worker
```

Residual: a **cold** Worker invocation still costs ~180 ms of module evaluation,
so the first server-function or webhook call on a fresh isolate can still be
killed. That is rare now (711 invocations in 3 h, none killed) and cannot be
fixed without either a paid plan or moving server functions off the Worker.
