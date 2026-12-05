# P0 #454 — independent population reliability (Phase 0 only)

**Developer-only disposable feasibility study.** No shipped player Lab, no brain ABI, no official score, no verified progress, no rewards, no stable fitness promise. The approved [Lab MVP v2](../engineering/LAB-MVP-SLICE-PLAN.md) requires **visible genuine learning**, repeatability and owner review before proceeding to feasibility/productization. This experiment specifically tests whether the already-merged #516 27-weight Push/Hop/Tilt controller *improves because of training*, rather than starting from a lucky hand-crafted configuration.

## Preregistered protocol

Use the exact existing `RunScene` and Phaser/Matter QA runner, in **compiled Chromium** with the QA-only UTC Daily rule pinned to **2026-11-29**. No alternative physics, TAS or AI-generated demonstration imitation. The subject is the existing **27-weight controller** (#516), not the previous 6-weight hop-only negative baseline or the separate 4-family comparator #517.

Each independently seeded replicate has one shared **fixed BASELINE reference** plus five distinct population-specific randomized starting policies. Generation 1 evaluates six candidates on three identical training course seeds. Generation 2 evaluates the incumbent, BASELINE, and four newly mutated candidates on **three different shared training seeds**. Every winner is chosen by **training fitness only** (distance minus crash penalty). We freeze both the Generation-1 champion and the Generation-2 champion **before exposing any held-out courses**. The final comparison uses **six previously untouched course seeds per replicate**, each ridden by:

1. The scripted neutral QA baseline (non-learning control).
2. The frozen Generation-1 champion (**primary learning comparator**).
3. The frozen Generation-2 champion.

Thirty population initializations × [two generations × six candidates × three training courses + three comparisons × six held-out courses] = **1,620 genuine Matter episodes** (1,080 train + 540 held-out), capped at **1,944,000 scheduled physics ticks**. Actual executed training physics ticks are recorded separately, since crashes shorten episodes. Every population and generation uses a distinct seed namespace; the initial genome distributions vary by population (except one deliberately common baseline anchor). There is no evaluation of one candidate against another population's held-out courses.

The observed *training-caused* distance gain is **Gen 2 minus Gen 1 on each population's held-out courses**. We also report Gen 2 minus scripted QA baseline, crashes, course improvements, per-population gains, mean, median, p10 and p90, unique initialization check, and actual executed Matter ticks. A provisional per-population signal requires a Gen-2 mean increase of at least max(5 m, 1% of Gen-1 mean), positive delta on ≥60% of held-out courses, and a positive advantage over scripted baseline. These thresholds are **Gal Friday exploratory proposals**, **not** the owner's final success targets or a statistical significance test.

**Limitation:** population RNG seeds differ, but all populations share the same mutation/search strategy and QA UTC modifier; no multiple-biome stratification, no 20–60s courses, no independent 30-training-method RNG analysis beyond this single strategy, no physical low-end Chromebook, no actual recorded user observation of the champion, and no real two-minute player onboarding milestone. More work remains even if this narrowly scoped test is positive. Previously seen #516 30-course held-out seeds are **not reused**.

## Reproduction

```bash
node --test tools/lab/spike/linear27-reliability-core.test.mjs
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/linear27-reliability-browser.mjs \
  --populations 30 --generations 2 --population-size 6 \
  --training-courses 3 --heldout-courses 6 --ticks 1200 \
  --seed phase0-reliability-fresh-20261129-v1 \
  --out /tmp/bsb454-30-populations-20261129.json
```

The script prints a progress record after every independently seeded population and a source-stamped JSON outcome with `sourceHead`, `sourceDirty`, `sourceSha256` for the game source + experimental runner/controller, `simRevision` and complete per-episode weights/outcomes/causal fingerprints. It refuses bad plans and malformed witnesses. The exact-head CI reruns a **2-population real Chromium smoke** and verifies integrity; a green CI job is **not** an AI-learning gate.

## Measured clean-source result — November 29, 2026

**The full 30-population reliability gate FAILS.** Using clean source commit `027a0103422a259b8b698b99f2d6bbf9d7545539`, sourceDirty=false, SIM_REVISION=9, QA UTC Day=2026-11-29, real compiled Chromium/Phaser Matter executed **1,620 episodes** and **1,197,565 actual training physics ticks** (versus a 1,296,000 maximum scheduled training-tick budget). All **360 course IDs** are distinct and all 30 varied starting-population genomes are unique. The real evolution/evaluation loop took **132.441 seconds on this development host**, excluding setup/build; this is NOT a Chromebook or production worker throughput benchmark.

| Independent training populations | Count |
|---|---:|
| Met the **provisional Gen2-over-own-Gen1** signal | **7 / 30 = 23.3%** |
| Gen2 had any positive held-out distance gain vs own Gen1 | 13 / 30 |
| Gen2 made exactly zero held-out distance progress | 12 / 30 |
| Gen2 regressed vs own Gen1 | 5 / 30 |

**Distribution of independent Gen2 minus Gen1 held-out mean distance:** mean **+6.364 m** (positive skew from a few good runs), **median 0 m**, 10th percentile **−1.545 m**, 90th percentile **+23.472 m**. The 7/30 threshold is nowhere near the provisional **90%** reliable-onboarding target. The single-population +15.47 m in #516 is authentic experimental evidence but **not reliable across independent restarts**. Some starts learn, most do not; no fixed outcome is staged.

**Raw source-stamped report:** [phase0-populations-sim9-20261129.json.gz](evidence/phase0-populations-sim9-20261129.json.gz) (185 KiB gzip; raw JSON SHA-256 `d27adeb1e63d1242484b6c3fd515625dae9f893b52c277c03c28beeb71c14b26`, gz SHA-256 `7af3265f64f457e6fcc1a08779ee5d01f62378010407a0d181dcd57b80ef3d73`). `tests/lab/phase0-30-population-evidence.test.js` recomputes full actual executed steps, source SHA, all training winner choices, Gen1/Gen2 vs neutral results, disjoint seeds and sample statistics. The complete first- and last-generation policy weights and per-seed outcomes remain auditable. Source files were unchanged between the clean run and adding this evidence.

### Complementary positive frozen-champion tests (not a contradiction)

Concurrent merged [#525](https://github.com/truevox/BitstreamBluffs/pull/525) tests **ONE previously trained, frozen successful population** on 40 preregistered new 10-second courses: Gen 2 beats its own Gen 1 by **+11.435 m on average (38/40 positive)**. Separately [#526](https://github.com/truevox/BitstreamBluffs/pull/526) tests that same fixed champion against a scripted baseline on 30 new courses: **10-second gate FAILS** because the champion has more crashes despite +8.04 m, while **20-second survival gate PASSES** with +86.01 m and fewer crashes. These are authentic studies with different questions and cohorts. They establish that **some selected brains can generalize**, not that the trainer **reliably generates** such brains from new starts. The present study measures that missing replication axis and finds **7/30** reproducible provisional training improvements, far below target. Never pool these separate seed sets as one 100-course test, and do not interpret a favorable fixed model as a guaranteed two-minute live learner.

### Independent training-start confirmation (#523)

[Merged PR #523](https://github.com/truevox/BitstreamBluffs/pull/523) independently preregistered **30 new training starts** for the same 27-weight controller on a different seed namespace and fitness gate, with **724 genuine Matter episodes**. Its threshold was **>=10 m mean paired distance gain, >=3/4 heldout courses improved, no extra crashes**, relative to its independently specified control. **Only 9/30 (30%)** met that threshold, versus this study's **7/30 (23.3%)** on a **stricter primary Gen2-vs-own-Gen1** comparison and 1,620 episodes. The figures MUST NOT be pooled as identical outcomes: initial populations, training budgets, course cohorts, reference policies and admission thresholds differ. **Both independent experiments fail repeatable-learning acceptance** and provide complementary evidence for fixing the optimizer/curriculum rather than shipping the Lab.

**Commercial/Phase0 disposition:** **RED / NOT ACCEPTED.** This is 10 seconds of physics per candidate, one pinned UTC modifier and a short two-generation training budget; it does not establish two-minute genuine visible improvement, difficult/varied biomes, player retention, or low-end Chromebook performance. Next work should address **search/curriculum design and stabilization on the runs that fail to improve**, rather than rewriting the model ABI or declaring a Lab release. Keep P0 #454 and #24 **OPEN** until independent human-visible learning, longer survival, weak-device proof and owner-reviewed algorithm/fitness/cadence/ABI.

**Authorship/provenance:** Gal Friday's experiment design and measurement, not new owner approval. Real source/test results belong to a specific Git commit and UTC ruleset.
