# #447 — independent real-gameplay Steam screenshot review set

**Candidate-only, prepared 2026-11-29. NOT approved for Steam upload.**
This packet supplements the older five **staged world/biome** shots in
[`candidate-manifest.json`](../candidate-manifest.json). Do not mix the two
as if all ten were natural human-play captures. Do not tell Valve these
screenshots were taken by an actual player. The new five images ARE actual
native Phaser 3.90 + Matter RunScene gameplay frames, played forward from the
start of each course with a visible QA scripted hop/push controller. They
are NOT a staged teleported sled, substitute artwork, generated still, TAS
training data, AI demonstration, or invented biome scenery.

## Exact, reproducible sources

- **Game and capture source:** committed and pushed as
  `821d1d799ffe3dfdbaeedc028a38d8d9a2390384` **BEFORE the final capture**;
  source SHA-256 values for the QA bridge, `RunScene`, constants and
  `DailyPatch` are recorded in
  [`natural-play-manifest.json`](../natural-play-manifest.json). If any of those
  sources change, the checker demands recapture.
- **Recipe:** [`natural-play-recipe.json`](../natural-play-recipe.json),
  exact SHA-256 recorded in the manifest. Three seeded natural rides use
  hazard-aware hops and an occasional low-speed push. They start at the
  normal run start and advance genuine fixed 120 Hz Matter physics; no
  `setPose`, forced camera coordinates, invulnerability, bonus score,
  hand-placed hazards, fake GhostTape, artificial victory screen, image
  inpainting, filters, or screenshot compositing.
- **Current Daily Rule is REAL:** the standard older screenshot QA harness
  suppresses Daily Rule modifiers while the HUD may still show the active
  Daily Rule. For THESE marketing candidates, a new opt-in
  `preserveDailyRule:true` boot preserves **actual DailyPatch physics** so
  the screenshot's `DAILY RULE FEATHERWEIGHT` banner is truthful. The fixed
  browser test clock is **2026-01-05**, not the actual publication date;
  all images represent that pinned practice date, with scripted inputs.
- **Pixels:** genuine Chromium Phaser pixel-art screenshot at
  `viewport=960×540, deviceScaleFactor=2`: **1920×1080 PNG**, with no
  postprocessing. Game HUD, powerup, tutorial, visuals and scoreboard are
  real. No score or unlock is credited to a real player's account.
- **Provenance and independent check:** `node tools/store/check-steam-natural-play.mjs`
  validates all five committed pixels/dimensions/SHA-256, exact scenario
  recipe, native source SHA-256, state metadata, and rejects forged owner
  approval. `node tools/store/verify-steam-natural-browser.mjs` **reruns all
  five actual scene captures in fresh Chromium**, comparing the complete
  source/seed/tick/position/score/biome state witness to the archived metadata.
  The CI job runs both checks and the legacy screenshot audit. GPU output
  hashes may vary across machines; independent browser recapture compares
  **physical metadata and exact 1920×1080 dimensions**, not GPU byte equality.

## Five natural-play review candidates

| File | Seed | Real sim tick | Scored distance | State |
| --- | --- | ---: | ---: | --- |
| `01-real-opening-airborne.png` | `steam-real-a` | 484 | 65.12 m | Airborne downhill |
| `02-real-shard-rush.png` | `steam-real-c` | 724 | 129.25 m | Grounded downhill |
| `03-real-midrun-airborne.png` | `steam-real-e` | 1204 | 221.80 m | Airborne |
| `04-real-late-run-pickup.png` | `steam-real-c` | 3006 | 553.62 m | Grounded descent |
| `05-real-late-run-aerial.png` | `steam-real-e` | 5406 | 995.88 m | Airborne |

The `worldXMeters` recorded separately in the manifest is the native 20
world-pixels/metre coordinate, which differs from the *scored run distance*
by the native starting offset. It must **not** be misrepresented as a player
travelling a shorter path. The initial scout had an incorrect 100 px/m
conversion and was rejected before the source-locked final captures.

## Why this does NOT finish the five Steam screenshots

All five are **Debutmont**, with zero observed BSOD proximity. They lack the
range the game should show on its store page: an unmistakable BSOD chase,
trick chain or flip, distinctive Arcade/Garbage/Candy/Crystal terrain, real
ghost competition and/or player-visible loss/recovery. The five screenshots
are useful truthful real-play references and a reproducible source for a
visual reviewer, **not** a compelling final five-image commercial selection.
A final reviewer should capture a stronger, more visually varied five from
an actual candidate Steam build, validate correct game content/scene labels,
review legibility/cropping at Steam's displayed sizes, and explicitly approve
images and rights/AI-content disclosures before upload.

Captures currently use the local **Vite development game**, not the signed
shipping Steam/Electron build. The `#448` marketing-asset rights review is
still pending; game artists/voice/music generation, private licensing evidence
and AI disclosures are NOT certified by a SHA-256 or this PR. Steamworks
account/App ID/fee, final capsule/logo and store publication also require
separate owner-controlled work. Do not close P0 #447 on these candidates.

## Reproduce (clean build)

```bash
npm ci
node tools/sim/shots.mjs steamNatural /tmp/steam-real-review '{"seeds":["steam-real-a","steam-real-c","steam-real-e"],"frames":2850,"policy":"hazard-aware-qa-hop-with-rare-push","captureAt":{"steam-real-a":[240],"steam-real-c":[360,1500],"steam-real-e":[600,2700]}}'
node tools/store/check-steam-natural-play.mjs
node tools/store/verify-steam-natural-browser.mjs
```

Provenance and claims are Gal Friday QA documentation. **No owner approval
was inferred or recorded.** [skip netlify]


## Pulp #155 source recapture (2026-11-30)

The five local review candidates were regenerated from the exact Pulp PR source commit `4d8783ffff9504320325a08da560dab112dea724`, using the same pinned recipe, real RunScene/Matter, fixed-date Daily Rule and nonteleported scripted controls. The source manifest and PNG hashes were updated together. These remain **scripted QA candidates, not human play**, represent only Debutmont, and are still **not owner-approved or Steam-upload-ready**. Original unmodified-source candidate PNGs and manifest are preserved in Git history at `7e1b2884`.
