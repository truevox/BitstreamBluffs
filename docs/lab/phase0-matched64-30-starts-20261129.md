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

## Result

*No result is written here until after the preregistration is committed and all blind courses are evaluated.* Keep #454 and #529 open unless the genuinely player-visible, low-end-Chromebook and repeatability milestones are demonstrated. This experiment alone cannot certify real 20–60-second survival or a player's observed 60–120-second learning moment.

**Provenance:** Gal Friday's proposed controlled research method, November 29, 2026. Owner-directed priority is critical/financial success through **genuine visible learning first**; these experimental thresholds and interventions are not a new Marvin model decision. [skip netlify]
