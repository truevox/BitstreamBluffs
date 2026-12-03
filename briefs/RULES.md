# Shared rules for every Bitstream Bluffs work-package agent (read fully)

Repo: Bitstream Bluffs, Phaser 3.90, 480x270 synthwave-CRT downhill sledder. You work ONLY in the git worktree you are given (node_modules is a symlink, do not npm install). Commit to your wip branch there with Gitmoji messages (e.g. "✨ Feature: ...", "🐛 Fix: ...", "💄 UI: ...") with a short body. Do NOT push, do NOT touch package.json version, CHANGELOG.md, or src/data/attractDemoTape.json (the orchestrator does releases). Do not open PRs. Never edit files outside your worktree.

Read first: DESIGN.md (whole), AGENTS.md, src/ARCHITECTURE.md sections relevant to you.

HARD CONSTRAINTS
1. NO SIMULATION CHANGE. Do not change anything that affects physics, scoring, RNG consumption of sim streams, tick timing, hazard spawning, replay/tape contents. Presentation only.
   - Files listed in TRIPWIRE_FILES (tools/ruleset/lib.mjs:28-63, e.g. src/scenes/RunScene.js, src/entities/Sled.js, Hazard.js, Shard.js, PowerUp.js, TerrainMesh.js, src/constants.js) may only get minimal presentation hooks. After editing any of them run:
     node tools/ruleset/build-ruleset.mjs --attest "no-behavior-change: <one line why>"
     then node tools/ruleset/build-ruleset.mjs --check && node tools/ruleset/build-ruleset.mjs --check-identity  (both must pass; rulesetId must NOT change).
   - Prefer new files + one-line hooks. New modules that are reachable from RunScene and export constants must be classified in NON_CAUSAL_MODULES (src/systems/replay/rulesetRegistry.js) with a reason; new top-level RunScene constants must be classified in RULESET_SOURCES.runScene.
   - Native Math.sin/cos/random etc: only allowed in PRESENTATION_FILES (tests/determinism/sim-math-boundary.test.js). Add any new draw file there. Visual randomness: use the scene's runRandom visual streams with .fork('yourname') (see src/entities/TrailParticles.js ~:53), never Math.random in run code.
2. DESIGN rules: palette keys only (Theme / theme.color(key) / theme.bind), never raw hex in game code; `danger` only for hazards/crashes/destructive and never recoloured; crisp pixels (no blur), integer text scales >=1, only glyphs PixelFont supports (printable ASCII + ← → ↑ ↓ ▶ ▲ ▼ ■ ✓; no em dash, bullet, ellipsis char, curly quotes, ×). Honour reduceMotion (Motion.js isReduced/motionMs), screenShake, and colour-blind palette. Every rectangle from a layout module with overlap tests. All four inputs (keyboard, gamepad, mouse, touch).
3. The repo stacks on PR #634 (v2.30.0/SIM13): START RUN now opens the Glitch Mod draft (ModDraftScene). Browser harnesses needing an immediate stock run set a fresh profile {v:1,upgradesChosen:true,upgradesEnabled:false} (see tools/savestate-experiment probes). Title has 7 rows (SHOP between PROFILE and LEADERBOARD).

TESTING (be economical: other agents share this machine)
- Run the targeted Jest tests for files you touch: node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand <paths>
- Always before finishing: tests/determinism/sim-math-boundary.test.js, tests/replay (ruleset coverage), build-ruleset --check and --check-identity, and `npx vite build` (or npm run build) must succeed.
- Browser check: Chromium+Playwright preinstalled (require('playwright'); launch args used by repo tools: --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist --mute-audio). Hook: window.__bbGame; title scene startRun(seed). Use tools/sim/shots.mjs patterns. Look at your screenshots (Read tool on PNG) to confirm the result actually looks right. Save screenshots into the scratchpad path you are given, not the repo, unless told otherwise.

FINAL REPORT (your last message, <= 400 words): commits made (sha + subject), files touched, what you built, tests run + results, any tripwire attests, screenshots paths, known gaps/risks. Be honest about anything unfinished.
