# P0 #454 / #24 — truly fresh precommitted course generalization, 10s and 20s

## Why this exists

The [merged PR #516](https://github.com/truevox/BitstreamBluffs/pull/516) recorded a promising +15.47m/30-course **10-second** gain for a 27-weight Push/Hop/Tilt controller. Yet some of those course IDs were reused during early experimental adjustments and clean-source verification. [PR #522](https://github.com/truevox/BitstreamBluffs/pull/522) provides the actual visually rendered Gen1 vs frozen Gen2 game, but its course samples are also already known. A compelling replay is not independent validation, and the approved [Lab MVP v2 plan](../engineering/LAB-MVP-SLICE-PLAN.md) explicitly says **prove learning and generalization before freezing an ABI**.

This study **froze the exact committed #516 champion and the original scripted Push/Hop comparator**, then precommitted 30 completely new course IDs. There is no training, policy selection, fitness modification, model ABI or player-facing code anywhere in this study. The test invoked the *same actual original* `RunScene` + Phaser Matter physics harness as #516, with the identical `2026-11-29` UTC rule, stock configuration and reproducible 120Hz deterministic ticks.

## Preregistered contract and source

- **PREREGISTRATION before evaluating**: `tools/lab/spike/evidence/phase0-fresh-generalization-prereg-20261129.json`, SHA-256 `e9c1b2dc6e465c5a8119a430b392f0452cd62093b30831ff65908a18d9957a59`, created in clean commit [`370611b5`](https://github.com/truevox/BitstreamBluffs/commit/370611b517b1e6214691effbb373ed4e2912fe3e). The 128-bit CSPRNG salt and `sha256(salt|fresh-course|index)` generate 30 labels unrelated to the original training and heldout seed labels. This commits both study horizons (1200 and 2400 ticks) and positive gate before reading a result.
- **Original frozen weights**, 27 real coefficients: exact source `docs/lab/evidence/phase0-linear27-sim9-20261129.json`, source commit `47b187fee0dc7712e7c6bc93a4dea794a5064134`, SHA-256 `0ed74db20221e26a82523c6cf5fc92498c72d824b97d008c090b38d2b5614352`. The second study compares precisely these frozen weights: zero additional generations, zero candidates tuned on new seeds.
- **Original baseline** is *scripted*, not human/no-input: Push for ticks 1–299, Hop at ticks 101 and 301 as in the existing QA harness. It is not equivalent to a skilled human or a randomly initialized neural network. This controls for physics and course difficulty, not player competitiveness.
- **Primary preregistered acceptance rule**, evaluated independently at each duration: mean paired distance gain at least max(5m, 1% of baseline mean), at least **18/30** distance wins, and **no more crashes** than the reference. A test passes as source-integrity evidence even if the *skill* acceptance fails. The two horizons reuse the same 30 new seeds; they are **not 60 independent course seeds**. Bootstrap 95% paired mean intervals are descriptive, not additional preregistered significance criteria.

## Actual newly observed results — 120 actual Matter episodes, zero browser errors

| Metric | Primary 10 s / 1200 ticks | Secondary 20 s / 2400 ticks |
|---|---:|---:|
| Course seeds | 30 fresh | Same 30 fresh |
| Scripted mean distance | 220.6772m | 332.4954m |
| Frozen champion mean distance | 228.7136m | 418.5006m |
| **Mean paired gain** | **+8.0364m** | **+86.0052m** |
| Median paired gain | +5.3824m | +61.3977m |
| Champion farther than script | 23/30 | 25/30 |
| Scripted crashes | 5/30 | 24/30 |
| Champion crashes | 6/30 | 14/30 |
| Paired bootstrap 95% interval for mean gain | **−4.19 to +19.30m** | **+29.80 to +141.42m** |
| **Preregistered skill verdict** | **FAIL: crash rule breached (and CI straddles 0)** | **PASS: gain, course wins and crashes** |

**Interpretation:** The 10-second version improved distance on most fresh courses but actually crashed once *more* than the reference; the original 10-second acceptance **did not replicate** by the locked rule. At 20 seconds the frozen champion survived 10 additional courses and gained meaningful average distance. This is an encouraging transfer to genuinely fresh course geometry over a longer horizon, but it also exposes why short opening-run distance isn't a sufficient game experience proxy. Much of the extended benefit reflects survival under an inferior fixed script, and individual courses still have large negative regressions. Neither observation establishes ongoing learning during a two-minute **wall-clock** player session.

The complete, non-rounded per-course 10s+20s distance, crash, score, tick and causal fingerprints are retained in [`tools/lab/spike/evidence/phase0-fresh-generalization-result-20261129.json`](../../tools/lab/spike/evidence/phase0-fresh-generalization-result-20261129.json), with original source and preregistration hashes. `tests/lab/phase0-fresh-generalization-evidence.test.js` independently recomputes the summary from the raw 120 episodes, validates the precommit and zero reoptimization, and checks that crashed shorter runs are identical when evaluated under the longer horizon.

## Reproduce

This is a **new evaluation**; rerunning the same thirty labels verifies determinism, but **does not create another independent heldout set**. The exact clean-source runner is commit `370611b5`. From that commit with dependencies and Chromium installed:

```bash
CHROMIUM_EXECUTABLE=/usr/bin/chromium \
  node tools/lab/spike/fresh-generalization.mjs /tmp/bsb-phase0-confirmation.json
```

The browser test installed in CI independently re-executes the first two seed/horizon pairs against the committed receipt. No player state, library records, Shards, Bits, Verification or human-training demonstrations are accepted or written.

## Product gate still OPEN

The winner should be evaluated against stronger human and independently authored heuristic reference controllers, over biome/hazard mixes and longer periods, with **30 independent population/training seeds**, optimizer cost at the same actual Matter tick budget, and a runnable observable early learning loop. If the first minute is boring or fails the opening hazard, increased 20-second distance will not save the Lab. Need **physical Kompanio-class Chromebook testing** and unfamiliar players, then actual time-to-meaningful-milestone medians/p90. The +86m is NOT a decision to ship, lock a model architecture, or start monetizing. Keep **P0 #454 / #24 OPEN**.
