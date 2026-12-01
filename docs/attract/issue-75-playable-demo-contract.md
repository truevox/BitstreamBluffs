# P1 #75 — playable attract demo implementation contract (not shipped)

Status: **design and acceptance gates only**. The existing v2.25.35 Title Reel is decorative, not a playable recording. Do not enable gameplay from it by reinterpreting `src/data/attractPhysicsReel.json` as a GhostTape: it lacks the full replay header, trace, authoritative sled checkpoints and one-tick handoff proof.

## User-facing target

After 20 seconds of inactivity, show a recognizable actual course with an unranked demonstration sled. Explain with one short, unobtrusive prompt that pressing PLAY takes the controls. At control handoff, no silent replay seek or extra confirmation may be perceived by the player; the demonstration becomes a responsive practice run. A player who wants the ordinary ranked run must still have an obvious path back to the existing menu. Touch, keyboard and gamepad must agree. Honor reduced motion with a stable menu and explicit PLAY DEMO control; no autoplaying camera motion under that preference.

## Source and authority

1. Produce a **complete** versioned GhostTape from real production RunScene/Matter through an isolated tools/attract-only harness; preserve the historical `tools/lab/qa-real-physics-runner.mjs` checksum and the independent physics golden. Include exact seed, biome mask, daily rule, loadout, initial pose, RNG streams, packed input changes, authoritative 120-tick sled checkpoints and 4-tick float trace. No synthesizing missing state from the 100 decorative pose samples. Stamp the current compile-time ruleset ID and SIM_REVISION.
2. Pick a demonstrated **surviving, interesting** handoff tick from preregistered deterministic candidates, not just a visually high-scoring failure. Keep explicit authorship: this is a scripted QA demonstration, **not human training data**, a learned AI, a Verified run, or a leaderboard entry.
3. Reuse `buildTakeoverDescriptor`, `validateTakeoverDescriptor`, `primeTakeover`/`launchTakeover`, and RunScene's existing bounded `seekTo` + verification. Reject on any mismatch; never silently fall back to an ordinary, ranked start. The current takeover READY phase consumes the next confirm and resumes at tick N+1; a demo-specific path needs carefully proven one-gesture live takeover without letting the triggering key become a hop, pause or score event.
4. `RunScene.unrankedPractice` must be set before tick 0 and must suppress all RunRecords, progression, XP/bits, GhostLibrary/evidence writes, stats, missions, daily rankings and external submissions. Leave one-use suspend/resume slots untouched. Do not create a second game physics engine or independent state-restoration path.

## UX and performance gates

- Preserve the existing non-demo **wake-first-input-is-swallowed** contract: normal wake never starts a ranked run. A visibly labeled demo PLAY action is the sole exception, and it must be gesture- and focus-safe rather than firing on arbitrary mouse movement.
- Precompute or prewarm a verified demo state **without** advancing menu physics or incurring an idle worker. Verify on physical Chromebook. If the expensive initial seek makes instant takeover infeasible, show an explicit bounded loading state and **do not advertise instant** until measured and proven.
- Do not auto-start demo while a modal, resumed save, postcard invite or accessibility setting is active. Stop all demo callbacks on Title shutdown and refresh of the ruleset. No remote media fetch, telemetry or storage mutation simply for idling.
- The tiny cosmetic Title Reel remains the fast safe fallback when replay validation fails. Avoid clutter and preserve the menu's start, suspend and postcard controls.

## Required proof before release

- Real compiled Chromium: enter at 20s idle; display a **moving world and actual sled**, not just a cosmetic avatar; show stable deterministic camera/terrain/sled; press/tap PLAY once; actual RunScene is live at N+1 with no duplicate/replayed tick and no stuck input edge. Separate keyboard, mouse/touch and gamepad cases.
- Same-build exact source/combined fingerprint and full checkpoint/trace replay checks pass. Mutations of seed, rule, loadout, inputs, checkpoints, trace, timestamp and ruleset all fail closed with a visible recovery route. Compare to independent golden rather than blessing newly generated values.
- Verify zero writes to rank, RunRecord, progression, missions, GhostLibrary, evidence and save stores through takeover, crash, pause/retry, quit, refresh and multiple tabs. Re-run offline PWA and cross-version suspend tests.
- Reduced-motion, keyboard focus, screen-reader semantics, poor FPS and physical Chromebook are exercised. Record first-input-to-live p50/p95 and cold-start/idle costs, plus first-play conversion and replay/return behavior before claiming retention benefit.
- New `tools/attract/**` test-only runners must not alter frozen #516 Phase 0 audit source, physics/ruleset identity, or #529/#535 experiments. Separate branch and CI. [skip netlify]

Implementation dependency to resolve first: `RunScene._finishSeek()` currently enters READY and `_takeoverGo()` consumes a **second** fresh confirm; `TitleScene._wakeGate()` swallows attract wake. These existing safety contracts must be made compatible with an explicit demo action without modifying the ordinary routes. No playable demo release until this is experimentally demonstrated.
