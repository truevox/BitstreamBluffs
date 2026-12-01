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

---

## Measured real-physics result — November 29, 2026

The first full source-clean implementation was committed at **`85673b360908aaa61d79b56e56e430310303682a` before the final 32-episode sample**. Source-causal SHA-256 `e35d7367c4ab996e3355793240a9bd59c7684827cfbe996d5dccca6212835c97` covers **86** actual source and JSON content files; SIM_REVISION=9. All results were produced by genuine compiled Phaser/Matter RunScene at 120 Hz under stock *permanent equipment*. Naturally collected temporary pickups are **not suppressed** and can materially assist; this does not test a naked no-pickup trajectory.

**Four different seed/mask/pinned targets × four scripts × TWO byte-identical real-physics executions each = 32 Matter runs; 62,990 actual executed ticks across all repetitions.** The complete record and both repeated causal traces per trial are archived losslessly at [`docs/evidence/issue127-matter-reachability-20261129.json.gz`](evidence/issue127-matter-reachability-20261129.json.gz). Uncompressed SHA-256 `c25402765a3d41d84f7bbcd067ce7cc6bab25d446fc7e21befe06570baba55b9`; gzip SHA-256 `4e0fc18bd35c310d706bad4ec940e44ff7addaef602aee4559580303c4dbacba` (fixed gzip timestamp). Verify via `node tools/qa/issue127-matter-reachability-audit.mjs docs/evidence/issue127-matter-reachability-20261129.json.gz`; the audit checks committed original source bytes, full static content fingerprint, exact generated targets, all actual policies, every repeated raw trial, individual physical causal witnesses, and no fabricated fairness verdict.

| Pinned seed/mask and target | Stock push/no Hop | Oracle-timed Hop at 320 / 200 / 120 px | Interpretation |
|---|---|---|---|
| `fair1153` mask 16, Packet Spike, x=6327px (Debutmont) | Died at that spike at tick 1459 | **All three passed it**; first clearance ticks 1495–1497, later died at another spike ~x=8120 | Physical scripted passage observed, but `packetBurst` was active at clearance, so all are **assisted** |
| `fair15` mask 0, Packet Spike, x=7022px (Debutmont) | Died there at tick 1849 | All died there at tick 1849. Each Hop **input** was attempted at tick 1838 but no airborne motion was observed | This script failed; **does not prove a Hop or the course impossible** |
| `fair4` mask 16, Glitch Chasm, x=7745px (Debutmont) | Died at chasm tick 1901 | 320/200 px hops died; **120px Hop passed** at tick 1973, later died at x~15955 | Physical passage observed, but the run collected temporary items earlier and is conservatively classified **assisted** |
| `fair15` mask 16, Crystal Cavern Packet Spike, x=57548px (2.88km) | Died much earlier, x~7001 | All died before reaching Crystal Cavern | **Not tested at the biome target; verdict unknown**, not a fairness failure |

Summary of the 16 **distinct** case/policy outcomes: **8 died near the selected hazard, 4 passed with prior/active assistance, 4 died before reaching the deep biome target; ZERO unprotected-clearance claims and ZERO impossibility claims.** The 32 physical repetitions were equal pairwise. Hop input and *actual observed airborne state* are separate fields, preventing us from calling a button press a physically successful hop.

This is a useful foundation for future fairness CI, but an explicitly **limited** proof. It only samples scripted trajectories on early home-biome terrain plus one not-reached deep Crystal Cavern target. It neither measures reaction windows nor tests authored multi-layer branch joins, alternative loadouts, latency, or actual player tapes. It does NOT make the game easier, change a generator, or give rewards. Future #127 work should source new challenging seeds and record reliable native GhostTape evidence for *human-accessible* traversal without oracle knowledge; some may remain provably unresolved until more powerful control search exists.

## November 30 follow-up: warning-triggered response and explicit route/layer topology

The original four scripts remain exact historic evidence from November 29. A **new** developer-only optional trial mode now listens for the **actual ground-hazard telegraph first-warn** emitted by RunScene, without using the target's world X to trigger a hop. It attempts exactly one Hop after either **250 ms** or **450 ms** of fixed-tick reaction delay, without retiming an impossible grounded input. A missing warning, an airborne response, a later fatal collision, and collected temporary powerups remain recorded and never count as an unprotected, human-fair success. The 250/450ms values are controlled sensitivities, **not** evidence of measured human reaction times or a guarantee that the visual/sound cue is legible. The target case is still chosen by a researcher with advance knowledge and cannot certify typical novice play. The classification logic independently rejects a claimed response edge before a real warning, a forged delay, or an invented Hop after no warning. CI executes every early candidate in both delays with true production RunScene/Matter and two repeatable raw causal trials.

A bounded, pure **geometric-only** layered route plan is defined in tools/qa/issue127-route-layer-graph.mjs. It validates route-node provenance by chunk/interval, explicit forward connections and joins, unique IDs, and disjoint graph paths. The current real generator is verified as a *single* continuous ground route. A two-layer fork/rejoin fixture checks planned future branch semantics; a disconnected layer cannot be called reached merely because its world X overlaps an accessible lane. The graph result explicitly returns physicalReachable=null and cannot certify human or physics reachability. It does not change level generation or pretend alternative routes ship.

**Open gates:** this is still QA infrastructure, not an approved fairness certificate. Actual human-facing native GhostTape of an unprotected, reaction-timed traversal; an observed genuinely unfair seed or documented bound on all admissible stock actions; source-independent physical verification; physically authored branch-layer courses; and human playtests remain unfinished. Do **not** close #127 on route topology or automated response alone.

### GO-cue correction: warning is not an immediate Hop command

The first 250/450ms warning-response battery was intentionally too simplistic: the initial amber/red **warn** often precedes the lime **GO** hop window by over a second. A failed early-warning Hop does not show too little warning, and MUST NOT be described as an unfair hazard. The second battery instead waits for the **real RunScene lime GO state** before scheduling one normal input after 150ms or 250ms. The cue is observed on the next controller poll; no world-X oracle, teleport or retry is permitted. Both timelines and grounded/airborne failures are source-verified. This tests two bounded *hypothetical* response delays, not accessibility, perceived human reaction, or a full fair-course verdict.

### Replaying native source tapes (opt-in, no player data)

Set ISSUE127_TAPE_REPLAY=1 when running the same browser trial. One additional in-memory production GhostRecorder tape is passed to the game's own TapePlayer in a brand-new 120Hz production Matter scene. Every stored native sled checkpoint, independent subsystem causal checkpoint, tick count, score, distance and crash outcome must agree. The tape is attached to the private QA JSON output under nativeReplay; it is not uploaded to GhostLibrary, saved as a public run, marked Verified, or counted as a human demonstration. The CI gate runs this proof after the negative-inclusive trial matrix. A genuine replayed *failure* is honest evidence, not a fairness or impossibility verdict.

## November 30: clean first-fatal candidate and human-capture setup

A deterministic seed search found a better candidate for a *real first-encounter player test*: **`human127-00258`**, biome mask `0`, pinned daily rule `featherweight` from 2026-11-29. Its first fatal hazard is a `glitchChasm` in chunk 4 at spawn X **7406px**. The first 12 generated chunks contain **no powerups before that target**; the only earlier hazard is a nonfatal `groomerCat`. The candidate is now pinned by `tests/qa/issue127-human-candidate.test.mjs` and the `--cases human` mode in the existing real-Matter runner.

The exact-source compiled Chromium / production RunScene / Matter run is committed to [`docs/evidence/issue127-human-candidate-20261130.json.gz`](evidence/issue127-human-candidate-20261130.json.gz). It was measured from clean source commit **`79ee7c2e5b7d811680523f8f9957438512dd1558`**, with source-set SHA-256 **`07b38f0cfb41083e0b9fc6d4485de4df4c39a7e0826e8eecfcf4b0016b9b47b5`**. Four policies × two identical executions = **8 real Matter executions**, all with zero collected pickups and no shield, boost or invulnerability:

| Input policy | Actual response | Result |
|---|---|---|
| Stock push | No Hop | Glitch Chasm collision at tick 2046 |
| 250ms after amber/red first warning | Hop at tick 1749; GO had not yet arrived | Collision at tick 1994; this is an intentionally early response, not evidence that the warning is absent |
| 150ms after the actual lime GO cue | GO at tick 2014; Hop at tick 2032; airborne tick 2033 | Cleared target at tick 2131; remained unprotected through tick 2400 |
| 250ms after the actual lime GO cue | GO at tick 2014; Hop at tick 2044 | Collision at tick 2046, two simulation ticks after the Hop edge |

Both repetitions of every policy were byte-identical. The GO-150 native GhostRecorder tape replayed through the production TapePlayer and Matter engine: **20 checkpoints, 3 input edges, exact result/fingerprint match**. The candidate therefore exposes a sharp **scripted** response sensitivity: 150ms passes, 250ms fails. The amber warning arrives earlier and is not an immediate Hop instruction. This is a strong reason to measure an actual player's perception and response, **not** a human reaction-time measurement and **not** a fairness or impossibility verdict.

### Private first-encounter capture

`tools/qa/issue127-human-playtest.html` is a developer-only interactive page for the owner to play this exact seed naturally. It:

- clears only the dedicated QA origin and starts with a fresh local profile; the production `simulate.sledhead.ing` origin is not accessed;
- requires `?playtest=0`, disables playtest telemetry, and makes no measurement upload;
- fixes the same Featherweight daily rule, Original camera and Reduce Motion OFF;
- records actual InputRouter action edges, native GhostRecorder tape, telegraph state transitions, sound-cue calls/audio-context state, powerups, crash/landing events and device/viewport metadata;
- freezes 120 ticks after the target is passed, or at a 3600-tick horizon; a natural crash captures its normal end-of-run tape;
- leaves `humanPlayed` unattested in the JSON. The operator must confirm in chat that the run was played manually.

The page is served only from a private QA address and is not part of the production build or public game. Download its JSON after the run and attach it to the #127 review. A real player run is still required before drawing a human-accessibility conclusion. Until then **#127 remains open**; scripted probes, native tape replay and route-graph fixtures do not satisfy the human fairness gate.
