# P0 #529 — Phase 0 matched-64-training-episode reliability test

**Precommitted before any blind evaluation.** This is developer-only research. No model ABI, gameplay physics, progression, public AI, reward, or Verified authority changes.

## Question

The previously selected #516 27-weight champion had encouraging results, but #523 used 20 training episodes per independent start and failed its 90%-success gate (9/30). #527 tested 36 training episodes per start and also failed (7/30 with a stricter Gen2-vs-Gen1 criterion). Can **the same #516 training budget of 64 real RunScene/Matter episodes per independent start** give 27/30 repeatably successful final champions, rather than merely produce one lucky successful population?

## Preregistered comparison

The complete immutable plan is [phase0-matched64-plan.json](../../tools/lab/spike/phase0-matched64-plan.json). Source commit and source SHA are captured by the runner before ANY episode, with a dirty worktree refused. The **30 independent initial-genome RNG streams** each have one common original BASELINE and seven seeded mutations of distinct #516 starting archetypes (otherwise #516's deterministic fixed starting population would yield 30 copies of the same trial). This initialization variation is intentional and clearly different from #516's single fixed first generation.

Each start uses exactly **two generations × eight 27-weight candidates × four common training courses per generation × 1,200 real physics ticks maximum per episode**. Training seed groups are rotated across generations, shared across all candidates and all starts for a controlled initialization comparison, and never contain blind seeds. This preserves the #516 episode budget but changes its seed-rotation detail as requested by #529. Subsequent generation selection retains the starting baseline, previous champion, and six seeded mutations at the #516 scale. The learner uses original #516 distance-minus-crash fitness, live observations, Push/Hop/Tilt actions and pinned 2026-11-29 UTC Daily rule.

**All 30 final champions must be frozen before any blind run.** Four deterministic fresh blind course seeds are shared across all starts, plus one independent scripted neutral QA reference on those same four courses. No training outcome uses blind course observations. The #523 preregistered verdict is retained: **mean distance improvement ≥10m, ≥3/4 courses improved, zero additional crashes** versus neutral script, with **≥27/30 starts passing** as the overall reliability goal. No tuning against these particular blind courses. The full run has **1,920 training + 124 blind = 2,044 real Matter episodes**, max **2,304,000 scheduled training physics ticks**; actual executed ticks are reported separately because crashes end episodes early.

### Why this result cannot be confused with other studies

- #516 is a single fixed initialization at the nominal **64-episode training budget** with one previously exposed heldout cohort.
- #523 is **30 independent starts at 20 training episodes**, a different seed cohort, preregistered 9/30 outcome.
- #527 is **30 independent starts at 36 training episodes**, distinct seed cohorts and primarily Gen2-vs-Gen1, 7/30 under that different gate.
- #528 is a separate draft three-start, 900-tick demonstration at another budget.
- #529 fixes training episode count to the #516 budget while testing independent starts, and uses a newly preregistered seed namespace. The results **must not be pooled** as one study, or claimed to prove training within two real-time minutes.

## Integrity requirements

**Execution harness amendment before opening blind seeds:** The initial preregistration commit `f7fd6b18` used Vite development mode, which was needlessly slow on this host. Two training starts completed and the attempt was terminated **before ANY blind evaluation**, as confirmed by the zero `MATCHED64_BLIND` records. The runner now builds a private Vite production bundle and serves it from a loopback-only ephemeral HTTP server, using the established fake-Phaser QA module mapping that still calls real RunScene/Matter. The same immutable precommitted course IDs, population budget, fitness, mutation strategy, 27 weights and blind acceptance criteria are unchanged. The changed runner code is independently committed and source-hashed **before** rerunning the full experiment. The interrupted partial run is NOT used as evidence or as a model-selection input.

The script must reject dirty source, malformed gameplay reports and failed causal tape recording; capture source SHA, source commit, all weights, selected candidates and fitness measurements, every seed, physical distance, crash, score, actual ticks and final causal checkpoint witness. Its counterpart verifier must recompute all 2,044 episodes, all 30 selected winners, all paired blind deltas, actual physics-step budget, original plan hash and final verdict. A strict CI real Chromium run checks that the methodology still executes, but a passed CI code check **does not** mean the commercial learning milestone passed.

## Genuine clean-source result — November 29, 2026

**FAIL: only 8/30 = 26.7% matched-64-budget training starts pass the precommitted reliability criterion (requires 27/30 = 90%).** The full 30-start, 2,044-episode experiment finished on genuine compiled Chromium / RunScene / Phaser Matter source **`e942c051d393807da13f7a79ef041f27972e67fd`**, `sourceDirty=false`, source-file SHA-256 `6854fec91703edc48ce3ce60371e6d7e3dc87a608a725b77b8f90c083518976d`, original SIM_REVISION 9 and UTC rule date 2026-11-29. **ALL 30 champions were frozen before opening any blind course.** Four previously unused blind seeds were then evaluated with the same scripted neutral QA controls and each of the 30 frozen policy winners. The experiment took **219.32 seconds on this development workstation**, excluding any claim about real low-end Chromebook or player-wall-time performance.

The physical training cost was **2,110,070 actual executed physics ticks**, compared with **2,304,000 maximum scheduled** (some candidates crashed early). Heldout consumed an additional **139,333 real ticks**. Every candidate's 27 weights, four true Matter outcomes, selection, seed, distance, crash, score, source witness and ticks are archived. [Compressed complete raw evidence](evidence/phase0-matched64-20261129.json.gz) is **213 KiB**, with raw JSON SHA-256 `a2f83dcbb4b101d971cbab2c973f6ede873f39e6d1a0d45272942dfd90cb4202` and gzip SHA-256 `73f9edaecebb8cf657537daacecfe47ff466f7e8fcfee2e8b53a3db3bec7ffd5`. `phase0-matched64-audit.mjs` independently recomputes the *original source commit's* SHA, all 2,044 real physical episode records and candidate selections, all 30 separate crash/distance verdicts and the exact actual-tick accounting. It refuses edited outcomes or winners; the original SHA remains valid if future `main` files change.

| Metric | Measured |
|---|---:|
| Preregistered full passes (gain ≥10m, ≥3/4 course wins, no more fatal crashes) | **8 / 30 (26.7%) — FAIL** |
| Any positive mean heldout distance gain versus scripted QA controls | 26 / 30 |
| Mean signed distance gain | +31.578 m |
| Median signed distance gain | **+28.301 m** |
| 10th / 90th percentile gain | −6.215 / +67.693 m |
| Starts passing distance ≥10m | 19 / 30 |
| Starts with ≥3 of 4 courses improving | 20 / 30 |
| Starts satisfying BOTH distance and course-consistency criteria | 18 / 30 |
| Of those 18, starts introducing additional fatal crashes | **10 / 18** |
| Starts with no additional fatal crashes | 9 / 30 |

### Interpretation and next move

**More training episodes did NOT rescue the proposed 90%-reliable learning gate.** The result is more nuanced than no skill: a majority of genomes went farther (26/30), but the majority also violated fatal crash safety on the blind courses. This isolates a high-priority potential problem in the learner: its current **distance-minus-crash objective and/or candidate selection does not robustly prioritize survival/generalization**. Some spectacular distance gains (+122m in one start) still failed because they caused extra crashes; positive training outcomes must not be sold to players as guaranteed safety.

Compared with independently preregistered [#523](https://github.com/truevox/BitstreamBluffs/pull/523), **9/30** success at 20 training episodes/start, this preregistered 64-episode budget yields **8/30** on DIFFERENT fresh courses and different seeded initial populations. The cohort and initialization protocols differ, so a difference of one must **NOT** be interpreted as a reliable causal estimate of the effect of training budget. The narrower supported conclusion is: **a 64-episode budget alone is insufficient in the tested setting**. [#527](https://github.com/truevox/BitstreamBluffs/pull/527)'s 36-episode independent Gen2-vs-Gen1 study also failed, with a distinct 7/30 metric; these are not statistically poolable measurements.

**Phase 0 remains RED.** Keep #529, #454 and #24 open for actual generalizable learning, proper strong-human/heuristic comparators and a player-watched 60–120-second milestone. Recommended next experiment: change ONLY the training crash/survival objective or selection rubric, preregister a fresh cohort, use identical actual physics-step budgets and hard 20–60s survival tracks; compare the learning reliability against this frozen baseline without cheating by inspecting new blind courses. Neither this data nor a green CI test authorizes model ABI lock, Lab productization or progression rewards.

**Provenance:** Gal Friday's proposed controlled research method, November 29, 2026. Owner-directed priority is critical/financial success through **genuine visible learning first**; these experimental thresholds and interventions are not a new Marvin model decision. [skip netlify]
