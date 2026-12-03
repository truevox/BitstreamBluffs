# Real RunScene screenshot candidates — owner review only

> **2026-11-30 integration:** These five varied original-physics captures replace the previous five Debutmont-only candidates. The older five are retained under [`../pulp155-recapture/`](../pulp155-recapture/) as historically source-pinned evidence. A separate six-image biome + real BSOD review set remains intact in [DIVERSE-REAL-PLAY-REVIEW.md](DIVERSE-REAL-PLAY-REVIEW.md). Neither set is a Steam shipping-build or human-play capture; none has owner/rights approval.

> **2026-12-02 SIM12 recapture (PR #632):** 1500 m biome regions moved every non-Debutmont biome past 1.5 km, so the four biome captures (formerly at 1.24–1.33 km) were re-recorded at 2.03–2.17 km with the same seed, masks and policies; the backflip course is unchanged and was re-recorded in the same run so all five share one source commit. Owner review is required again.

> **2026-12-02 SIM13 recapture (v2.30.0):** the fun-pass build (scoring overhaul, Overclock, Glitch Mods, new in-run HUD) changes the pixels of all five frames; the causal witnesses of the backflip, Candy Cane, Sky Jellyfish and Crystal Cavern courses replayed unchanged. The harness keeps one in-memory profile across courses, so the XP earned in earlier courses raised the Sync Level (wall head start) of the BSOD course under the v2.29.1 level curve and the wall no longer closed in. The BSOD course now runs first in the recipe (level 1) and is captured at frame 5,700 (was 6,030). Recaptured with `tools/store/recapture-steam-natural.mjs`; still not upload-approved.

**Status: genuine scripted QA captures; NOT approved for Steam upload.**

These five images come from the actual Phaser `RunScene` + Matter game using the fixed-date `Featherweight` Daily Rule (2026-01-05), real terrain/hazards/scoring/pickups, and the normal camera/render path. The set intentionally covers a completed in-air trick, a Daily Rule run, distinct biome scenery and an active BSOD pursuit.

They are **not human-play screenshots**. Inputs are deterministic scripted QA controls. They are not screenshots of the packaged Steam build: capture used the local Vite/Chromium development build. No teleport, pose editing, forced death, terrain/hazard manipulation, camera manipulation, or physics/scoring change was used.

## Five candidates

| Candidate | Real scene / event | Capture | What the source proves |
| --- | --- | --- | --- |
| `01-real-backflip.png` | Debutmont — airborne backflip | `steam-store-0008-mask16`, mask 16, frame 1080, tick 2164, 18.033 s | One full rotation registered by the game's `TrickTracker`; the rider is still airborne, so the trick is pending landing/banking. |
| `02-real-candy-cane.png` | Candy Cane Canyon — Daily Rule run | `steam-store-0008`, mask 64, frame 5520, tick 11044, 92.033 s, 2,030 m | The actual Featherweight Daily Rule is visible in the HUD, alongside Candy Cane terrain and lollipops, the Sugar Rush zone and an airborne rider scoring a near miss. |
| `03-real-sky-jellyfish.png` | Sky Jellyfish Mountain | `steam-store-0008`, mask 128, frame 5700, tick 11404, 95.033 s, 2,089 m | Real biome, jellyfish scallop ground and a floating jellyfish overhead. |
| `04-real-bsod-pursuit.png` | Underwater Mountain — active BSOD pursuit | `steam-store-0008`, mask 8, frame 5700, tick 11404, 95.033 s, 2,056 m | Moving sled at 242 px/s; captured BSOD wall gap 476 px, proximity 0.86, estimated impact 1,489 ms. No forced death. |
| `05-real-crystal-cavern.png` | Crystal Cavern | `steam-store-0008`, mask 16, frame 6060, tick 12124, 101.033 s, 2,171 m | Actual Crystal Cavern terrain and stalactites, with an airborne rider crossing a shard line. |

## Replay and provenance

- Capture source commit: `0424f8583a6489093dca077e1f78c63702834fc7` (full source digests in `natural-play-manifest.json`).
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
