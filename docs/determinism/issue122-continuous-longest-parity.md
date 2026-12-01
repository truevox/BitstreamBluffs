# #122 continuous-run SimWorld parity and read-only render guard (2026-12-01)

Evidence slice for the open #122 owner-gate items. Test/tool/doc only: no production
simulation, physics, scoring or `SIM_REVISION` change. Base: `origin/main` 70989526,
Node v22, Matter 0.20, Daily rule pinned to 2026-11-28 like the other real-Matter goldens.

## Honest headline

**The 300 s target was NOT reached.** 300 s is **36,000** ticks (`SIM_TICK_HZ` 120,
`SimClock.tickMs` = 1000/120; the owner brief's "18 000" is 150 s). No input tape I could
find survives 36,000 ticks under default game rules. The longest continuous run found is
**21,071 ticks = 175.59 s** (fatal tick 21,071, score 13,453, 5,368.5 m), and that is what
is pinned and compared. It is ONE uninterrupted run (no restarts, no episode caps).

What was searched (blind and reactive tapes, ~25 seeds, masks 0/3/2047, a few policy
parameter sets, one upgrade-enabled probe; not exhaustive):
- Blind periodic-hop tapes die between 800 and ~10,000 ticks (hazards).
- A reactive "hop shortly before the nearest crashy hazard" policy
  (spike lookahead 0.3 s, chasm lookahead 0.4 s, 30-tick cooldown) is the best found.
  Seed `P122-CONT-5`, mask 3 (base + 1 biome bit pair), level 12, is the only one that went past
  ~16,500 ticks (next best: seed 2 at 16,467).
- Why 300 s looks out of reach by simple means (estimate, not a proof): the BSOD wall starts
  300 px/s with +4 px/s^2 (~1,500 px/s at 300 s) while these tapes average ~550 px/s, so the
  gap (about 21,000 px at 175 s, shrinking) would close at roughly 230 s even without a
  hazard death. An upgrade-enabled probe (+speed, -BSOD accel) reached 27,413 ticks once and
  was not pursued: upgrades are not default rules. A genuine 300 s tape needs real speed
  play (or a trained policy), which is #122/#134 follow-up work, not a fixture trick.

## Gate 1 - per-tick parity, SimWorld vs the real game path

`tests/replay/simworld-continuous-longest.test.js`, fixture
`tests/replay/fixtures/continuous-longest-p122.tape.json` (push every tick, tilt 0, 27 hop edges).

- control: real `RunScene.update()` via an input router with the REAL `renderFrame`/
  `refreshPalette`/camera (inert Phaser scene graph) - rendered on all 21,071 ticks;
- candidate: production `createSimWorld(scene).step()` on a second RunScene, render suppressed;
- each tick: compact state (tick, crash, score, distance, sled x/y/vx/vy, body angle/ang-vel,
  shield charges, invulnerability, BSOD gap) compared as strings; chained SHA-256 pinned;
- every 120 ticks (175 checkpoints): full 13-subsystem causal fingerprint compared and chained;
- native GhostRecorder fingerprint list equal; final tick, crash flag, score, distance equal;
- both die on tick 21,071; SimWorld then refuses continuation (`advanced:false,terminal:true`)
  and state is frozen.

Observed (identical across two separate runs): perTick chain
`3f17a394f2dd0879cf884bd5ca77cbb0797e9114dbf9cc1325045cccb1c192dc`, checkpoint chain
`fbd67fda65f5a54d4fdc38841c3b126462f1de8e83c045586ec802c4d697ddc8`, final fingerprint
`xxh32x2:ad5cc5757d3e2f1c`.

## Gate 2 - shield / palette / biome coverage (recorded per tick on both sides)

All three are reached, and the (tick, kind) event logs of control and SimWorld are asserted
equal. Observed in the run: **7 shield uses** (hazard crashes negated: ticks 4063, 5159, 7103,
8372, 8639, 15857, 17689; these are natural shield pickups, none injected), **9 palette
repaints**, **5 `BIOME_ENTER` events** (debutmont, open/Bitstream, garbage-dump-glacier,
Bitstream, debutmont; ticks 1, 5867, 6578, 8471, 8751). Test requires >=1 shield use,
>=1 palette, >=2 biome enters. Caveat: this single tape covers 2 of 11 biomes (mask 3); the
all-biome-mask coverage remains the job of the existing 36,000-tick aggregate and Worker suites.

## Gate 3 - renderFrame is read-only

`tests/replay/simworld-render-readonly.test.js` (8 tests). A scene advanced through SimWorld
is hashed (full causal fingerprint + tick/crash/score/distance/shield/sled/body state), the REAL
`renderFrame` is called 25 times at dt 0/8.3/16.7/33.4 at ticks 1/120/360/700 for masks 0, 3, 2047;
the hash must not move on any call. A second test proves a render-interleaved SimWorld run equals
a never-rendered one over 600 ticks. Negative control (stub replaces the instance `renderFrame`;
no production edit): mutating shield charges, score distance, sled velocity or the sim tick
counter during "render" is each caught by the same guard. This complements the existing
property-lock `src/systems/replay/renderGuard.js` / `renderGuard.test.js`.

## Commands and results

```
npm test -- tests/replay/simworld-continuous-longest.test.js tests/replay/simworld-render-readonly.test.js
  -> 10/10 pass, ~64 s wall (continuous parity test ~55 s)
npm test -- tests/lab   -> 9/10 suites, 52/53 tests pass (1 pre-existing failure, below)
npm test                -> 388/399 suites, 6380/6432 tests pass; the 11 failing suites (52 tests)
                           fail identically with my new files removed (pre-existing on main)
npm run build           -> passes (Vite build + production source-map guard)
# regenerate the tape only after an intentional ruleset change:
BB_REGEN_CONTINUOUS_TAPE=1 npm test -- tests/replay/simworld-continuous-longest.test.js -t regenerate
```
New CI: `.github/workflows/headless-simworld-continuous-qa.yml` (modelled on the aggregate
300 s workflow; read-only, no deploy). `tests/lab/phase0-30-population-evidence.test.js` fails
on unmodified `origin/main` (its source-hash receipt no longer matches). Ten other suites also fail
on main without my files (rulesetCoverage, run-start-rules, modded-ranking, crash-legibility-runscene,
bsod-gym-secret, biome-tracking-runscene, biome-debutmont-alias, biome-backdrops-w6,
steam-natural-play-candidates, env-detection); none touched here.

## Still open for #122 (not claimed)

- A true uninterrupted 300 s (36,000-tick) survivable run: needs a speed-capable policy.
- Same continuous parity inside a real browser Worker (Chromium) rather than Node/Jest.
- Performance bench / throughput targets, trained-policy proof, trainer integration.
- Physical low-end Chromebook memory and responsiveness measurements.
- Per-tick hash here is a compact state vector; the full fingerprint is per 120 ticks.
