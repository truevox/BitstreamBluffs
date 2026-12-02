# #424 late / varied suspend-point whole-run parity (complements #612)

PR #612 (`test-player-suspend-terminal-compiled-browser.mjs`) proves terminal
equivalence for saves at tick ~181 on seed `compiled-biome-mask` (masks 1/3,
shared opening geometry, no input). This slice covers what it leaves open:
**deep and airborne save ticks, different seeds/geometry, and a fixed non-empty
per-tick input tape**, with a negative control. QA only: no production change.

## What `test-resume-whole-run-parity-browser.mjs` does

Per scenario (seed, biome mask):

1. Arm A: uninterrupted stock run, fixed seed + fixed input tape, to natural crash.
   Samples (read-only) whether the sled is airborne at each frame start.
2. Arm B (per K): fresh browser context; same seed/tape; the run is stopped at
   exactly tick K; real `PauseScene` -> physical SUSPEND RUN click -> durable
   IndexedDB slot; source page closed; context set **offline**; page cold-opened from the
   service-worker cache; physical R RESUME SAVE click; the SAME tape continues from
   tick K to natural crash; real end-of-run `lastGhostTape`, `lastRecord` and persisted replay evidence.
3. Asserts: pause at exactly K, source input/checkpoint prefix equals A's, resumed
   run id/tick equal the saved ones, slot consumed on Resume and absent at the end,
   final tape runId equals the ORIGINAL suspended run id, and causal GhostTape (all
   fields except runId/startedAt/endedAt), RunRecord (all except id/startedAt/endedAt/ledgerHash)
   and evidence inputs/checkpoints/exact/claims equal A's (deep-equal + SHA-256 of canonical JSON).
   Exclusions mirror #612 (comparison logic is mirrored, not imported: #612 exports nothing).
4. Negative control (first scenario, first K): identical Suspend/Resume but tilt is forced
   to -1 for 40 ticks starting 90 ticks after K. The run MUST differ from A in tape digest.

Input tape (QA hook, no production edit): the test replaces `SimClock.prototype.padsFor` so the pad for
sim tick t is a pure function of t (push always, tilt steps every 150 ticks, 24-tick hops at ticks
240/700/1150/1600, periodic tuck), independent of display frame timing; the hook also withholds ticks > K so
Pause lands exactly on K. Pause, Suspend, slot, Resume, recorder and terminal are the production path.

K tokens: `airN` = first sampled tick >= N where the reference sled is airborne; `negN` = first sampled tick >= N
where live `hitStopMs<0`; `lateN` = last sampled tick <= terminal-N.

## Commands

    node tools/pwa/build-pages-site.mjs / dist-parity-qa
    export CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome   # local only
    node tools/savestate-experiment/test-resume-whole-run-parity-browser.mjs dist-parity-qa
    # custom: --scenarios='seed:mask:air420,air900;seed2:3:air700,late150;seed3:1:neg180' [--no-control]

Workflow: `.github/workflows/compiled-resume-whole-run-parity-qa.yml` (path filtered, no deploy).

## Observed (local Chromium 1243, build index sha256 3f108c21..., ~167 s, after the validator fix)

| seed | mask | reference terminal | resumed K (airborne?) | suffix | result |
|---|---|---|---|---|---|
| whole-run-parity-424 | 1 | 1256 (score/dist 219, crash) | 485 (yes), 1151 (yes) | 771, 105 | tape/record/evidence digests identical |
| whole-run-parity-b | 3 | 1231 (score 256, crash) | 701 (air), 901 (grounded, hitStop -5.000000000000009), 1081 (grounded, hitStop -5.000000000000009) | 530, 330, 150 | identical |

Reference tape digests (causal, 12 hex): 424/1 `f40df68954bb`, b/3 `2f4e29845af2`; record digests `7152109a82ad`, `c3c15eb9b358`;
10 checkpoints each. Negative control (K=485, tilt perturbed from tick 575 for 40 ticks): tapeDigest
`80766a6b...` differs; endTick 1255 vs 1256, score 220 vs 219, differing fields tapeDigest, recordDigest,
evidenceCoreDigest, endTick, score, distanceM, inputRows. Zero page errors, no non-GET outbound requests
(GET of the remote audio catalog is blocked by the route and only logged).
K values vary by a tick between executions because airborne samples are frame-aligned; each run re-derives K from its own reference.

## Finding (FIXED in this branch): Suspend refused after any spent hit-stop

Root cause: `RunScene.simTick` does `if(this.hitStopMs>0){this.hitStopMs-=dt;simDt=0;}` with no clamp, and a
landing sets it via `Math.max(hitStopMs,TUNING.hitStopLandingMs)`. The last subtraction overshoots, so after a landing the
value rests slightly negative (observed `-5.000000000000009`) until the next landing. The scene-remainder
validator (`sceneRemainderState.js relations()`) required every timer `>=0`, so the production Suspend click
failed with `SUSPEND FAILED: SUSPEND REFUSED` (internal `scene-remainder:timer-range`; fail-closed, slot untouched) for the
rest of the run. Seen at ticks 901, 1080/1081 of seed `whole-run-parity-b` mask 3; not seed specific.

Fix (validator only, no sim change): `hitStopMs` alone may be finite and `> -SIM_TICK_MS` (one fixed tick, 8.33 ms, the
largest `dt` the fixed-step loop can subtract); every other timer stays `>= 0`. Validator rather than sim because every
read of `hitStopMs` is `>0` or `Math.max`, so negative behaves exactly as 0, while clamping in RunScene would alter live
sim state values that feed replay fingerprints (`hitStopMs` is an f64 fingerprint field). The exact negative float
round-trips through the f64 codec unchanged. Unit tests (`tests/determinism/savestate-scene-remainder.test.js`):
-5.000000000000009 accepted and byte-exact on re-encode; `-SIM_TICK_MS` and -100/-1e6 refused; NaN/+-Infinity refused
(each for both `hitStopMs` and `blinkMs`); clamping timers (`slowMs`, `boostMs`, `glideMs`, `_safeTimer`) still refused
when negative.

Evidence: the browser script's `neg900` arm saves at ticks where live `hitStopMs===-5.000000000000009`
(K=901 and K=1081, both grounded), resumes offline and matches the uninterrupted reference through the terminal (tick 1231,
tape digest `2f4e29845af2...`). Before the fix those same ticks were refused.

Same pattern, also fixed (reviewer): `blinkMs` is set on every near-miss (`RunScene` `this.blinkMs = TUNING.nearMissSlowMs`)
and decays with the same unclamped `if(blinkMs>0){blinkMs-=dt;...}`, so after any near-miss it would also rest slightly
negative and refuse Suspend. It is read only as `>0`, so the validator admits the same one-tick residual for it. An audit of
every timer in the validator list found all others clamp to exactly 0 on expiry. The browser arms here exercise the
`hitStopMs` case; the `blinkMs` case is covered by unit tests only (no near-miss residual save point was driven in Chromium).

## Update 2026-12-02 (SIM 11, v2.28.3): save points re-derived

The SIM 11 release changed hop and flip handling, so these scripted runs land differently:
- `whole-run-parity-424` now ends at tick 1250 and `whole-run-parity-b` at 1218.
- Neither seed now makes a perfect or hard landing, so neither ever has a negative hit-stop residual.

The script's save points were chosen from airborne samples taken once per *rendered frame*, so which ticks it saw depended on machine speed (CI flaked with `no sampled tick for air900`).

Changes:
- **Sampling:** air and residual state is now recorded after **every simulation tick**, by wrapping that test page's `_stepTick` for observation only. Save points are therefore identical on every machine.
- **Margin:** one minimum resumed suffix, `MIN_SUFFIX_TICKS = 60`, is used both for picking save points and for the range check. It was 100 and 60 before.
- **Negative-residual save point:** it moved to a seed that still produces one, `whole-run-parity-f` mask 1 (`neg180` picks tick 767, hit-stop −5.000000000000009). The arm still asserts the live value is below zero at save time.
- **Failure messages** now list the run's airborne spans and its negative-residual ticks.

Default scenarios (local compiled offline PWA run, 179 s):

| Seed | Mask | Reference terminal | Save ticks | Result |
|---|---|---|---|---|
| whole-run-parity-424 | 1 | 1250 | 474 (air), 1150 (air) | identical |
| whole-run-parity-b | 3 | 1218 | 700 (air), 1068 (ground) | identical |
| whole-run-parity-f | 1 | 1229 | 767 (ground, hit-stop −5.000000000000009) | identical |

The negative control (seed 424, tilt forced after K 474) diverges in `tapeDigest`, `evidenceCoreDigest` and `inputRows`.

## Remaining for #424

Upgraded/magnet/Kodiak native restore (refused by design today); more hazard types and later-biome contacts;
Chromebook hardware, OS storage-pressure/eviction and real power loss; optional old-build importer; a Chromium save at a live negative `blinkMs` (unit-tested only); saves within the last ~100 ticks and mid-hazard-effect states under a tape; a real Pause key press
(Pause is still invoked through the test hook for exact-tick K).
