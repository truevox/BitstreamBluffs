/**
 * #122 crash-ending recorder evidence adapter.
 *
 * The historical qa-real-physics-runner.mjs is source-pinned by the Phase-0
 * legal-action witness and MUST remain byte-identical. Its normal report
 * observes `scene.ghostRecorder` after RunScene._saveGhostTape(), which has
 * already cleared that field. This adapter wraps only that lifecycle method,
 * retains the actual recorder reference before the production clear, and
 * reads the finished production GhostTape from the same scene registry.
 *
 * No physics, inputs, recording, persistence or gameplay code is replaced.
 * Only deterministic tape fields are returned; wall-clock run IDs/timestamps
 * are intentionally excluded from cross-context equality.
 */
import {RunScene} from '../../src/scenes/RunScene.js';
import {REG} from '../../src/constants.js';
import {runPhysicsEpisode} from './qa-real-physics-runner.mjs';

const VOLATILE_TAPE_FIELDS = new Set(['runId','startedAt','endedAt']);
let active = false;

function stableTapeEvidence(tape) {
  if (!tape || typeof tape !== 'object') return null;
  const out = {};
  // Include every current and future deterministic field automatically. Only
  // session identifiers and wall-clock timestamps vary between twins.
  for (const [field, value] of Object.entries(tape)) {
    if (!VOLATILE_TAPE_FIELDS.has(field)) out[field] = value;
  }
  return out;
}

/** Run the unchanged production QA episode and preserve its real terminal tape. */
export function runPhysicsEpisodeWithRecorderEvidence(spec) {
  if (active) throw new Error('Nested crash-recorder QA episodes are not supported');
  const originalSave = RunScene.prototype._saveGhostTape;
  let captured = null;
  active = true;
  RunScene.prototype._saveGhostTape = function(record) {
    const recorder = this.ghostRecorder;
    const result = originalSave.call(this, record);
    if (recorder) {
      captured = {
        recorder,
        tape: this.registry?.get?.(REG.LAST_GHOST_TAPE) ?? null,
      };
    }
    return result;
  };
  try {
    const report = runPhysicsEpisode(spec);
    let recorderFingerprints = report.recorderFingerprints;
    let recorderFailures = report.recorderFailures;
    let recorderLastTick = null;
    let tapeEvidence = null;
    let recorderFinalized = false;

    if (captured?.recorder) {
      const recorder = captured.recorder;
      const tape = captured.tape;
      if (!tape) throw new Error('Crash ended but production _saveGhostTape did not publish a finished tape');
      if (!Array.isArray(recorder.fingerprints) || !Array.isArray(tape.checkpoints) ||
          recorder.fingerprintErrorCount !== 0 ||
          !Array.isArray(recorder.fingerprintErrors) || recorder.fingerprintErrors.length !== 0 ||
          recorder.fingerprints.length !== tape.checkpoints.length ||
          recorder.fingerprints.some((fp, i) => fp.tick !== tape.checkpoints[i]?.[0])) {
        throw new Error('Crash-ending GhostRecorder fingerprints do not reconcile with the finished production tape');
      }
      if (!Number.isSafeInteger(tape.endTick) || tape.endTick !== recorder.lastTick || tape.endTick > report.tick) {
        throw new Error('Crash-ending GhostRecorder terminal tick does not reconcile with the finished production tape');
      }
      // RunRecord intentionally stores integer metres; score is already the
      // same nonnegative rounded total returned by ScoreManager.getTotal().
      if (tape.score !== report.score || tape.distanceM !== Math.floor(report.distance)) {
        throw new Error('Finished crash GhostTape score/distance do not reconcile with the RunRecord rounding contract');
      }
      const causalByTick = new Map((report.checkpoints || []).map(fp => [fp.tick, fp.combined]));
      if (recorder.fingerprints.some(fp => causalByTick.get(fp.tick) !== fp.combined)) {
        throw new Error('GhostRecorder fingerprints do not match the independent RunScene causal checkpoints');
      }
      recorderFingerprints = recorder.fingerprints.map(fp => ({
        tick: fp.tick, combined: fp.combined,
      }));
      recorderFailures = recorder.fingerprintErrorCount;
      recorderLastTick = recorder.lastTick;
      tapeEvidence = stableTapeEvidence(tape);
      recorderFinalized = true;
    }

    const recorderObserved = Array.isArray(recorderFingerprints);
    if (report.crashed && (!captured?.recorder || !recorderFinalized || !tapeEvidence)) {
      throw new Error('Crash-ending episode has no independently observed recorder/tape evidence');
    }
    if (!report.crashed && !recorderObserved) {
      throw new Error('Surviving episode has no live GhostRecorder evidence');
    }
    if (recorderFailures !== 0) throw new Error('GhostRecorder reported fingerprint capture failures');

    return {
      ...report,
      recorderFingerprints,
      recorderFailures,
      recorderObserved,
      recorderFinalized,
      recorderLastTick,
      tapeEvidence,
    };
  } finally {
    RunScene.prototype._saveGhostTape = originalSave;
    active = false;
  }
}
