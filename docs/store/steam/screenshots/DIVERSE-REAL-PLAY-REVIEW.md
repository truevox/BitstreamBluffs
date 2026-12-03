# #447 — diverse real-gameplay Steam screenshot review candidates

**Candidate-only. Not approved for Steam upload.** This is a new, separate six-image review set that supplements the five newer varied natural-play candidates (the original Debutmont-only set is preserved separately under [`../pulp155-recapture/`](../pulp155-recapture/)). It closes the evidence gap (varied real biomes and an actual BSOD approach), not the P0 issue or the owner approval gates.

## What was captured

All six images are native 1920×1080 Chromium renders from the actual Phaser 3.90 RunScene and Matter physics. The five biome captures begin at the normal start and advance the real course with a deterministic QA pad policy. The BSOD capture uses real push/brake/hop inputs to let the real pursuit wall close while the rider continues moving. No setPose, teleport, camera relocation, forced hazard, invulnerability, injected score, postprocessing, compositing, or AI-generated artwork is used.

The QA harness selects biomeMask=2047 before RunScene.create(), representing an all-biomes-unlocked loadout. It does not modify a player profile or claim the default/early-game experience. The daily clock is deliberately pinned to 2026-01-05 UTC, whose actual Daily Rule is Featherweight; the visible HUD banner and physics therefore agree, but this is not today's Daily challenge.

| Candidate | Actual biome | Sim tick | Scored distance | Score | Additional witness |
| --- | --- | ---: | ---: | ---: | --- |
| BSOD chase | Debutmont | 3,290 | 308.94 m | 523 | 47 km/h; 0.65 proximity; 1,189 px gap; 11.409 s estimated time-to-impact |
| Space Mountain | Space Mountain | 11,404 | 2,159.20 m | 3,774 | Grounded; seed steam-s3-13 |
| Sky Jellyfish | Sky Jellyfish Mountain | 11,284 | 2,326.50 m | 3,901 | Grounded; seed steam-s3-182 |
| Vertigo Vents | Vertigo Vents | 11,764 | 2,092.47 m | 3,607 | Airborne; seed steam-s3-7 |
| Underwater Mountain | Underwater Mountain | 11,404 | 2,110.21 m | 4,350 | Grounded; seed steam-s3-4 |
| Garbage Dump Glacier | Garbage Dump Glacier | 11,524 | 2,202.76 m | 4,032 | Grounded; seed steam-s3-51 |

## Visual review

These are actual candidate frames, not a proposed final ordering. Review composition, readability at Steam's displayed sizes, the seed/Daily HUD text, and whether the BSOD chase is sufficiently legible before choosing the final five.

### 01 — BSOD chase

![Real RunScene BSOD approach](diverse-natural-play-candidates/01-bsod-chase.png)

### 02 — Space Mountain

![Real Space Mountain run](diverse-natural-play-candidates/02-space-mountain.png)

### 03 — Sky Jellyfish Mountain

![Real Sky Jellyfish Mountain run](diverse-natural-play-candidates/03-sky-jellyfish-mountain.png)

### 04 — Vertigo Vents

![Real Vertigo Vents run](diverse-natural-play-candidates/04-vertigo-vents.png)

### 05 — Underwater Mountain

![Real Underwater Mountain run](diverse-natural-play-candidates/05-underwater-mountain.png)

### 06 — Garbage Dump Glacier

![Real Garbage Dump Glacier run](diverse-natural-play-candidates/06-garbage-dump-glacier.png)

## Provenance and limits

- The exact capture source commit and SHA-256 digests for 30 source/dependency files are pinned in diverse-natural-play-manifest.json.
- All six new files are also registered in marketing-rights-review.json as unselected, rights-pending, AI-origin-unknown candidates. This is inventory coverage, not clearance or owner approval.
- node tools/store/check-steam-diverse-natural.mjs verifies every image hash/dimension, source digest, biome witness, and BSOD gap/proximity/time-to-impact witness. It also rejects human-play, upload, rights, or owner-approval claims.
- Capture helper: tools/store/capture-steam-diverse-natural.mjs. Reproduction recipes are in the manifest.
- Inputs were scripted QA inputs; humanPlayed=false. Do not describe these as human-play screenshots or AI demonstrations. No player account/progression was changed.
- Captures use the local Vite/dev game, not the shipping Steam/Electron build. GPU pixels may differ by machine; the archived image hashes identify these exact review candidates.
- These six candidates do not clear marketing/music/art licensing, AI-content disclosure, Steamworks account/App ID/fee, Valve Content Survey, final capsule rights, or owner selection/approval.

**Keep P0 #447 OPEN.** The new work provides a more varied truthful review set. It does not authorize upload or publication and does not satisfy the separate #448 marketing-rights gate. [skip netlify]

## P1 #155 current-source fidelity recapture — 2026-11-30

This six-image supplemental set was **re-executed** under the integrated Pulp branch, retaining **Original** as the default camera mode. The source baseline is merge commit `175b415fd781f4747c551666fdad993eeb602af6`, and the previous source was `a9b06299770e0ecde36a4c27ce9f38ba5c254788`. All six captured native RunScene/Matter state witnesses were byte-equal to the historical pre-camera witnesses, including scores, ticks, distances, biome identities, speed, BSOD gap/proximity and estimated impact. The actual current-source PNGs were saved and SHA-256-pinned independently; no old pixels were relabeled as new output. Git history preserves all original evidence. The actual captures remain deterministic scripted QA inputs, NOT a Steam shipping build or evidence of human play. The storefront rights ledger remains entirely pending and owner approvals absent.

## SIM12 biome-region recapture — 2026-12-02 (PR #632)

SIM12 assigns biomes per 1500 m region, so on mask 2047 every non-Debutmont biome now starts past ~1.9 km and the five natural-biome witnesses (captured at 1.21–1.37 km) replayed as Debutmont. At the owner's request the set was recaptured from source commit `f2afcdb753a76365604ec18c02384c27b4d62f74`:

- New natural-biome seeds (`steam-s3-13`, `-182`, `-7`, `-4`, `-51`) were chosen so each required biome is reached and the QA rider is still riding at the capture frame (2.09–2.33 km, frames 5,640–5,880 of 6,000). The garbage-glacier frame was moved past a SECTOR/STAY LOW overlay.
- The capture helper now accepts the steamNatural runner's real 7,200-frame cap (it previously stopped at 3,600).
- The BSOD witness (309 m, Debutmont) replayed exactly equal to its previous capture and was re-recorded from the same source so all six PNGs share one commit.
- Two independent full-recipe runs produced identical metadata; `check-steam-diverse-natural.mjs --historical` and `verify-steam-diverse-natural-browser.mjs --historical` pass. Still candidate-only and not upload-approved; owner review is required again.

## SIM13 recapture — 2026-12-02 (v2.30.0)

The fun pass (SIM_REVISION 13) changes scoring and the in-run HUD, so all six PNGs were replaced with current-source pixels (source commit `0424f8583a6489093dca077e1f78c63702834fc7`) using `tools/store/recapture-steam-natural.mjs` and the unchanged recipes. The BSOD witness and the Space Mountain, Sky Jellyfish and Vertigo Vents witnesses replayed byte-equal. Two re-recorded witnesses moved: Underwater Mountain (score 3,655 to 4,350) and Garbage Dump Glacier (the rider's line changed: 2,112.92 m to 2,202.76 m, score 4,032, speed 373 px/s, BSOD proximity 0). Still candidate-only and not upload-approved; owner review is required again.
