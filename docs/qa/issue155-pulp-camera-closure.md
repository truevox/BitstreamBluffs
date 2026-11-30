# P1 #155 — Pulp camera acceptance and closure gates

The Pulp selector is a presentation preference with three values: `less`, `original`, and `drone`. `original` remains the default. The 2D Drone camera is a deterministic projection of the current simulation seed, tick, sled pose/velocity, BSOD proximity, and generated hazard positions. It does not consume RNG, alter physics, write sim state, or feed camera bounds back into hazard timing.

## Required automated evidence

1. `node tools/qa/issue155-pulp-camera-browser.mjs` runs against the compiled production bundle. It exercises the real Settings menu, persistence across reload, three-option wrap, Reduce Motion lock and live OS preference changes, then verifies the actual Phaser camera. It also measures `updateCamera` under a 4× Chromium CPU-throttling proxy and verifies the 13-channel causal fingerprint and sim tick do not change during camera work.
2. `node tools/qa/issue155-pulp-canary-gate.mjs` runs the complete seven-tape #117 canary corpus in all three Pulp modes. It compares result/crash, score, distance, per-tick checkpoints, 13-subsystem fingerprints, telegraph snapshots, and exact warn/go cue event ticks/times. Each mode replays its recorder-produced input tape through the real `RunScene.update` → `renderFrame` path at the original frame schedule. The drone live camera path must match its replay path at every sampled tick.
3. Every captured Drone frame must keep the actual rotated rider screen position inside `PULP_SAFE`, maintain at least `minDownhillLookAheadPx`, and respect `maxRollRad`. The first sample must be on the first rendered frame (no more than one display-frame worth of 120 Hz ticks after tick 0), and the final sample must land on the terminal/game-over tick.
4. `npm run gate:heavy` must pass. `_cameraIntent` is immutable render-only intent and belongs in the Heavy diagnostic's presentation allowlist; it is regenerated from the restored tick/pose and is never serialized as causal state.

The #117 corpus has a few test-only `startX` teleports used to reach distant generated chunks. Those are fixture preconditions, not player inputs or fields in a player-exported GhostTape. The replay gate reapplies the same deterministic fixture precondition before replay; it does not claim the teleport was encoded in the tape.

## Performance limitation

The 4× CPU-throttled Chromium measurement is a conservative browser-side proxy for the additional camera work, not a physical Chromebook certification. `tools/qa/issue155-pulp-chromebook-benchmark.html` is a one-click, foreground-tab device check. After building, run `npm run qa:pulp-device-page`, then `npm run preview -- --host 0.0.0.0 --port 8317 --strictPort`; open `http://<this-host>[:8317]/pulp-camera-benchmark.html` on the Chromebook (use the host’s Tailscale IP when testing over the tailnet). The current tailnet-only preview URL has been shared directly with the owner; do not publish the private address in repository documentation. It runs four fresh-game trials in counterbalanced Original→Drone→Drone→Original order, with the same seed in each trial and each trial ending at game over or 12 seconds, then reports raw wall-clock frame intervals (measured with `performance.now()` between actual RunScene callbacks), Phaser's smoothed delta separately, RunScene update cost, and camera-only cost. The copied JSON includes the exact source SHA and ChromeOS/platform metadata; fill the model/version fields if the browser does not expose them. The owner explicitly accepted the Chromebook performance criterion for this iteration on 2026-11-30; this is an owner acceptance/waiver of the physical-device gate, **not** a claim that the representative Chromebook was tested. Do not describe the desktop proxy as a physical device test.

The one-click page was also smoke-tested on headless Chromium: it produced real RunScene frame/update/camera samples for both modes and recorded the same terminal tick. That validates the measurement harness only; it is not Chromebook evidence.

## Execution results — 2026-11-30

The current PR branch includes main through #588 and the final Drone→Original handoff correction from implementation commit `abd36e4e67ceba1b3cf068f65c2ce5c5c0e91e93`. The raw device-measurement harness was corrected in `708e637580bb0cfc5357f216759cee970b4ee722`. SIM_REVISION remains **9**; no physics, score, RNG, or player-save semantics were changed.

- **Focused Jest:** **370/370 tests across 10 suites passed**, including camera intent, actual camera handoff, telegraph/camera independence, replay/runtime, Heavy diagnostics, canary invariants, store-provenance checks, and the new device-benchmark SHA/raw-interval tests.
- **Ruleset/build identity:** ruleset artifacts and source tripwire current; build identity is provable/current (`sha256:ef6bd37fa928c0cf8bcd0ce861e87899c21b01784dc869aed9bb87ae58948901`).
- **Strict Heavy capture/restore gate:** PASS. `_cameraIntent` is diagnostic presentation state; it is not serialized or promoted into causal state.
- **Production Vite build:** PASS.
- **Production Chromium Settings/gameplay/handoff:** PASS. It verifies persistent selection, the three-option wrap, Reduce Motion lock without overwriting the saved Pulp preference, live OS preference changes, the actual Phaser Drone camera, and the Drone→Original handoff. The measured handoff displacement was **5.42 px**.
- **4× CPU-throttled camera-only proxy:** 4,500 `updateCamera` calls per mode; simulation tick remained **163 → 163**. Original p95 **0.002 ms**, Drone p95 **0.008 ms**, delta **0.006 ms**. This is a desktop Chromium proxy, not a physical Chromebook result.
- **Full #117 live/replay canary matrix:** **7/7 tapes × 3 Pulp modes** passed. The gate checked **2,937** Drone safe-zone frames, **138** live/replay subsystem-fingerprint matches, **15** warning/hop cue events, and **2,937** replay camera samples. Every tape matched simulation outcomes, score, distance, telegraph snapshots, cue timing, and the deterministic live/replay camera path.
- **Exact-head Archive search browser:** PASS on an isolated production-bundle rerun, including real selection/share, source-derived terrain filters, zero JS errors, and zero network writes. The first attempt timed out under the combined long-running test load; the isolated rerun passed without changing the test or weakening its timeout.

## Corrected physical-device benchmark

The first owner-supplied report was useful for camera/update work, but its `frameIntervalMs` values came from Phaser's smoothed `delta`, which can hide frame spikes. That report is **not** accepted as raw frame-time evidence. It also identified Linux x86-64, not the representative ChromeOS/Kompanio hardware.

The benchmark now measures wall-clock intervals with `performance.now()` at the beginning of consecutive real `RunScene.update` callbacks. Phaser's smoothed delta is reported separately. Sampling stops at game over or 12 seconds. The copied JSON includes the exact source SHA, ChromeOS detection, UA platform/model/version where available, and manual model/version fields when the browser does not expose them. A headless Chromium smoke verifies all four trials, the ABBA order, and pooled per-mode raw-sample aggregates; it does not substitute for the required physical Chromebook run.

## Counterbalanced benchmark hardening — 2026-11-30

The initial corrected page still ran Original once and Drone once in a fixed order. That left mode results exposed to thermal drift, changing background load, and order effects. The current page runs **Original → Drone → Drone → Original** (ABBA), each as a fresh game instance with the same seed. It preserves every individual trial and calculates per-mode p50/p95/p99 from pooled raw samples rather than averaging trial percentiles. Each trial retains the exact source SHA and device attribution. Four trials take approximately 50 seconds. The browser smoke exercises the complete four-trial path; latest headless instrumentation result: 4/4 trials, 1,382 Original frames and 1,383 Drone frames, with no browser errors. These are software-rendered headless Chromium harness results only, not physical Chromebook evidence.

## Source-pinned evidence recapture

The Pulp implementation changes `RunScene.js`; therefore source-pinned repository evidence was recaptured after the Drone→Original handoff correction. The previous receipts remain in Git history. None of the provenance gates was weakened.

- **Lab / train-only evidence:** the same frozen 36-episode plan was re-executed in native Chromium (72,402 ticks), with 20 first safe touchdowns and **zero complete 60-second survivors**. This is a provenance recapture, not a new search, new blind cohort, or AI-training dataset. Source commit `708e637580bb0cfc5357f216759cee970b4ee722`; source digest `a3c929a08a3b71aeca4d3767ea90209d71ea88f6b8f0f79b3b0db4ee3c01bf9e`; archive SHA-256 `7c918549638bf01975a5ef3bcde5b2466167fd4c9c804066ab2543443eb0c7f2`. The audit, hostile tests, and independent 36-episode Chromium replay pass.
- **Steam screenshot witnesses:** five current-source native Chromium captures were regenerated using the same fixed-date Daily Rule, real RunScene/Matter, and nonteleported scripted inputs. Capture ticks: **484, 724, 1204, 3006, 5406**. The source-pinned audit and independent browser recapture pass. These are QA provenance witnesses only—not human play, not approved Steam screenshots, and not upload-ready. The original #447 marketing assets and capsule inputs remain separate, unchanged from current main, and their historical-source audit passes.
- **BSOD pursuit evidence:** the same eight seeds × four policies × 240-second horizon was freshly re-executed (32 episodes) after the handoff correction. Source commit `abd36e4e67ceba1b3cf068f65c2ce5c5c0e91e93`; long archive SHA-256 `e4d7b199494268b80e94fd23240e5ec46e5f1ad220cd9cfbe1436c797f6cdafe`; raw JSON SHA-256 `d13a86c7b19417228b77dc465b54a4275ad5cc0604e5949289be9f9988b49d17`. Six additional native Chromium episodes independently reproduced their exact outcomes. The original 90-second baseline remains unchanged; no infinite-horizon safety claim is made.

## Source review and current-main integration — November 30, 2026

PR #507 was independently source-reviewed on the prior exact head `192826efa6d5c7be9fb7206fa08256a97bdacb35` (GitHub PR review #6119192243). The review inspected the pure camera-intent math, zoom and safe framing, hazard cue timing independence, Settings persistence/Reduce Motion override, mode handoff, replay and save/restore presentation exclusions. No blocking implementation defect was found in those reviewed paths. This is **not** a substitute for fresh integrated-head GitHub CI.

Latest-main integration first merged the source from [PR #592](https://github.com/truevox/BitstreamBluffs/pull/592) (six extra honest biome/BSOD Steam QA captures), plus [PR #593](https://github.com/truevox/BitstreamBluffs/pull/593) (production sourcemap guard), at `175b415fd781f4747c551666fdad993eeb602af6`. Its sole textual merge conflict was the Steam screenshot CI workflow; the integration **preserves both** five historical evidence tests with `--historical` and six new genuine current-source screenshot checks. No camera/game physics code needed conflict resolution.

The new six-capture evidence was independently re-executed through **real native Chromium/RunScene/Matter** with the Pulp implementation and Original camera selected: all six original gameplay-state witnesses were exactly equal (ticks, scores, biome identity, speed, BSOD gap/proximity/time-to-impact). Captured source SHA, image hashes, output bytes, and 30 dependency-source digests are pinned in `docs/store/steam/diverse-natural-play-manifest.json`; all six new screenshot candidates and four existing capsule types remain UNAPPROVED, with rightsStatus pending, ownerApproved false, zero media selections, and no claim of a Steam build or human play. This is positive regression evidence, not Steam #447 completion.

After that integration, the production build (630 transformed Vite modules), 116-file production source-map guard, native source/image/rights audits, and build identity checks passed locally. A simultaneous rerun of the six-image browser harness timed out at Playwright screenshot under heavy shared CT223 test load; the **independent actual six-run capture already completed correctly**, but that timed-out check is not counted as a pass. The new exact-head hosted CI must pass before merge/closure.

**Owner acceptance:** [#155 device-performance criterion](https://github.com/truevox/BitstreamBluffs/issues/155#issuecomment-7288849448) is accepted for this iteration. No physical Chromebook measurement has been verified; the corrected ABBA benchmark remains for later hardware validation.

## Remaining closure gates

1. **Owner device gate accepted for this iteration (2026-11-30)** despite no verified physical Chromebook result. Keep the corrected physical benchmark available for future QA; do not fabricate device evidence.
2. Independent adversarial review of the current integrated code, specifically input/physics/camera separation, replay and save invariants, source-provenance checks and smooth mode handoffs.
3. Exact-head GitHub CI green **after integration with subsequent main changes**, then actual merge and verified issue closure.

Until those remaining gates pass, **PR #507 and issue #155 stay open**. Code-quality and historical test results are not completion by themselves.
