# Real RunScene screenshot candidates — owner review only

> **2026-11-30 integration:** These five varied original-physics captures replace the previous five Debutmont-only candidates. The older five are retained under [`../pulp155-recapture/`](../pulp155-recapture/) as historically source-pinned evidence. A separate six-image biome + real BSOD review set remains intact in [DIVERSE-REAL-PLAY-REVIEW.md](DIVERSE-REAL-PLAY-REVIEW.md). Neither set is a Steam shipping-build or human-play capture; none has owner/rights approval.

**Status: genuine scripted QA captures; NOT approved for Steam upload.**

These five images come from the actual Phaser `RunScene` + Matter game using the fixed-date `Featherweight` Daily Rule (2026-01-05), real terrain/hazards/scoring/pickups, and the normal camera/render path. The set intentionally covers a completed in-air trick, a Daily Rule run, distinct biome scenery and an active BSOD pursuit.

They are **not human-play screenshots**. Inputs are deterministic scripted QA controls. They are not screenshots of the packaged Steam build: capture used the local Vite/Chromium development build. No teleport, pose editing, forced death, terrain/hazard manipulation, camera manipulation, or physics/scoring change was used.

## Five candidates

| Candidate | Real scene / event | Capture | What the source proves |
| --- | --- | --- | --- |
| `01-real-backflip.png` | Debutmont — airborne backflip | `steam-store-0008-mask16`, mask 16, frame 1080, tick 2164, 18.033 s | One full rotation registered by the game's `TrickTracker`; the rider is still airborne, so the trick is pending landing/banking. |
| `02-real-candy-cane.png` | Candy Cane Canyon — Daily Rule run | `steam-store-0008`, mask 64, frame 3240, tick 6484, 54.033 s | The actual Featherweight Daily Rule is visible in the HUD, alongside Candy Cane terrain, lollipop hazards, shards and an airborne rider. |
| `03-real-sky-jellyfish.png` | Sky Jellyfish Mountain | `steam-store-0008`, mask 128, frame 3300, tick 6604, 55.033 s | Real biome and floating jellyfish hazards. |
| `04-real-bsod-pursuit.png` | Underwater Mountain — active BSOD pursuit | `steam-store-0008`, mask 8, frame 4260, tick 8524, 71.033 s | Moving sled at 174 px/s; captured BSOD wall gap 461 px, proximity 0.864, estimated impact 1,420 ms. The clean frame avoids the later achievement toast. No forced death. |
| `05-real-crystal-cavern.png` | Crystal Cavern | `steam-store-0008`, mask 16, frame 3300, tick 6604, 55.033 s | Actual Crystal Cavern terrain and shard pickups. |

## Replay and provenance

- Capture source commit: `ddedba1ebafffb03c1cf9b41edb98a4f42fe5567` (full source digests in `natural-play-manifest.json`).
- The manifest pins SHA-256 hashes for the capture runner, page harness, natural-play runner, `RunScene.js`, game constants and `DailyPatch.js`. Validate source against its **historical producing commit** (`--historical`), not the newer integrated game source; old physics hashes must never be relabeled as current.
- `natural-play-recipe.json` pins each course, seed, biome mask, policy and exact capture frame.
- Chromium independently reruns all five courses. Fixed-step gameplay state is compared exactly; the TrickTracker must still confirm the backflip and the daily candidate must retain the expected live rule.
- **BSOD caveat:** the pursuit wall's visual telemetry is a real-time presentation subsystem and is not bit-identical across browser replays. The captured screenshot records its original measured gap; the replay independently checks that the wall is still inside the visible chase window. This is not represented as deterministic physics evidence.

## Deliberate limits

- The set represents Debutmont, Candy Cane Canyon, Sky Jellyfish Mountain, Underwater Mountain and Crystal Cavern. `allBiomesRepresented` remains **false**.
- The short Arcade bridge was not selected: its sector/milestone/event overlays obscured the gameplay composition in the available captures.
- Scripted QA controls do not establish human playability, player preference, or store conversion.
- The local development build is not the Steam production executable.
- No candidate is approved for upload. Art/marketing rights review, owner selection, and final Steamworks submission remain separate gates.

The manifest intentionally records `humanPlayed: false`, `syntheticGameplay: false` (real game rendering, not AI-generated imagery), `storeUploadReady: false`, and `ownerApprovalRequired: true`.
