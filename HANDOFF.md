# HANDOFF: BsB cosmetic + release-polish passes (read this first)

Written 2026-12-03 by orchestrator session https://claude.ai/code/session_015knpxj1TcwoNZiLPLzF1vb, which is out of weekly budget.
Repo: truevox/BitstreamBluffs. Owner: Marvin. Branch `cc-friday/passes-handoff` (this one) is notes only. **Never merge it.**
Also read: PLAN.md (the approved plan, including the hard constraints), briefs/RULES.md (rules for every agent), STATUS.md (log).

## The ask
Marvin asked for two separate passes on Bitstream Bluffs, each aiming for a 20x improvement:
- **Release polish:** "feels like Wube shipped it."
- **Cosmetic:** "eye-catching, visually viral, true to the concept."

The ground rules:
- Each pass is its own issue and its own PR: polish is #635, cosmetic is #636.
- **You merge each PR yourself once CI is green.** Marvin authorized this.
- Merge polish first, then cosmetic.
- No simulation change in either pass: the rulesetId stays the same and SIM_REVISION is not bumped.

## Where everything is (all pushed)
| Branch | Head | State |
|---|---|---|
| main | fb554fc8 | v2.30.0 (#634 squash-merged, done) |
| cc-friday/release-polish-pass | 88e08ef4 | main + P1/P2 safety+boot, P7/P11 dev-cruft+perf, P8 strings, P4 Title #494, P5 Game Over #495, P6 Settings + P10 About |
| cc-friday/cosmetic-viral-pass | 33dd670a | main + C0/C2/C9 shader+EffectsLevel, C1/C5/C12 BSOD wall + crash + snapshot, C6/C8/C10/C11 fx+title, C3/C4/C7 sky+tunnel+atmosphere |
| wip/* | — | every work package's branch. All are already merged into their pass branch, so ignore them. |

Both pass branches pass `node tools/ruleset/build-ruleset.mjs --check --check-identity` and `npm run build`.

## Known test state (polish, `npm test -- tests/src`)
These 6 suites **fail on main too**, so they are pre-existing and not ours:
- run-start-rules
- bsod-gym-secret
- biome-debutmont-alias
- biome-tracking-runscene
- crash-legibility-runscene (`reg.remove is not a function`)
- biome-backdrops-w6

Also failing on main, outside tests/src: env-detection, phase0-30-population, issue127 (needs git history), steam-natural-play-candidates.

**One failure is ours, still open:** `tests/src/style-dividend.test.js` "STYLE DIVIDEND shows near SHARDS".
- Root cause is a real P5 bug. `packDetails` in `src/ui/GameOverLayout.js` caps DETAILS at `maxLines: 5`, but a run can produce about 10 lines. Rows past line 5 are silently dropped: RUN TIME, STYLE DIVIDEND, NEAR MISSES, DAILY STREAK.
- Planned fix:
  1. Make DETAILS_ORDER (in `src/scenes/GameOverScene.js`) list only the stats NOT already shown on the summary tab: BONUSES, RESET PENALTY, BEST FLOW, SHARDS (only when dividend > 0, placed just before STYLE DIVIDEND), STYLE DIVIDEND, BEST AIR / RUN TIME (whichever the summary cut), NEAR MISSES, DAILY STREAK. GLITCH MOD goes in only if the summary cut it.
  2. Set `DETAILS.lineH` to 9 and `maxLines` to 6. The last line then ends at y 72, which is below idY 76.
  3. Update the worst-case test in tests/src/gameover-layout.test.js to assert `dropped === 0` for the worst case.
  4. In style-dividend.test.js, use `lastIndexOf('SHARDS')`.
- Run `tests/src/gameover*` and `tests/src/style-dividend.test.js` afterwards.

Heavy replay suites (renderless-aggregate-300s, parity-matrix, simworld-render-readonly, renderGuard) run out of memory if anything else is running. Run them alone: `npm test -- --runInBand tests/replay`.

## Remaining work, in order
1. **Fix the DETAILS bug above.**
2. **Polish wave 3.** These are not started; brief Sonnet agents with briefs/RULES.md.
   - **P3:**
     - Auto-pause on tab hidden, window blur and gamepad disconnect, as a presentation pause. P6 already stores the `pauseOnBlur` setting (default on) in SaveStore; wire it up through InputRouter, a RunScene hook (attest it) and PauseScene.
     - Add a confirm step to Pause RESTART and QUIT TO TITLE, with stronger wording on an Official Daily. `src/ui/SettingsDialog.js` from P6 can be reused for the dialog.
     - Use sceneTransition instead of hard cuts.
   - **P9 (#496):**
     - Compact touch layout for Title, Game Over, Pause and Settings, triggered by a coarse pointer plus a small viewport. `src/ui/TouchProfile.js` from P6 helps here.
     - Touch targets at least 32 px; decision text at scale 2.
     - An on-brand rotate-your-device screen in portrait.
3. **Polish PR**, version v2.31.0:
   1. Run the gates in the PLAN.md "Verification" section.
   2. Capture the after gallery: `node tools/qa/gallery.mjs <out>`, then `node tools/qa/gallery-sheet.mjs <before> <after>`. The before gallery is in gallery-before/ on this branch. Commit the images under docs/evidence/.
   3. Bump package.json and package-lock.json, add the CHANGELOG entry, and re-pin the attract tape: `npm run build && node tools/attract/capture-compiled-production.mjs --write`.
   4. Update DESIGN.md.
   5. Open the PR. The title must start with `[skip netlify]`. The body needs `<!-- friday-issue: 635 -->` and `<!-- friday-scope: ... -->`. Create it via `gh api repos/truevox/BitstreamBluffs/pulls -f title=... -f head=... -f base=main`; GraphQL is blocked here.
   6. Merge once CI is green.
4. **Cosmetic integration review**, before its PR:
   - Cap the threat RGB split at about 2 texels in `src/shaders/glitch.frag` / `GlitchPipeline.js`.
   - The "CLEAN" popup overlaps the SIGNAL LOST stamp; fix it.
   - Run a frame-time probe: effects off measured 17.2 ms/frame and full 24.8 ms/frame on swiftshader. The target is within +10% of baseline, so reduce the cost or justify it.
   - Capture the after gallery, including EFFECTS=OFF and reduced-motion runs (`--reduced`).
5. **Cosmetic PR**, version v2.32.0:
   1. Merge main again after polish lands.
   2. Expected conflicts:
      - Settings: P6 split Views.js into `src/ui/SettingsView.js` with tabs. Cosmetic's "SCREEN FX" and "FLASHES" rows (C0) must move into SettingsView's VIDEO or ACCESSIBILITY tab.
      - SaveStore: both sides added the `effects` and `flashes` keys, with identical semantics.
      - GameOverScene: C12's 3-line CrashSnapshot hook.
      - TitleScene: C10 changes only `_buildLogo` and `_updateLogo`.
   3. Then follow the same release steps as polish, with `<!-- friday-issue: 636 -->`.

## Gotchas
- Run Jest via `npm test -- <paths>`. It needs `--experimental-vm-modules`; plain `npx jest` fails to parse every file.
- Playwright executablePath: /opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell
- `window.__bbGame` is gated by `qaHookAllowed()` in src/systems/DevMode.js: dev builds or `?qa=1`.
- START RUN goes through ModDraftScene. For a stock run, seed the profile `{v:1,upgradesChosen:true,upgradesEnabled:false}`.
- Editing a tripwire file (RunScene, Sled, Hazard, constants, ...) requires `node tools/ruleset/build-ruleset.mjs --attest "no-behavior-change: ..."`.
- New draw modules must be registered in PRESENTATION_FILES (tests/determinism/sim-math-boundary.test.js) and NON_CAUSAL_MODULES (src/systems/replay/rulesetRegistry.js).
- Visual randomness must use runRandom visual `.fork()` streams, never Math.random.
- Pushing: `git -c push.negotiate=true push`. "push negotiation failed" and "repository moved" messages are harmless.
- Use gitmoji commit messages. Commit and push constantly; Marvin may need to pick up remotely.
- Open questions for Marvin:
  - The repo has no LICENSE file. Ask before adding one.
  - `__bbGame` is hidden only on Netlify (BB_HIDE_QA_HOOK), not on Pages or itch.
  - The museum is public (decision made).
- The #634 owner session (session_015knpxihY7sUiDaHnVC7zaM) asked to hear before either PR merges.
