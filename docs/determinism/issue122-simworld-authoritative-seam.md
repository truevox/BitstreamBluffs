# #122: one-authority SimWorld control seam (not yet Lab productization)

`src/systems/lab/SimWorld.js` is **production-source** rather than a test-only
copy of physics. It accepts an **already initialized actual `RunScene`**, and
runs exactly one frame of `RunScene.update(0, simClock.tickMs)` per call. That
existing code exclusively owns `simTick`, Matter substeps, terrain/hazards,
score, crash, and GhostRecorder. No new physics, RNG, time step, or scoring
function is defined in this API. It returns read-only scalar status and the
existing canonical 13-subsystem causal fingerprint, not a raw mutable scene or
an eligibility/Verified verdict.

The caller supplies the RunScene host (the live Phaser host or a reviewed
headless presentation adapter). This is explicitly not itself a self-starting
headless engine, Worker pool, production trainer, or offscreen renderer: those
remain #122/#134/#24 acceptance work. The `RunScene` event/renderer/audio
side effects continue inside its host. **Do not run this from an untrusted
file**; the strict bounded pad validator prevents unknown inputs but isn't a
sandbox for arbitrary JavaScript callbacks. Pause/reset deliberately refuse
an atomic Lab tick; those belong to the owning game lifecycle.

The factory has no writable public fields. `step` clones only known bounded
controls into a fresh null-prototype pad; input poll override is restored even
on error. `run` advances at most 1200 fixed ticks per call, with guarded
reentrancy and immediate honest stop on a native crash. A terminal `step`
returns `advanced:false` and does not restart the scene or award anything.

The mandatory `real-runscene-worker-physics-qa.yml` now runs
`tests/replay/simworld-authoritative.test.js` alongside existing pinned
Node+Chromium+real-Worker parity. A matched baseline (`RunScene.update`
through its original input router) vs SimWorld checks each tick's actual
score, distance, terminal state and native recorder checkpoints, plus every
120-tick full causal fingerprint, across render-on/off and biome masks,
including the original Vertigo real fatal crash at tick 618. Malformed pads,
getter-backed inputs, oversized/reentrant batches and terminal no-resume
are rejected. Source-locked Phase-0 QA runner and historical training receipts
are unchanged. There is **no assertion of end-to-end Lab learning** here.
