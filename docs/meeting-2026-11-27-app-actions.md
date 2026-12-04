# Team meeting 27 Nov 2026 (Tech + CCMF plan): what it means for matchmax.hk

Source: meeting transcript (Hauzton, Ryan, Austin, Denise), 27 Nov 2026.
Most of the meeting was the CCMF business plan and Ryan's separate AI
products. This note tracks only what touches the matchmax.hk website.

## Done on the site

| Meeting point                                                                                | Status                                                                                                            |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Matching SOP ranking: fast responders first, Hong Kong timezone first, more experience first | Explore "Recommended" order follows it (`src/features/tutors/recommended-order.ts`). Ordering only, nobody hidden |
| Add a years-of-experience filter (Hauzton, 32:27)                                            | Shipped in #894 (Filters: Tutoring experience 1+ / 3+ / 5+)                                                       |
| Website before native app (09:37 to 10:04)                                                   | Unchanged: the web app stays the priority                                                                         |
| Stripe for notes with a 72-hour hold (29:09 to 29:28)                                        | Live (Option A, 2% + payment fee, 72h hold)                                                                       |
| Automated payment / FPS (29:34)                                                              | Live                                                                                                              |
| Parent ratings of tutors on the website instead of a Google Form (50:32)                     | Live: verified parent reviews after lessons (#702 / #794)                                                         |
| Weekly progress records for parents (14:46 to 16:18)                                         | Live: weekly learning digest (#742) and Case Manager progress                                                     |
| Free management tools for MatchMax tutors (18:21)                                            | Live: Case Manager, rosters, Creator Studio are free                                                              |
| Austin: TOS / Privacy / WhatsApp Channel refinement                                          | Shipped in #918                                                                                                   |
| Keep matching human; no automated WhatsApp messaging to parents (30:12, 45:57, 48:09)        | Respected: nothing automated is sent to parents on WhatsApp                                                       |

## Instant match (Denise, 4 Dec 2026)

Built behind `app_settings.instant_match_enabled` (off until the owner turns it on).

1. After a parent submits a request, the app scores tutors and suggests the top 3.
2. Hard filters: subject mismatch, more than HK$50/hr over budget, not accepting, no open slots, not eligible (#782).
3. Weighted fit score /100: subject 30, rate 15, background/goal 10, mode 10, experience 10, district 5, language 5, gender 5, fast responder 5, Hong Kong time 5.
4. The parent ticks 1 to 3 and orders them. All picked tutors are asked at once (bell, email, WhatsApp).
5. The highest-ranked tutor who says yes is matched automatically. A lower-ranked yes waits until everyone above has declined or run out of time.
6. No reply within 12 hours expires the invite (hourly sweep). Nobody left means the case goes to staff.
7. Staff see scores, 2 standbys, watch-outs (overseas time zone, capacity not confirmed in 30 days), exclusions, a one-tap WhatsApp message, and can undo an automatic match for 24 hours.

WhatsApp: staff send by hand from the desk today. Automatic sending uses the official WhatsApp Business Cloud API once `WHATSAPP_CLOUD_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_INVITE_TEMPLATE` (an approved template with 3 body parameters: tutor name, case code, link) are set as Worker secrets. Nothing is sent to parents on WhatsApp.

## Not built on purpose

| Meeting point                                                    | Why                                                                                                                                  |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Question Bank, AI homework marking, AI test generation, iPad app | Ryan's separate products, not on matchmax.hk yet. Earlier CEO locks say not to integrate them (or unpark #474 / #530) until they are |
| Zero Data Retention on AI API endpoints                          | Applies to those AI products; nothing on matchmax.hk calls an AI API with user data                                                  |
| Free / premium tiers, seat pricing, centre ads or boosts         | Pricing not decided (centres to be asked first); centre features stay behind `CENTRE_MARKET_ENABLED = false` (#815 / #908 On Hold)   |
| Coupons or first-lesson discount promotion (40:35 to 41:06)      | Discussed, not decided                                                                                                               |

## Needs a decision before building

| Meeting point                                                                     | Open question                                                                                                                                                     |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Heatmap and A/B testing (23:00 to 23:25)                                          | Parked by the #895 CEO lock (follow-up `01B`) until the first-party funnel shows an unexplained drop-off. Needs a Privacy Policy update and a vendor choice first |
| "Which tutor do you prefer?" two-tutor pick (Austin, 37:34; Denise's action item) | Denise's task is to research it. Decide: parent-facing or staff-only, and whether picks are stored (privacy) or only re-rank the session                          |
| Internal staff search to find suitable tutors quickly (46:15)                     | Staff already have the CS backup picks (#825). Decide if a separate internal search view is wanted                                                                |
