# BsB cosmetic + release-polish passes: live status / handoff

Orchestrator session: https://claude.ai/code/session_015knpxj1TcwoNZiLPLzF1vb
This orphan branch (`cc-friday/passes-handoff`) is working context only. **Never merge it.**
Read in this order: PLAN.md, then briefs/RULES.md (rules every implementation agent follows), then this file.

## Tracking
- Issue A, release polish: truevox/BitstreamBluffs#635. Branch `cc-friday/release-polish-pass`. Planned version v2.31.0.
- Issue B, cosmetic: truevox/BitstreamBluffs#636. Branch `cc-friday/cosmetic-viral-pass`. Planned version v2.32.0.
- Both branches start from PR #634's head `9f8da606`. #634 is the v2.30.0 / SIM13 fun pass, owned by session `session_015knpxihY7sUiDaHnVC7zaM`.
  - That session squash-merges #634 itself and messages the old head and merge SHAs.
  - **DONE 2026-12-03:** #634 squash-merged to main as fb554fc8 (v2.30.0). main was MERGED (not rebased) into both pass branches, because they contain wip merge commits: polish 34317b44, cosmetic 02c350e2. Both pass ruleset --check/--check-identity and build. Running wip agents were told to merge their pass branch.
  - Neither pass merges before #634.
- Marvin authorized the orchestrator to merge both PRs once green.
  - PR titles must start with `[skip netlify]`.
  - Each PR carries its own version bump, its own CHANGELOG entry and a re-pinned `src/data/attractDemoTape.json`.

## Work-package branches (each is pushed; agents commit and push as they go)
| Branch | Pass | WPs | Owns (files) |
|---|---|---|---|
| wip/gallery | both | DONE, merged into both pass branches. Run: `node tools/qa/gallery.mjs <out> [--only=..] [--reduced]`; contact sheet: `node tools/qa/gallery-sheet.mjs <before> <after>` | tools/qa/gallery*.mjs |
| wip/p-safety | A | DONE+MERGED (e2ac1d78) P1+P2 safety net and boot | index.html, main.js (error handling), PreloadScene, services.js, ProfileStore, SaveStore backend flag, PwaUpdater, new crash/boot screens |
| wip/p-strings | A | DONE+MERGED (b5de81d8) P8 language, glyphs, hint grammar, lint test | string literals across ui/scenes, pausedCandidate.js, Neon.js normalizer, tests/src/ui-strings-lint.test.js |
| wip/p-perf | A | DONE+MERGED (f787ca92) P7 dev-mode gating, dist hygiene, telemetry notice + P11 lazy-load/bundle | vite.config.js, src/systems/DevMode.js, PlaytestTelemetry, main.js `__bbGame` lines, tools/** |
| wip/c-shader | B | DONE+MERGED (5b970264) C0 EFFECTS/FLASHES settings + EffectsLevel.js, C2 threat shader, C4 speed vignette, C5 crash shader kind, C9 CRT everywhere | glitch.frag, GlitchPipeline, GlitchDirector, Scanlines, SaveStore (2 keys), Views (2 rows) |
| wip/c-bsod | B | DONE+MERGED C1 blue-screen BSOD wall, C5 crash FX, C12 crash snapshot Game Over backdrop | new BsodWall.js, CrashFx.js, CrashSnapshot.js, RunScene/GameOver hooks |
| wip/c-sky | B | C3 sky/sun/grid, C4 radial speed lines, C7 per-biome atmosphere | Background.js, BiomeFx.js, GroundStyles decor, new Atmosphere.js |
| wip/p-title | A | P4 Title #494 (RUNNING) | TitleScene, Title layout, docs/ui/issue-494-*, title tests |
| wip/p-gameover | A | P5 Game Over #495 (RUNNING) | GameOverScene, new GameOverLayout.js, docs/ui/issue-495-*, gameover tests |
| wip/p-settings | A | P6 Settings tabs/remap/data + P10 About (RUNNING) | Views.js SettingsView, new SettingsLayout.js, SaveStore, InputRouter/ControlLayouts, index.html meta |
| wip/c-fx | B | DONE+MERGED (618250aa) C8 bloom + sled echoes, C11 shards/magnet/hazard shimmer, C6 biome arrival card, C10 title logo intro | Fx.js, TrailParticles, SledEchoes.js, BiomeCard.js, TitleScene logo fns, Backdrop |

## Waves
- **Polish wave 1:** p-safety, p-strings, p-perf. RUNNING.
- **Polish wave 2:** P4 Title (#494), P5 Game Over (#495), P6 Settings overhaul plus P7 Developer section plus P10 About. NOT STARTED.
- **Polish wave 3:** P3 auto-pause, confirms and transitions, and P9 phone layout plus rotate screen (#496). Then gates, then the PR. NOT STARTED.
- **Cosmetic wave 1:** c-shader, c-bsod, c-sky, c-fx. RUNNING.
- **After cosmetic wave 1:**
  - Swap each agent's local "effects" helper over to `src/systems/EffectsLevel.js`.
  - Integrate, then capture the after gallery and run the perf probe and gates. Then the PR.

## Integration procedure (per pass)
1. Merge wip branches into the pass branch: `git merge --no-ff wip/x`. Resolve conflicts, which are mostly small hooks in RunScene, UIScene, Views and SaveStore.
2. If any tripwire file changed, run `node tools/ruleset/build-ruleset.mjs --attest "no-behavior-change: ..."`.
3. Run the gates:
   - `node tools/ruleset/build-ruleset.mjs --check`
   - `node tools/ruleset/build-ruleset.mjs --check-identity` (rulesetId must stay `776e76e2…`)
   - full `npm test`
   - `npm run build`
   - the sim baseline compare (script in the scratchpad; to be copied here)
   - the gallery after-capture
4. Release:
   - Bump package.json and package-lock.json.
   - Add the CHANGELOG entry.
   - Re-pin the attract tape: `npm run build && node tools/attract/capture-compiled-production.mjs --write`.
5. Open the PR with `gh api repos/truevox/BitstreamBluffs/pulls -f title='[skip netlify] ...' -f head=... -f base=main`. The body includes `<!-- friday-issue: N -->`.

## Log
- 2026-12-03 02:20Z: Issues #635 and #636 filed. Worktrees, branches and agents launched. Coordination with the #634 session agreed.
- 2026-12-03 ~04:10Z: All 8 agents were killed by an API rate limit at about 03:2xZ. Each worktree's uncommitted edits were committed as "🚧 WIP: checkpoint" and pushed:
  - c-fx ff1a11e
  - c-shader 59fa9c7
  - c-sky dcdfebc
  - p-safety f06309c
  - p-strings 8da1ad6
  - The other branches were already clean: c-bsod 485f603, gallery a616b29, p-perf 23c552c.
  - Agents resumed via SendMessage.
  - Playwright tip: use executablePath `/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`.
- Sim baseline: 12 seeds, deterministic across two runs. The script and outputs are only in the orchestrator scratchpad, because the agent's commit to this branch was permission-blocked. To recreate: run `node tools/sim/run.mjs` in handsOff and hop modes plus `--verify`, `--maxM 600 --maxSec 90`, seeds sim-01..sim-12.
- Gallery tool merged into both pass branches. Before captures (from #634 head 9f8da606) are committed here under gallery-before/.
- Polish wave 1: p-safety and p-strings are merged into the polish branch.
  - Gates green: ruleset check and identity, lint, safety and sim-math tests, build.
  - Main chunk still 3.24 MB; p-perf is still running.
- Polish wave 2 started:
  - wip/p-title: P4, #494.
  - wip/p-gameover: P5, #495.
  - P6 Settings plus About waits for p-perf, because both touch Views.js.
- p-perf merged into polish (f787ca92).
  - Conflicts in main.js, PauseScene.js and services.js resolved.
  - **Decision: the Museum of Bad Physics stays public.** It always ships in the prod build and appears for everyone in the Title MORE menu.
  - Main chunk: 3.22 MB -> 1.49 MB, plus a 1.56 MB Phaser vendor chunk.
  - **Open item for Marvin:** `__bbGame` is hidden only when built with `BB_HIDE_QA_HOOK=1`. Netlify sets it; Pages and itch don't yet, because their QA tools rely on the hook.
- c-fx merged into cosmetic (618250aa).
  - FxGate.js is a temporary effects reader. Swap it to EffectsLevel.js when c-shader lands.
- P6+P10 started on wip/p-settings.
- The push sweep is restarted. Every background loop is capped at 2 h; restart it if it's needed.
- c-shader merged into cosmetic (5b970264). FxGate now delegates to EffectsLevel (e8167985). Cosmetic branch builds; ruleset check and identity pass.
  - **Real bug found:** before this, GlitchPipeline's always-on CRT layer never ran, because `this.active` clashed with Phaser's pipeline flag.
  - Now that it runs, the tube is visible everywhere.
  - **Perf to verify:** a rough swiftshader probe showed effects off 17.2 ms/frame vs full 24.8 ms/frame. That is noisy, but swiftshader is CPU rendering, so check it on real GPU-class numbers before the PR.
- A Haiku agent is running the full Jest triage on the polish branch. Log: scratchpad/polish-full-jest.log
- c-bsod merged into cosmetic. Ruleset checks pass.
  - Integration review TODO: at max threat the RGB split on the sled is very heavy; consider capping it at 2 texels. Also check that the "CLEAN" popup overlaps the SIGNAL LOST stamp.
  - Heavy renderless replay tests (renderless-aggregate-300s, parity-matrix, simworld-render-readonly, renderGuard) OOM on this shared machine. Re-run them alone, with nothing else running, before the PR.
- Main is untouched (17d39a2). #634 is still open (head 5f46a38d).
- #634 merged to main (fb554fc8). main merged into polish (34317b44) and cosmetic (02c350e2); conflicts were only #634 files we had edited (took ours) plus gate-playthrough.mjs, whose shop-hint regex now accepts both `B / LB SHOP` and `SHOP: B`. Builds green.
- Wave 2 merged into polish (p-title, p-gameover, p-settings), plus a modded-ranking test fix: 88e08ef4. c-sky merged into cosmetic: 33dd670a. Orchestrator out of budget; see HANDOFF.md.

## 2026-12-03 ~09:10 local: CC Friday (NixVox session) took over. State at usage-limit cutoff
- **#637 gate flake fix MERGED** to main (29fcb577), Marvin approved. main merged into both pass branches.
- **Follow-up gate flake branch** `cc-friday/gate-77-poll-followup` (3692a76b): polls the shop autoprompt + W5 grid pages (they flaked under load). Not PR'd. **Ask Marvin before opening.**
- **POLISH PR OPEN: truevox/BitstreamBluffs#638** (head 25d347f6, v2.31.0). Done:
  - DETAILS fix
  - P3 (auto-pause, Pause confirms, wipes)
  - P9 (compact phone layouts, rotate screen)
  - compact Pause
  - gate harness for the #494 Title
  - PROFILE->SHOP origin fix
  - compact Game Over header fix
  - KeyBindings and `_unbindAutoPause` classification
  - CHANGELOG, DESIGN, version bump, attract re-pin (buildId 5e84b7ca), gallery in docs/evidence/polish-635
  - Local results: gate 77/77, sim 24/24 identical, Jest failures identical to main (8 suites/30 tests).
  - **CI was 58 pending when the session stopped.** Merge once green (authorized). Message session_015knpxihY7sUiDaHnVC7zaM first. If you touch src again, re-pin the attract tape.
- **Cosmetic** (cc-friday/cosmetic-viral-pass at 3e7954c3 plus 7f14251b: RGB cap 2 texels, CLEAN stamp cleared on crash):
  - After polish lands, merge main. Conflicts seen in a trial merge: TitleScene imports, SaveStore docs, Views.js (move the SCREEN FX/FLASHES rows into SettingsView VIDEO/ACCESSIBILITY), source-digest.json (regenerate).
  - Then merge wip/c-perf (frame-probe tool). Run the gates and the heavy suite (check RunScene fingerprint classification). Gallery incl. --reduced and EFFECTS=OFF. v2.32.0 release steps. PR with friday-issue 636.
- **Frame probe on a quiet machine** (tools/qa/frame-probe.mjs on wip/c-perf, 4 interleaved rounds x 600 frames):
  - Real GPU (Intel Arc, Vulkan): full +1.6% vs baseline median (6.3 vs 6.2 ms). **Meets the +10% target.**
  - Swiftshader: full +40%, but EFFECTS=OFF is also +29%. So the cost is the always-on CRT layer, which never ran before c-shader fixed it, not the optional effects. CI-only concern. Consider cheapening the CRT pass under swiftshader, or justify it in the PR.
- Gotchas on NixVox:
  - `gh` comes via nix; the token is in CT223 /home/hermes/.hermes/.env (wrapper in the session scratchpad).
  - Browser: CHROMIUM_EXECUTABLE=/run/current-system/sw/bin/google-chrome. The gate needs a preload shim injecting executablePath.
  - npm ci needs PUPPETEER_SKIP_DOWNLOAD=1.
  - Worktrees live in ~/Projects/bsb-*.

## 2026-12-04 ~02:30 UTC: DONE. Both passes shipped, plus perf (CC Friday, NixVox session)
All work from this handoff is on main. **Nothing on this branch is pending any more.** This branch stays an orphan context record; never merge it.

| PR | What | main |
|---|---|---|
| #637 | gate-77 flake fix (real-state waits) | `29fcb577` |
| #638 | **v2.31.0 release polish** (issue 635) | `b13f0f15` |
| #640 | **v2.32.0 cosmetic pass** (issue 636) | `124ea29d` |
| #641 | **v2.32.1 perf pass**: post shader skipped at OFF, 14% cheaper at FULL on software GL (pixel-identical, `tools/qa/shader-equivalence.mjs`); **SCREEN FX AUTO** default (FULL with a GPU, REDUCED on software GL) | `70585068` |
| #642 | gate-77: TODAY / DAILY EVENT header follows the event calendar (failed on every normal day) | `8fc71823` |
| #639 | gate-77: poll the shop autoprompt and W5 grid pages | `e1154f29` |

Late fixes found by CI while landing:
- **#638:** MORE's POSTCARD, HOW TO PLAY and BAD PHYSICS rows were dead; the portrait rotate screen ran at 2 fps on software GL.
- **#640:**
  - A slow cold boot dropped the Title into attract mode on frame 1. Timers set in `create()` used the scene clock, which is still 0 there.
  - The Title, Game Over and biome Jest suites needed a GlitchPipeline mock.
  - The BsodWall pool was unbounded, which ran headless replay out of memory.

Known gaps carried forward (see the #638 and #640 PR bodies):
- Not yet compact on phones: the jukebox keys and the Game Over modal views.
- MORE reopens with the cursor on the first row.
- The Title hint row shows faintly under open views.
- The music ticker clips mid-marquee.
- No LICENSE file.
- Stale "MANAGE SOUND" in some music and PWA smoke tools.
- The Reduce Motion crash frame needs a playtest.
- The main chunk is ~1.6 MB.
- An offline museum PreloadScene hang was seen twice in CI and not explained; the test now dumps the page state.

**Handed off:** Marvin started a release-readiness session on a different account. It cannot message CC Friday; coordination goes through GitHub and Marvin. The `~/Projects/bsb-*` worktrees on NixVox were removed in this cleanup. Branches stay on origin.
