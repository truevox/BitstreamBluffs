# P0 #453 — origin-wide Worker admission lease (QA-only)

## Failure this prevents

The merged #488 admission bridge tracked `reservedWorkerSlots` **only inside
one JavaScript module/tab**. Two same-origin Chromium tabs could each report
`activeWorkers=0`, independently claim the same single authorized own-site
Sim-Slot, and start a real Worker concurrently. That duplicates resource use
on precisely the underpowered devices we're trying to protect. A numerical
governor without a shared arbitration boundary cannot enforce this limit.

## Narrow fix

`tools/lab/governed-worker-batch.mjs` now requires a **real Chromium Web Locks
API exclusive lock**, named `bsb:lab:governed-worker-batch:v1`, before any
Worker allocation. The lock is held until the entire *actual browser Worker*
batch finishes or is aborted, including transport Worker termination. All
same-origin tabs cooperate on a single exclusive origin lease; a contender
uses `{ifAvailable:true}` and gets `admission-held`, not a hidden queue that
starts training after a player switches focus. Tabs without secure-context
Web Locks or with a failing API get `origin-lock-unavailable`/`origin-lock-failed`
with **no Worker allocated**. Existing per-tab reservation additionally
prevents two calls inside one module from spending the same reported capacity.
Ride abort and visibility changes still cancel running Workers. A browser
renderer/tab that closes releases its Web Lock automatically; the other tab
may safely proceed. School presets, conservative hardware/battery hints,
source identity and deterministic 1/2/4-lane worker golden vectors remain
unchanged.

This is an intentionally **coarse origin-exclusive lease**, not a general
purpose semaphore. It may underutilize legitimate 2+ authorized slots across
tabs. That is an acceptable first safety preference for the currently
QA-only Lab, but **NOT a final entitlement solution**: player/session identity,
actual Steam entitlements, campaign ownership, multi-origin installations,
crash-safe campaign state, fairness and per-slot cross-tab leases are still
unimplemented. Browser Web Locks are cooperative and scoped to one origin/
browser profile, *not* a fraud-resistant payment authorization, cross-device
ownership service, or filesystem/cloud lock. Other scripts not using this
specific wrapper can still create Workers and are not entitled to claim a
trained model as Verified. The release PWA has no live Lab trainer wired to
this code; no gameplay, simulator physics, SIM_REVISION, score, rewards or
player economy changed.

## Actual compiled Chromium acceptance

`CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/test-real-worker-browser.mjs`
compiles the QA harness and launches real module Workers. The acceptance
includes original seeded golden 1/2/4 lanes, real Ride-start cancellation,
visibility-driven cancellation, same-tab overlapping requests, corrupt Worker
refusal, and Worker cleanup. Additional cross-tab cases use **two distinct
same-origin Chromium pages** in one browser context:

- Tab B creates an actual nonresponding module Worker while holding the origin
  Web Lock; tab A, despite claiming 1 authorized slot and zero active Workers,
  receives `admission-held` and allocates **zero** Workers.
- Missing Web Locks and a rejected lock request fail closed, no Worker starts.
- Aborting tab B terminates its actual Worker once and returns the lock;
  tab A can then spawn an actual Worker and receive a trusted golden result.
- A separate tab deliberately holds a never-completing Web Lock and then
  closes without cleanup. Chromium releases its lock; tab A runs again.

The same real-browser acceptance runs in the existing **exact-head**
`.github/workflows/lab-real-worker-qa.yml` gate. Test-only observations
are not low-end Chromebook proof: real foreground Ride FPS, battery usage,
processor limits and school-mode performance must still be measured on
physical devices, and an actual released Lab must bind the Ride foreground
state and campaign/slot entitlement source. **Keep P0 #453 OPEN**.

No test should declare a real `#122` certified SimWorld or trained learner on
this transport: the core worker test remains the RNG diagnostic. This work
was developed independently of the active matched-budget learner #529, so it
neither substitutes for nor contaminates that study. [skip netlify]
