/**
 * QA-only observer for the real RunScene crash-finalization boundary.
 *
 * The source-pinned qa-real-physics-runner stays byte-for-byte unchanged.
 * This module observes the real production _saveGhostTape/doCrash calls and
 * captures the recorder immediately before production clears it. It does not
 * change input, simulation, score, save, tape, or game behavior.
 */
import { RunScene } from '../../src/scenes/RunScene.js';
import { REG } from '../../src/constants.js';
import { TapePlayer } from '../../src/systems/ghost/GhostTape.js';
import { verifyLedgerHash } from '../../src/systems/SaveStore.js';
import { runPhysicsEpisode } from './qa-real-physics-runner.mjs';

let installed = false;
let terminalReceipt = null;
let crashWitness = null;

const copy = (value) => value == null ? value : structuredClone(value);

export function installRealCrashRecorderObserver() {
  if (installed) return;
  const save = RunScene.prototype._saveGhostTape;
  const crash = RunScene.prototype.doCrash;
  if (typeof save !== 'function' || typeof crash !== 'function')
    throw new Error('RunScene crash-finalization methods unavailable');

  RunScene.prototype._saveGhostTape = function observedSaveGhostTape(record) {
    const recorder = this.ghostRecorder;
    const beforeClear = recorder ? {
      header: copy(recorder.header),
      lastTick: recorder.lastTick,
      inputs: copy(recorder.inputs),
      checkpoints: copy(recorder.checkpoints),
      fingerprints: copy(recorder.fingerprints),
      fingerprintErrorCount: recorder.fingerprintErrorCount,
      fingerprintErrors: copy(recorder.fingerprintErrors),
    } : null;
    const result = save.call(this, record);
    const tape = this.registry?.get?.(REG.LAST_GHOST_TAPE) ?? null;
    terminalReceipt = {
      record: copy(record),
      recordLedgerValid: verifyLedgerHash(record),
      tape: copy(tape),
      recorder: beforeClear,
      crash: {
        cause: this.crashInfo?.cause ?? null,
        hazardId: this.crashInfo?.hazardId ?? null,
        tick: this.simClock?.tick ?? null,
      },
      recorderClearedByProduction: this.ghostRecorder === null,
    };
    return result;
  };

  RunScene.prototype.doCrash = function observedDoCrash(...args) {
    const result = crash.apply(this, args);
    if (this.crashed) {
      crashWitness = {
        cause: this.crashInfo?.cause ?? null,
        hazardId: this.crashInfo?.hazardId ?? null,
        tick: this.simClock?.tick ?? null,
      };
    }
    return result;
  };
  installed = true;
}

export function runPhysicsEpisodeWithTerminalReceipt(spec) {
  installRealCrashRecorderObserver();
  terminalReceipt = null;
  crashWitness = null;
  const result = runPhysicsEpisode(spec);
  return { ...result, terminalReceipt: copy(terminalReceipt), crashWitness: copy(crashWitness) };
}

/** Replay the captured production tape through real RunScene/Matter and TapePlayer. */
export function replayPhysicsEpisodeFromTape(spec, tape) {
  installRealCrashRecorderObserver();
  terminalReceipt = null;
  crashWitness = null;
  const player = new TapePlayer(copy(tape));
  let attachedScene = null;
  const result = runPhysicsEpisode({
    ...spec,
    experimentalPad: (scene, tick) => {
      if (!attachedScene) {
        attachedScene = scene;
        scene.tapePlayer = player;
      }
      return player.padAt(tick);
    },
  });
  return {
    ...result,
    replay: { checked: player.checked, desync: copy(player.desync) },
    crashWitness: copy(crashWitness),
  };
}
