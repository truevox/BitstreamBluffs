# #122 / #134 — Actual RunScene/Matter physics in a browser Worker (QA only)

The first browser-Worker physics bridge now runs **the actual production
`src/scenes/RunScene.js`**, `src/systems/TerrainGenerator.js`, the complete
content loaded by `src/data/index.js`, and **Phaser's original Matter 0.20
CustomMain fork**, rather than the previous #134 synthetic Rng scoring probe.
It uses an inert Phaser *presentation* adapter matched to the already-proven
`tests/replay/headlessRun.js` harness. The alias is applied only during this
purpose-built QA bundle: production Phaser imports and gameplay boot are
unchanged. The same `qa-real-physics-runner.mjs` is executed by the browser
main thread and inside an actual compiled browser module Worker. No divergent
simulation implementation or separate movement/terrain/score rules exist.

Three pinned, stable seeded witnesses are in `qa-real-physics-golden.json`:
base (420 ticks), trick controls and biome mask 3 (420 ticks), and Vertigo
biome mask 1024 (crashes after 618 ticks). At 120-tick checkpoints the
production causal fingerprint for each subsystem is compared between the
main thread and Worker; score, tick, crash outcome, distance and original
GhostRecorder fingerprint witnesses must match. Both are also checked against
the pinned combined fingerprints and score. The **independent existing Jest
headless harness** runs the same policies using real RunScene/Matter on Node
and checks the pinned golden. Workers are terminated after every case; a
fresh worker repeats the seed without drift; oversized input is refused.
No production source, SIM_REVISION, game version, scoreboard, rewards, save
schema or player-facing screen is altered.

Run locally:

```
npm test -- --runInBand tests/replay/real-runscene-worker-golden.test.js
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/test-physics-worker-browser.mjs
```

The permanent exact-head `real-runscene-worker-physics-qa.yml` installs
Chromium in CI and runs **both** the Node golden and the real compiled
browser/Worker equivalence. The build uses `configFile:false` and an exact
`/^phaser$/` Vite alias to `tools/lab/qa-real-physics-fake-phaser.mjs`;
Phaser's Matter fork is imported by its original package path. These QA
entrypoints are not present in production routes, and do not load the actual
Phaser renderer or any live platform/ad/ownership SDK.

**Limitations and release gate:** this is genuine physics inside a Worker,
NOT yet a generally reusable production SimWorld API or actual AI training.
It has an inert rendering shell and runs the same short scripted human-like
inputs; it has not run 300-second certified traces, all collision/biome
transitions inside workers, representative trained policies, background-tab
and real Chromebook CPU/memory measurement, or public attestation. The
worker does not yet execute inside #453's governed production-style pool or
attach to player-facing Lab controls. Worker input/output are QA diagnostics,
not training proof, score/Verified attribution, entitlement or a trust token.
Until all remaining #122/#134/#24 acceptance gates are satisfied, neither
player progression nor learning must consume these QA records.

## 2026-11-30 cumulative 300-second real-Worker extension

The compiled Chromium QA now extends the native renderless 300-second
aggregate workload to the **same production RunScene/Matter module running
inside genuine module Workers**, paired episode-by-episode against the browser
main-thread reference. Across fresh deterministic scenes it completed exactly
**36,000 advancing 120 Hz ticks (300 simulated seconds) in 43 episodes**, with
28 natural crash terminations/restarts, **292 causal subsystem checkpoints**
and 141 **observable** GhostRecorder checkpoints on surviving episodes. It exercised base, each of the 11 known
biome bits independently, and the all-known-bits mask (`0x7ff`), alternating
both existing neutral and trick input policies. Every Worker report matched
its main-thread counterpart byte-for-byte, including every checkpoint
subsystem fingerprint and final tick/crash/score/distance. In the original
PR #591 milestone, crash-ending recorder receipts were explicitly reported
as unobserved because the source-pinned QA runner reads `scene.ghostRecorder`
after production Game Over clears that scene reference. The follow-up
non-mutating recorder adapter and its new exact-head gate are documented
below; they now reconcile all 28 crash-ending receipts rather than treating
missing references as zero-error. The original three pinned golden witnesses
and 1/2/4 Worker throughput test still run in the original browser gate.

This is **aggregate episode exposure**, not one uninterrupted 300-second
ride: 28 episodes ended in their genuine game-over state and the next episode
started from a fresh seed. It is also a QA-only inert Phaser presentation
shell, not a production SimWorld API, training pool, physical Chromebook,
background-tab responsiveness, per-worker memory or thermal measurement.
No crash is hidden, no episode is counted after death, and no AI/TAS/player
training attribution is created. The source SHA is printed with the result;
CI checks out and verifies the exact triggering PR head before running it.
The standalone CLI also rejects an uncommitted/untracked working tree before
building (a dirty tree cannot be honestly represented by git rev-parse HEAD).
Its Node-level 9-minute watchdog exits 124 if the synchronous browser main
evaluation hangs before the per-Worker timeout is armed. Neither is a physics
or recorder fix. Future complete crash-recorder proof must either capture the
original recorder before Game Over with reviewed source updates and audited
re-captures of any source-pinned Phase 0 evidence, or use an independently
reviewed non-mutating diagnostic adapter. This milestone does **not** close #122.

## 2026-11-29 UTC-day regression fix

The first #491 QA witnesses were collected on 2026-11-28 UTC, when the
RunScene fallback non-Daily rule was `heavyPackets` (+25% gravity). On
2026-11-29 UTC the rule becomes `featherweight` (-20% gravity): the unpinned
Node golden began reporting new fingerprints and completely different crash
outcomes even though no physics source changed. This is expected gameplay
behavior, but it is **invalid for an invariant QA golden**. The QA-only
`qa-real-physics-clock.mjs` now temporarily supplies the exact 2026-11-28
Daily rule to the production RunScene **only during scene.create()**, then
restores the original `DailyPatch.getDailyInfo` method. Explicit date calls
are preserved and all production code remains unmodified. Browser main thread
and Worker use the same pin; the independent Jest harness uses the same
scoped adapter. Never regenerate goldens to hide UTC-day changes. Phase 0
spikes separately pin their observed UTC day in their evidence.

## 2026-11-30 crash-ending GhostRecorder receipt recovery

A separate QA-only adapter now closes the **crash-recorder observability gap**
without editing or re-pinning `tools/lab/qa-real-physics-runner.mjs`, which is
part of the historical Phase-0 legal-action source witness. The adapter wraps
the existing production `RunScene.prototype._saveGhostTape` method, retains
the actual `GhostRecorder` object before the production method clears
`scene.ghostRecorder`, invokes the original method unchanged, and reads the
finished tape from the same scene's `REG.LAST_GHOST_TAPE`. It then fails closed
unless the recorder's zero-error fingerprints reconcile one-for-one with the
finished tape's native checkpoint ticks and `endTick`.

The new compiled Chromium gate reruns the **same** 36,000-tick / 43-episode
main-thread-versus-real-Worker workload and compares the complete deterministic
finished-tape payload (header fields, input rows, sled checkpoints and trace)
as well as causal fingerprints and terminal outcomes. Volatile run IDs and
wall-clock timestamps are intentionally excluded from equality. Exact local
compiled-browser result: **36,000 ticks / 300 aggregate simulated
seconds; 43 episodes; 28 natural crashes; 28/28 crash tapes finalized and
matched; zero unobserved crash recorders; 292 causal checkpoints; 292 recorder
fingerprints; 151 crash-tape checkpoints; 953 tape input rows; 75,744 base64
trace characters; all 13 biome masks and both input policies**. Every main
thread result matched its genuine Worker result, including the full finished
tape. The 15 non-crash episodes retained their live recorder evidence and were
not falsely marked as finalized tapes.

The adapter's focused Jest suite is **6/6 PASS**, including deliberate missing-
tape failure, future-field preservation, and restoration of the original
method after exceptions. The adapter also reconciles each recorder fingerprint
against the independent episode causal checkpoint and verifies the tape score
and floored distance against the production RunRecord rounding contract. The
existing real-RunScene worker golden and native 300-second render-on/off
aggregate suites also pass (**10/10 tests across 3 suites**); production build,
ruleset source tripwire, build identity and `git diff --check` pass. The new
`real-runscene-crash-recorder-evidence-qa.yml` repeats the focused test and full
Chromium/Worker aggregate at the exact triggering head. This is a test-only
QA/evidence correction: no production gameplay, score/Metric, physics,
SIM_REVISION, save schema, player version, training authority or rewards were
changed.

**Still not a #122 closure:** the 300 seconds remain aggregate across 43 fresh
RunScene episodes, not one uninterrupted five-minute player ride. Production
SimWorld/trainer-pool integration, actual in-biome transition coverage within
a single ride, low-end Chromebook foreground responsiveness, background-tab
behavior, per-worker memory/thermals and real trained-policy acceptance remain
open. No player AI training is authorized by this evidence.
