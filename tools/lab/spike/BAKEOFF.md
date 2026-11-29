# #24 Phase 0 — real-Matter matched-rollout algorithm pre-bake-off

**Status: exploratory developer-only experiment, NOT proof of learning.** The owner-approved `docs/engineering/LAB-MVP-SLICE-PLAN.md` requires a genuine learning bake-off and actual rendered champion replay before the model/observation/action ABI may be frozen. This artifact compares four candidate *algorithm+architecture* choices but explicitly does **not** yet satisfy the equal **executed** physics-step budget, repeated-population reliability, or player-visible champion acceptance gates.

## Experiment design

Run `CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/bakeoff-real-browser.mjs --out /tmp/bakeoff.json`.

The test compiles a **private** Vite browser page. Every episode invokes the existing QA `runPhysicsEpisode` using actual `RunScene`, current source physics, terrain, Matter and action handling. Daily modifier is pinned to **2026-11-29 UTC** for this experimental cohort; it never modifies game/Daily production logic. No invented terrain/physics, official Score/leaderboard/Verified reward, idle brain, purchase, AI demonstration distillation or human imitation data is involved.

Comparison methods: `(a)` random independent six-weight linear search, `(b)` elitist six-weight linear mutation, `(c)` diagonal-Gaussian elite selection over six weights, `(d)` seeded elitist 6-input/4-hidden/1-output fixed MLP. Each candidate receives the **same bounded visible six-feature observation** and emits the **same one-shot Hop action**. Decision cadence fixed at **30 Hz** here (a 15/30/60Hz bake-off still remains). The existing hand-selected reference and no-hop baselines are evaluated separately.

Two generations × five candidate policies × two identical training course seeds per generation = **20 scheduled training episodes, 48,000 maximum scheduled Matter ticks per method**; 80 total training episodes across four methods. Four disjoint held-out seeds are disclosed only after each method's winner has been frozen, with identical held-out courses plus fixed reference and never-hop baselines, yielding **24 held-out trials**. No held-out result selects the winner or adjusts mutation.

**Fairness warning:** the four methods do NOT get identical *executed* physics steps because crashed episodes stop early. Report both the equal max-scheduled budget and actual ticks. Also, linear elitist and diagonal ES are warm-started from the hand-selected baseline, whereas random linear and the MLP are not. This is an exploratory **algorithm+architecture** comparison, not a method-isolated or compute-fair contest. Do not select a production trainer using this alone.

## Required gates

`node --test tools/lab/spike/bakeoff-core.test.mjs` verifies deterministic bounded candidate generation, real one-tick MLP action edges, no training/heldout course overlap, equal scheduled episodes, frozen selection, no credits/ABI and rejection of forged physics results. The compiled Chromium CI job runs a real 104-episode study and uploads the raw per-seed data. The job passes for experiment **integrity** even if generalization fails; it emits a warning for the learning product gate and unequal executed steps.

A positive four-heldout-course score is at most *exploratory*, never proof of generalization or the 30-independent-population-seed acceptance. A 5%-or-10m display threshold is an **unapproved engineering diagnostic**, not a statistical test. No low-end Chromebook timing, actual rendered champion replay, mentor UI, formal model ABI or player-facing feature is claimed.

## Next steps before Phase 0 acceptance

Use genuinely equal counted physics-step budgets, pretrained/initialization-matched comparisons, and 30 independent population initializations. Compare objective functions that produce visible skill milestones with explicit anti-stall/trick-spam gates, and add 15/30/60Hz cadence. Freeze distinct blind courses only after selection, build an **actual rendered RunScene** Gen 1 vs Gen N champion viewer, and demonstrate a real improvement before moving to Phase 1/productization.

**Provenance:** Gal Friday experimental defaults and direct real-physics observations, November 28, 2026. Owner-approved is only the phase ordering and the objective to show genuine learning; no specific algorithm or thresholds are owner-approved. [skip netlify]
