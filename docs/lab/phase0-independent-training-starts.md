# P0 #454 — Preregistered reliability across 30 independent optimizer starts

**Status: developer-only, Phase 0, no production learning/economy UI.** The
commercial gate isn't whether one model can get farther; it's whether *most*
randomly initialized learners improve visibly without getting lucky.
The prior frozen linear27 #516 result (29/30 old heldout courses improving)
uses ONE optimizer initialization. These 30 repetitions are a new axis, NOT
30 new independent populations previously validated. The #517 algorithm
bake-off is a separate experiment and remains useful.

## Preregistered design (declared before any new experiment is run)

- Source: the existing real `RunScene` + Phaser Matter 0.20, using the already
  pinned QA-only `2026-11-29` UTC `featherweight` rule and the existing
  `makeLinearPadProvider` (27 weights: Push/Hop/Tilt).
- **30 genuinely independent initial populations**, seeded by
  `lab-robustness-independent-20261129-v1|OPTIMIZER-START={0..29}`; candidate 0
  is the same neutral linear control in each population, candidate 1 has an
  independently selected + mutated starting genotype, further candidates
  mutate independently. Same population budget and real-physics tick horizon
  for each start. No imported AI-run/TAS/player demonstrations.
- Two generations, five candidates, two real-physics courses per generation
  (common within that generation across every candidate, **rotated by
  generation**), 1,200 ticks = 10 simulated seconds per episode. No
  equivalent-scenario fitness loopholes (no points, shards, economy, or
  fake progress), and no adaptive stopping based on blind courses.
- **Fresh named holdout namespace**, deliberately different from the earlier
  #516 evidence: `lab-robustness-independent-20261129-v1|BLIND|C0..C3`.
  These courses are not evaluated until **every trained champion is frozen**.
  One untrained scripted neutral baseline is run once per holdout course and
  all 30 frozen champions are evaluated on exactly those same four courses.
- Target per training start: **>=10 meters** more mean heldout distance than
  neutral, improvements on **at least 3/4 courses**, and **no additional
  crashes** versus the fixed neutral baseline. All thresholds committed before
  the test. Overall reliability target **>=27/30 successful starts (90%)**.
  Report full signed gains and failures. This is an exploratory 10-second
  visibility milestone, NOT 60s/2min real player learning.
- Record real Chromium wall-clock training duration for each start and median
  and 90th percentile. This is CT223/Chromium benchmarking, NOT a claim of
  weak Chromebook performance. A full Phase 1 hardware study is still needed.
- Verifier recomputes course isolation, all episode counts, candidate
  fitness, champion selection, frozen outcomes and thresholds from the raw
  evidence. No golden values are blessed after seeing test outcomes.

Study owner note: **Do not adjust the threshold after inspecting blind data,
and do not reuse these `BLIND` courses as fresh on the next iteration.**

## Reproduction

```sh
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/phase0-robustness.mjs --out /tmp/bsb-phase0-reliability.json
```

For a bounded CI capability smoke (NOT the 30-start milestone):

```sh
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/phase0-robustness.mjs --starts 2 --generations 1 --population 3 --train 2 --holdout 2 --out /tmp/bsb-phase0-smoke.json
```

No player rewards, verified leaderboard events, durable brain checkpoint,
model ABI lock, fake learning animation or source gameplay version change.

## Actual preregistered result — 2026-11-29

The full experiment ran on **clean source commit**
`0ffa5f228e90de66f97543a47a7fbc1208ac9cd9` with the exact source-files
SHA-256 and UTC Daily rule pinned in
`docs/lab/evidence/phase0-30starts-sim9-20261129.json`.

- **724 actual RunScene/Matter episodes** verified independently: 600 candidate
  training episodes (30 × 2 generations × 5 candidates × 2 courses), four
  neutral holdout baselines and 120 frozen-champion blind episodes (30 × 4).
- **Only 9/30 (30%) independent starts passed**, far below the preregistered
  **27/30 (90%)** reliability threshold. This is a **FAILED Phase 0 robustness
  gate**. The result must remain negative even though one start performed well.
- Median distance gain on four new courses: **+5.102 m**. Mean gain +21.403 m
  is inflated by winners. Range **−46.489 m to +99.311 m** across starts;
  20/30 positive mean distance, 10/30 regressions, six starts with additional
  crashes compared with the fixed neutral policy.
- Browser training elapsed (CT223, not weak hardware): **median ≈12 s,
  p90 ≈13 s per start**; measured across the two training generations.
  This is not a measured under-60-second first player learning milestone.
- The chosen population, thresholds and fresh holdouts were committed **before
  evaluating the new courses**. The new evidence is now disclosed and must not
  be reused as *blind* on the next algorithm or fitness revision.

The independent verifier recomputes every candidate's generated weights,
training run fitness, training-selected champion, hidden-course outcomes,
complete count and summary from the raw receipt, plus original source SHA.
It deliberately accepts a correctly computed **FAIL** as valid research.

```sh
node tools/lab/spike/verify-robustness-evidence.mjs docs/lab/evidence/phase0-30starts-sim9-20261129.json
npm test -- --runInBand tests/lab/phase0-robustness.test.js tests/lab/phase0-robustness-evidence.test.js
```

### Decision

**Do not lock the 27-weight policy, sell an AI learning promise or build out
Phase 3 Lab architecture on these results.** Next experiment should address
initialization/fitness reliability and failure modes under the same strict
course-separation rule. Compare a preregistered, independently initialized
MLP/ES/search approach against linear evolution at equal real-physics budgets,
with 30 new population seeds and new, unseen courses. Then recheck visual
riding quality and first-milestone time on actual Chromebook-class hardware.
The #516 single-run 29/30-course gain and #521/#522 visual champion witnesses
remain factual, but they do **not** establish reliable learning across
training starts.
