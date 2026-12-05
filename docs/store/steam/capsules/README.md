# P0 #447 / #544 — Steam capsule artwork, original-game-source DRAFT pack

**Updated November 30:** A second, cleaner **nonteleported real-gameplay-derived marketing draft pack** is now available in [CLEAN-REAL-PLAY-REVIEW.md](./CLEAN-REAL-PLAY-REVIEW.md). It does not overwrite or approve this original staged-art draft. Both remain review-only.

**Four source-verifiable *design candidates*, NOT an approved Steam upload, rights clearance, artwork submission or a public wishlist page.** Every file is a fresh marketing **composite** of the game's existing original Bitstream/Bluffs SVG logos and actual game-rendered screenshot sources—not an invented in-game encounter, AI training scene or a screenshot of an actual completed run. Steam store **screenshots** must be authentic, independently approved 1920×1080 natural-play captures; these marketing composites are never entered into the screenshot section.

## View each candidate

| Draft preview | Steam slot | Pixel dimensions | Visual source |
|---|---|---:|---|
| ![Header capsule draft](drafts/header-DRAFT.png) | Store header | **920 × 430** | Original Debutmont gameplay, original SVG logotypes |
| ![Small capsule draft](drafts/small-DRAFT.png) | Store small | **462 × 174** | Original Arcade gameplay, large legible logotypes |
| ![Main capsule draft](drafts/main-DRAFT.png) | Store main | **1232 × 706** | Original Debutmont gameplay, original SVG logotypes |
| ![Vertical capsule draft](drafts/vertical-DRAFT.png) | Store vertical | **748 × 896** | Original Garbage Dump Glacier gameplay, original SVG logotypes |

**Actual 120×45 Steam search result downscale, for manual review:**

![Smallest-resolution legibility preview](drafts/small-120x45-PREVIEW-ONLY.png)

The background sources are actual Phaser/Matter renderings but several are **camera-pinned or contain test HUD/seed overlays**. Their source manifest `../candidate-manifest.json` explicitly calls them `illustrative-unapproved-candidates`. They are honest real-game art, but they're **not final gameplay screenshots or verified player footage**. Using them as cropped key art for capsules is a preliminary design direction, not a claim that the background is untouched photography of a human run. Review color, logo contrast, source art rights, rider readability and small-size visual hierarchy before any upload. In particular, inspect for incidental debug/HUD text from source images and replace those sources with cleaner actual game compositions before approval. Never imply an opponent, model, score, trick or feature was played if it was only camera staged.

## Reproduce from GitHub main's original art + pinned screenshot sources

```bash
# Run in this repo with its lockfile-installed Playwright and Chrome/Chromium.
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/store/render-steam-capsule-drafts.mjs
node tools/store/check-steam-capsule-drafts.mjs
node --test tests/store/steam-capsule-drafts.test.mjs
node tools/store/check-steam-candidates.mjs
```

The code pins the original screenshot `candidate-manifest.json` SHA-256 and original SVG logo files. It **never** calls a network AI image service, Steam API, editor account, payment system, analytics, or external image source. No developer/owner credentials are present. `draft-manifest.json` stores the exact SHA-256 of every output PNG and its parent source, the original game-source revision, the bounding box for SVG-based logotype and a hard-coded `uploadApproved:false`. A `21`-case test validates manifest/data/sizes/source and actively rejects forged approval states and arbitrary files. Reproducible dimensions and input art are guaranteed, but **PNG byte-identical recomposition across different browser versions is not claimed**; generated screenshots are audited against their own check-in hash.

## Steam's current artwork rules, not optional suggestions

- [Valve's store asset specification](https://partner.steamgames.com/doc/store/assets/standard): header **920×430**, small **462×174** (scaled to **120×45**), main **1232×706**, vertical **748×896**, and **five or more genuine gameplay screenshots** at **≥1920×1080 (16:9)**. These are distinct asset types; four promotional composites do **not** substitute for screenshots.
- [Valve's graphic asset policy](https://partner.steamgames.com/doc/store/assets/rules): base store capsules can include the **game artwork and name/official subtitle only**—no “Wishlist now,” price, release date, review quote, award, or unrelated copy. The current generator uses the two original logo SVGs and adds no marketing copy. Any accidental text from screenshot sources must be evaluated visually and removed or the source replaced before upload.
- The official **Bitstream Bluffs** title is used; no speculative subtitle is included or claimed approved. Owner approval is required for the final logo/title, licensing/provenance, final hero scene and the source screenshot list.

**Owner-only, still unverified:** Steamworks partner account, identity/tax/bank onboarding, $100 Steam Direct payment, created App ID, and Valve's store review/publication. None of these is performed by generating files. As of this packet the public December 31 wishlist target remains a goal, not an achieved storefront.

## Before making these assets live

1. Replace staged test screenshots with cinematic **real current-shipping-candidate** game footage (BSOD pursuit, airborne trick, game-specific hazard and distinctive biomes). Do not insert fake Lab, ranked/peer validation, Steam achievement, multiplayer, or other unreleased scenes.
2. Independently inspect every capsule and the smallest `120×45` preview for non-title text, recognizable sledder, scene readability, age suitability and owner-approved visual identity. Produce brand art approval and image rights/AI-created-content survey under #448.
3. Capture and approve five **natural-play** full-size game screenshots for their separate Steamworks slot. The currently committed `screenshots/candidates/` remain unapproved even when SHA checks pass.
4. Update branding/images only through a new reviewed commit with source hashes, not by modifying the archive in place or setting `uploadApproved:true` in this provisional manifest. Apply any final owner approval in a separate record, and ask the authorized Steamworks account to submit for review.

**Provenance:** Developer-created marketing draft using only repo-provided game art at main source revision `8f6bed182b78ea8b40223f924847892f6f52cc2f` and original pinned screenshot revision `6f096cceeea723e77705f662595568acdcd60b91`. No creative approval attributed to Marvin; source artwork ownership and commercial marketing clearance still require review. See [P0 #447](https://github.com/truevox/BitstreamBluffs/issues/447) and [subtask #544](https://github.com/truevox/BitstreamBluffs/issues/544).
