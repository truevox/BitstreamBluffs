# #134 / #122: real authoritative SimWorld in a Chromium Worker (QA gate)

This milestone exercises the **merged production `createSimWorld` boundary** (PR
#599) on a real `RunScene` and Phaser Matter engine, inside an actual Chromium
module Worker. It shares the source game tick, score, terrain and GhostRecorder.
The only harness duplication is the **QA-only inert Phaser presentation host**
`tools/lab/qa-simworld-host.mjs`; no physics or score functions are reimplemented.
The original source-pinned `qa-real-physics-runner.mjs` stays unchanged and is
used as the independent comparison oracle.

The `qa-simworld-worker.mjs` offers both the direct test transport and the
existing #134 `run-physics-qa` protocol. The same Worker therefore runs in the
**pre-existing #134 indexed episode scheduler and #453 explicit resource
governor**, not a new scheduler or synthetic RNG test. Four independent
real-Matter episodes are checked against historical RunScene evidence in the
main browser thread and the actual Worker, down to native 120-tick causal
fingerprint checkpoints, tick/score/distance, terminal crash and recorder
outcome. The recorder is retained across production crash cleanup and every
checkpoint is checked against native GhostRecorder; any failure fails closed (including an injected native recorder failure at tick 120). A real hazard/terrain death can clear the recorder; the test explicitly
captures checkpoints at each tick boundary **before** production finalization
clears the recorder. The original unmodified runner independently witnesses
the same checkpoints on a natural tick-618 crash. Includes per-policy and
all-biome-mask cases, 1-worker vs physically overlapping 2-worker deterministic aggregation
(peak Worker lifecycle counts), independently verified indexed seeds, pinned
Node/Chromium historical golden, Ride
admission denial and a fail-closed oversized episode request.

## Deliberate boundaries

- **QA-only** Vite entrypoint with a narrow `phaser` alias: does not modify the
  player's bundled Phaser, physics, save files, musical score, or game UI. The
  fresh, disposable localhost Playwright origin may receive ordinary
  RunScene tutorial-hint `localStorage` keys; no production user origin,
  genuine save slot, or player session is present. Do NOT reuse with a live
  website origin or claim the QA runner performs absolutely zero storage writes.
- Existing simulated test-only requests for **two diagnostic Workers** do not
  authorize another web Sim-Slot. Web remains one authorized slot.
- A fresh Worker is still created per episode; this does not implement a
  persistent production trainer/Idle pool or a real campaign checkpoint.
- No player-facing Ride active/visibility signal is connected to the running
  game; the QA gate explicitly supplies test signals.
- No physical Chromebook run, thermal/battery/memory proof, or 300-second
  **single uninterrupted surviving** run is claimed. Synthetic samples do not
  establish device responsiveness or automatic safe concurrency.
- No trainer weights, verified runs, online rewards, spending, public results,
  attestation or purchases are admitted.

**Keep both #134 and #122 open.** Future work: connect real player ownership,
producer/consumer trainer ABI and cancellation, safe reusable worker lifespan,
actual device budget ramp, and finish #122's production standalone headless
host and long-horizon acceptance criteria. No Netlify build is necessary.
