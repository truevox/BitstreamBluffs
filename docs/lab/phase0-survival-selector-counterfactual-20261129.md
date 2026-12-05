# P0 #24 — Preregistered crash-first champion-selection counterfactual

**Preregistration: 2026-11-29, BEFORE running any new blind course in this experiment.** The script, selector, novel seed generation, candidate source, thresholds and negative-outcome acceptance are committed *before* opening new heldout results. This is a disposable Phase-0 developer experiment, NOT a shippable learner, an approved final trainer/model ABI or a promise of a two-minute player-visible improvement.

## Why run this study?

Merged #529 trained 30 truly independent starts of the 27-weight linear Hop/Push/Tilt controller using **64 real Matter training episodes per start**. Only **8/30** met the >=10m, >=3/4 newly blinded courses, no-extra-crashes criterion. Among 18 starts that passed the distance and course-win conditions, 10 introduced extra crashes on their unseen courses. Existing `fitness()` subtracts at most 90m for crashes, or 25% of distance, so an episode with a large ride before crashing can still beat a fully surviving candidate. Merely increasing the training budget did NOT fix reliable survival.

A natural hypothesis: do not discard an intact 64-episode population, but use the measured TRAINING crash data to choose a more survivable final-generation candidate. **This hypothesis was inspired by looking at #529's already-public outcomes**; therefore this is exploratory, NOT a pristine preregistration independent of #529. However, the next *new* holdout courses remain sealed until both the original and alternative champions have been selected and frozen.

## Locked intervention and controls

From the full source-verified [#529 raw 30-start receipt](evidence/phase0-matched64-20261129.json.gz), use only the final generation's eight ORIGINAL weight vectors and their four measured training episodes for each start:

1. **Original control:** the unmodified #529 final frozen champion selected by highest average training `fitness`.
2. **One candidate intervention:** choose the candidate with *fewest training crashes* (0 wins over 1, 1 over 2, etc.) across its existing four training courses; break ties by highest existing mean training fitness; break further ties by lowest original candidate index. There are no additional episodes or candidate mutations, and gen1 selection remains unchanged.
3. Keep the scripted neutral policy identical to #529. Both champion versions and the scripted baseline execute the **same four new courses**, all with actual compiled Chromium RunScene/Matter, standard fixed stock equipment, UTC Daily QA pinned November 29, SIM_REVISION=9, 1200 ticks/episode. No proxy/synthetic physics, TAS/human demonstrations, equipment upgrades or source changes.
4. Freeze all **30** original and alternative selected candidate weights BEFORE the first new blind course. A complete experiment evaluates **4 new neutral + (30 starts × 4 original) + (30 starts × 4 alternative) = 244** fresh real Matter episodes, with all causal witness strings, fatal crashes, distance, score, executed ticks, and seed recorded.
5. The same **per-start** threshold as #529 is used for each selector separately: mean paired distance improvement >=10m, >=3 of 4 matched heldout courses positive, and no more crashes than the neutral baseline. **Target >=27/30 starts pass**. A negative result is an acceptable experiment, not a reason to modify the algorithm and silently rerun the same holdout set.
6. Count every start including unchanged selections; also compare the paired original and crash-first policy **directly** on the same fresh courses. Report both pass counts, mean/median distance deltas, survival/crash totals, rescued and broken starts. Do NOT report a 90% player learning rate from one CI passing. Same-genome repeat on the same course MUST reproduce identical causal outputs; divergence invalidates the experiment.

**Important limitation:** This only tests whether a safer *final selection* repairs some failures, not whether an optimizer learns useful skills more often. The original generation-2 candidates were bred from a generation-1 champion chosen by the OLD fitness. Fixing generational survival pressure or longer trajectories could require new actual training and new, disjoint course cohorts. If crash-first merely chooses the scripted baseline and sacrifices distance, that failure must be reported too.

## Proof and evidence sources

- Fully read and independently audit the original 2044-episode #529 receipt **against its original Git commit and SHA**; assert uncompressed SHA256 `a2f83dcbb4b101d971cbab2c973f6ede873f39e6d1a0d45272942dfd90cb4202` and unchanged source `e942c051d393807da13f7a79ef041f27972e67fd`.
- New blind seed namespace: `phase0-p0-24-survival-unseen-<sha256("p0-24-fresh-blind-20261129-crashfirst-439f2e5e-v1|holdout|index").slice(0,32)>` for indices 0–3, as locked in `phase0-survival-selector-plan.json`. Distinct from original #529 training and exposed blind namespaces; never train from these or choose thresholds after seeing them.
- Exact new source SHA and Git HEAD pinned before opening blind. Refuse a dirty/uncommitted checkout, file writes into the repository while measuring, stale prior output, duplicate starts, changed candidate scores, malformed causal hashes, or mixed course labels.
- Runner `tools/lab/spike/phase0-survival-selector-run.mjs`. Pure selector `phase0-survival-selector-core.mjs`. Protocol tests `phase0-survival-selector-core.test.mjs`. Full receipt archive, SHA manifest and source-locked evidence verification to be added ONLY AFTER the locked experiment has completed; these later documentation commits must not rewrite the preregistration, except clearly marked addenda.

## Reproduction

```bash
npm ci
node --test tools/lab/spike/phase0-survival-selector-core.test.mjs
# Must run against CLEAN COMMITTED source, with a genuinely new output filename.
CHROMIUM_EXECUTABLE=/usr/bin/chromium node \
  tools/lab/spike/phase0-survival-selector-run.mjs \
  --starts 30 --out /tmp/bsb24-survival-selector-20261129-first.json
```

CI can run `--starts 2` as a **protocol/integrity smoke only**. Its smaller result MUST contain `partial:true` and cannot claim full 30-start reliability or product success. A full 30-start cohort is a separate developer evidence artifact. The browser trial and CI are not physical Chromebook performance measurements. No production `src/`, model ABI/Idle, SIM_REVISION, competitive ranks, entitlements, local player files, or monetization are changed by this experiment.

## Product gate remains open

Even if crash-first selection looks better, show an actual rider learning live over a compelling run duration (20–60s), demonstrate trainer reliability across independent *new* starts, and time to improvement on a real weak Chromebook before choosing trainer/ABI or building Guided Lab UX. That is the owner-approved Phase-0 sequencing at [[projects/truevox-bitstreambluffs/evolution-mode/lab-mvp-slice-plan-v2]]; #24, #454 and #529 remain open until properly accepted.

---

## Result addendum — 2026-11-29, **AFTER** sealed preregistration and measurement

The source-clean locked experiment `37d1b786ccbc44012a6de6d8c806f5f119e55ffc` completed **all 244 genuine compiled Phaser/Matter episodes** and **255,094 executed physics ticks**, source-files SHA256 `cbbb03632031f6b707eff29879e8221ef05584f8cdefad24cc59fc88bc0cb257`. Full raw receipts including the original and alternative model weights, every new course seed, distances, crashes, causal witness and explicit unfavourable outcomes are archived at [`evidence/phase0-survival-selector-20261129.json.gz`](evidence/phase0-survival-selector-20261129.json.gz). Uncompressed JSON SHA256 `f8725ce33b2c8d0d7bbfcdeb879cf20f2d111ad3f1b9d9ee423cf82ba616e031`; gzip SHA256 `dfa7c97c8111a89b2bc1d1b303930ac28408ebb91443a70e7dce157c30a994f1`. A separate audit recomputes the receipt from immutable original #529 source and checks the entire result against the preregistration.

| Metric on **four newly blinded 1200-tick courses** per start | Original #529 fitness selector | Crash-first final selector |
|---|---:|---:|
| 30 independent already-trained populations meeting original 3-part gate | **5 / 30** | **5 / 30** |
| Mean distance gain versus paired neutral baseline | **+45.526m** | **+26.184m** |
| Median distance gain | +46.355m | +37.731m |
| Populations with positive mean distance gain | 30 / 30 | 23 / 30 |
| Total fatal crashes in candidate runs (120 episodes each) | **57** | **48** |
| Total crashes ABOVE same neutral baseline count | +27 | +18 |
| Candidate selections actually changed | — | 10 / 30 |
| Previously unsuccessful populations rescued | — | 2 |
| Previously successful populations broken | — | 2 |
| Meets proposed >=27/30 (90%) independent-start gate | **NO** | **NO** |

The crash-first selector produced **nine fewer observed fatal crashes** in paired policy evaluations, but **no gain in passed populations**, a **19.342m reduction** in mean distance gain, and 2 original wins lost for 2 new wins. On multiple changed starts the selector fell back to a low-performing near-neutral candidate, exposing the selection-only tradeoff; 20 unchanged starts reproduced *exactly matching* causal witness/distance/crash data on the same courses. **Do not ship or adopt crash-first selection as the trainer default.**

Caveats: This is a **comparison of selectors applied to the SAME 30 trained candidate grids**, not 30 fresh retrainings after the intervention. It tests 10s simulated stock scenarios, not 20–60s survival, genuine in-run learning, physical low-end Chromebook throughput, or player enjoyment. Do NOT pool its new 5/30 score with #529's earlier 8/30, because the two tests used **different unseen course cohorts**. Because the hypothesis was motivated by already disclosed #529 failures, this is exploratory evidence, not an independent causal validation of a newly invented trainer.

**Next research direction — proposal, not approval or measured improvement:** redesign the *training/selection objective and scenario curriculum together* to penalize future hazard prediction failures, early catastrophic crashes, and fragile near-hazard behavior **during** candidate evolution, while bounding distance regression; preregister a genuinely fresh course cohort at 20–60s and compare against the 27-weight baseline under equal real physics budgets. Do not tune against these now-exposed heldouts, manufacture visual improvement, lock the ABI or grant AI progression rewards.
