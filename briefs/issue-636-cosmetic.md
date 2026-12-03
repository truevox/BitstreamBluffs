## Goal (Marvin, 2026-12-03)
A **cosmetic pass** to make Bitstream Bluffs as eye-catching and "visually viral" as possible (clip-, screenshot- and trailer-worthy) while staying true to the synthwave arcade cabinet in `DESIGN.md`:
- palette keys only
- crisp pixels, no blur shaders
- `danger` keeps its meaning
- reduce motion is honoured

The release-polish pass is a separate issue.

Stacks on #634, which already owns the trick HUD, landing stamps and rings, speed aura and camera punch, so none of that is redone here. **Presentation only: no SIM_REVISION or rulesetId change.** It advances #210 (distinct biomes).

## Scorecard
- [ ] The before/after gallery at matched seeds shows a dramatic difference on every shot.
- [ ] A 10 s capture of a BSOD chase, a big jump and a crash reads as a trailer moment.
- [ ] Biomes can be told apart in grayscale crops.
- [ ] With EFFECTS=OFF and reduce motion, the game is calm and readable.
- [ ] Frame time stays within +10% of baseline (fixed-seed probe).
- [ ] The determinism, tripwire and headless sim `--verify` results are unchanged.

## Work packages
- **C0** Add EFFECTS (FULL/REDUCED/OFF) and FLASHES settings. Fix the bug where glitch emission and HUD jitter ignore reduce motion.
- **C1 BSOD wall:** rebuild it as a real blue-screen pursuer.
  - dithered field
  - scrolling stop-code rows
  - a corrupting jagged edge
  - terrain tearing near the wall
- **C2 Threat shader:** BSOD proximity drives an integer-texel RGB split, tear bands and a stepped danger vignette.
- **C3 In-run sky:** a full striped sun, a perspective grid floor, a horizon glow and a beat-synced pulse, all per biome.
- **C4 Speed tunnel:** radial streaks and an edge vignette at the top speed tiers.
- **C5 Crash moment:** a SIGNAL LOST freeze frame, a shader inversion band, danger rings and shard ghost trails.
- **C6 Biome arrival:** a CRT channel-change wipe and a big NOW ENTERING card.
- **C7 Atmosphere:** ambient particles for each biome.
- **C8** Pixel-crisp additive bloom on trails, sparks and rings, plus sled afterimages during flips.
- **C9 CRT tube everywhere:**
  - subtle curvature and a phosphor mask
  - the CRT layer on Title and Game Over
  - remove the duplicate in-run scanlines
- **C10 Title:** a logo build-on intro, a beat glint and a reboot glitch.
- **C11:** a shard pickup ladder, magnet suction lines and hazard idle shimmer.
- **C12:** use the frozen crash frame as the Game Over backdrop.

## Verification
- Same gates as the polish pass, plus a frame-time probe and EFFECTS=OFF / reduce-motion captures.
- The gallery is committed under `docs/evidence/`.

Delivered as a single `[skip netlify]` PR (planned v2.32.0, recomputed at merge).

---
_Filed by Claude Code for Marvin._
