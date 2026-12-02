# Google brand verification: submission pack

Everything needed to submit MatchMax for Google OAuth brand verification, and
to prove it is ready before you click submit.

Non-sensitive scopes only (`email`, `profile`), so this is **brand
verification**, not the paid security assessment. No CASA, no demo video
required.

## 0. Pre-flight gate (run this first)

Google reviews the live URLs. Until all four return the expected content, do not
submit.

```sh
curl -s https://matchmax.hk/en/data-deletion   | grep -c "Data deletion"          # >= 1
curl -s https://matchmax.hk/en/privacy-policy  | grep -c "google-sign-in"         # >= 1
curl -s https://matchmax.hk/en/privacy-policy  | grep -c "Limited Use"            # >= 1
curl -s https://matchmax.hk/en                 | grep -c "tutoring marketplace for DSE"  # >= 1

Note on the last check: `tutoring marketplace` alone is a false positive. The
page's Organization JSON-LD already contains "Hong Kong tutoring marketplace
matching parents and students", so it matches even on the old build. Anchor the
grep to the h1 wording.
```

If `/en/data-deletion` answers with the 28 KB SPA shell instead of the real
page, the build did not pick up `scripts/prerender.mjs`. That allowlist is the
only thing that makes a route exist as HTML on this site; the Worker is not in
the path for page loads.

## 1. Deploy before submitting

There is no Cloudflare webhook on the repository: `gh api repos/keyframesfound/matchmaxhk/hooks`
returns only `grok-webhook.matchmax.hk`. Pushing to `main` does **not**
trigger a production deploy. Use Workers and Pages, the `matchmaxhk` worker,
Deploy. Confirm the new deployment timestamp is newer than your commit.

Do not deploy from a laptop build unless the Cloudflare dashboard variables are
known to survive: the client bundle bakes `VITE_SUPABASE_URL` and the
publishable key at build time, and SSR secrets (`SUPABASE_SERVICE_ROLE_KEY`,
`RESEND_API_KEY`, `STRIPE_*`, R2) live in the dashboard.

## 2. Google Auth Platform, Branding

| Field | Value |
| --- | --- |
| App name | `MatchMax` |
| Application home page | `https://matchmax.hk` |
| Application privacy policy link | `https://matchmax.hk/en/privacy-policy` |
| Application terms of service link | `https://matchmax.hk/en/tos` |
| Authorized domains | `matchmax.hk` |
| Support email | `contact@matchmax.hk` |
| Developer contact email | `contact@matchmax.hk` |

Use the locale-prefixed legal URLs. `/privacy-policy` without `/en` serves the
SPA shell first and only renders the policy after client-side routing.

## 3. Google Auth Platform, Audience

- User type must be **External**. Internal means only your Workspace
  organisation can sign in, and it cannot be verified for public use.
- Publishing status must be **In production**. In Testing, brand verification
  cannot proceed and the chooser falls back to the redirect host.

## 4. Credentials

Production Supabase is project `igtqwupxipvxkrinaxiw` (verified from the live
network traffic and from the authorize endpoint). The Web client used by
Supabase keeps this redirect URI:

```
https://igtqwupxipvxkrinaxiw.supabase.co/auth/v1/callback
```

Leave it registered. Removing it breaks Google sign-in for every user.
`rzhxzblqmuznrploannp` is the local/staging ref in `supabase/config.toml`, not
production, and its callback does not belong in the production client.

## 5. Search Console

Verify ownership of `matchmax.hk` with the **same Google account** that owns
the Cloud project (Domain or URL-prefix property). Brand verification fails
without it, and this is the most common rejection reason.

## 6. Submission justification (paste)

```
MatchMax is a Hong Kong tutoring marketplace. Google Sign-In is used only for
account creation and authentication. We request the non-sensitive scopes
"email" and "profile" only.

What we receive from Google, how we store it, and how long we keep it:
https://matchmax.hk/en/privacy-policy#google-sign-in

Limited Use statement:
https://matchmax.hk/en/privacy-policy#google-sign-in

How users delete their account and the Google data linked to it:
https://matchmax.hk/en/data-deletion

Users can also revoke our access at https://myaccount.google.com/permissions.
```

## 7. Do not change anything while under review

- No renaming the app. A rename invalidates the verified brand and restarts
  review. Until it completes, the account chooser can fall back to
  `rzhxzblqmuznrploannp.supabase.co`.
- No new or broader scopes.
- No Cloudflare "Under Attack" mode or managed challenge on `/`,
  `/privacy-policy`, `/tos`, `/data-deletion`. The reviewer must be able to
  load them.
- Reply to any Google email promptly; silence is the most common reason a
  review stalls.

## 8. After approval

1. Incognito window, a Google account that has never used MatchMax, click
   "Sign in with Google". The account chooser should name MatchMax.
2. Brand verification does not change the `supabase.co` hop in the address bar.
   Only a Supabase custom domain ($100/mo) or a proxy does that.
3. The verified brand is independent of the Supabase plan. Downgrading to Free
   keeps the same chooser screen; move storage to R2 and add the nightly
   `pg_dump` first because Free has no backups.

## 9. Repo notes

- `src/routes/privacy-policy.tsx` section 14 is the Google disclosure. The
  `#google-sign-in` anchor comes from the section title prefix `14.`; renumbering
  it breaks the submitted link.
- `src/routes/data-deletion.tsx` is the deletion page. It must stay in the
  `PAGES` list in `scripts/prerender.mjs`, or it degrades to the SPA shell.
- `npm run check:i18n` must pass after any copy change (en, zh-HK, zh-CN).

## Rejection round 1 (2026-12-01): causes and fixes

| Complaint | Actual cause | Fix |
| --- | --- | --- |
| Privacy policy at `/privacy-policy` has insufficient content | The bare URL served the 28 KB SPA shell; only `/en/privacy-policy` was pre-rendered | `public/_redirects` now 301s `/privacy-policy`, `/tos`, `/data-deletion`, `/cookies`, `/copyright` to their `/en` pages |
| Home page is behind a login page | No content was reachable without JavaScript at the URLs a reviewer hits | Bare URLs now land on pre-rendered HTML; homepage renders the marketplace server-side |
| Home page does not explain the purpose | The only `<h1>` was `sr-only`; visible text never described the app | Visible `<h1>MatchMax</h1>` plus a purpose paragraph above the feed |
| App name does not match the home page | Name existed only in `<title>`, `og:site_name` and JSON-LD, never in visible body text | Visible heading, plus `<meta name="application-name">` |
| Google APIs ToS / AI NCII | Catch-all that fires when the reviewer cannot evaluate the app; the app uses Google only for Sign-In | Privacy §14 now states explicitly that no Google API, model or service is used for image generation or AI NCII |

Re-run the gate against the bare URLs, which is what reviewers use:

```sh
curl -sL https://matchmax.hk/privacy-policy | grep -c "Limited Use"            # >= 1
curl -sL https://matchmax.hk/              | grep -c "Browse verified examiners"  # >= 1
curl -s  https://matchmax.hk/              | grep -o "<h1[^>]*>[^<]*</h1>"     # visible MatchMax
```

## Rejection round 2 (same five messages)

The second batch was word-for-word identical. Before assuming a stale review,
one real gap was closed: the bare URLs answered with `301` and a **zero-byte
body**. Any scanner that does not follow redirects sees an empty document,
which reproduces every complaint at once ("insufficient content", "behind a
login page", "does not explain purpose", "name does not match").

`public/_redirects` now uses `200` rewrites, so the pre-rendered HTML is served
at the exact URL a reviewer fetches:

```
/privacy-policy  /en/privacy-policy  200
/tos             /en/tos             200
/data-deletion   /en/data-deletion   200
/                /en                 200
```

Verify with a client that refuses redirects:

```sh
for p in / /privacy-policy /tos /data-deletion; do
  curl -s -o /dev/null -w "$p %{http_code} %{size_download}\n" "https://matchmax.hk$p"
done
```

All four must be `200` with a non-zero body. A `301` is a failure here even
though browsers follow it.

## Rejection round 3: the h1 was gone again

Round 3 arrived with the same five messages even though all four URLs answered
`200` with a real body. Measured against production on 2026-12-01:

```sh
curl -s https://matchmax.hk/ | grep -c '<h1'   # 0
```

The homepage had **no `<h1>` at all**. A visible heading had been written for
round 1, but the build that answered this review served a document with zero
headings, so the reviewer never saw it: the page ran nav chrome, then straight
into "Most Requested Tutors This Week". With no heading and no purpose sentence,
the page read as: no app name (complaint 4), no stated purpose (complaint 3),
and a generic app it could not evaluate, which trips the Google APIs ToS
catch-all (complaint 5). Complaints 1 and 2 were already fixed by the `200`
rewrites; the body was there to read, it just did not say what MatchMax is.

Why `/` has a body at all: `/` is not prerendered. `public/_redirects`
rewrites it to `/en` with a **200**, and `/en` is in the `PAGES` list in
`scripts/prerender.mjs`. A `301` there reproduces the round-2 failure.

Fix, in `src/routes/index.tsx`: one heading, hidden from sighted users, in
front of the feed. This copies the shape Airbnb ships and passes with. Fetched
from `https://www.airbnb.com/` on 2026-12-01:

```html
<h1 class="..." data-nosnippet="true">Airbnb homepage</h1>
<title>Airbnb: Vacation Rentals, Cabins, Beach Houses, Unique Homes &amp; Experiences</title>
<meta name="description" content="Get an Airbnb for every kind of trip → 8 million vacation rentals → ...">
```

Their h1 is the brand name and nothing else, it is the first text in the body
after the skip link, and it is not a marketing headline. The visible page is a
search bar over a listing feed, with no hero paragraph at all ("Find your next
stay" returns zero hits in their server HTML). The purpose is carried by the
`<title>` and the meta description.

MatchMax now does the same, adapting the wording to a case that also has an open
"does not explain the purpose" complaint, so the heading carries both:

```html
<h1 class="sr-only" data-nosnippet="true">
  MatchMax, Hong Kong's tutoring marketplace for DSE, IBDP, IGCSE and A-Level
</h1>
```

Key `home.page_heading`, localized in all three locales. Rendered before
`<SiteHeader>`, so it is the first heading in the document and screen readers
announce it as the page's name. No visible band competes with the feed.

The purpose also stays in visible body text at the bottom of the page through
the existing `footer.tagline` ("Master your exams through 1-on-1 tutoring with
the experts who grade them..."), which is marketing copy that predates this
issue, not compliance text.

Fix, in `src/components/layout/SiteFooter.tsx`: `footer.google_note`, a 12px
line under the footer tagline on every page: Google Sign-In is used only to
create and authenticate accounts, and no Google API, model or service is used to
generate or edit images, including AI-generated non-consensual intimate
imagery. Complaint 5 asked for this on the home page; the footer is part of it
and is reachable without JavaScript.

New copy lives in `en.json`, `zh-HK.json` and `zh-CN.json`
(`home.page_heading`, `footer.google_note`). `zh-CN.json` is generated from
`zh-HK.json`; run `npm run gen:zh-cn` rather than editing it.
`npm run check:i18n` reports 5929 keys in all three.

### Gate, round 3

```sh
# every legal URL answers 200 with a real body, no redirect
for p in / /privacy-policy /tos /data-deletion; do
  curl -s -o /dev/null -w "$p %{http_code} %{size_download}\n" "https://matchmax.hk$p"
done

# the homepage carries exactly one h1: the app name plus its purpose, hidden
# from sighted users the way Airbnb does it, and no marketing band above the feed
curl -s https://matchmax.hk/en | grep -o '<h1[^>]*>[^<]*</h1>'   # one, class="sr-only"
curl -s https://matchmax.hk/en | grep -c '<h1'                   # exactly 1
curl -s https://matchmax.hk/en | grep -c "tutoring marketplace for DSE"  # >= 1
curl -s https://matchmax.hk/en | grep -c "non-consensual intimate imagery" # >= 1

# privacy policy is substantial and carries the Google disclosure
curl -s https://matchmax.hk/privacy-policy | grep -c "Limited Use"   # >= 1
curl -s https://matchmax.hk/privacy-policy | grep -c 'id="google-sign-in"' # 1
```

Do not delete the heading, and do not put it behind a sign-in check. A visible
marketing band was tried first and rejected by the owner for looking like
compliance text; the hidden heading carries the same two signals without
touching the layout. If Google rejects this shape, the next lever is to make the
heading visible again at Headline scale (22 to 28px), not to remove it.


## Rejection round 4 (2026-12-02): content moved above the fold

Same five messages again. The live pages were readable by every client
(no Cloudflare challenge for any user agent, all `200`), so the remaining gap
was what a **human reviewer** sees on arrival, measured against Google's
homepage requirements (accurately name the app, describe its functionality,
explain why it requests user data, link the privacy policy, no login):

- Above the fold the homepage only had the `MatchMax` h1 and one short line; the
  About block and the Google note sat after ~1,600 words of listings.
- The Google user data disclosure was Section 14, at the end of a 3,000-word
  policy.

Fixes:

- `src/routes/index.tsx`: under the visible h1, `home.page_description` (what
  MatchMax does, no account needed), `home.page_signin_note` (why Google
  Sign-In, exactly what is received, never used for ads, AI training or image
  generation) and visible links: Privacy Policy, Terms of Service, How we use
  Google data (`/privacy-policy#google-sign-in`).
- `src/routes/privacy-policy.tsx`: `GoogleDataSummary`, a "Google user data at
  a glance" box at the top of the policy (collect, use, never, share, store,
  delete, Limited Use), linking to Section 14, `/data-deletion` and Google's
  revoke page. Section 14 and its anchor are unchanged.

Gate, round 4:

```sh
curl -s https://matchmax.hk/en | grep -c "used only to create your MatchMax account"   # >= 1
curl -s https://matchmax.hk/en | grep -c "How we use Google data"                      # >= 1
curl -s https://matchmax.hk/en/privacy-policy | grep -c "Google user data at a glance"  # >= 1
```
