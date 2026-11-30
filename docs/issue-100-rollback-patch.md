# P1 #100 — Rollback Patch: source-verified one-use, unranked arcade branch

This is a **pause-activated Rollback Patch** on a live original normal ride.
It does not add a new physical world-spawned collectible, change a course's
pickups, or create a new ranked retry mechanic. The original proposal's
"pickup" power-up is realized as a clearly labeled consumable Pause action,
not a collectible on terrain. If it doesn't meet the original artistic
expectation of an on-slope pickup, don't claim that visual part is present.

## Use

- Ride for at least 2 seconds (240 original 120 Hz physics ticks) in **normal
  non-Daily, non-Gym, non-replay** play. Pause with the existing Pause control.
  **ROLLBACK PATCH** appears inside Pascal's Ledger when an original recorded
  source is exact-build compatible, at an internally committed physical tick,
  and the source run is no more than 5 minutes old.
- Select **ROLLBACK PATCH** and read **UNRANKED / NO SAVE**. The item changes
  to **CONFIRM PATCH**; no original state is discarded at this step. To cancel,
  Resume / Restart / Quit as normal. Select **CONFIRM PATCH** again to consume
  the one-time power-up. This **irrevocably abandons the current ordinary
  ranked attempt**, sends an original `RUN_ABORT` with reason
  `rollback-patch-unranked`, and starts an explicitly **unranked practice / TAS**
  branch. No score, XP, item income, progression, ranked record, ghost library
  save, public Verified proof or achievement can derive from the new branch.
- The game rewinds ~3 seconds to a real original 1-second checkpoint (at
  least 1 second behind the paused tick). The **original** input recorder
  provides the complete initial history. Existing Replay Takeover from #72
  re-executes each original input through the current **real Phaser RunScene /
  Matter** world, including actual contact lists, terrain streaming,
  seeded RNG, hazard timers/pickups, powerups, combos, BSOD pursuit and the
  simulation clock. It validates format, exact ruleset/revision, original
  same-build context, original pose-trace every 4 ticks and 1-second
  checkpoints. An exact unmodified state is required before handoff.
- While the original world is recreated, **SEEKING** is visibly unranked;
  **READY** freezes at the restored tick. Press the existing Takeover
  **Space / Enter / A** control to take over, not to resume the original run.
  Controls after this point create a new *private unranked* suffix. If it
  crashes, the existing Takeover End screen offers retry-from-that-tick or
  back to Title. This practice attempt cannot activate Rollback Patch again.

## Safety, limitations and refusal

The trusted state is **not arbitrary serialized native Matter state**. This
uses authentic same-build **verified re-simulation** of the untouched
pre-branch input prefix; state equivalence is measured across the project's
original 13 causal fingerprint subsystems. A hash of a supplied tape is not
a trusted score or sufficient evidence by itself. Physical mismatch, a bad
ruleset, missing checkpoint/trace, bad inputs, stale source, or incompatible
mode aborts/refuses instead of silently becoming a ranked game. If a
checkpoint or source becomes invalid *before committing*, the original
paused run remains resumable with no `RUN_ABORT`, no data deletion, and no
false success. Once committed, a seek can still abort to Title on physical
mismatch, and the ranked attempt is irreversibly forfeited; the player is
warned before this boundary.

This **does not** provide a rewind inside the ordinary ranked run, a
cross-version restore, an across-tab/save-state restore, or an arbitrary
one-use snapshot claimed Verified by the server. These would violate
existing replay/leaderboard trust without a different authority. A real
on-slope collectible graphic/spawn is also not implemented; no procedural
spawn/version/ruleset differences were introduced. The 5-minute bound
prevents huge re-simulation seeks on low-end Chromebooks. All runs after
this branch are labeled unranked, and human vs TAS vs AI provenance remains
separate.

## Reproducible source and player tests

```sh
npm test -- --runInBand tests/src/rollback-patch.test.js tests/src/takeover-runscene.test.js tests/src/takeover-ui.test.js tests/src/takeover-eligibility.test.js tests/src/ghost-runid-immutable.test.js
node tools/ruleset/build-ruleset.mjs --check
node tools/ruleset/build-ruleset.mjs --check-identity
npm run build
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/rollback-patch-browser-qa.mjs
```

The new eight physical tests execute **real RunScene/Matter** via the
project's headless harness (including a physically altered original input
that passes static schema checks but is **rejected on physical replay**).
The built-Chromium test drives 850 real live ticks, pauses via actual game
UI, checks two selections and that Pause geometry fits, independently
replays 370 ticks backward to tick 480 with identical complete causal
fingerprint, starts an unranked alternative, proves no ordinary scored
`RUN_END` / RunRecord / GhostLibrary save, then tests corrupt-source refusal
in a second real Chromium run: the original scene remains paused and can
resume without emitting `RUN_ABORT`. The test does not mock or approximate
Matter; no source physics changes or synthetic savestates are used.

All tests and source code must run against one exact GitHub PR head and
again on merged `main`. The static source-identity gate and the new dedicated
CI workflow enforce that, separately from already-known red unrelated
repository-wide Jest baselines. No new issue was opened to scope this fix.
