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

## Explicit limitations and product gate

The QA runner uses inert presentation stubs and short episodes, not a finished worker trainer, not 300-second uninterrupted survival, not an in-game rendered champion/ghost viewer, and not a low-end Chromebook. Some policies may improve only through simplistic timing or input rules rather than generalizable sled skill. These results require independent reproducible follow-up with 30 population seeds, diverse biomes and course difficulty, exploit audits, consistent physics across worker/browser, genuine visible champion replay, and actual physical Chromebook/user testing before any 2-minute player experience claim. Do not lock the model ABI or release AlphaBluffs just because this QA gate is green.
