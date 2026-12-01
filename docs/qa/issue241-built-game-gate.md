# #241 — full compiled-game regression gate against current main

This work is a full completion attempt for the already-open #241, **not** another partial acceptance ticket. Historic #260 and #302 are reference-only drafts pinned to SIM6/SIM7; their earlier 77/77 results are not current-build evidence. The actual current-main `v2.27.0 / SIM_REVISION 9` product is tested independently.

## Root cause and correctness

Phaser's `Container.setPosition(x, y, z, w)` updates the inherited transform `w` coordinate. `Panel` incorrectly stored its layout width in that same property. On a modal transition the renderer's geometry could collapse to a zero-width frame while tests that sample `panel.w` misleadingly passed with zero in-panel samples. The correction stores width in `frameWidth` and uses it in body/frame/tab/brackets/Glow/animated Game Over/Pause coordinates. The shop occlusion test explicitly rejects zero width and requires at least one real in-panel sampled hit coordinate. No Matter, terrain, scoring, inventory, ledger, simTick, profile storage, replay or security semantics are touched.

## Browser gate

The already-existing gate is still `node tools/sim/gate-playthrough.mjs --with-boosts`. It must record **at least 77 actual checks, 77 passed, zero failed/skipped**, from compiled current-source Phaser/Matter Chrome, not stubbed simulations. The historical tested QA corrections have been separately audited and ported: actual active Title/Run scene readiness rather than race-prone sleeps; real two-mode Daily Classic via menu; actual completed Game Over reveal before glyph measurements; W5 geometric panel bounds strictly positive and matching; real simulated ticks rather than 16ms render-step approximations for the 80 px/s boulder; an identical seeded start pose and fixed tick accumulator in the stabilizer trials; live, hazard-audited pre-registered Sky Jellyfish spring placement rather than suppressing collisions. This is **not** a relaxation of the checks or an allowlist; every failure still fails the job.

No version bump or source/ruleset/SIM revision change is justified by this presentation/QA correction. The exact original game build identity and signed replay fixtures remain protected; a separate release/version policy may later include the rendering fix with appropriate source-stamped acceptance.

## CI requirements

The dedicated `.github/workflows/issue241-built-game-77-qa.yml` checks the exact pull-request HEAD, runs focused Game Over/Panel tests, validates the current deterministic identity, builds source-map-free production, and executes **all 77** real Chromium assertions. Existing repository CI gates must also pass before merge. Only after current-main equivalent results, no unaddressed failures, merge into main, and verified original #241 acceptance can #241 be closed. [skip netlify]
