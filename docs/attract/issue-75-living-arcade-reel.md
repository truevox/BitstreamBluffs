# P1 #75 — source-sampled Living Arcade Cabinet, first slice

The title screen already had a 20-second idle / PRESS START attract mode,
including a synthwave SVG rider doing canned tricks. The new rider remains a
**lightweight decorative SVG or procedural vector**, but its altitude and
rotation during attract mode now follow a small clip of **actual production
RunScene + Phaser Matter physics**. No physics simulation, Worker, network,
AI model or player-score write runs while the Title menu is on screen.

## Evidence and visual projection

`src/data/attractPhysicsReel.json` contains the actual original `GhostRecorder`
packed pad-change rows, **100 ground-to-sled clearance/angle samples** at
30 Hz from a **400-tick/120Hz** run, and **three source causal fingerprints**.
Source course: `PHYSICS-WORKER-TRICKS`, biome mask 3, QA pinned Daily UTC
2026-11-28, SIM_REVISION 9. The `tools/attract/verify-physics-reel.mjs`
compiler runs the REAL RunScene/Matter fork in Chromium through an
isolated QA-only `qa-title-reel-client.mjs` observer that temporarily samples
`RunScene.update` and restores it afterwards. The source-hashed historic
`tools/lab/qa-real-physics-runner.mjs` is **unchanged**, so prior #516
source-locked receipts remain valid. The verifier checks that the
reel matches independently recorded #491 Node/Chromium/Worker golden hashes,
not just its own JSON. The 4.9KB asset is bundled, with no runtime download.

The title rider is on **stylized menu foothills**, not the actual game
course, so its x-position is decorative. Altitude is bounded to 38 px and
body-angle displacement comes from the sampled physics. Loop entry/exit
happen near the grounded pose. This is **not** a GhostTape, an exact replay,
a human/AI demonstration, ranked score, Verified or reward authority.
The reel is read-only; when SIM_REVISION changes or the asset is malformed,
the ordinary synthwave cosmetic rider resumes instead of crashing Title.

The existing wake-on-input contract remains intact: any input wakes the
menu but is swallowed, so a key/tap cannot also start the Run. Reduced-motion
preference suppresses the reel motion. Neither menus nor their layout change;
there is no extra card, banner, text layer or title-screen clutter.

## Proof

In real compiled Vite Chromium the test validates: idle transition into
the reel; Phaser avatar rotates and changes altitude; no RunScene starts;
Space wakes Title and removes reel without triggering a run; a separate
`prefers-reduced-motion: reduce` browser context keeps the rider still.

```sh
npm test -- --runInBand tests/src/title-physics-attract-reel.test.js tests/src/title-howtoplay.test.js
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/attract/verify-physics-reel.mjs
npm run build
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/attract/test-compiled-title-reel-browser.mjs
```

**Issue remains OPEN:** full physics-driven/interactive demonstration,
control tutorial, instant unranked takeover, biome preview cards, and measured
first-impression/retention uplift are not implemented or claimed. This is
a bounded first visual improvement using genuine physics-derived cues.
