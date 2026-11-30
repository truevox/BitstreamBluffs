# P2 #361 — Game Over seeded shake lifecycle and real browser RNG gate

**Scope: full acceptance for #361, not a partial slice.** No score, physics, replay, eligibility, storage or SIM_REVISION changes.

## Production fix

- Phaser reuses one `GameOverScene` object across runs.
- At `create()`, discard leftover `_seededShake` **without** copying an OLD camera's scroll into the NEW camera.
- At `shutdown`, clear the shake and restore base scroll only while the original CameraManager is still live. Phaser can tear down cameras before firing scene shutdown, in which case there is no live camera to restore; the next scene must create a fresh one.
- Safe when no shake exists, or when a camera is unavailable after teardown.

## Exact-source proof

- Focused unit tests cover active shake, idempotency, no camera, and new-camera cleanup.
- Browser test drives a real `RunScene` through actual fixed-tick BSOD crash, not a direct Game Over invocation.
- Under a hostile throwing `Math.random` trap with an independently verified negative control, automatic trail emissions increase the **actual** live particle count over multiple rendered Phaser frames. No code calls the emitter manually.
- The trap is reinstalled at the **real** `GameOverScene._startReveal()` boundary. Actual shockwave, 220ms seeded camera shake and scene updates run across real rendered frames; no manual call to `GameOverScene.update()` passes for evidence.
- While the real shake is still active, Phaser stops Game Over. A shutdown observer confirms the stale state is cleared. The identical Phaser scene instance is then recreated with deliberately poisoned former shake state: `create()` must clear it before reveal and a newly booted camera must start at natural (0,0), not stale old scroll.
- Reentering with OS reduced motion must prevent shake entirely.
- Any unexpected `Math.random`, page error, false particle count, hidden startup failure, or retained shake fails the test. Real compiled Vite bundle is also exercised in Chromium.

## Deliberate scope boundary

Phaser 3.90's own `TileSprite` constructor calls `Math.random` to manufacture a UUID during Backdrop construction. It is outside the seeded reveal and is **not** authoritative simulation RNG. A trap over *scene creation* aborts Phaser before the reveal begins, so claiming that as a failure of seeded Game Over shake is misleading. The browser test explicitly permits that object-construction boundary, then traps all live reveal and render frames. No Phaser RNG behavior is changed or concealed by a production patch.

Source identity and native ruleset checks are separate gates; no old SIM source/goldens were rewritten. GitHub exact-head CI runs unit tests, release bundle build and the real Chromium negative control. Public Pages deployment is separate after merge.
