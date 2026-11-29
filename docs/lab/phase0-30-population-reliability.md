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

**Status:** evidence/reproduction results below once collected. Keep P0 #454 and #24 **OPEN** until independent human-visible learning, meaningful survival, hardware feasibility and owner-accepted algorithm/frequency/fitness/ABI.

**Authorship/provenance:** Gal Friday's experiment design and measurement, not new owner approval. Real source/test results belong to a specific Git commit and UTC ruleset.
