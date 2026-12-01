# P0 #424 — Native active-contact player save/restore gate

**Scope:** test-only acceptance evidence for the **existing** player-facing stock `SUSPEND RUN` / `R RESUME SAVE` path. No new save admission, gameplay, scoring, physics or trust authority. GitHub P0 [#424](https://github.com/truevox/BitstreamBluffs/issues/424) remains **OPEN** for its broader player-facing release criteria. Its parent [#119](https://github.com/truevox/BitstreamBluffs/issues/119) was correctly **CLOSED** after [PR #594](https://github.com/truevox/BitstreamBluffs/pull/594) satisfied both original source-level contact/hazard restore and malformed-snapshot refusal criteria. This QA addition neither reopens #119 nor completes #424.

## What was missing

The existing compiled Pages PWA biome-mask tests physically save a running stock game and resume it once from a cold, offline reopened page; the strict internal production-native API gate also already covers contact/hazard-positive restore and injected rejection paths. However, the *player-facing* persisted PWA one-use UI had not independently asserted that a **live nonzero Matter sled contact manifold** was present at the exact time the original source was physically suspended, then present **byte/numeric-exact on the resumed source tick**.

## New exact-source witness

The existing `tools/savestate-experiment/test-player-suspend-biome-compiled-browser.mjs` accepts **`--contact-matter`**, only with an eligible stock run (never with a denial, an occupied slot or a preexisting READY). It builds the actual minified offline-installable Pages PWA, starts the unchanged stock `RunScene`, and waits until `tick >= 180` with at least one **real active, nonsensor sled/body contact** (`Matter.Engine.pairs.list` / `collision.parentA` or `.parentB`). It deliberately does not synthesize collisions, teleport, step physics by hand, change the input, use a diagnostic restore API or skip the player's storage transaction.

The browser test atomically records a **read-only** exact-source contact witness at that tick, then invokes the ordinary game Pause action and **physically clicks** the production `SUSPEND RUN` hit target. It validates the original source runId/tick/biome mask and durable READY record; closes the source page; turns the browser context offline; opens a **fresh** page under its installed service worker; physically clicks the production `R RESUME SAVE` hit target; and captures the actual resumed `RUN_START` before any subsequent physics tick.

On both sides of that boundary, the test deep-compares: runId, tick, crashed, live terrain chunk count, active nonsensor pair count, **ordered real sled-pair ids and exact contact counts/depths/separations/normals**, and exact sled x/y, angle, velocity and angular velocity. It requires at least one active sled pair and then verifies **120 more authoritative Matter ticks**, no crash, intact GhostRecorder tick, zero recorder errors, finite continued sled pose, exact one-use IDB consumption, second tab showing an empty slot, no browser JS errors or mutating outbound requests. Any mismatch fails CI.

Two native compiled Chromium matrices were independently run locally against stock biome masks **1 and 3**. Both paused at **tick 181** in true physical contact with **2 active nonsensor sled pairs** (2 contact points per pair), restored every captured field exactly at the original tick, resumed to **tick 301**, still alive with the same recorder and zero fingerprint errors, and consumed the original slot once. The current distinct masks yield the same initial sector geometry; this is an **admission/configuration** cross-check, **not** two distinct hazard geometries.

### How to repeat

```sh
node tools/pwa/build-pages-site.mjs / dist-biome-qa
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/savestate-experiment/test-player-suspend-biome-compiled-browser.mjs dist-biome-qa --mask=1 --contact-matter
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/savestate-experiment/test-player-suspend-biome-compiled-browser.mjs dist-biome-qa --mask=3 --contact-matter
```

The existing exact-head [compiled biome workflow](../../.github/workflows/compiled-savestate-biome-qa.yml) now requires both contact-positive cases, in addition to its established stock cold-offline, forbidden upgraded/magnet/Kodiak and occupied-slot safety cases. The existing `--deny`, `--preexisting-ready` and `--occupied-stock` flags remain unchanged and cannot be combined with `--contact-matter`.

## Acceptance boundaries — do not overclaim

**Proved:** source-to-resumed exact active contact manifold and live tick continuation through actual compiled PWA UI, with exact one-use slot consumption and zero recorder errors, for two stock mask configurations.

**NOT proved:** a particular nonfatal hazard strike/contact at the save boundary; a purchased upgrade save; protected shield or Kodiak/magnet source restore; physical Chromebook; real OS eviction/power-pressure durability; old-build `.bbsave` import/migration; server Verified/public trust. None of those constraints were loosened. This gate is a useful addition to the release evidence, not issue completion and not a new production feature.

## Follow-up: persisted original GhostRecorder prefix (2026-11-30)

The same physical contact-positive compiled-PWA tests now copy a read-only actual source GhostRecorder witness immediately before the real Pause/Suspend click. At the resumed RunScene original start event/tick, they compare the complete original recorder header, input edges, sled checkpoints, subsystem fingerprints, trace, last-input/last-recorded ticks and fingerprint errors exactly against the restored recorder. After 120 further genuine Matter ticks, they reject lost or altered original rows, out-of-order causal checkpoints, fingerprint-capture errors and a mismatched recorder tick. These checks use the actual one-use IndexedDB transaction and offline PWA pointer path; they do not bypass recovery with a diagnostic restore.

**Boundary:** Preserved source prefix plus additional valid checkpoint evidence is not proof of equality with a separate uninterrupted reference run, full terminal GhostTape/RunRecord equality, a genuine hazard strike or unsupported configurations. #424 and #119 remain open for their original acceptance gates.
