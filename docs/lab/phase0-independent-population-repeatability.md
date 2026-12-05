# #454 Phase 0: repeatability across independent initial populations

**Status:** Developer experiment, NOT a shippable Evolution Lab, model ABI or 2-minute milestone. An isolated promising frozen brain on 30 *courses* is not proof that 30 fresh *training populations* reliably learn. This slice explicitly distinguishes those two dimensions.

## Objective and preregistration — November 29, 2026 (before running)

The existing #516 report trained **one population** of 27-weight push/hop/tilt controllers, compared a frozen winner against a scripted baseline on 30 unseen real RunScene/Matter courses, and reported +15.4694m mean distance. That is an honest but narrow observation, not an independent initialization study. The #521/#522 viewer displays real Phaser scenes, but the displayed candidates were already evaluated.

The new `tools/lab/spike/linear27-repeatability.mjs` trains **N independent seeded populations**. Every population contains a fixed baseline control and **seed-diversified initial competitors**; it uses its OWN training seeds, freezes its winner before any holdout result, evaluates the frozen winner and a scripted comparator on different NEW holdout seeds, and writes *every* population receipt, including failures. No adaptation to heldout fitness, no human-play demo training, no rewards or ranked publication. It uses the existing real Phaser/Matter engine, not a synthetic alternative.

**Preregistered local pilot** (DO NOT optimize or change seeds after seeing results):

```bash
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/linear27-repeatability.mjs \
  --runs 3 --generations 2 --population 5 --train 2 --holdout 4 --ticks 900 \
  --seed p0-repeatability-pilot-20261129-first \
  --out /tmp/bsb454-repeatability-pilot-20261129-first
```

This totals **90 actual RunScene episodes**: 3 independent populations × [2 scripted baseline training episodes + (2 generations × 5 candidates × 2 common training courses = 20) + (2 × 4 untouched heldout courses = 8)]. Episodes are at most 900 simulated 120Hz ticks (~7.5 seconds); lower than the previous 1200-tick/30-course demonstration. Three populations is only a *pipeline pilot*, NOT the owner-proposed 90% successful 30-population benchmark or the 60-second visible learning goal.

**Proposed later full gate** (expensive; use only after owner budget/hardware choice): `--runs 30 --generations 2 --population 8 --train 4 --holdout 30 --ticks 1200`; 30 × (4 + 64 + 60) = 3,840 actual episodes, within bounded runner max 6,000. The population rate target of 90% was an initial Phase-2 proposal in LAB-MVP-SLICE-PLAN v2, not a guarantee or locked owner acceptance criterion. A passed CI run proves audit protocol; *each real learning verdict is allowed to be negative*.

## Integrity gates

- Source **must be clean/committed before starting**, and unchanged during training. Each native browser trial binds full 40-char source commit, SIM_REVISION, UTC Daily QA rule date 2026-11-29, source-file SHA-256 and a nonempty causal checkpoint witness.
- Each population has its own independent initial mutation random stream and unique, disjoint training and holdout course names. A fixed baseline genome is retained for controlled comparison. Each run uses exactly the same episode count/ticks, avoiding budget advantages.
- A pure offline audit **recomputes** each run's episode fitness, candidate selection, training winner, frozen heldout policy, heldout gains, crash counts and threshold verdict from individual recorded trials. Repeated seeds, mixed source, missing runs, mismatched models, sourceDirty, manipulated heldout results and browser failures invalidate the entire suite.
- Outputs are **outside the repo**, never where `git status` could become dirty mid-experiment. Every raw `population-NNN.json` is retained; summary manifest includes per-file SHA-256 and every success/failure, not a selectively favorable sample. Local/CI artifacts are QA-only; no import to SaveStore, Lab checkpoints, player rewards or Steam.
- A positive heldout verdict means mean distance gain at least max(5m, 1% of baseline) and improvement on ≥60% of paired heldout courses. Failure is recorded, not retrained after peeking. The overall `meetsProvisionalPopulationRate90pct` flag **cannot be true for fewer than 30 training populations**.
- Wall clock includes browser startup, training AND hidden-course evaluation; it is **not** the time to first visible learning in a game, and does not prove a ~2-minute first-time experience or actual Chromebook speed.

## Real-world gates still open

Physical low-end Chromebook (Kompanio class) measurement, visual proof Marv watched actual online training evolve, 30 independent full-budget populations over difficult heterogeneous biomes, unknown human-player usability and repeat training desirability. Phase-0 algorithm/fitness/ABI selection is not approved; dev evidence does not authorize shipping or account/Verified/Shard/economy integration. Source: `docs/engineering/LAB-MVP-SLICE-PLAN.md` v2.

## Reproduction and verification

The pilot runs the new CLI on a source-clean checkout, with `CHROMIUM_EXECUTABLE=/usr/bin/chromium` for locally installed Chromium. The CLI refuses output directories inside the git checkout, nonempty output folders, huge budgets, dirty source, mismatched source hashes, missing raw trials, reused heldout seeds or tampered verdicts. CI runs a smaller **2-population genuine Phaser/Matter** smoke; test assertions do not require a positive gain and print explicit observed results. Verify unit gates via:

```bash
npm ci
npm test -- --runInBand tests/lab/phase0-repeatability-audit.test.js \
  tests/lab/phase0-linear27-evidence.test.js tests/lab/phase0-linear27-bakeoff.test.js
node tools/ruleset/build-ruleset.mjs --check
node tools/ruleset/build-ruleset.mjs --check-identity
```

Historical frozen #516 source evidence remains bound to **the original git commit** via `git show`, not a mutable current working tree. `--diversify-init` defaults to false in `linear27-train.mjs`, so historical benchmark behavior is unchanged unless the new repeatability runner explicitly enables it. The old result is not rewritten to suit new experiments.

## Preregistered real pilot: result (November 29, 2026)

**Completed after preregistration above, using exact clean source** `e3218734ad5e0d74a620379842ebed4cb1560e44`, SHA-256 `3d1b1e8d37c74ba2ceb44c77229d572422626920501ca4113654a19e1877d669` over the four causal source files. Raw receipts, SHA-256 manifest and source-pinned reproducibility unit test are archived at [`evidence/phase0-independent-populations-20261129/`](evidence/phase0-independent-populations-20261129/). No population omitted or manually retrained after viewing its heldout result.

| Fresh independent population | Heldout mean gain vs paired scripted baseline | Verifiable provisional verdict |
|---|---:|---|
| 001 | +0.468 m | **No convincing heldout gain** |
| 002 | +6.266 m | **Heldout gain observed** |
| 003 | **−29.653 m** | **Heldout regression** |
| **All 3 (90 real episodes)** | **−7.640 m** mean; +0.468 m median | **Only 1/3 passes** |

No crashes in the tested 900-tick heldouts; this was a **distance/fitness** regression, not a crash-rate improvement. Each training population used distinct seeded initial competitors, 2 gens × 5 candidates × 2 shared training courses, then paired scripted and frozen-brain evaluations on **4 unique previously untouched heldout courses**. They did not all ride one common course set; each within-population comparison is paired, and the three population outcomes are independently seeded.

This **does not overwrite or falsify** the separate #516 observation (+15.469 m over 30 different courses after one chosen training population at 1,200 ticks). It does prove the *reliability question is still unanswered* and the short-horizon result can fail catastrophically under different seeded training starts. The present mean is negative; never market this as dependable learning. Sample N=3, holdout courses=4 per population, 900-tick horizon, desktop/CI host, so there is no defensible 90% success claim, statistically estimated population success, 2-minute first-time player milestone or low-end Chromebook performance claim.

**Follow-up hypothesis, not an approved or measured outcome:** improve the fitness/survival incentives or compare other simple controllers at equal 30-seed budgets, but **preregister new independent seeds/holdouts BEFORE the next experiment**. Do not reuse these now-seen pilot course results for train-time optimization. Marv's Phase-0 viewer gate and physical weak-Chromebook timing remain separate.
