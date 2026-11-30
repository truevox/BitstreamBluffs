# #127: developer-only real-Matter reachability advisory — first slice

**Status: bounded scripted physical evidence, not a fairness certificate.** Follow-up to merged [#183](https://github.com/truevox/BitstreamBluffs/pull/183) geometric blind-hazard preflight and Morgan's earlier one-off stock-hazard witness. This adds a separate *real physics* sampling axis, leaving `RunScene`, `TerrainGenerator`, scoring, saves, player rewards, physics and replay unchanged. The previously documented 2.8km Shatter Wall → Spike case is kept as a *deep biome candidate*; it is not assumed reachable from a stock run.

## Core question and proof bar

For a canonical generated hazard, can at least one bounded, explicit, reproducible *scripted* stock-equipment control sequence physically travel beyond the hazard's horizontal position using real Phaser/Matter, and without a shield or power-up? The answer **can** be yes (existential physical witness), or **unknown** (the script fails, dies, or stops before the target). A timed hop using exact hazard coordinates is **oracle-assisted navigation**. It is NOT evidence a human can see/react, nor that every loadout, route, and physics revision is reachable. A collision is not an impossible-course verdict. Future branch/layer topology and realistic latency/telegraph modeling are separate acceptance work.

`tools/qa/issue127-matter-reachability-run.mjs` pins the *unmodified* production generator's concrete hazard id/chunk/spawn X/Y for selected test seeds, builds a fresh developer-only real-physics HTML module with the project's authoritative `RunScene` and actual Phaser Matter via the existing QA bridge, and executes a bounded 120Hz scene for each script:

- `stock-push`: pushes normally without intentional hop.
- `oracle-hop-320`, `oracle-hop-200`, `oracle-hop-120`: hold normal push and send ONE Hop input edge when the grounded sled comes within approximately 320/200/120 px of the chosen target. This scripted oracle knows the exact target position; it is stronger than a human sight-line test. Reproducible input generator in source; **not** a portable native GhostTape and never a human-submitted rank.

Every episode records actual `RunScene` tick, distance, score, fatal cause/id, target spawn observed *in the active runtime*, a precise passed-target tick (sled trailing physics bound beyond target X+margin), pickup/protection/boost flags, requested Hop edge and observed subsequent airborne tick, and the 120-tick causal fingerprints from the authoritative replay capture. Every policy/case runs twice in independent scene instances; BOTH raw causal trials are archived (compressed duplicate traces are cheap), with byte-for-byte comparison; **any mismatch invalidates the full report**. Runs are source-bound to a clean Git commit and SHA-256 of the real simulator, generator, policy/client and runner. No source edits are permitted during trials. No API calls, network players, live UI, user saves or asset downloads are needed.

Statuses are intentionally limited: `passed-target-unprotected`, `passed-target-assisted`, `unverified-target-passed-position`, `died-near-pinned-target`, `died-before-clearance`, `horizon-ended-before-clearance`, and `unknown-incomplete`. Even a passed target does not imply a safe reachable *route* beyond its vicinity, nor address hidden hazards or fairness. A target not actually loaded into the physics runtime cannot be certified as passed, even if the sled's X coordinate advances past the expected spawn. Historical static geometry origin X and actual runtime hazard center are both captured for source comparison; moving hazards and air hazards need separate motion/airborne verification.

## Reproduction and release boundaries

```bash
npm ci --prefer-offline --ignore-scripts
node --test tools/qa/issue127-matter-reachability-core.test.mjs
node tools/ruleset/build-ruleset.mjs --check-identity
# Use a CLEAN committed checkout and a NEW output path under /tmp:
CHROMIUM_EXECUTABLE=/usr/bin/chromium node \
 tools/qa/issue127-matter-reachability-run.mjs \
 --cases early --policies stock-push,oracle-hop-320,oracle-hop-200,oracle-hop-120 \
 --repeats 2 --out /tmp/bsb127-matter-first-evidence.json
```

Runs begin with stock equipment, but may collect naturally spawned temporary pickups; those are recorded and any prior or active boost/protection makes clearance *assisted*, even when it may not have been causally required. A failed scripted hop that never produces airborne motion is not evidence that a real Hop could not clear the hazard. The early examples are 316–387m into the original **home-biome** portion of the course, even when a later biome mask is enabled; **do not call these a Crystal Cavern or Vertigo Vents reachability proof**. The deep Crystal Cavern blind-successor target at ~2.88km is in the optional `--cases all` battery and expected to be unknown if stock scripts never survive that far. These tests do not cover procedural branch joins or two-layer routing. Static `tools/sim/terrain-preflight.mjs` remains the source of separate cross-chunk blind spacing candidates, not a physics oracle.

No additional in-game telemetry, user tracking, score or save mutation, version or SIM_REVISION bump. This is a P1 QA increment only; keep #127 open for challenging seed discoveries, real reaction-window controls, varied equipment, branch/layer topology, native saved ghost playback and independently verifiable player confidence.
