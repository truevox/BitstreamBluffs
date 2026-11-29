# Bitstream Bluffs #24 — Phase 0 disposable real-physics learning spike

**Status: developer-only experiment; Phase 0 learning gate NOT MET.** This is deliberately separate from the game/PWA and is **not the final brain ABI**. It follows the owner-approved v2 plan `docs/engineering/LAB-MVP-SLICE-PLAN.md`: prove genuine learning and watch a champion before locking model, fitness or observation contracts. Nothing here is player-facing, licensed, rewarded or deployed to Autopilot.

## What genuinely runs

`test-real-browser.mjs` compiles a private Vite QA page with **the existing RunScene, Matter and real game terrain/hazard generation**, not synthetic physics. An experimental-only callback on `tools/lab/qa-real-physics-runner.mjs` supplies inputs to the same `RunScene.inputRouter`. The original `neutral` / `tricks` code paths are not changed by this hook. The **existing pinned golden was already stale** in an unmodified main worktree (see below); do not confuse this test with a green #122 witness. Both rendering-on and rendering-off are checked against identical model inputs on an actual fixed course.

The provisional policy observes ten bounded local features (velocity, grounded, slope/angle, angular speed, height, up-to-220px nearby loaded ground hazard, prior hop, bias). It emits bounded tilt, `push`, and single-tick `pressed.hop` with a cooldown. The genotype is **20 finite linear weights**, a disposable implementation candidate, **not** the saved versioned model ABI. Seeded mutation and elitist selection compare actual progress and crash penalties; training candidates within each generation get identical seeds, rotating between generations. The initial champion and final champion are evaluated only after selection on identical disjoint held-out seeds. AI-generated demonstrations are never replayed or used as training examples; this is fitness evaluation from game outcomes, not model distillation. No official game Score, Verified, Bits, Shards, Daily, purchases or human progress are emitted.

The real physics runner records actual distance, crash/tick state, real issued actions and causal checkpoint fingerprints. A small trace of real positions and angles is captured for later viewer work, **not** yet a player-visible rendered champion replay. Do not claim a successful guided run or Phase 0 gate from its presence.

## To reproduce

```bash
npm test -- --runInBand tests/lab/phase0-spike-evidence.test.js
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/test-real-browser.mjs --out /tmp/bb-phase0.json
```

The fixed experiment currently evaluates 2 generations x 4 candidate policies x 2 shared training seeds, plus each champion over 3 unseen seeds = **22 real-game episodes**, 30 simulated seconds maximum per episode. The test requires at least one genuine Hop press, distinguishable physical outcomes, real trace samples, no JavaScript exceptions, a deterministic training/heldout split, and render-on/off causal parity for the final policy. A failed learning result does **not** fail QA: it is reported explicitly as an unmet separate product gate.

## First measured result and immediate limitation

The uncalibrated candidate initially detected nearby crash hazards but issued **zero Hop presses**; it was not a valid bake-off. After lowering the *experimental* activation threshold, generation candidates executed real hops (up to three in the tested episodes) and produced measurably different distances/crashes. The latest sampled local experiment yielded an apparent **+0.102 fitness-point held-out difference**, correctly reported as **`inconclusive-no-credible-generalization`**. This is not evidence of improved AI skill or an approved default Hop timing. A model's initial and final policies may remain similar or regress.

## Phase 0 follow-up requirements, not claimed done

- Compare linear mutation vs random search vs small fixed MLP/CEM at **equal actual physics-step budgets**, with stable independently selected course seeds. Use 15/30/60Hz control decisions at equal compute and try several genuine fitness candidates; test their idle/crawl/trick/ceiling exploits.
- Demonstrate a credible measured milestone over **30 population seeds and separate held-out courses**, not one lucky three-seed result. Report median/p90 milestone time, no forced victory and no fitness overfitting.
- Build the **actual rendered RunScene** champion replay viewer (Gen 1 vs Gen N) and get owner review *before* locking the observation/action/model ABI or starting the production architecture.
- Benchmark weak Chromebook hardware and Electron only after the Phase 0 learning gate, per the approved phase sequence. No claim that a Chromebox achieves a skill improvement within two minutes.

**Provenance:** Implementation and threshold are Gal Friday engineering experiments dated 2026-11-28, not owner-approved ABI or gameplay rules. The owner explicitly authorized Phase 0-first ordering in the latest Lab MVP plan. [skip netlify]

## Independent upstream #122 blocker (not caused by this spike)

Before this branch, the unchanged main at `6f096cce` fails **3/3 Node pinned worker witnesses**, and its compiled Chromium QA also fails the same pinned witness (both platforms agree on the new causal fingerprints, but not on the old reference). E.g. `PHYSICS-WORKER-BASE` tick 120 expected `xxh32x2:a14e9d0fc14b12ee`, Node and browser actual `xxh32x2:62be8ea828361625`. Logged to [#122](https://github.com/truevox/BitstreamBluffs/issues/122). **Do not re-pin that baseline in this PR without source-aware review.** The Phase-0 spike's own same-source render-on/off policy parity does pass. Existing golden compatibility is *not* certified by this work.

## Exact-source recorded evidence, November 28

The clean tree at `ea930c128fa14b580d82e60c3f5e1dc3bf07e352` produced the [40 KB raw real-physics report](evidence/phase0-linear-real-matter-sim9-20261128.json). It records **22 genuine Matter episodes, 52,740 executed physics steps and 23 issued Hop presses across the training candidates** (actions are observed, not simulated counters). On the test host the experiment itself ran in **~7.5 seconds** excluding the Vite/Chromium setup. The initial champion's three withheld-course mean was **435.394 fitness points** and the final champion's was **435.496** (delta **+0.102**, threshold not met). This is **not convincing learning**. Exact policy weights, all individual course results, causal samples and observed input counts are retained for critique; none should be treated as owner-approved defaults.
