# P1 #193 — private Snowpack audition and original-stem DSP closure

**Owner direction (2026-11-29):** Marvin explicitly approved the current original-stem biome effects and 33 original recordings as good enough to ship. Further mix tuning and the remaining 29 melody-transcription corrections are post-wishlist polish. This does not waive technical correctness or the separate commercial-media-rights gate (#448).

## Existing implementation already on `main`

The production original-stem effect graph and physics signal pipeline are already integrated in main (source integration commit [`69a6fb4674335d2496a801ddd7dcaabcb0a4a8bd`](https://github.com/truevox/BitstreamBluffs/commit/69a6fb4674335d2496a801ddd7dcaabcb0a4a8bd); this PR adds only a developer tool, privacy gate and evidence).

- `DynamicOrchestraPresets.orchestraPreset('debutmont', stem)` installs the original-stem Snowpack effect on each original Debumont instrumental stem, with Powdery defaults (0.72 for most stems, 0.56 bass). The original samples, note events, stereo sources and music clock are preserved.
- `StemMusicDirector` clears the Snowpack depth on the real grounded→airborne transition and restores it on landing. `onLanding` consumes the existing authoritative `impactSpeedPxS`/landing quality via `SnowpackImpact` → shared `MusicPhysicsSignals.impactFromLanding`; no new collision, terrain read, score, physics RNG or clock.
- `MusicFXGraph` implements the Snowpack acoustic blanket with two low-pass stages, high-shelf absorption, attack compression and bounded two-stage landing burial. A new jump cancels the landing tail; no graph rebuild or playback restart.
- The same current-main presentation pipeline includes the 12 biome-specific original-stem chains, Scrapheap original-drum physics response, read-only continuous motion/contact/airborne/landing controls, existing biome crossfades, and the code catalog for the owner-authorized 33-song original-stem integration. Existing source beat candidates remain explicitly unverified and do not control authoritative gameplay timing.
- No private original/derived audio is stored in this repository. The private 33-song source archive remains separately owned and mounted only in authorized private previews. The current local archive mount contains catalog/audit metadata only, not the OGG pack payloads, so this work does not claim a fresh 33-song media decode; the existing 33/33 real-Chromium playback report and 12-biome DSP report remain the historical source evidence in `docs/music-review/20261123-current-main-33-song-integration.md` and `docs/music-review/20261123-sim8-all-biomes-33-song-owner-listening-integration.md`.

## Final missing #193 deliverable

`tools/music/snowpack-audition.html` is a **developer-only Vite page**, intentionally not listed as a production build input. The player selects one local audio file (64 MiB cap); the page decodes it in the current tab and runs the exact production `MusicFXGraph` Snowpack processor. It offers:

- Powdery, deep-snow and dry presets plus continuous depth slider
- A/B original-versus-processed paths using the same running source (no restart)
- Manual jump/soft-land/hard-land audition triggers; landing strength uses the same bounded `snowpackImpactFromLanding` conversion as gameplay
- Visible warning that these are manual sound-design triggers, not physics evidence

The page has no sample assets, remote references, fetch/XHR/WebSocket/upload, cookie, local/session storage, IndexedDB, or output persistence. It is absent from the production Vite build. No private source or derivative audio is committed or published.

## Repeatable proof

```sh
npm test -- --runInBand \
  tests/src/snowpack-audition-privacy.test.js \
  tests/src/music-fx.test.js \
  tests/src/dynamic-orchestra.test.js \
  tests/src/snowpack-landing-audio.test.js \
  tests/src/music-five-biome-integration.test.js \
  tests/src/music-physics-stems.test.js \
  tests/src/music-pack.test.js \
  tests/src/adaptive-music-router.test.js \
  tests/src/adaptive-music-director.test.js \
  tests/src/biome-effects-runscene.test.js \
  tests/src/music-selection.test.js \
  tests/src/music-gym-beat-timing.test.js \
  tests/src/music-synthetic-meter.test.js \
  tests/src/music-world-sign-map.test.js \
  tests/src/music-remote-catalog.test.js \
  tests/src/music-review-queue.test.js \
  tests/src/music-lab-source-waveform.test.js \
  tests/src/music-lab-stem-mix.test.js \
  tests/src/audio-output-peak-guard.test.js \
  tests/src/mixed-output-truepeak.test.js \
  tests/src/fatal-qa-peak-gate.test.js \
  tests/src/private-music-qa-safety.test.js \
  tests/src/pwa-mono-stem-variants.test.js \
  tests/src/pwa-music-cache.test.js \
  tests/src/pwa-music-download-plan.test.js \
  tests/src/pwa-music-groups.test.js \
  tests/src/pwa-music-integrity-groups.test.js \
  tests/src/pwa-offline-music-arming.test.js \
  tests/src/song-crossfade-output-verifier.test.js \
  tests/src/audio-vinyl-pause-transport.test.js \
  tests/src/audio-vinyl-resume-frame-exact.test.js \
  tests/src/audio-bsod-wind-contract.test.js \
  tests/src/bsod-music-corruption.test.js
node tools/music/smoke-snowpack-local-audition.mjs
node tools/ruleset/build-ruleset.mjs --check
node tools/ruleset/build-ruleset.mjs --check-identity
npm run build
test ! -e dist/tools/music/snowpack-audition.html
```

The Chromium smoke synthesizes a harmless in-memory WAV fixture (not a source recording), loads it through the real file picker, proves nonzero Web Audio output, A/B, depth, jump/soft/hard landing and stop behavior, and verifies a later file selection wins despite an earlier delayed decode, rapid double-click cannot create an orphaned second source, and a queued `ended` event from an old source cannot stop a restarted one. It also verifies zero page errors, zero HTTP mutations, zero non-loopback requests, zero cookies/storage/IndexedDB entries. The Vite dev server is local-only; no sample audio is included. The production build exclusion is asserted separately.

### Local result, 2026-11-30

- **364/364 tests across 33 suites PASS**: Snowpack/Scrapheap Web Audio graph, physics signal conversion, original-stem default presets, biome routing, music selection/pack validation and mono fallback.
- **Real Chromium private audition PASS**: synthetic local WAV decoded to 1.25s; measured nonzero processed Web Audio output RMS **above 0.005**; original/processed A/B stayed on the same transport; selected depth **0.95**; shared landing conversion produced **0.30435** soft and **0.80435** hard impact values; a later file selection wins despite a delayed earlier decode; rapid double-click starts only one tracked source; immediate stop/restart is immune to stale `ended` events; zero page errors, zero remote/mutating HTTP requests, zero cookies/local/session storage/IndexedDB writes.
- Source ruleset check and build-identity check PASS; current identity `sha256:b64f82ff74caba18841bdb150de6e5b4e81a0d5fc0e5f2b3dd939ae36b22e42f`. `npm run build` PASS; both audition source files absent from `dist/`.
- **No fresh 33-song OGG decode is claimed in this run.** The current local private archive mount contains catalog/audit metadata only, not the OGG pack payloads. The previously completed 33/33 real-Chromium source playback and 12-biome DSP reports remain historical evidence in the two Nov 23 review documents linked above; Marvin's Nov 29 owner approval is the current artistic acceptance.

## Closure boundary

This closes the current owner-approved original-stem Snowpack/physics-DSP implementation request. The optional Impact/Momentum/Beat-Sculptor/Biome-Morph concepts were explicitly listed as separate future experiments, not release blockers; existing physical impact, continuous motion and biome transition integration are covered by the current code/tests. **No new beat grid is certified**: the 33 source beat candidates remain unverified and cannot alter game/Gym/World Dance timing. Full-song mastering/oversampled true-peak and third-party distribution rights are separate release gates; #448 remains open. This closure does not authorize publishing private recordings, does not alter the Metric or learning system, and does not change SIM revision, game score, replay authority or source stems.
