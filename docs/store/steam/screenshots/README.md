# #447 — Screenshot candidate capture provenance

These are **five honest screenshots of real Phaser/Matter game rendering** from `origin/main` commit `6f096cceeea723e77705f662595568acdcd60b91`, using the repository's existing screenshot harness in local Chromium. All PNGs are 1920 × 1080, 16:9. Their raw bytes, hashes, scene metadata and provenance flags are in [`../candidate-manifest.json`](../candidate-manifest.json).

**CANDIDATES ONLY:** This is not evidence that a human reached the displayed biome, earned a displayed score, or entered the Steam version. Some scenes were staged using the harness's real terrain generation and pinned sled position for art review; the game physics, renderer and assets are real. Do not upload before product/art/rights approval and screenshot recapture against the actual shipping Steam build.

## Reproduce in a clean checkout of the referenced commit

```bash
npm ci
node tools/sim/shots.mjs bridge /tmp/bsb447-recapture '{"seed":"steam-showcase-1","mask":2,"tag":"steam","shots":[{"name":"opening-downhill","kind":"start","frames":65},{"name":"glitch-bridge","kind":"frac","frac":0.50},{"name":"garbage-dump-glacier","kind":"m","m":1700}]}'
node tools/sim/shots.mjs biomes /tmp/bsb447-recapture
node tools/store/check-steam-candidates.mjs
```

Selected PNG mappings: `steam-opening-downhill` → `01`, `steam-glitch-bridge` → `02`, `w3-biome-garbage-dump-glacier-default` → `03`, `w3-biome-underwater-mountain-default` → `04`, `w3-biome-crystal-cavern-default` → `05`. The extra `steam-garbage-dump-glacier` from bridge capture **was rejected**: the running game identified it as a transition zone, not the named biome. Biome images 03–05 come from the `biomes` harness mode with explicit scene biome metadata.

For a real launch shortlist, replace staging with natural interactive play capturing five materially different gameplay scenarios, including genuine airborne tricks/BSOD pursuit/ghost racing—not simply five stills of a rider on different slopes. Steam will evaluate visual accuracy and actual gameplay presentation.
