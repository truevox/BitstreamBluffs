# #424 native biome mask preservation in one-use Suspend/Resume

## Production bug and scope

A stock, unmodified classic run can legally select an explicit
nonzero biome mask through Title.startRun(seed, maskOverride), including
a typed seed-mask sharecode. Its full candidate and GhostRecorder
preserve that original mask. However, the v2.25.31 player Resume
controller reconstructed the fresh scene using the CURRENT profile's
enabled biomes whenever the fresh Title registry seed differed from
the saved run. On a cold PWA reload the registry seed differs, and a
saved run with mask 3 is re-created with mask 0. The strict terrain
configuration witness correctly refuses the mismatch, but the player
cannot resume an otherwise valid one-use stock save.

Real production-minified v2.25.31 failure was reproduced: source
Suspend succeeded with nonzero mask, Title showed a READY save,
but physical cold offline Resume never published RunScene.

## Reviewed correction

On explicit Resume, read the original biome mask from the recorded
native GhostRecorder section inside the single-use candidate file.
This is an exact uint32 and the recorder header seed must agree with
the candidate header seed. The pre-existing native recorder decoder,
terrain regeneration and hashed CONFIG witness independently validate
the complete saved world before stage activation. If the recorder
mask is forged/incoherent, strict restore rejects it, discards the
private stage and releases the READY claim; no gameplay or public
Verified authority is minted by client bytes.

The source mask always takes precedence over current profile, title
registry and later unlock changes. If other current profile settings
make the exact world impossible to reconstruct, the full codec still
refuses the restore without consuming the one-use slot. The change
DOES NOT enable boosted, magnet, Kodiak, Daily or gym saves and does
not provide an old-build migration. (v2.30.0 update: upgraded runs and
Run Glitch Mod runs ARE now suspendable, see the end of this file.)

The code change carries v2.25.32 so older v2.25.31 exact-build saves
remain incompatible and preserved, not silently relabeled. This is
a runtime reconstruction fix, not a SIM_REVISION change.

## Local browser evidence

Full real production-minified v2.25.32 Pages offline PWA, controlled
by its content-hashed service worker. The player physically clicks
Pause SUSPEND RUN, original source page closes, the whole context
goes offline, a NEW cached Title physically clicks R RESUME SAVE,
the original run ID and tick are verified on the resumed RUN_START,
source biome mask must match, local slot is consumed exactly once,
a separate offline Title finds it empty. Local PASS:
- mask 3: tick 184, saved 260680 bytes, resumed RUN_START at tick 184.
- mask 1: tick 182, saved 261476 bytes, resumed RUN_START at tick 182.
- Both had zero browser errors or outbound mutating requests.
- All external music catalog requests were blocked in synthetic QA.

Real opt-in upgrade mode was originally refused (v2.25.32). Since v2.30.0
(upgrades on by default; every default run carries a Glitch Mod pick) it is
suspendable, see "Upgraded and Glitch Mod runs" below. Magnet and Kodiak
denials are still exercised in the same exact-head workflow.

Focused tests validate 0,1,3, high unsigned masks, invalid numbers,
negative zero, missing/wrong-seed recorder and unsupported UI.
Native bear/magnet/boost restore still requires separate reviewed
schema and live-browser parity proof; those modes stay unsupported.

Reproduce:

    node tools/pwa/build-pages-site.mjs / dist-biome-qa
    node tools/savestate-experiment/test-player-suspend-biome-compiled-browser.mjs dist-biome-qa --mask=1
    node tools/savestate-experiment/test-player-suspend-biome-compiled-browser.mjs dist-biome-qa --mask=3
    node tools/savestate-experiment/test-player-suspend-biome-compiled-browser.mjs dist-biome-qa --upgraded=nomod
    node tools/savestate-experiment/test-player-suspend-biome-compiled-browser.mjs dist-biome-qa --upgraded=mod [--seed=mod-seed-N]

## Upgraded and Glitch Mod runs (v2.30.0, owner decision)

Upgrades are on by default and START RUN opens the Run Glitch Mod draft, so refusing `UPGRADED RUN` / `GLITCH MOD RUN` refused nearly every
default run. Both are now suspendable and restore exactly:

- The saved recorder header already carries `upgradeRanks`; it also carries the optional `glitchMod` (strictly validated, key present only for a
  mod run). `manualSuspendController` copies both into the one-shot `REG.RESUME_LOADOUT`; `RunScene.create` reads and clears it and builds
  `upgradeRun` (through `upgradeLoadoutForRun`, same filtering and key order as a fresh start) and `glitchModId` from it, NEVER from the live
  profile or `REG.GLITCH_MOD` (the replay path's rule). A profile change between Suspend and Resume (a purchase, UPGRADE MODE off) cannot alter the
  resumed run; `modded`, ledger fields and the OPEN / PURE board decision are therefore identical.
- ScoreManager's optional mod options (`lineBankMs`, `lineMulMax`, `trickPointsMul`, `noStyleShield`) are optional keys of the strict `score.options`
  subsystem schema (range checked; absent for a stock run, whose bytes are unchanged).
- Still refused: magnets, Kodiaks, boosts, official Daily / Draft Daily, Gym, practice, replay, crashed run, any other `modded` source.
- Evidence: `--upgraded=nomod|mod` (compiled PWA; the draft overlay is answered with a real key press, the profile is changed before the offline Resume,
  and ranks / mod / composed effects / Overclock and magnet state / header must equal the paused source), once for each of the eight mods
  (`--seed=mod-seed-N` selects the draft's card 1), and `test-resume-whole-run-parity-browser.mjs --modded` (whole-run tape / record / evidence parity).
