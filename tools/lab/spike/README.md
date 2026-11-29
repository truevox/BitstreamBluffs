# DISPOSABLE Phase 0: can a sledding idiot actually learn?

Owner-approved Lab MVP v2 requires **proof of genuine learning before the
production trainer, model ABI, persistence, economy or full UI are built**.
These scripts create no game assets, rewards, Verified scores, hero copy or
player-facing training. The existing authoritative `RunScene`, content and
Phaser Matter 0.20 fork run inside the compiled QA-only Chromium shell. The
only additive non-spike change is the `experimentalPad(scene,tick)` injection
hook in `tools/lab/qa-real-physics-runner.mjs`; normal QA and production
source physics paths remain intact.

## Initial real-physics experiment (2026-11-28 local / 2026-11-29 UTC)

- **Preliminary probe**: three visible course seeds and one exploratory seed
  showed that the hazard position/speed observation has a real consequence.
  The starting controller was hand-selected by this probe; it was not learned.
- **Actual search**: 3 generations x 8 candidate linear hop-threshold
  controllers x 4 training course seeds, with a deterministic seeded mutation
  schedule. An additional 4 training baseline episodes and 4 never-hop baseline
  episodes make **104 genuine training episodes**. The winner is frozen
  *before* the first of 12 held-out episodes (winner, reference, never-hop on
  4 entirely new seeds); **116 episodes total**. One episode is a fresh
  `RunScene` + Matter world with scripted action edges, 2,400 simulation ticks
  maximum (20 simulated seconds). The fitness is mean physical distance, not
  the player's score, purchases, or any simulated/TAS demonstration.
- **Training**: hand-selected reference mean 428.994 m; best evolved mean
  429.422 m (+0.428 m). This is trivial improvement.
- **Fresh held-out**: reference 442.808 m; evolved 442.683 m
  (**-0.125 m**, a regression). Never-hop 316.926 m, four crashes; the
  hand-selected reference survived all four. That is evidence that reacting
  to actual hazards matters, NOT that evolution learned a better response.
- **Clock provenance correction:** the first run inadvertently read the
  real current UTC day from `DailyPatch`. At 2026-11-29 UTC this was the
  `featherweight` rule. The original `e118eefa` evidence remains in Git history
  as an explicitly INVALID source-only reproduction: it did not pin the
  calendar rule and must not be treated as the definitive saved experiment. The fixed
  test adapter now pins November 28 UTC for legacy #491 goldens, and all
  Phase 0 experiments explicitly pin November 29 UTC. New evidence is rerun
  from a clean pinned-source commit, rather than blessing drifted hashes.
- **Definitive source-pinned evidence:** `tools/lab/spike/evidence/sim9-linear-evolution-UTC-2026-11-29-pinned.json`, exactly reproducible from
  clean source commit `c34ccc2f` (same 116 raw outcomes), with the UTC rule
  explicitly recorded.
- **Verdict:** **Phase 0 learning gate FAILS**. No ABI, optimizer, campaign,
  commercial two-minute milestone or human-data training claim is approved.
  This is a narrow four-seed experiment, not statistical significance.

Reproduce locally on Linux with installed Chromium and Node 22:

```
node --test tools/lab/spike/contract.test.mjs
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/quick-probe.mjs
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/evolve.mjs --out /tmp/phase0.json
```

The CLI supports `--generations` (1–6), `--population` (4–16), `--ticks`
(600–3600), `--hz` (15/30/60), and `--out`. The seed lists are hardcoded to
prevent accidental peeking/relabeling within a run. **Once a held-out course
has been inspected, it cannot serve as blind hold-out in the next iteration.**
Each later experiment needs a preregistered, fresh seed split.

## Next experiment, before productizing

Fix the objective and policy hypothesis, not the CI harness: choose a course
and fitness that rewards an actual visible milestone (crossing first hazard,
landing stably, surviving), while explicitly penalizing stillness/trick spam.
Then bake off equal simulation budgets for (a) linear + mutation, (b) small
fixed network + elitist evolution, (c) diagonal Gaussian ES, with random
search and an independent heuristic as baselines. Test at 15/30/60 Hz;
evaluate held-out courses *once after winner selection*; run 30 independent
population seeds and measure median/p90 time. **Build a developer-only
rendered champion replay viewer** so Marvin can judge whether it looks like
learning. Do not import synthetic training runs as player demonstrations.

Any candidate with a tiny/training-only gain must remain an experiment. The
owner's commercial and critical success goal takes priority over premature
engineering closure.
