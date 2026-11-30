# P1 #155 — Pulp camera acceptance and closure gates

The Pulp selector is a presentation preference with three values: `less`, `original`, and `drone`. `original` remains the default. The 2D Drone camera is a deterministic projection of the current simulation seed, tick, sled pose/velocity, BSOD proximity, and generated hazard positions. It does not consume RNG, alter physics, write sim state, or feed camera bounds back into hazard timing.

## Required automated evidence

1. `node tools/qa/issue155-pulp-camera-browser.mjs` runs against the compiled production bundle. It exercises the real Settings menu, persistence across reload, three-option wrap, Reduce Motion lock and live OS preference changes, then verifies the actual Phaser camera. It also measures `updateCamera` under a 4× Chromium CPU-throttling proxy and verifies the 13-channel causal fingerprint and sim tick do not change during camera work.
2. `node tools/qa/issue155-pulp-canary-gate.mjs` runs the complete seven-tape #117 canary corpus in all three Pulp modes. It compares result/crash, score, distance, per-tick checkpoints, 13-subsystem fingerprints, telegraph snapshots, and exact warn/go cue event ticks/times. Each mode replays its recorder-produced input tape through the real `RunScene.update` → `renderFrame` path at the original frame schedule. The drone live camera path must match its replay path at every sampled tick.
3. Every captured Drone frame must keep the actual rotated rider screen position inside `PULP_SAFE`, maintain at least `minDownhillLookAheadPx`, and respect `maxRollRad`. The first sample must be on the first rendered frame (no more than one display-frame worth of 120 Hz ticks after tick 0), and the final sample must land on the terminal/game-over tick.
4. `npm run gate:heavy` must pass. `_cameraIntent` is immutable render-only intent and belongs in the Heavy diagnostic's presentation allowlist; it is regenerated from the restored tick/pose and is never serialized as causal state.

The #117 corpus has a few test-only `startX` teleports used to reach distant generated chunks. Those are fixture preconditions, not player inputs or fields in a player-exported GhostTape. The replay gate reapplies the same deterministic fixture precondition before replay; it does not claim the teleport was encoded in the tape.

## Performance limitation

The 4× CPU-throttled Chromium measurement is a conservative browser-side proxy for the additional camera work, not a physical Chromebook certification. `tools/qa/issue155-pulp-chromebook-benchmark.html` is a one-click, foreground-tab device check. After building, run `cp tools/qa/issue155-pulp-chromebook-benchmark.html dist/pulp-camera-benchmark.html`, then `npm run preview -- --host 0.0.0.0 --port 8317 --strictPort`; open `http://<this-host>[:8317]/pulp-camera-benchmark.html` on the Chromebook (use the host’s Tailscale IP when testing over the tailnet). It runs the same seed for 12 seconds in Original and Drone, then reports actual frame intervals, RunScene update cost, and camera-only cost. Final closure still requires that physical run on the representative Chromebook baseline. Do not describe the desktop proxy as a device test.

The one-click page was also smoke-tested on headless Chromium: it produced real RunScene frame/update/camera samples for both modes and recorded the same terminal tick. That validates the measurement harness only; it is not Chromebook evidence.

## Execution results — 2026-11-30

- Ruleset artifacts and source tripwire: PASS. Build identity: `sha256:4b00e6c63e7ef612f8593b20b9d7cd588d083951f333bab171127735e139bb52`.
- Focused Jest gate: **356/356 tests across 8 suites passed**, including camera intent, camera/replay integration, telegraph camera independence, BSOD camera reveal, sim-math boundary, and canary comparison/stall invariants.
- Strict Heavy capture/restore diagnostic: PASS. `_cameraIntent` is explicitly diagnostic presentation state; it is not serialized or promoted into causal state.
- Production Vite build: PASS.
- Production Chromium Settings/gameplay gate: PASS. It verifies the visible Reduce Motion explanation (`REDUCE MOTION OVERRIDES PULP`), preference preservation, three-option wrap, persistence after reload, live OS preference changes, and actual Phaser Drone camera roll/look-ahead with no browser errors.
- 4× CPU-throttled Chromium camera-only proxy: 4,500 `updateCamera` calls per mode; simulation tick remained **161 → 161** and the causal fingerprint was unchanged. Final measured run: Original p95 **0.014 ms**; Drone p95 **0.038 ms**; delta **0.024 ms** (an earlier repeat measured 0.004 ms delta). This is a software-throttling proxy, not a physical Chromebook result.
- Full #117 canary/replay matrix: **7/7 tapes × 3 modes** passed. It checked **2,937** Drone safe-zone frames, **138** live/replay subsystem-fingerprint matches, **15** warning/hop cue events, and **2,937** replay camera samples. Every tape matched simulation outcomes, score, distance, telegraph snapshots, cue timing, and live/replay camera path. Drone's first rendered frame and terminal/game-over frame are both explicitly gated.

## Repository-wide test caveat

A broader Jest run is not claimed green. The same current-main baseline reproduced eight unrelated failing suites; the Pulp branch additionally trips two existing source-pinned evidence checks because `RunScene.js` changed. Those old population/Steam evidence hashes were not silently rewritten or represented as freshly recaptured. The dedicated #155 acceptance gate above is green. The physical Chromebook comparison remains the only owner acceptance item not verified here. The Settings explanation footer is laid out above the palette divider without overlapping the 18-row menu or swatches.
