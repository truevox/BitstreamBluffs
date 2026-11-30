# P0 #122 — deterministic main-thread vs real-worker performance witness

**Local, November 30, 2026 (non-Chromebook).** This is a narrowly scoped
acceptance milestone for #122, NOT completion of #122 or admission of #24
training. The same bundled authoritative Phaser/Matter RunScene, pinned
2026-11-28 QA Daily clock, three fixed-seed input policies, and exact original
#491 causal/score/crash/recorder goldens run twelve times (four repeats each).

The browser runner measures two paths on **the same Chromium page**:
sequential synchronous main-thread RunScene calls and 1/2/4 genuine compiled
module Workers. Each path completes **5,832 authoritative ticks**, or **48.6
simulated seconds** across 12 episodes, and compares **every result object** to
the same already independently approved golden. Main-thread work deliberately
blocks the UI JavaScript thread; Workers are launched/terminated per lane-count
measurement. Worker wall-time includes startup/messaging; main-thread wall-time
does not include worker creation. Neither includes the Vite QA build.

## Actual local results — physics ticks per wall second

| Independent run | Main thread | 1 Worker | 2 Workers | 4 Workers |
|---|---:|---:|---:|---:|
| 1 | 10,958 | 7,111 | 9,640 | 9,064 |
| 2 | 11,433 | 6,645 | 8,101 | 7,456 |
| 3 | 8,196 | 6,143 | 8,523 | 6,480 |

No speedup entitlement is asserted. In these three trials two Workers beat
one, four failed to beat two, and two beat the blocking main thread just once.
The machine was a headless Chromium QA host reporting hardwareConcurrency=8
and deviceMemory=32 GiB (browser hints, not physical inventory).
Performance varies with CPU contention and browser startup effects. **CI
verifies identity and timing but has no minimum speed threshold.** See
the earlier independent 1/2/4 Worker runs in issue134-real-physics-worker-throughput.md.

## What is proven versus missing

Proven: same-source native Matter across main vs real Workers; exact causal
fingerprints and terminal scores for each job; measured throughput; 1/2/4
independent Worker instances; clean termination; no duplicated/lost ticks; no
fake training or web Sim-Slot entitlement. Original pinned goldens are never
rewritten merely to make a benchmark pass.

**Still NOT measured:** per-Worker/process memory (memoryMiB:null), thermals,
real Ride frame latency or foreground responsiveness during training, mobile
CPU pressure, uninterrupted 300-second in-biome contacts, production SimWorld
API/worker-pool integration, or a representative physical Chromebook.
Headless RAF gaps are scheduling hints only. Those gates must remain open
before #122 can be marked completed.

Reproduce with pinned dependencies and a local Chromium installation:

    npm test -- --runInBand tests/replay/real-runscene-worker-golden.test.js tests/replay/real-physics-throughput-main.test.js
    CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/test-physics-worker-browser.mjs

Exact-head workflow: .github/workflows/real-runscene-worker-physics-qa.yml.
This is QA-only: no player-submitted run, no human/AI training provenance.
