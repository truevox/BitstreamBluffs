# #447 — Steam Coming Soon storefront handoff (P0)

## NOVEMBER 29 OWNER OVERRIDE — PUBLIC WISHLIST PAGE BY DECEMBER 31, 2026

**Direct owner commercial goal:** Have Bitstream Bluffs publicly visible on Steam as **Coming Soon**, with players able to add it to their wishlists **by December 31, 2026** (America/New_York). This goal supersedes the old February-Next-Fest-driven schedule and the assumption that Evolution Lab, signed Steam executable, cloud save, AI reliability, music fine-tuning or a playable demo must be ready first. There is NO commitment to an actual game release date, Next Fest registration, final price or a shipped Lab.

Steamworks onboarding and Steam Direct payment are owner-only actions, so the developer can prepare the storefront packet but cannot claim publication until actual partner approval / App ID and reviewer acceptance. See [the focused owner-action packet](./DEC-2026-WISHLIST-GOAL.md) and [GitHub milestone](https://github.com/truevox/BitstreamBluffs/milestone/1). Prior Next Fest dates elsewhere in this document are contingency research, **not the commercial critical path**.

**Prepared:** November 28, 2026. **Status:** draft workproduct; not a submitted, public or approved Steam store page. **Owner-controlled:** Steamworks onboarding, $100 Steam Direct payment, bank/tax information, searchable subtitle, final price, Steam Next Fest registration, publication and launch date.

## Why this comes before more speculative engineering

The paid Steam Early Access storefront needs time to build wishlists. The playable Ride core is already real; store copy, truthful screenshots and the owner Steamworks decisions can move ahead while Phase 0 learning experiments run. Under `docs/engineering/LAB-MVP-SLICE-PLAN.md` v2, the neural model ABI must **not** be locked before Phase 0 proves real learning. We therefore do not manufacture Lab screenshots or promise training/Autopilot in the first Coming Soon pitch.

## Onboarding / timing (Valve, rechecked 2026-11-28)

- Steam Direct: **$100 USD per product**, paid by owner; account/bank/tax/identity onboarding typically **15–30 days**. The Steamworks review process is typically **1–5 days**. First release requires **21 days after paying** the app fee, plus **14 days of public Coming Soon page** before release. These are minimums, not a promise of publication timing. [Valve Steam Direct](https://partner.steamgames.com/steamdirect).
- February 2027 Steam Next Fest: **Feb 22–Mar 1**; **Jan 10 at 11:59pm PST** registration cutoff; Jan 18 trailer/press-preview submission milestone; Feb 1 required-item review deadline; Feb 11 press preview. Requires a public store page and a *playable public demo*, with game release after the event. One Next Fest appearance per game; **June 14–21, 2027** is the next scheduled edition. [Valve Feb 2027 Next Fest](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/feb_2027) · [Upcoming events](https://partner.steamgames.com/doc/marketing/upcoming_events).
- **Owner's neutral Jan 5, 2027 decision gate:** consider February only if a truthful Steam demo, compatibility and rights are ready. Otherwise favor June or a later eligible event; never spend engineering effort only to hit an arbitrary fest date. **This is a Friday recommendation; the actual Next Fest choice remains Marvin's.**

## Steam-ready tasks and actual state

| Deliverable | Prepared / blocker |
|---|---|
| Product title | `Bitstream Bluffs` working; **searchable subtitle undecided by owner** |
| Short and long copy | English draft `STORE-COPY-EN.md`, checked against current `README.md` |
| Screenshots | Five newer source-pinned 1920×1080 native RunScene/Matter scripted-QA candidates in `screenshots/natural-play-candidates/` cover a confirmed backflip, Daily Rule, BSOD pursuit and varied biomes; older staged candidates remain in `screenshots/candidates/`. Neither set is approved for upload; no human-play or packaged-Steam-build claim. Final source-build capture and owner/rights review remain required |
| Gameplay trailer | **Not done**; real running game capture, no fake trained AI or planned-mode footage, clearly show the BSOD pressure and actual controls |
| Steam capsule art | **Four unapproved source-verified original draft compositions PLUS cleaner real-Ride cropped v2 marketing previews are prepared** in [`capsules/README.md`](./capsules/README.md) and [`capsules/CLEAN-REAL-PLAY-REVIEW.md`](./capsules/CLEAN-REAL-PLAY-REVIEW.md), each with a 120×45 preview and authenticity gate; **final visual/rights approval, clean source art and upload remain NOT DONE** |
| Windows/Linux/Electron executable | **Not done**; #442 secure packaging and #443 atomic saves/Cloud are separate P0s |
| Steamworks partner / App ID | **Not verified**; owner-only fee, tax/bank and publisher identity; no account credentials in repo |
| Content rights | **Not cleared in this packet**; #448 for art, fonts, sound, libraries and AI disclosures; don't equate ownership claim with complete licensing audit |
| Steam Content Survey | **Not completed**; Steam requires accurate general/mature content and shipped AI-created content disclosure, not merely a statement that tools assisted coding |
| Steam tags/languages | Draft tags only; verify actual supported list, control/hardware requirements and localized assets at upload |
| Final price, release date, Next Fest | Explicitly **owner decisions**, not assigned to this P0 |

## Required graphics (Valve specifications)

| Asset | Pixels | Current state |
|---|---:|---|
| Store header capsule | 920 × 430 | Original-art **draft** under `capsules/drafts/`; not approved |
| Store small capsule | 462 × 174 | Original-art **draft** plus tested 120×45 downscale; pending owner approval |
| Store main capsule | 1232 × 706 | Original-art **draft**; owner/art approval pending |
| Store vertical capsule | 748 × 896 | Original-art **draft**; owner/art approval pending |
| Library capsule | 600 × 900 | Needs matching logo/art |
| Library header | 920 × 430 | Needs matching logo/art |
| Library hero | 3840 × 1240 | Art ONLY, NO TEXT; center safe area 860 × 380 |
| Library logo | ≥1280px wide and/or ≥720px tall | Transparent PNG, just logotype/logomark |
| Gameplay screenshots | at least **5**, each ≥1920 × 1080, 16:9 | Five varied native scripted-QA candidates are source-pinned and independently recaptured in Chromium; see `screenshots/REAL-PLAY-REVIEW.md`. Older staged candidates remain separately labeled. Neither set is final human-play evidence or approved for Steam upload |

References: [Valve standard store assets](https://partner.steamgames.com/doc/store/assets/standard), [library assets](https://partner.steamgames.com/doc/store/assets/libraryassets), [graphical asset rules](https://partner.steamgames.com/doc/store/assets/rules). **Base capsule art may show only game artwork and its logo/title/official subtitle**—no wishlist CTA, launch-date copy, review scores or off-brand decoration. Actual gameplay screenshots must not be fabricated concept art or misleading renders.

## Capsule art direction (not final art)

- **One immediate anchor:** the recognizably tiny sledder facing a terrifying wall of broken blue-screen code, on a steep neon pixel-art slope. The chase relationship must read even when the capsule is small.
- **Brand:** use the *existing* `logo-bitstream-fill.svg`, `logo-bluffs-fill.svg` and rider/menu assets as the starting logotype reference; preserve the game's real pixel-art arcade identity, avoid SaaS panels or generic mountain stock art.
- **Hierarchy:** readable BITSTREAM BLUFFS title; one brilliant cyan sled streak; magenta/cyan glitch threat behind. At 120×45, simplify shapes rather than scaling a busy full-poster layout. Don't add proposed subtitle until approved.
- **Actual game screenshots:** the new scripted QA set now demonstrates a backflip, BSOD chase, Daily Rule run and multiple distinct biomes in the real game. It does not demonstrate a ghost race or human play, and it is not from a packaged Steam build. Recapture and select the final set from the actual Steam candidate; do not describe QA input as human gameplay.

## Accuracy and approval gates

1. **Game truth:** compare every listed feature against exact candidate shipping build. No fake Lab brain, public leaderboard, Steam Cloud, Steam achievements, verified Steam Deck, or online multiplayer claims.
2. **Visual quality:** review at native Steam sizes and reduced 120×45 thumbnail; player, sled, hazard and title should be identifiable. No fake gameplay screenshots from AI renders.
3. **Sound/AI rights:** #448 clearance of each art/font/sound asset and shipped AI-pre-generated content; complete Steam's [Content Survey](https://partner.steamgames.com/doc/gettingstarted/contentsurvey) truthfully.
4. **Screenshot provenance:** `screenshots/natural-play-candidates/` contains five source-pinned 1920×1080 real RunScene/Matter scripted-QA captures with per-frame metadata, exact capture recipe and SHA-256 image/source hashes; independent Chromium replay verifies the backflip, Daily Rule and live BSOD chase. These are not human-play records or a packaged Steam build. The older `screenshots/candidates/` set remains staged/illustrative. The final uploaded set must be re-captured from the shipping Steam candidate and explicitly approved by the owner.
5. **Steamworks:** owner chooses product legal identity/subtitle and handles fee/onboarding. Submit content/screenshot package for review only after their explicit go-ahead.
6. **Next Fest:** owner Jan 5 gate; no February registration or demo promised without a verified release candidate.

**Non-authority:** This repository packet is a preparation artifact, not a store listing, a fee authorization, a release date, an approved AI-disclosure survey, or proof that unavailable features exist.
