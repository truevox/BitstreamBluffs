# P0 #453 — conservative Lab admission governor: first implementation slice

`src/systems/lab/LabResourceGovernor.js` implements a pure, versioned
admission-policy function for **future** browser or desktop Lab workers.
It changes no current gameplay, worker pool, physics, rewards or purchases.
The upstream entitlement code MUST provide `authorizedSlots`; the governor
cannot grant or authenticate any paid/local entitlement. `requestedSlots`
controls the user's requested concurrency, `activeWorkers` MUST be a real
scheduler count; a caller must not substitute the admission ceiling for an
observed active count. Missing or malformed counts fail closed by throwing.

Heuristics are initial **Friday-selected defaults**, not approved commercial
prices or measured throughput. Defaults in this policy reserve one reported
logical CPU for foreground use, and conservatively bound memory admission by
the browser's coarse `navigator.deviceMemory` hints. Absent CPU/memory info
caps admissions to one, not to a fabricated 4/8-core machine. The school
preset also caps at one. Explicit reported low battery (discharging <=20%)
blocks admission, 20–35% caps at one; reported moderate pressure caps at one,
and serious/critical pressure blocks admission. Browser pressure is **not**
collected here: no invented CPU temperature or unportable performance proxy.
Unknown pressure is labeled not reported. Unknown browser visibility blocks
new admissions. Hidden-tab, active Ride, and severe pressure stop NEW
admission, but in-flight work still exists and must be drained/cooperatively
paused by a future real Worker adapter; `draining=true` communicates this
truthful over-budget state. Foreground play never waits for this scheduler.

`readBrowserLabSignals` obtains only actual browser-exposed visibility,
reported CPU count, coarse reported device memory and optional Battery API.
If browser does not expose battery or access is refused, battery is unknown;
no synthetic 100% charge. This is NOT guaranteed OS memory, battery, thermal
or Chromebook telemetry. Future real Worker scheduling must re-evaluate
whenever Ride starts/stops, visibility changes, battery/pressure change, or
worker count changes; and must bind observed active workers to actual Worker
lifecycle. No browser Worker, true throughput data, physical Chromebook QA,
initial Lab onboarding, or model training is delivered here.

Regression suite verifies no fabricated worker count or slot rights;
Ride/visibility and school backoff, real/unknown battery and pressure signals,
API denial, deterministic recalculation and input validation. Existing
#134 golden seeded episode batch test runs alongside this policy suite in
exact-head CI. #453 stays open for finer ownership and physical hardware acceptance.

## Real Ride/page signal wiring (slice 2)

`src/systems/lab/labPlaySignals.js` feeds the governor from real signals only:

- Ride: read-only subscription to the Phaser `RunScene` scene events
  (`start`/`wake` => active; `shutdown`/`sleep`/`destroy` => inactive) plus the
  scene's current `sys` status at start. No production gameplay file is touched.
  A PAUSED Ride still counts as active (the governor has no paused-Ride input;
  none was invented). With no Ride source, Ride is treated as active (fail closed).
- `document.visibilityState` / `visibilitychange`; `navigator.hardwareConcurrency`
  and `navigator.deviceMemory` when present; `navigator.getBattery()` level and
  charging plus `levelchange`/`chargingchange`. Absent/refused => unknown, which
  the governor already maps to its conservative defaults. `pressure` stays
  `unknown` (no browser source).
- Event-driven, no timers, nothing attached until a Lab caller invokes
  `start()` (the app does not import it at boot), fully removed by `dispose()`.
  `budgetInputs()` returns the exact `evaluateLabWorkerBudget` arguments; the
  caller still supplies `authorizedSlots`, `requestedSlots` and the true
  `activeWorkers`. `tools/lab/governed-worker-batch.mjs` accepts an optional
  `playSignals` to take Ride state from it and to abort a batch when a Ride
  starts mid-flight.

Verification: `tests/lab/play-signals.test.js` (fake scene/document/navigator,
battery absent/present/refused, dispose) and
`tools/lab/test-play-signals-browser.mjs` (real built game in Chromium: title
admits 3 on a 4-core/16 GiB-hint machine, a real Ride started via
`TitleScene.startRun` drops admission to 0 with `ride-priority`, returning to
Title restores 3). Headless Chromium cannot truly hide a page, so the
hidden-tab step is emulated (`visibilityState` override + real
`visibilitychange` event) and labelled as such by the script.

Still remaining: finer multi-slot ownership/leasing (the origin lease is
coarse), physical Chromebook FPS/thermal/memory/battery acceptance, paid
entitlements and Steam Sim-Slots, a browser pressure signal, and an actual
production Lab worker caller (none exists yet; this is the signal side).
