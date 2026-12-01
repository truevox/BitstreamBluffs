# P0 #134 - SimWorld worker-count throughput, memory and cancellation (QA-only evidence)

Measured 2026-12-01 with `tools/lab/bench-simworld-workers.mjs`. This answers
two unmet #134 acceptance items ("compare throughput and memory at several
worker counts" and cancellation that keeps the foreground responsive) **for the
existing QA batch path only**. It is indicative evidence from a shared 4-core
container, **not device acceptance**, not a performance guarantee, and not a
Chromebook forecast. No production source, scoring, entitlement or Verified
behaviour is touched.

## Exact command

```
CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome \
  node tools/lab/bench-simworld-workers.mjs --json bench.json
# defaults: --episodes 16 --reps 3 --counts 1,2,4
```

(Elsewhere use `playwright`'s own Chromium path for `CHROMIUM_EXECUTABLE`.) The
script builds the compiled, minified QA page (`tools/lab/qa-simworld.html`,
same Vite config/Phaser-stub alias as `test-simworld-worker-browser.mjs`),
serves it from a local HTTP server and drives it in headless Chromium. It is
not the full game bundle: a game `dist/` contains no QA client, so the existing
real-Worker scripts' compiled QA entry is reused.

## What is measured

- Path: `window.__simWorldQa.batch` -> `runRealPhysicsQaBatch` ->
  `evaluateLabWorkerBudget` + `runEpisodeBatch`, real module Workers running
  the real `createSimWorld`/RunScene/Matter (`qa-simworld-worker.mjs`). The
  existing path spawns and terminates one Worker per episode (no pool).
- Fixed batch: 16 episodes, campaign seed `P0-134-WORKER-COUNT-BENCH`, per-index
  seeds from `episodeSeed`, biomeMask 3, `tricks` input policy, 360 ticks each
  = 5,760 ticks per run (all 16 episodes ran the full 360 ticks; none crashed).
- One un-recorded warm-up batch, then 3 repetitions per count, run
  sequentially; wall clock is `performance.now()` around the batch call
  (includes Worker startup and messaging).
- Governor: measured runs pass `authorizedSlots=requestedSlots=N`, explicit
  `hardwareConcurrency: 8`, `deviceMemoryGiB: 16`. With the browser's REAL hints
  (`hardwareConcurrency` 4, `deviceMemory` 16) the governor admits 1 -> 1,
  2 -> 2, **4 -> 3** (`capacity-or-entitlement`; cpuCap = cores-1). So the
  4-worker rows were measured with explicit hint inputs overriding that cap, as
  the existing test does for its own hints; the governor was not modified or
  bypassed, and this is a diagnostic, not an endorsement of 4 lanes on 4 cores.
  Observed peak live Workers equalled the requested count in every run.

## Host context

| Item | Value |
|---|---|
| nproc | 4 (Intel Xeon @ 2.10GHz), 16,087 MiB RAM, shared with other agents |
| Chromium | Google Chrome for Testing 158.0.8127.36, headless, `--no-sandbox` swiftshader flags as existing scripts |
| navigator | hardwareConcurrency 4, deviceMemory 16, crossOriginIsolated false |
| Load average (1m) | 7.4 - 8.2 throughout the table runs (before/after each run in the JSON; 5m 9.0, 15m 10.2). The container was heavily contended by other work, so every figure is noisy. |

## Raw table (3 repetitions per count)

| Workers | Rep | Wall ms | Episodes/s | Ticks/s | Peak worker heap total MiB | Peak single worker MiB | Peak page heap MiB | Browser tree peak PSS MiB (idle baseline) | Load 1m before->after |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 1 | 4044.4 | 3.96 | 1424 | 5.8 | 5.8 | 16.3 | 263.2 (252.9) | 7.39 -> 7.84 |
| 1 | 2 | 3992.9 | 4.01 | 1443 | 5.1 | 5.1 | 16.8 | 259.6 (245.6) | 7.84 -> 8.01 |
| 1 | 3 | 4283.4 | 3.74 | 1345 | 6.1 | 6.1 | 17.3 | 277.4 (247.4) | 8.01 -> 7.93 |
| 2 | 1 | 2759.1 | 5.80 | 2088 | 10.5 | 6.1 | 17.7 | 294.9 (260.9) | 7.93 -> 7.93 |
| 2 | 2 | 2488.3 | 6.43 | 2315 | 11.0 | 6.0 | 17.9 | 293.8 (272.4) | 7.93 -> 8.10 |
| 2 | 3 | 2955.1 | 5.41 | 1949 | 11.8 | 6.7 | 12.9 | 293.9 (273.5) | 8.10 -> 8.17 |
| 4 | 1 | 2221.8 | 7.20 | 2592 | 18.2 | 6.6 | 13.0 | 331.5 (261.8) | 8.17 -> 8.17 |
| 4 | 2 | 2235.5 | 7.16 | 2577 | 16.5 | 5.6 | 12.7 | 324.9 (277.1) | 8.17 -> 8.17 |
| 4 | 3 | 2750.0 | 5.82 | 2095 | 18.4 | 6.0 | 5.9 | 305.3 (265.5) | 8.17 -> 8.08 |

## Summary (median and spread over 3 reps)

| Workers | Wall ms median (min-max) | Episodes/s median | Ticks/s median | Speedup vs 1 (median wall) | Peak worker heap total, median MiB | Browser tree peak PSS, median (max) MiB | Max setTimeout(0) latency seen in a timed run | Max rAF gap seen in a timed run |
|---:|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 4044.4 (3992.9-4283.4) | 3.96 | 1424 | 1.00x | 5.8 | 263.2 (277.4) | 35.3 ms | 16.8 ms |
| 2 | 2759.1 (2488.3-2955.1) | 5.80 | 2088 | 1.47x | 11.0 | 293.9 (294.9) | 59.4 ms | 50.0 ms |
| 4 | 2235.5 (2221.8-2750.0) | 7.16 | 2577 | 1.81x | 18.2 | 324.9 (331.5) | 102.2 ms | 83.4 ms |

Reading it: on this contended host 2 and 4 Workers were faster than 1 and
the 4-Worker median was best, but scaling was clearly sub-linear (1.47x / 1.81x),
spread is large relative to the gap between 2 and 4 (the 4-worker spread
reaches 2750 ms, overlapping the 2-worker range), and an earlier exploratory
pass of this same script (different load) gave different absolute numbers
(including 4 workers ~1.3 - 1.5 s once). Earlier single-run docs
(`issue134-real-physics-worker-throughput.md`) saw 4 workers fail to beat 2. Do
not infer a universal best count.

## Memory source (what was and was not measured)

- **Used:** (1) Chromium CDP `Runtime.getHeapUsage` `usedSize`, polled every
  20 ms on the page target and on every dedicated-worker target (attached via
  browser-level `Target` discovery); reported as peak summed worker V8 heap,
  peak single worker, and peak page heap. (2) Linux `/proc/<pid>/smaps_rollup`
  Pss summed across the whole Chromium process tree, polled every 50 ms
  (includes the browser, GPU/network helpers and renderer; "idle baseline" is the
  tree PSS just before the run).
- **Not used:** `performance.measureUserAgentSpecificMemory` is unavailable
  (page is not cross-origin isolated; `typeof` check false). `performance.memory`
  exists but is main-thread only, so it was not used. CDP heap polling is
  sampled: it can miss short spikes and only sees V8 heap (not Wasm/native/
  Matter off-heap or per-process OS memory). Peak PSS deltas vs baseline
  (about +10 to +30 MiB at 1 worker, +20 to +34 at 2, +40 to +70 at 4) include whole-browser
  noise and are indicative only.

## Determinism across worker counts

Per-episode SHA-256 of `JSON.stringify` of the full episode result (including
every 120 Hz causal-subsystem checkpoint and recorder fingerprints), in input
order. All 9 runs (3 counts x 3 reps) and a main-thread `qa.run` oracle produced
**byte-identical digest arrays**: `allByteIdenticalAcrossCountsAndReps: true`,
`allMatchMainThreadOracle: true`. Leading digest prefixes of the 16 episodes:
`9b4ae793 7c5a88a8 b74e59f9 5c82c171 7250143f 384f5f82 541d4423 1f2cd393
0f6b7485 07c89061 8b79aad4 2471cb1e 0d2a419e f6908dac 33edf510 d60c8296`.
A batch of 2 workers run after the cancellations again returned the identical
digests.

## Cancellation (4 Workers, abort mid-batch, 3 reps)

Procedure: start a 16-episode, 4-worker batch with an `AbortController.signal`
(the existing `runEpisodeBatch`/`runRealPhysicsQaBatch` abort path), wait until
4 Workers are physically live, wait 150 ms more, then `abort()`. A
`setTimeout(0)` latency probe and a `requestAnimationFrame` gap probe ran from
before the batch through 1.5 s after the abort. A page-side `Worker` wrapper
counted starts/terminates/messages; Playwright's `page.workers()` and worker
`close` events gave the browser's view of target teardown.

| Rep | Result | Live at abort | Started / terminated | Batch promise settled after abort | `terminate()` calls in the same task | Worker targets remaining / last target closed after abort | Messages received after abort | Post-abort rAF max gap | Post-abort setTimeout(0) max / p95 |
|---:|---|---:|---|---:|---:|---|---:|---:|---|
| 1 | `{ok:false,code:'aborted'}`, no `results` | 4 | 4 / 4 | 36 ms | 4 of 4 | 0 / 300 ms | 0 | 33.3 ms | 35.6 / 5.4 ms |
| 2 | same | 4 | 4 / 4 | 0 ms | 4 of 4 | 0 / 468 ms | 0 | 16.8 ms | 27.8 / 7.0 ms |
| 3 | same | 4 | 4 / 4 | 0 ms | 4 of 4 | 0 / 312 ms | 0 | 16.8 ms | 21.9 / 5.8 ms |

Result: all four Workers were terminated synchronously at abort, the browser
reported all worker targets gone within 0.3 - 0.5 s, no result or message was
delivered after abort and the batch returned no partial results, no new Worker
was started after abort (started == 4), and a following batch worked. The main
thread stayed responsive: post-abort rAF gaps were at the 60 Hz frame time
(16.7 ms) apart from one 33 ms gap, and the timeout latency was single-digit ms
typical (max 36 ms). Pre-abort windows (Worker startup) showed timeout latency
up to 55 ms and one 33 ms rAF gap.
Limitation: abort fired ~150 ms after the 4th Worker appeared, before any
episode finished (0 messages before abort), so this shows interruption of
in-flight episodes, not of a later phase. The post-abort bound is asserted at
< 2 s (script fails otherwise).

## Caveats

- Shared 4-core container at load ~8, other agents running; Chromium headless
  with swiftshader flags; rAF here is headless (16.7 ms = timer cadence), not
  rendered Ride FPS or input latency. The probes ran during timed runs and
  add small overhead. N = 3 reps per count is a spread indicator, not a CI.
- One Worker is created per episode (existing QA path), so Worker spawn cost is
  inside every number; a reusable pool would differ.
- Measured 4-worker rows rely on explicit hardware-hint inputs (real hints cap
  4 at 3). Not a claim that 4 lanes are admissible on a 4-core player device.
- Memory: see "Memory source" limits. No thermal, battery or per-process
  memory measurement.

## Remaining #134 gaps (not addressed here)

- A reusable, governed production Lab Worker pool (not spawn-per-episode) with
  live Ride/visibility preemption wired to the real game.
- The #24 model interface / trained-brain ABI driving the episodes.
- Real Sim-Slot entitlements (the governor inputs here are explicit QA values).
- Physical low-end Chromebook memory, throughput and thermal/battery evidence,
  and measured cancellation/responsiveness with real rendering.
- Full 300-second continuous per-run isolation per #122.

A manual, non-required workflow `.github/workflows/lab-simworld-worker-bench.yml`
(`workflow_dispatch` only, no deploy) reruns the bench on a GitHub runner and
uploads the JSON.
