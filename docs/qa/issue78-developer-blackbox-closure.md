# P1 #78 — Full local Black Box bug-report handoff (2026-11-30)

## For a player

After a finished ordinary run, Game Over offers **REPORT R/RT**. Opening REPORT is read-only; it does not upload, identify, download or opt the player into a public board. The player must explicitly choose **EXPORT** to download the exact canonical `<sha256>.bbreplay` file (introduced earlier by #480). The user must separately choose whether to send that downloaded file to a developer. A digest is integrity, **not** authentication, proof of original human skill or consent for AI training. Public verification and ranked rewards remain separate.

## For a developer

Run the game built from the matching source; locally `npm run build` first. Obtain the **original player-exported file** with permission. On an authorized local machine:

```sh
node tools/qa/issue78-reproduce-bbreplay.mjs \
  --file '/path/to/<sha256>.bbreplay' --dist dist
```

The CLI demands an ordinary regular file with a SHA256-based download name, 16 MiB maximum, stable metadata and matching digest; symlink import is refused. It checks the exact committed current ruleset and the canonical manifest/input/checkpoint grammar via the existing #135 `prepareReplayEvidence` trust helper. No legacy SIM fallback, no guessed player identity, no weak integrity bypass. Missing, malformed, manipulated, divergent, old-SIM, unsupported-lane, short, incomplete, scripted non-causal or unreplayable evidence fails **closed**, with one generic stderr error and zero stdout. The developer can retain the original private file separately; this command writes nothing.

Successful result is a tiny `bb-local-blackbox-reproduction-v1` receipt: `reproduced-unverified`, count of matched checkpoints, local-only flag, and network-block counter. It deliberately excludes seed, run ID, original file path/name, digest, score, distance, exact crash tick, coordinates, device identifiers, private profile, source tape, and original untrusted payload. **It does not prove the original player's crash category, crash identity, a game defect, human play, ranking eligibility or authorized economy.**
## Actual source-locked physical proof, and strict limitations

The tool boots a fresh Chromium profile on a loopback Vite production preview, blocks service workers, outbound HTTP and WebSockets, refuses non-GET/HEAD requests and redirects, and reconstructs the original source-reported course from **canonical evidence bytes**. It executes actual Phaser/Matter `RunScene` playback under `TapePlayer` with native 120Hz checkpoints, independently recomputes 13-subsystem fingerprints, start pose, physics RNG, fatal next tick, final score and distance, and compares with the manifest's recorded facts. No `lastRecord`, `lastGhostTape` or ranked `RUN_END` may be written. This is a **developer-controlled local reproduction**, not a public verification issuer.

The native compiled browser acceptance uses the existing source-stamped fixture with real Matter hazard contact (not a teleported fatal wall). It produced a naturally fatal recorded normal run, then used the actual Game Over REPORT and EXPORT pointer targets, retrieved EXACT downloaded bytes, passed the file through both the CLI and the direct comparator in separate clean Chromium contexts, and matched **12/12** canonical checkpoints with a fatal outcome. The recorder uses a deterministic headless game loop; after the physical crash, the acceptance drives Game Over's visual frames separately and settles only CRT modal presentation to permit real Playwright pointer hit testing. A separate production-compiled `issue78-report-gameover-browser.mjs` verifies genuine animation timing and real report/export pointer consent without that fixture setup.

**Critical negative control:** the original #78 UI test induces an early death by manually moving the BSOD wall, which is NOT an authorized pad input and is NOT present on the resulting canonical evidence. That player-download remains byte-valid but MUST fail independent reproduction; do not make it pass by changing the recorder, weakening checkpoints or hiding the intervention. Other tests refuse wrong filename/hash, a modified byte, missing files, and symlink imports.

Two separate historic formats remain: the existing `benchmark-replay.mjs --crash-brief-build --tape` consumes an actual complete raw GhostTape JSON, whereas the player-facing button exports `.bbreplay`. They are not the same artifact. This CLI bridges the existing `.bbreplay` using the already-established independent exact native-Matter comparator, without fabricating a raw GhostTape header or claiming the current build's source SHA has been cryptographically signed.

## Release gates

Exact PR HEAD checkout, source ruleset/build identity checks, focused replay/Jest checks, production Vite build, genuine native Matter Chromium positive with actual player export/CLI, deliberate forced-wall failure, and file tamper controls. No Netlify preview, game physics, progress, sound, content, replay format, public ranking or SIM_REVISION change. No player identity or score publication is enabled.
