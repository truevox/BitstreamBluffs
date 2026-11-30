# #544 Steam capsule clean v2 — original source real-ride pixel crops (NOT approved)

**Owner/design REVIEW CANDIDATES only, November 30, 2026. No Steam upload, rights/disclosure clearance, or approval is claimed.** This is a second set alongside the earlier source-pinned but **staged** [first capsule draft gallery](./README.md). No existing captures/draft files were overwritten. Source revision of the five genuinely nonteleported scripted Ride screenshots: [`#548 / 821d1d799ffe`](https://github.com/truevox/BitstreamBluffs/pull/548), not an unreleased Steam desktop executable. This image set uses real original Phaser 3.90/Matter terrain and rider from those recordings and original game-owned Bitstream/Bluffs SVG chrome logo assets. It is **marketing artwork**, made from photo/video-game crops, not a claim that any human performed the movements or that these are untouched gameplay screenshots.

## Four draft capsule images and smallest Steam preview

| Steam capsule slot | Size in pixels | Original authentic real Ride source | Preview |
|---|---:|---|---|
| Header | **920 × 430** | Real airborne sled at 995.88 m | ![header](clean-drafts/header-CLEAN-DRAFT.png) |
| Small | **462 × 174** | Real 129.25 m pickup ride | ![small](clean-drafts/small-CLEAN-DRAFT.png) |
| Main | **1232 × 706** | Real airborne sled at 995.88 m | ![main](clean-drafts/main-CLEAN-DRAFT.png) |
| Vertical | **748 × 896** | Real opening airborne ride | ![vertical](clean-drafts/vertical-CLEAN-DRAFT.png) |

**Readability preview at the actual 120 × 45 Steam small capsule scale:**

![small search-thumbnail preview](clean-drafts/small-120x45-CLEAN-PREVIEW.png)

The input images are **full unmodified 1920×1080 real-game captures** listed in [`../natural-play-manifest.json`](../natural-play-manifest.json); the new images are **designer key-art crops/composites** and are NOT submitted as Steam screenshots. A literal, non-adjustable list of four safe source regions excludes the source HUD's score/combo, minimap and bottom Daily Rule/seed areas before rasterization, rather than trying to paint over text. The actual real sled and scenery are preserved in-frame, with a marketing gradient, original chrome title and a colored framing edge. No new game object, BSOD chase, invented biome, AI model or fake in-game score was generated. No unapproved subtitle or CTA is present. The crop bounds and exact expected images are pinned in a separate manifest.

## How to reproduce and verify the actual art

```bash
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/store/render-steam-capsule-clean-drafts.mjs
node tools/store/check-steam-capsule-clean-drafts.mjs
node --test tests/store/steam-capsule-clean-drafts.test.mjs
node tools/store/check-steam-natural-play.mjs
node tools/store/check-steam-capsule-drafts.mjs
```

The new validator enforces exact real input file hashes, original logo SVGs, the locked **2026-11-29 genuine-scripted-run** gameplay source SHA, immutable crop/source choice per Steam format, all four strict Valve pixel dimensions, legible original pixel logo geometry, output SHA-256 and physical PNG headers, tiny-thumbnail authenticity, explicit `uploadApproved:false` and `uploadedToSteam:false`. **36 negative/positive Node tests** reject forged upload/rights approvals, unsafe source/HUD crops, pseudo-human-play claims, swapped input art, duplicated output roles, file corruption, bad dimensions and invalid brand placement. Existing #547 staged-art and #548 natural-play source auditors also remain green. Pixel-level screenshots can differ with Chromium/graphics driver, so commit the exact bytes and their checksums; do not imply arbitrary future browsers reproduce byte-identical PNGs.

Independent GitHub CI runs all validators and original build-identity checks; CI integrity proves neither design quality nor publishing rights. The visual reviewer must inspect every full-resolution asset and the 120×45 preview for **all** incidental non-title text and recognizable rider/sled/real appearance. The geometric ROI gate excludes the known score/seed HUD zones but does **not** automatically detect every possible future in-world popup or text location.

## Open blockers and commercial positioning

- **The five authentic #548 gameplay screenshots are only Debutmont/snow and no actual BSOD pursuit.** These v2 capsule drafts are intentionally honest to the original source; the marketing set still needs a genuinely compelling full natural-play screen with visible BSOD pressure, clear flip/trick and distinctive biome before final screenshots are approved.
- Source file hashes and author-published SVG art are not legal rights clearance. Review all public marketing art/AI disclosures under [#448](https://github.com/truevox/BitstreamBluffs/issues/448), including the product's Steam Content Survey. `uploadApproved:false` is a permanent draft invariant, not a checkbox a script should turn on.
- Steamworks partner identity/tax/banking, $100 Steam Direct fee, App ID, store review, and public Coming Soon/Wishlist remain **owner/Valve-controlled and unverified**. Do not delay a truthful Ride-only store page because Phase-0 Lab reliability remains below target.
- These four formats are **not** enough for a complete Steam library asset set. The remaining library capsule/header/hero/logo assets must be designed separately if required for the page. Confirm the actual Steamworks form slots rather than inventing accepted UI state.

**Source/provenance:** owner strategic decision = public wishlist by December 31. All v2 composition choices and crop constraints are Friday engineering/design candidates, **not owner-approved branding, artwork or launch authorization**. Follow [P0 #447](https://github.com/truevox/BitstreamBluffs/issues/447) and [#544](https://github.com/truevox/BitstreamBluffs/issues/544).
