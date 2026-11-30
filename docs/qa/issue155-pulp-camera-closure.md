# P1 #155 — Pulp camera acceptance and closure gates

The Pulp selector is a presentation preference with three values: `less`, `original`, and `drone`. `original` remains the default. The 2D Drone camera is a deterministic projection of the current simulation seed, tick, sled pose/velocity, BSOD proximity, and generated hazard positions. It does not consume RNG, alter physics, write sim state, or feed camera bounds back into hazard timing.

## Required automated evidence

1. `node tools/qa/issue155-pulp-camera-browser.mjs` runs against the compiled production bundle. It exercises the real Settings menu, persistence across reload, three-option wrap, Reduce Motion lock and live OS preference changes, then verifies the actual Phaser camera. It also measures `updateCamera` under a 4× Chromium CPU-throttling proxy and verifies the 13-channel causal fingerprint and sim tick do not change during camera work.
2. `node tools/qa/issue155-pulp-canary-gate.mjs` runs the complete seven-tape #117 canary corpus in all three Pulp modes. It compares result/crash, score, distance, per-tick checkpoints, 13-subsystem fingerprints, telegraph snapshots, and exact warn/go cue event ticks/times. Each mode replays its recorder-produced input tape through the real `RunScene.update` → `renderFrame` path at the original frame schedule. The drone live camera path must match its replay path at every sampled tick.
3. Every captured Drone frame must keep the actual rotated rider screen position inside `PULP_SAFE`, maintain at least `minDownhillLookAheadPx`, and respect `maxRollRad`. The first sample must be on the first rendered frame (no more than one display-frame worth of 120 Hz ticks after tick 0), and the final sample must land on the terminal/game-over tick.
4. `npm run gate:heavy` must pass. `_cameraIntent` is immutable render-only intent and belongs in the Heavy diagnostic's presentation allowlist; it is regenerated from the restored tick/pose and is never serialized as causal state.

The #117 corpus has a few test-only `startX` teleports used to reach distant generated chunks. Those are fixture preconditions, not player inputs or fields in a player-exported GhostTape. The replay gate reapplies the same deterministic fixture precondition before replay; it does not claim the teleport was encoded in the tape.

## Performance limitation

The 4× CPU-throttled Chromium measurement is a conservative browser-side proxy for the additional camera work, not a physical Chromebook certification. `tools/qa/issue155-pulp-chromebook-benchmark.html` is a one-click, foreground-tab device check. After building, run `cp tools/qa/issue155-pulp-chromebook-benchmark.html dist/pulp-camera-benchmark.html`, then `npm run preview -- --host 0.0.0.0 --port 8317 --strictPort`; open `http://<this-host>[:8317]/pulp-camera-benchmark.html` on the Chromebook (use the host’s Tailscale IP when testing over the tailnet). The current preview endpoint is `http://100.115.120.66:8317/pulp-camera-benchmark.html`. It runs the same seed for 12 seconds in Original and Drone, then reports actual frame intervals, RunScene update cost, and camera-only cost. Final closure still requires that physical run on the representative Chromebook baseline. Do not describe the desktop proxy as a device test.

The one-click page was also smoke-tested on headless Chromium: it produced real RunScene frame/update/camera samples for both modes and recorded the same terminal tick. That validates the measurement harness only; it is not Chromebook evidence.

## Execution results — 2026-11-30

- Ruleset artifacts and source tripwire: PASS. SIM_REVISION remains **9**. The presentation-only RunScene delta is explicitly attested; source tripwire ID `sha256:a9c512d314629e6ae83be07caf6ca62369f01831fd52a297e3bd1eb78b5f417d`. Build identity: `sha256:b40610cb4fd4a7d6e433eb311e00335f7a3dd9bc671811f61383df901abce8d9`.
- Focused Jest gate: **358/358 tests across 8 suites passed**, including camera intent, camera/replay integration, telegraph camera independence, BSOD camera reveal, sim-math boundary, and canary comparison/stall invariants. Added a regression for Drone→Original exit on an exact zero-roll frame, which previously could leave the 2% screen-overlay overscan applied.
- Strict Heavy capture/restore diagnostic: PASS. `_cameraIntent` is explicitly diagnostic presentation state; it is not serialized or promoted into causal state.
- Production Vite build: PASS.
- Production Chromium Settings/gameplay gate: PASS. It verifies the visible Reduce Motion explanation (`REDUCE MOTION OVERRIDES PULP`), preference preservation, three-option wrap, persistence after reload, live OS preference changes, and actual Phaser Drone camera roll/look-ahead with no browser errors.
- 4× CPU-throttled Chromium camera-only proxy: 4,500 `updateCamera` calls per mode; simulation tick remained **163 → 163** and the causal fingerprint was unchanged. Final measured run: Original p95 **0.007 ms**; Drone p95 **0.008 ms**; delta **0.001 ms**. This is a software-throttling proxy, not a physical Chromebook result.
- Full #117 canary/replay matrix: **7/7 tapes × 3 modes** passed. It checked **2,937** Drone safe-zone frames, **138** live/replay subsystem-fingerprint matches, **15** warning/hop cue events, and **2,937** replay camera samples. Every tape matched simulation outcomes, score, distance, telegraph snapshots, cue timing, and live/replay camera path. Drone's first rendered frame and terminal/game-over frame are both explicitly gated.

## Source-pinned evidence recapture

The Pulp branch changes `RunScene.js`, so three independent source-pinned repository gates correctly rejected the old evidence on the first exact-head attempt. They were not bypassed. The original artifacts remain available in Git history at base `7e1b2884`; new records were captured against exact source commit `4d8783ffff9504320325a08da560dab112dea724`:

- **Lab / train-only evidence:** all 36 preregistered real Matter episodes were re-executed in native Chromium (72,402 ticks), with 20 first safe touchdowns and **zero complete 60-second survivors**. The original failed v1 cohort and the 90s/36-run plan remain unchanged; no human-play or training attribution was added. Source digest `3e461558faf75ffc73349a69ce9d7d0eaa32e5965658ef600797f11b52245f97`; archive SHA-256 `0ff7dc01c645e23539f381bfdaa67aad127b11245983f5fdd80ada9eaa79fc78`.
- **Steam screenshot witnesses:** all five local candidates were recaptured using the same fixed-date Daily Rule recipe, actual RunScene/Matter, and nonteleported scripted inputs. Native Chromium independently replayed all five capture ticks. They remain scripted QA candidates, not human play, and remain unapproved/not upload-ready.
- **BSOD pursuit evidence:** the same eight seeds × four policies × 240-second horizon were freshly rerun (32 episodes); the original 90-second/96-episode baseline was not altered. The current long archive SHA-256 is `e7eba2bafb2234e418951335cbae17d1d96cfef655f01cab46682f4d268c05ea`. Six additional native Chromium episodes independently reproduced the recorded outcomes. No infinite-horizon safety claim is made.

The source-lock checks and browser recaptures now pass on the Pulp source. A broader repo-wide Jest run is still not claimed green; previously observed unrelated baseline failures remain outside this issue. The physical Chromebook comparison and independent adversarial review are still required before merge/closure. The Settings explanation footer is laid out above the palette divider without overlapping the 18-row menu or swatches.
