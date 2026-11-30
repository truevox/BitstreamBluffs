/** #100 Rollback Patch: one-use UNRANKED arcade branch via #72 source-verified
 * RunScene/Matter re-simulation, NEVER an in-place arbitrary savestate.
 * Every real contact, timer, RNG stream, hazard, BSOD gap, input and score
 * is reconstructed by the existing same-build takeover engine at the original
 * checkpoint. The parent ranked run is ABORTED, not finalized, on commit.
 * No Phaser imports, no player saves, no new physics/ABI/source seed changes.
 */
import { buildTakeoverDescriptor, takeoverEligible } from './Takeover.js';
import { CURRENT_RULESET_ID } from './currentRulesetId.js';
import { SIM_REVISION } from './ruleset.js';

const SEC = 120;
export const ROLLBACK_TARGET_TICKS = 3 * SEC;
export const ROLLBACK_MIN_LIVE_TICKS = 2 * SEC;
// Replaying a very long prefix can stall low-end Chromebooks, even with
// per-frame seek bounds. Avoid offering a nonviable action past this duration.
export const ROLLBACK_MAX_LIVE_TICKS = 5 * 60 * SEC;

const refusal = reason => Object.freeze({ok:false,reason});

/** Fast *read-only* menu eligibility. Rechecked in prepare; no false grants. */
export function rollbackPatchAvailable(run) {
  if (!run || typeof run !== 'object' || run.crashed || run._leaving || run._suspendStageActive)
    return refusal('run-unavailable');
  if (run.dailyOfficial || run.bsodGym || run.guestPractice || run.unrankedPractice ||
      run.takeover || run.coachSim || run.tapePlayer || run._replayTape)
    return refusal('official-or-practice');
  if (run.ghostRecorder?.header?.mode !== 'normal') return refusal('not-normal');
  const tick = run.simClock?.tick;
  if (!Number.isSafeInteger(tick) || tick < ROLLBACK_MIN_LIVE_TICKS || tick > ROLLBACK_MAX_LIVE_TICKS)
    return refusal('outside-bounded-window');
  if (run.ghostRecorder.lastTick !== tick) return refusal('not-at-committed-tick');
  if (run.ghostRecorder.header.rulesetId !== CURRENT_RULESET_ID ||
      run.ghostRecorder.header.simRevision !== SIM_REVISION)
    return refusal('wrong-ruleset');
  return Object.freeze({ok:true});
}

/** Choose one tick-exact rollback target that always has an original 1s
 * checkpoint; require at least one FULL second of actual elapsed rollback.
 */
export function rollbackPatchTarget(liveTick) {
  if (!Number.isSafeInteger(liveTick) || liveTick < ROLLBACK_MIN_LIVE_TICKS ||
      liveTick > ROLLBACK_MAX_LIVE_TICKS) return null;
  return Math.max(SEC, Math.floor((liveTick - ROLLBACK_TARGET_TICKS) / SEC) * SEC);
}

/** Prepare before destroying/resuming the source run; never mutates it.
 * The frozen in-memory descriptor cannot be forged by a renamed old tape.
 * RunScene fully revalidates and physical seek rechecks actual pose/state.
 */
export function prepareRollbackPatch(run) {
  const available = rollbackPatchAvailable(run);
  if (!available.ok) return available;
  const targetTick = rollbackPatchTarget(run.simClock.tick);
  try {
    const rec = run.ghostRecorder;
    const tape = rec.finish({
      runId: String(run.runId || 'local-rollback-source'),
      distanceM: 0, score: 0, cause: 'rollback-abort',
    });
    if (tape.endTick !== run.simClock.tick) return refusal('source-clock-mismatch');
    const eligibility = takeoverEligible(tape, targetTick, {rulesetId:CURRENT_RULESET_ID});
    if (!eligibility.ok) return refusal(`takeover-${eligibility.reason}`);
    const descriptor = buildTakeoverDescriptor({tape,tick:targetTick,source:'rollback-patch'});
    return Object.freeze({ok:true,descriptor,targetTick,abandonedTick:run.simClock.tick});
  } catch {
    return refusal('cannot-capture-source');
  }
}
