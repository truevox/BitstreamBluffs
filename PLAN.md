# BsB: Cosmetic pass + Release-polish pass (two separate issues)

## Context
Marvin wants two independent passes on Bitstream Bluffs (`truevox/BitstreamBluffs`, Phaser 3.90, v2.29.0, 480×270 synthwave-CRT sledder), each aiming for a ~20× improvement:
- **Cosmetic:** make it as eye-catching and clip/screenshot-worthy as possible while staying true to the synthwave arcade-cabinet identity in `DESIGN.md`.
- **Release polish:** make it feel shipped by a disciplined studio (Wube-grade): consistent, robust, no dev cruft, complete settings, clean flows.

**Decisions from Marvin**
- Two GitHub issues → two independent branches → two `[skip netlify]` PRs. Each has its own version bump and changelog. I merge each myself when green.
- **Both branches stack on open PR #634** ("Fun pass", v2.30.0/SIM13, branch `cc-friday/compassionate-pasteur-de4z1z`).
  - #634 already owns: trick HUD, landing stamps and rings, speed aura, camera punch, the Title SHOP row, and the Game Over upgrade nudge.
  - Neither pass redoes that work.
- Polish folds in the owner-approved design issues **#494** (title hierarchy), **#495** (Game Over hierarchy) and **#496** (compact phone touch layout plus rotate screen).
- #634 belongs to my sibling session `session_015knpxihY7sUiDaHnVC7zaM`, which is still fixing it.
  - I've messaged it about: its ETA, who merges #634, which files it is still changing, and asking it to ping me with the merge SHA.
  - My PRs merge only after #634 is on main.

**Hard constraints** (from AGENTS.md, DESIGN.md, `.github/copilot-instructions.md`, `tools/ruleset/lib.mjs`)
- **No simulation change in either pass:** no SIM_REVISION bump and the same `rulesetId`.
  - Edits to `TRIPWIRE_FILES` (RunScene, Sled, TerrainMesh, Hazard, Shard, PowerUp, constants…) need `node tools/ruleset/build-ruleset.mjs --attest "no-behavior-change: …"`.
  - Prefer new files plus one-line hooks.
  - New draw modules go in `PRESENTATION_FILES` (`tests/determinism/sim-math-boundary.test.js`) and/or `NON_CAUSAL_MODULES` (`src/systems/replay/rulesetRegistry.js`).
  - Visual randomness comes only from `runRandom.visualFx`/`visualCamera` `.fork('name')`, never `Math.random`.
- **Design rules:**
  - Palette keys only, via `Theme.bind`. `danger` is never recoloured.
  - Crisp pixels: no blur shaders, integer text scales, 5×7 font glyph set only.
  - Every effect honours `reduceMotion`, `screenShake` and the new effects/flash settings.
  - All four input methods work.
  - Every rectangle comes from a layout module, with pairwise-disjoint tests.
  - Update `DESIGN.md` in the same PR.
- **Every main merge is a release:**
  - Bump `package.json` and `package-lock.json`.
  - Add a `CHANGELOG.md` entry (`## vX.Y.Z — … (#issue, date)`), ending with `[skip netlify]`.
  - Re-pin `src/data/attractDemoTape.json` with `npm run build && node tools/attract/capture-compiled-production.mjs --write`.
  - Gitmoji commit messages.
  - PR body includes `<!-- friday-issue: N -->` and `<!-- friday-scope: … -->`.

## Execution model (subagents)
- **Me (Opus): orchestrator.**
  - Write the two issues.
  - Freeze each pass's work-package (WP) list and file ownership.
  - Review every WP diff.
  - Integrate, run gates, write the PRs, coordinate with the #634 session, and merge.
- **Sonnet subagents: implementation.**
  - One WP per agent, each in its own git worktree branched from the pass branch, with disjoint file ownership.
  - Up to ~4 running at once per pass. I merge their branches into the pass branch.
- **Haiku subagents: mechanical work.**
  - String and jargon sweeps.
  - The glyph-legality lint.
  - Running test suites and summarising failures.
  - Before/after screenshot capture runs.
  - Changelog and DESIGN.md drafting from diffs.
  - CI log triage.
- **Worktrees:** `/home/user/bsb-polish` (branch `cc-friday/release-polish-pass`) and `/home/user/bsb-cosmetic` (branch `cc-friday/cosmetic-viral-pass`). Both start from #634's head, each with its own `npm ci`.
- **Baseline first:** Haiku captures a before gallery from #634's head using `tools/sim/shots.mjs` (960×540 @2x, fixed seeds, `__bbGame` hooks). It covers title, each biome mid-run, BSOD close, crash, Game Over, Pause, Settings and phone portrait. This gallery is the yardstick for both PRs.

---

## Issue 1 / PR A — Release polish pass (`[skip netlify] vX.Y.0 release polish …`)

**"20×" acceptance scorecard:** all of the following are true and covered by tests.
- Zero player-visible internal jargon or raw error codes (new string-lint test).
- Zero illegal glyphs in UI literals (lint test using `hasGlyph`).
- Every screen has a layout module plus overlap tests.
- A crash, WebGL failure or corrupt save never shows a blank screen or silently loses data (browser-tested).
- Every destructive action is confirmed.
- One consistent hint/transition grammar across every screen.

| WP | Scope | Key files |
|---|---|---|
| P1 Safety net | See P1 below | `src/main.js`, `index.html`, `src/systems/ProfileStore.js` |
| P2 Boot | See P2 below | `index.html`, `PreloadScene.js`, `services.js`, `PwaUpdater.js` |
| P3 Run interruptions | See P3 below | `InputRouter.js`, `RunScene.js` (hook only), `PauseScene.js` |
| P4 Title (#494) | See P4 below | `TitleScene.js`, `MissionsLayout.js` / new `TitleLayout`, `docs/ui/` |
| P5 Game Over (#495) | See P5 below | `GameOverScene.js`, new `GameOverLayout.js` + tests |
| P6 Settings overhaul | See P6 below | `SaveStore.js`, `Views.js` (SettingsView → `SettingsLayout.js`), `ControlLayouts.js`, `InputRouter.js` |
| P7 Dev-cruft quarantine | See P7 below | `Views.js`, `TitleScene.js`, `vite.config.js`, `PlaytestTelemetry.js`, `main.js` |
| P8 Language and consistency (Haiku sweep, Sonnet fixes) | See P8 below | `pausedCandidate.js`, `PauseScene.js`, `GameOverScene.js`, `TitleScene.js`, `LocalRankingsView.js`, `TakeoverHud.js`, `ViewChrome.js`, `Motion.js` |
| P9 Phone and touch (#496) | See P9 below | `ViewChrome.js`, layouts, `Scanlines.js`/new `RotateScreen` |
| P10 About and metadata | See P10 below | `Views.js`, `VersionReveal.js`, `index.html`, `LICENSE`/`package.json` (ask Marvin which license before adding) |
| P11 Performance | See P11 below | `vite.config.js`, `services.js`, `Views.js`, `UIScene.js` |

**P1 Safety net**
- Add a global `error`/`unhandledrejection` handler that shows an on-brand DOM crash screen with a copyable report, a reload button and a version (adapt `bsod-qa.html`).
- Show a "WebGL unavailable" screen and handle `webglcontextlost`.
- Fix the `ProfileStore.load()` data-loss bug: quarantine the corrupt blob under a backup key and tell the player.
- Show a persistent "progress not saved (storage unavailable)" chip when running memory-only.

**P2 Boot**
- Add an inline HTML splash in palette colours with no blank frame.
- Add a Preload progress bar.
- Run the three IndexedDB opens in parallel (`services.js:30-39`).
- Replace the boot-failure text with a styled panel and a RELOAD button.
- Restyle the PWA update prompt in the pixel/neon style, all caps.

**P3 Run interruptions**
- Auto-pause on tab hidden, window blur and gamepad disconnect, via a `pauseRun` hook. It is a presentation pause and adds no tick change.
- Add a confirm step to Pause RESTART and QUIT TO TITLE, with stronger wording on an Official Daily.
- Use `sceneTransition` everywhere instead of hard cuts.

**P4 Title (#494)**
- Build the remaining hierarchy:
  - START RUN is primary, with RESUME beside it.
  - One TODAY card.
  - A MORE menu holding seed/ghost, leaderboard, museum, postcard, help and settings.
  - A clear centre column.
  - A tagline.
  - AI LAB appears after the first run.
- Write the 1× spec first; worst-case row-count tests.
- Keep #634's SHOP row.

**P5 Game Over (#495)**
- RETRY is dominant. One hint line.
- Promote the crash-cause line.
- The default report shows the score plus 4–5 stats. The ledger hash, share and full stats move to a deeper tab.
- Reserve one contextual-offer slot and fold #634's upgrade nudge into it.
- Fix clipping and casing.
- Retry works through every state.

**P6 Settings overhaul**
- Group settings into tabs: GAME, VIDEO, AUDIO, CONTROLS, ACCESSIBILITY, DATA.
- Add:
  - fullscreen and integer-scale options
  - shake intensity (0–100) in place of the on/off toggle
  - a flash-reduction option
  - pause on focus loss
  - reset to defaults
  - DELETE ALL DATA, with a typed confirm and export first
  - a privacy/data page
- Merge WIND and SLED WIND.
- Rename PULP, WORLD DANCE and TILT with explanatory sub-labels.
- Move KODIAK PACKS to Developer.
- Add **keyboard key remapping** for the core actions. It applies at the InputRouter key→action layer only.
  - Tapes record actions, not keys; verify this before building.
  - Includes conflict detection and a per-action reset.
- Use 16 px rows, with the compact touch variant.

**P7 Dev-cruft quarantine**
- Add a hidden DEVELOPER section, unlocked by tapping the version 7 times or with `?dev=1`, and persisted. It holds:
  - MUSIC LAB, the stem mixer and the score inspector
  - KODIAK PACKS
  - the museum and run-strip tools
- Exclude `bsod-qa.html`, the museum, the run-strip tool and `public/music-review` from the production `dist` unless the build is a dev build, so Marvin's tools still work in dev/preview.
- Show a first-run telemetry disclosure with an opt-out toggle in DATA. The data collected is unchanged.
- Expose `window.__bbGame` only in dev builds and under `?qa=1`. **Check every `tools/` script that uses it first**, and switch them to `?qa=1`.

**P8 Language and consistency (Haiku sweep, Sonnet fixes)**
- Rewrite these internal strings in player language:
  - `SUSPEND OFF:` reasons
  - `PASCAL'S LEDGER`
  - `LEDGER HASH`
  - `RULESET OR TAPE VERIFICATION`
  - raw `RESUME/BACKUP REFUSED: <code>`
  - TAS
  - `MONT M` and similar abbreviations
- Replace the `—` and `•` characters.
- Use one hint-row grammar: `KEY / PAD ACTION`, with touch-aware variants.
- Settle consistent terminology: Ledger = leaderboard only.
- Add `tests/src/ui-strings-lint.test.js`, which flags illegal glyphs, a jargon denylist and mixed case.

**P9 Phone and touch (#496)**
- Add a compact touch layout for Title, Game Over, Pause and Settings, triggered by a coarse pointer plus a small viewport.
- Touch actions are at least 32 native px. Decision text uses scale 2.
- Add an on-brand rotate-your-device portrait screen.
- No hover-only affordances.

**P10 About and metadata**
- Add an ABOUT/CREDITS view with game credits, Maxi, the stable version, the license and the privacy note.
- Show the version permanently in a small corner of Settings and About.
- In `index.html`, add a meta description, OG/Twitter tags and a share image (taken from the cosmetic gallery later, or from an existing capsule draft).

**P11 Performance**
- Lazy-load the Lab, Music Lab, savestate tooling, museum, coach and replay viewers with dynamic `import()`.
- Lower `chunkSizeWarningLimit` to an honest value and record the before/after bundle size.
- Remove the per-frame array spreads in `UIScene.update` (`:1435,1450,1485`).

**Order**
1. P1, P2, P7 and P8 in parallel. P8's lint lands first so the other WPs code against it.
2. Then P4, P5 and P6 in parallel.
3. Then P3, P9, P10 and P11.

**Version:** minor bump.

---

## Issue 2 / PR B — Cosmetic "viral" pass (`[skip netlify] vX.Y.0 cosmetic pass …`)

**"20×" acceptance scorecard**
- The before/after gallery at matched seeds shows a dramatic difference on every shot.
- A 10 s clip of a BSOD chase, a big jump and a crash reads as a trailer moment.
- Every biome can be told apart in grayscale crops, which advances #210.
- EFFECTS=OFF and reduce motion give a calm, readable game.
- Frame time is within +10% of baseline (swiftshader probe, 60 s fixed-seed run).
- Determinism checks are unchanged.

| WP | Scope | Key files |
|---|---|---|
| C0 Effects settings | See C0 below | `SaveStore.js`, `Views.js` (one row each), `GlitchPipeline.js`, `UIScene.js:1470`, `RunScene.js:1846` |
| C1 BSOD wall | See C1 below | new `src/entities/BsodWall.js`; hook in `RunScene.drawBsodCues` (`:861`) |
| C2 Threat shader | See C2 below | `src/shaders/glitch.frag`, `GlitchPipeline.js`, one-line feed from RunScene |
| C3 In-run sky | See C3 below | `Background.js`, `BiomeFx.js` |
| C4 Speed tunnel | See C4 below | `Background.js`, `glitch.frag` |
| C5 Crash moment | See C5 below | `glitch.frag`, `Fx.js`, new `CrashFx.js`; `RunScene` flash hook (attest) |
| C6 Biome arrival | See C6 below | `BiomeFx.js`, `Scanlines.js`, new `BiomeCard.js` |
| C7 Atmosphere | See C7 below | `BiomeFx.js`, `GroundStyles.js` |
| C8 Pixel-crisp bloom and afterimages | See C8 below | `Fx.js`, `TrailParticles.js`, new `SledEchoes.js` |
| C9 CRT tube everywhere | See C9 below | `glitch.frag`, `TitleScene`/`GameOverScene` pipeline install (one line each), `UIScene.js:209` |
| C10 Title moment | See C10 below | `TitleScene._buildLogo` / `_updateLogo`, `Backdrop.js` |
| C11 Shards and hazards | See C11 below | `Fx.js` overlays, `HazardTelegraph`-adjacent draw (not `Hazard.js` unless attested) |
| C12 Game Over backdrop | See C12 below | new `CrashSnapshot.js`; minimal `GameOverScene` hook (coordinate with PR A) |

**C0 Effects settings**
- Add EFFECTS = FULL/REDUCED/OFF and FLASHES = ON/REDUCED. Every new effect reads these.
- Fix the existing bug where glitch emission and HUD jitter ignore `reduceMotion` (DESIGN §7).
- **PR A owns all other Settings work.** C0 adds only these two rows and the bug fix.

**C1 BSOD wall: a real "blue screen" pursuer**
- A dithered field.
- Scrolling stop-code/hex rows in the pixel font.
- A jagged, corrupting leading edge with a `danger` stroke.
- Terrain near the wall pixel-sorts and tears (draw-only overlay).

**C2 Threat shader**
- Add `uThreat` (BSOD proximity), which drives:
  - an integer-texel RGB split
  - tear bands
  - a stepped danger vignette pulse
- `uSafe` and reduce motion clamp it.

**C3 In-run sky**
- A full-strength striped sun with scrolling slice gaps.
- A perspective grid floor behind the ridges.
- A horizon glow line.
- Beat-synced palette pulse from `worldDance.visualStrength`.
- Tuned per biome via `SKY_PRESETS`.

**C4 Speed tunnel**
- At the top speed tiers, radial streaks from the vanishing point, coloured by tier.
- A stepped edge vignette.
- Stays complementary to #634's sled aura.

**C5 Crash moment**
- A "SIGNAL LOST" freeze frame with RGB-split slices and a shader inversion band (`uKind` crash) during hit-stop.
- Concentric danger rings and shard ghost trails.
- Replace the raw `0xffffff` flash with a palette key.

**C6 Biome arrival**
- A CRT channel-change wipe at each biome seam: collapse to a line plus a static burst.
- A big pixel-type "NOW ENTERING: CRYSTAL CAVERN" card with the biome glyph.

**C7 Atmosphere**
- Per-biome ambient particles: snow, junk flakes, sand, bubbles, crystal glints, stars, sugar, spores, steam, pollen, embers.
- Seeded via forked visual RNG and capped per frame.

**C8 Pixel-crisp bloom and afterimages**
- Offset additive copies at falling alpha for the trail core, sparks and rings.
- 3-pose sled echoes during flips.

**C9 CRT tube everywhere**
- Subtle barrel curvature (nearest sampling) and a phosphor mask in the always-on layer.
- Install the CRT layer on Title and Game Over.
- Remove the duplicate in-run scanline overlay.

**C10 Title moment**
- A logo build-on intro with chromatic convergence.
- A beat-synced glint.
- An occasional "reboot" glitch.

**C11 Shards and hazards**
- A shard pickup pitch-colour ladder with a bloom diamond.
- Magnet suction lines.
- Hazard idle shimmer.

**C12 Game Over backdrop**
- The frozen crash frame, dimmed and scanlined, behind the Game Over panel. This is the screenshot people share.

**Order**
1. C0 first.
2. Then C1+C2, C3+C4, C6+C7 and C8+C11 as four parallel Sonnet streams.
3. Then C5, C9, C10 and C12.

**Version:** minor bump.

---

## Coordination and merge sequence
**Agreed with the #634 session** (reply received):
- It merges #634 itself today, as a squash-merge. #634 is green at head `9f8da606`.
- Its remaining edits are limited to `tools/canaries/**`, `tools/sim/gate-playthrough.mjs`, the world-dance smoke and `src/ARCHITECTURE.md` doc lines. It will not touch any src behaviour, and it will message me before any src change.
- When #634 lands, it will message me the old head SHA and the merge SHA. I then rebase with `git rebase --onto origin/main <old-634-head> <branch>`.
- Versions agreed: polish v2.31.0, cosmetic v2.32.0, recomputed at merge.

**Things to know when building on #634**
- START RUN now opens the Glitch Mod draft (`ModDraftScene`). Browser harnesses that need an immediate stock run must seed the profile `{v:1,upgradesChosen:true,upgradesEnabled:false}`.
- The native title test now expects 7 rows, with SHOP between PROFILE and LEADERBOARD. #494's MORE-menu rework must update this deliberately.
- Resume reads `REG.RESUME_LOADOUT`.

**Steps**
1. File both issues: Issue A (polish) and Issue B (cosmetic). Each gets a scorecard, the WP list, and links to #494/#495/#496/#210/#634.
2. Branch both from #634's head `9f8da606`. **Rebase onto it if the head moves, and onto main after the squash.**
3. **PR A and PR B overlap only at:**
   - `SaveStore`/`Views` settings: C0 adds two rows.
   - `GameOverScene`: C12 adds one hook.
   - `TitleScene` logo: C10 stays inside `_buildLogo`/`_updateLogo`.
   Whichever merges second rebases and resolves these.
4. **Merge order:**
   1. #634 lands, by its session or as agreed.
   2. Rebase the first-ready PR onto main, recompute its version (likely v2.31.0), re-pin the attract tape, run CI green, merge.
   3. Repeat for the other PR (v2.32.0).
   4. Tell the #634 session and Marvin.

## Verification (per PR, before merge)
- `npm test` (full Jest), `node tools/ruleset/build-ruleset.mjs --check --check-identity` (ruleset ID unchanged; only attested tripwire digests change), `npm test -- --runInBand tests/determinism tests/conformance tests/replay`, and `npm run build`.
- `npm run sim -- --verify` on 12 seeds. Distance, score and crash results must be byte-identical to #634's head, proving there is no causal change.
- Attract tape re-pin, plus the p1-75 verify mode.
- **Browser QA (Playwright, swiftshader):**
  - the after gallery next to the before gallery
  - forced crash, WebGL-off and corrupt-profile scenarios (PR A)
  - auto-pause on blur
  - all four input paths on new screens
  - phone viewport 667×375 and portrait
  - EFFECTS=OFF and reduce-motion captures (PR B)
  - a frame-time probe
- Layout overlap tests for every new or reworked screen, and the string-lint test (PR A).
- Each PR description carries the gallery (images committed under `docs/evidence/…`), the scorecard ticked, and the commands run with their results.
