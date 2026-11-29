# #454 Phase 0 — disposable linear-policy learning spike

This is a **developer experiment**, not AlphaBluffs and not a shippable neural brain. The owner-approved LAB-MVP-SLICE-PLAN v2 explicitly requires evidence of real learning *before* choosing a permanent model ABI, trainer or guided-run UI.

The earlier #504 three-value hazard-hop parameter sweep had negligible held-out improvement. This independent next slice explores a **learned observation→action controller** using only the production `RunScene`/Matter physics and the existing browser QA harness. No synthetic dynamics, replay distillation, TAS demonstrations or AI-generated demos are used as training data.

## What is actually trained

`tools/lab/spike/linear27-controller.mjs` observes the real current sled's grounded state, speed, slope, near ground-crash hazard, angle relative to terrain, angular velocity and airborne state. A 3-output linear controller chooses Push, edge-triggered Hop (cooldown) and airborne Tilt. The population begins with distinct action strategies, then mutates weights with a fixed PRNG. Same course seeds for all candidates; deterministic index-based ranking. No time-based RNG. The entire scope is restricted to dev tools.

The top performer of each generation is chosen **only** from training courses. The final weights are frozen **before** evaluation on disjoint, unseen held-out courses. Fitness is actual measured distance with a crash penalty; it deliberately ignores game Score so idle tricks/reward exploits do not become fake learning. The report includes individual measured distance, crash, tick, score and real causal-checkpoint witness; no rank, Bits, Shards, Verified, published ghost or player progression is awarded.

## Reproduce

```bash
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/linear27-train.mjs \
  --generations 2 --population 8 --train 4 --holdout 30 --ticks 1200 \
  --seed phase0-independent-v2-20261128 --out /tmp/bsb454-phase0-independent-v2.json
```

The new `lab-phase0-linear27-bakeoff-qa.yml` runs a smaller **real** Chromium experiment on the exact PR commit, validates evidence/provenance and uploads the raw result. CI passing means the measurements are real and the protocol is sound; **it does not mean a policy learned**. Inspect the separate held-out verdict. A provisional meaningful result requires mean gain ≥ max(5 metres, 1% of baseline held-out distance) and improvement on at least 60% of held-out seeds.

## Measured clean-source outcome — November 29 UTC, preliminary

The full 128-episode real-Matter run was repeated from **clean committed source `47b187fee0dc7712e7c6bc93a4dea794a5064134`** using an explicitly pinned **2026-11-29 UTC Daily rule**. Source SHA-256 over runner/controller/client/trainer: `75113fe323b9aa3c84dccd28bb03e078bbc9ab401c1332038659a04e2c0d5e99`. Exact source and per-episode evidence: [`docs/lab/evidence/phase0-linear27-sim9-20261129.json`](evidence/phase0-linear27-sim9-20261129.json); `tests/lab/phase0-linear27-evidence.test.js` recomputes all objective metrics and model-selection provenance.

- **Training**: 2 generations × 8 physically different candidate policy vectors × 4 shared training course seeds (64 candidate episodes); final training champion mean fitness 251.96 versus scripted baseline 234.41.
- **Frozen final champion**: tested once on **30 disjoint held-out course seeds**; mean recorded distance 231.39 m versus scripted stock-input baseline 215.92 m (**+15.47 m**, approximately +7.2%), improved on **29/30** seeds. Crash count 5/30 instead of baseline 8/30. 1 seed slightly regressed.
- **Verdict**: `heldout-gain-observed` against provisional threshold max(5 m, 1% baseline) with ≥60% positive courses. No cherry-picked heldout policy selection, though developer exploration and model design happened before this formal run.
- **Important distinction from other Phase 0 pilots**: merged PR #512's simpler hop-only search and separate draft PR #515 reported **inconclusive or negative** held-out learning. This candidate additionally controls airborne **Tilt** and is evaluated over 1,200 ticks (~10 seconds); it is another search-arm receipt, not a claim that the entire Lab's training algorithm is now selected or the commercial hook is proven.

## Explicit limitations and product gate

The QA runner uses inert presentation stubs and short episodes, not a finished worker trainer, not 300-second uninterrupted survival, not an in-game rendered champion/ghost viewer, and not a low-end Chromebook. Some policies may improve only through simplistic timing or input rules rather than generalizable sled skill. These results require independent reproducible follow-up with 30 population seeds, diverse biomes and course difficulty, exploit audits, consistent physics across worker/browser, genuine visible champion replay, and actual physical Chromebook/user testing before any 2-minute player experience claim. Do not lock the model ABI or release AlphaBluffs just because this QA gate is green.
