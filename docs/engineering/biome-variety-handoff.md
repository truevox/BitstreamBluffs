# Biome variety (v2.29.0, SIM12): handoff

Written 2026-12-01 by CC Friday (foreman) on `cc-friday/eager-keller-s0agyu`, so another agent could finish the work. **Finished on `cc-friday/admiring-fermat-e3cejp`, draft PR https://github.com/truevox/BitstreamBluffs/pull/632** (see "Second session" below); `eager-keller` is left at the handoff commit.

## The ask (Marvin, 2026-12-01)
- More variety between biomes, in looks and in **slope feel**: cliffs, dips, steepness, jumps, odd features.
- Biomes at least 2x longer; arcade bridges 3-4x longer.
- Owner decisions:
  - Debutmont's **geometry is frozen** (mask 0 stays byte-identical);
  - Vertigo, Pyramid and Candy may be **genuinely harder**, the other biomes only moderately;
  - deliver as a **draft PR with `[skip netlify]`** in the title from creation;
  - commit trailer: `Co-Authored-By: CC Friday <noreply@anthropic.com>` plus the `Claude-Session:` line.

## Done (all on the branch)
- **Terrain feel engine** (`src/systems/TerrainGenerator.js`): a biome JSON `terrain` block, resolved by `resolveBiomeTerrain`.
  - Knobs: amplitude, jumpChance, jump shape (betaDeg/approachPx/lipUpDeg), slope limits, and a texture overlay (washboard, ripple, terrace, facet, pebble).
  - Each knob is clamped, and existing safety passes stay authoritative.
- **Biome-exclusive chunks:** a chunk with `"biomes": [...]` is picked only inside those biomes, so mask 0, arcade and other biomes are untouched. There are 20 signature chunks (2 per biome), and 10 biomes have terrain profiles. Debutmont has neither.
- **Regions:** biomes are assigned per 1500 m region (`BIOME_REGION_M`); breathers and difficulty stay per 500 m `SECTOR_M`. Bridges are 300-440 m, capped at 660 m. Debutmont "discovery" now completes at 1500 m.
- **Cosmetics:**
  - per-biome ground styles (`src/entities/GroundStyles.js`, draw-only);
  - decor for Pyramid, Underwater and Crystal;
  - `SKY_PRESETS` per motif;
  - four palettes moved away from their look-alikes.
- **Release:**
  - SIM_REVISION 10 at handoff (now 11, see below), attract reel and demo tape re-captured;
  - CHANGELOG (now v2.29.0), DESIGN.md §3.4, ARCHITECTURE;
  - 11-biome screenshot pairs in `tools/sim/shots-biomes.js`;
  - three historical SIM9 lab receipts are pinned to a literal 9, following the `matched64` precedent.
- **Gates:**
  - `tests/src/biome-feel-fingerprint.test.js` is green: every biome pair differs by >= 20% on >= 2 geometry metrics;
  - `terrain-golden-mask0` is untouched and green;
  - `build-ruleset --check` and `--check-identity` are green.

### Fingerprint (from the test output)
```
candy-cane-canyon        meanSlope=23.86 slopeSd=13.80 roughness=0.77 flatFrac=0.13 steepFrac=0.38 launchesPerKm=5.76 meanAirS=1.00 maxDropPx=1837.90
crystal-cavern           meanSlope=16.21 slopeSd=13.33 roughness=1.71 flatFrac=0.26 steepFrac=0.22 launchesPerKm=12.44 meanAirS=0.93 maxDropPx=710.50
debutmont                meanSlope=17.44 slopeSd=13.52 roughness=1.00 flatFrac=0.18 steepFrac=0.18 launchesPerKm=5.31 meanAirS=1.13 maxDropPx=1341.84
garbage-dump-glacier     meanSlope=18.70 slopeSd=14.40 roughness=1.75 flatFrac=0.14 steepFrac=0.23 launchesPerKm=5.29 meanAirS=1.19 maxDropPx=1399.46
micro-mountain           meanSlope=20.12 slopeSd=14.76 roughness=1.14 flatFrac=0.14 steepFrac=0.27 launchesPerKm=4.06 meanAirS=1.06 maxDropPx=1419.43
pyramid-peak             meanSlope=20.83 slopeSd=15.86 roughness=2.07 flatFrac=0.18 steepFrac=0.27 launchesPerKm=9.41 meanAirS=0.93 maxDropPx=1524.61
sky-jellyfish-mountain   meanSlope=15.47 slopeSd=13.94 roughness=1.73 flatFrac=0.24 steepFrac=0.17 launchesPerKm=10.20 meanAirS=0.88 maxDropPx=1399.46
space-mountain           meanSlope=16.57 slopeSd=14.00 roughness=1.13 flatFrac=0.26 steepFrac=0.18 launchesPerKm=7.80 meanAirS=1.08 maxDropPx=1399.46
steampunk-slopes         meanSlope=11.52 slopeSd=10.75 roughness=2.86 flatFrac=0.27 steepFrac=0.06 launchesPerKm=8.05 meanAirS=0.89 maxDropPx=1399.46
underwater-mountain      meanSlope=14.09 slopeSd=11.58 roughness=0.74 flatFrac=0.15 steepFrac=0.12 launchesPerKm=2.89 meanAirS=1.12 maxDropPx=1399.46
vertigo-vents            meanSlope=22.62 slopeSd=17.21 roughness=1.08 flatFrac=0.17 steepFrac=0.34 launchesPerKm=9.26 meanAirS=1.25 maxDropPx=1648.34
```

### Headless sim, hop bot (`tools/sim/biome-crash-rates.mjs`)
- Terrain-caused crashes (badLanding, terrain, chasm) are **0/km in every biome**, before and after. The new geometry added no unfair landings.
- Total crash rates per biome are noisy (3-7 crashes each).

Before (32 seeds, 5000 m):
```
biome                    km-in-biome  crashes  crash/km  vs-debutmont  terrain/km  causes
candy-cane-canyon               4.23        3     0.709          -23%       0.000  {"hazard":3}
crystal-cavern                  4.51        2     0.443          -52%       0.000  {"hazard":2}
debutmont                      34.72       32     0.922            0%       0.000  {"hazard":31,"bsod":1}
garbage-dump-glacier            4.80        4     0.834          -10%       0.000  {"hazard":3,"bsod":1}
micro-mountain                  2.48        4     1.610           75%       0.000  {"hazard":4}
pyramid-peak                    3.17        4     1.263           37%       0.000  {"hazard":4}
sky-jellyfish-mountain          3.60        3     0.833          -10%       0.000  {"hazard":3}
space-mountain                  3.77        5     1.326           44%       0.000  {"hazard":5}
steampunk-slopes                4.21        4     0.950            3%       0.000  {"hazard":4}
underwater-mountain             7.15        2     0.280          -70%       0.000  {"hazard":1,"bsod":1}
vertigo-vents                   3.83        5     1.307           42%       0.000  {"bsod":2,"hazard":3}
```
After the signature content (64 seeds, 6000 m):
```
biome                    km-in-biome  crashes  crash/km  vs-debutmont  terrain/km  causes
candy-cane-canyon               5.61        6     1.070           26%       0.000  {"hazard":6}
crystal-cavern                  4.26        7     1.643           93%       0.000  {"bsod":3,"hazard":4}
debutmont                      75.30       64     0.850            0%       0.000  {"hazard":63,"bsod":1}
garbage-dump-glacier            3.56        6     1.687           98%       0.000  {"bsod":4,"hazard":2}
micro-mountain                  5.34        5     0.936           10%       0.000  {"hazard":4,"bsod":1}
pyramid-peak                    4.30        6     1.394           64%       0.000  {"bsod":1,"hazard":5}
sky-jellyfish-mountain          3.34        7     2.097          147%       0.000  {"hazard":7}
space-mountain                  4.45        6     1.348           59%       0.000  {"hazard":6}
steampunk-slopes                2.43        7     2.884          239%       0.000  {"bsod":1,"hazard":6}
underwater-mountain             2.68        7     2.616          208%       0.000  {"hazard":6,"bsod":1}
vertigo-vents                   5.70        3     0.526          -38%       0.000  {"bsod":2,"hazard":1}
wrote /tmp/claude-0/-home-user-BitstreamBluffs/25fd2e77-f8f2-5418-b0f5-7fde31af9f77/scratchpad/sim-after-B.json
```

### Crash hazards per km, from the generator (`tools/sim/biome-hazard-density.mjs`)
```
candy-cane-canyon        pre  14.68 post     10 (-32%)
crystal-cavern           pre  13.06 post  11.22 (-14%)
debutmont                pre  15.24 post  15.24 (0%)
garbage-dump-glacier     pre  13.02 post  12.23 (-6%)
micro-mountain           pre  12.46 post  12.23 (-2%)
pyramid-peak             pre  11.59 post   9.88 (-15%)
sky-jellyfish-mountain   pre     13 post  14.25 (10%)
space-mountain           pre  13.51 post  14.51 (7%)
steampunk-slopes         pre  11.63 post  20.85 (79%)
underwater-mountain      pre  11.97 post  24.03 (101%)
vertigo-vents            pre  13.51 post   8.76 (-35%)
```

## Second session (2026-12-01): what changed
- **Main had already released its own v2.28.0 at SIM_REVISION 10** (Speed & Style) and v2.28.1 while this branch was in flight. The branch merged `origin/main` and the biome work became **SIM_REVISION 11 / v2.29.0** (`LAST_RELEASED_SIM_REVISION` 11). The unreleased branch-only SIM10 archive `4bea9aae...` was dropped; museum snapshot and the brain re-evaluation canary moved to 11 (that set is mask 0, unchanged).
- **Hazard retune (step 1 below) done** with a new profile knob, `hazardSpacingMul` [1, 2.5]. Density scaling did nothing: past the first sector the mean gap (~140 px) is far below `HAZARD_MIN_SPACING_PX` (480), so the spacing sets the count, and flat ground fills every slot. Steampunk: `hazardSpacingMul` 2.1 + `jumpChance` 0.3 -> 14.33/km. Underwater: `hazardSpacingMul` 2.5, geometry unchanged -> 14.42/km (raising its jumpChance broke the Debutmont fingerprint pair). Gate: `tests/src/biome-hazard-density.test.js`.
- Ruleset regenerated; attract reel and demo tape re-captured; all trailers reworded to CC Friday.
- **Then main released v2.28.3 at SIM_REVISION 11** (air-only flips) while the PR was open, so a second merge moved the biome work to **SIM_REVISION 12** (ruleset `662d78af...`). The #122 continuous SimWorld tape was re-recorded (seed 5, mask 7, 156.4 s); `pebble-field` minDistanceM 0 -> 150 for the data rule. Merged to main via the PR.

## Remaining work at handoff, in order (all done in the second session)
1. **Fix Steampunk and Underwater hazard density** (the one real defect).
   - Cause: their low `jumpChance` values (0.1 and 0.3) make the generator's hazard-free jump chunks rare, so hazards about doubled and the sim's crash rate roughly tripled.
   - Target: <= 15 hazards/km each, measured with `node tools/sim/biome-hazard-density.mjs`, keeping the feel (floaty Underwater, mechanical Steampunk).
   - Levers: `jumpChance`, template tags (calm or recover), amplitude and limits, in `src/data/biomes/` and `src/data/chunks/`.
   - Must stay green: `biome-feel-fingerprint`, `terrain-golden-mask0` (never re-pin), `biome-b1..b4-presence`, `biome-spawns`, `biome-slot-rule`, `biome-signature-chunks`, `biome-exclusive-chunks`, `micro-swell*`, `terrain-preflight`, `biomes`, `terrain`.
   - Re-pin only non-zero-mask digests, and put old->new in the commit message.
2. **Regenerate artifacts** after any content change, because content changes the ruleset id:
   - `node tools/ruleset/build-ruleset.mjs --write`
   - `CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium node tools/attract/verify-physics-reel.mjs --write`
   - `npm run build`
   - `CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium node tools/attract/capture-compiled-production.mjs --write`
   - then `--check`, `--check-identity` and `npm test -- --testPathPattern='tests/attract'`.
3. **Optional sim re-check:** `node tools/sim/biome-crash-rates.mjs --seeds 64 --policy hop --maxM 6000 --biomes steampunk-slopes,underwater-mountain`.
4. **Full suite:** `npm test -- --testPathIgnorePatterns='/\.claude/'` (keep the `=`).
   - Already failing on untouched main, not regressions: env-detection, lab/phase0-30-population-evidence, qa/issue127-matter-reachability-evidence, replay/rulesetCoverage (CourseArchiveCapacity.js), biome-backdrops-w6 (dew-drops bee), biome-debutmont-alias, biome-tracking-runscene, bsod-gym-secret, crash-legibility-runscene, modded-ranking, store/steam-diverse-natural, store/steam-natural-play-candidates, run-start-rules (`reg.remove` mock).
   - replay/freshSim9Corpus can time out under load.
5. **Attribution:** reword every commit since `432505bd` to the CC Friday trailer (some still say "Claude Opus 5.5"), then `git push --force-with-lease`. It's our branch and has no PR.
6. **Draft PR:** title `[skip netlify] v2.29.0 biome slope personalities + ground styles`.
   - Body: the tables above, a contact sheet (`node tools/sim/shots.mjs biomes <dir>`), and the behaviour notes:
     - Debutmont discovery now completes at 1500 m;
     - non-zero-mask replays from before SIM10 diverge (pre-release, no migration);
     - the SIM9 lab receipts are pinned.
   - Subscribe to PR activity.

## Gotchas
- Fresh container: run `npm ci`. Playwright needs `CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium`; `tools/sim/shots.mjs` ignores that variable and needs `executablePath` patched locally.
- Don't edit the checkout while a sim runs. Vite serves it, and edits reload the sim pages.
- The generator's own-field inventory is pinned by `savestate/terrainState.js`. Keep new generator state in module WeakMaps, never as `this.*` fields.
