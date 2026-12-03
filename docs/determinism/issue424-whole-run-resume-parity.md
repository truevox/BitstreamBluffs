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
    # custom: --scenarios='seed:mask:air420,air850;seed2:3:air700,neg900,late150' [--no-control]
    # upgraded + Glitch Mod run through the REAL draft overlay (see below):
    node tools/savestate-experiment/test-resume-whole-run-parity-browser.mjs dist-parity-qa --modded

Workflow: `.github/workflows/compiled-resume-whole-run-parity-qa.yml` (path filtered, no deploy).

## Observed (SIM13 / v2.30.0, local Chromium 1243, build index sha256 4e7c0c15..., ~176 s)

| seed | mask | reference terminal | resumed K (airborne?) | suffix | result |
|---|---|---|---|---|---|
| whole-run-parity-424 | 1 | 1217 (score 209 / dist 134, crash) | 483 (yes), 877 (yes) | 734, 340 | tape/record/evidence digests identical |
| whole-run-parity-b | 3 | 1253 (score 299 / dist 229, crash) | 701 (air, hitStop -5.000000000000009), 901 (grounded, hitStop -5.000000000000009), 1102 (grounded, hitStop -5.000000000000009) | 552, 352, 151 | identical |

Reference tape digests (causal, 12 hex): 424/1 `02029e3e76ea`, b/3 `b6c03449e58c`; record digests `d01009477742`, `08bec4540410`; 10 checkpoints each.
Negative control (first scenario, K=483, tilt perturbed for 40 ticks from tick 573): differs in tapeDigest, evidenceCoreDigest, inputRows.
K values vary by a tick between executions because airborne samples are frame-aligned; each run re-derives K from its own reference.

### SIM13 re-pin of the deep airborne pick (was `air900`)

K tokens are derived from an observed reference run (above). Under SIM13 (v2.29.x terrain / level curve) the mask-1 reference now ends at tick 1217
(SIM12: 1256) and its airborne spans are 0-7, 242-328, 482-551, 634-653, 702-804, 877-884 and 1150-1215. The only airborne span at tick >= 900 is the
final crash flight, which cannot satisfy the harness' `t + 100 < terminal` suffix rule, so `air900` resolved to nothing ("no sampled tick for air900"). It
is the documented token semantics reacting to a real sim change (an earlier terminal), not a regression: the pick moved to `air850` (first airborne
sample 877, suffix 340) and no assertion was loosened. mask 3 (terminal 1253) resolves all of air700 / neg900 / late150 unchanged.

## Upgraded + Glitch Mod runs (`--modded`, v2.30.0)

Same three arms on a run with purchased ranks (speed 1, hop 2) AND a mod chosen through the real draft overlay (START RUN -> ModDraftScene -> key `1`). The
seed fixes card 1, so each scenario covers one mod: LODESTONE (`modded-parity-e`, mask 1, K 478 airborne / 1309 grounded), MOON BOOTS (`-b`, mask 3,
K 701), LINE LORD (`-line-1`, mask 3, K 701), OVERCLOCKED (`-h`, mask 1, K 700); references end at ticks 1459 / 1240 / 1139 / 1253. (Seeds whose card 1 is
GLASS CANNON end at tick ~322 on this tape, too short for a deep save.) Before the physical Resume the profile is changed (UPGRADE MODE off, other ranks,
new bank): the resumed run must still equal the uninterrupted one because its ranks and mod come from the SAVE. Asserted: tape (header ranks and
`glitchMod`, input rows, every trace pose, every 13-channel causal checkpoint fingerprint), the complete RunRecord (`modded`, `glitchMod`, hash version,
ranks) and the evidence core. Local PASS in ~186 s; the negative control diverges.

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

## Remaining for #424

Upgraded/magnet/Kodiak native restore (refused by design today); more hazard types and later-biome contacts;
Chromebook hardware, OS storage-pressure/eviction and real power loss; optional old-build importer; a Chromium save at a live negative `blinkMs` (unit-tested only); saves within the last ~100 ticks and mid-hazard-effect states under a tape; a real Pause key press
(Pause is still invoked through the test hook for exact-tick K).
