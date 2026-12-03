/**
 * OWNER: input engineer.
 * Auto-pause (#635 P3): a live run opens the normal PauseScene when the tab is hidden, the window loses focus, the pad the
 * player is driving disconnects or a phone is turned upright (the rotate screen covers the game). It is a PRESENTATION pause: it calls RunScene.pauseRun() exactly as the Pause key does, so
 * no tick, input tape, score or record changes. InputRouter only reports the interruption (onInterrupt); this module
 * decides (setting, run state) and RunScene binds it once per run with one line.
 *
 * Only a player-controlled run that is not already paused qualifies: never a crash / game-over hand-off, a Gym READY hold,
 * a takeover that is still seeking or frozen, a replay playback or the playable attract intro (all still takeover phases).
 */
import { REG } from '../constants.js';

/**
 * @param {string} reason 'blur' | 'hidden' | 'gamepad' | 'rotate'
 * @param {{pauseOnBlur?:boolean}|null|undefined} settings
 * @returns {boolean}
 */
export function autoPauseWanted(reason, settings) {
  // The pad in your hands vanished / the rotate screen now covers the game: unplayable, so pause whatever the setting says.
  if (reason === 'gamepad' || reason === 'rotate') return true;
  if (reason === 'blur' || reason === 'hidden') return !settings || settings.pauseOnBlur !== false;
  return false;
}

/**
 * Is `run` (a RunScene, or anything shaped like one) an active, player-controlled run that is not already paused?
 * @param {object|null} run
 * @returns {boolean}
 */
export function runAcceptsAutoPause(run) {
  if (!run || !run.sled) return false;
  if (run.crashed || run._leaving || run.coachSim || run._suspendStageActive) return false;
  if (run.tapePlayer) return false; // replay playback (a live takeover clears its tape player)
  if (run.takeover && run.takeover.phase !== 'live') return false;
  if (run.bsodGym && (run.gymReadyMs > 0 || run.gymBeatWaitMs > 0)) return false; // the Gym READY countdown
  if (run._manualPausePending) return false;
  const sc = run.scene;
  if (!sc || (typeof sc.isActive === 'function' && !sc.isActive())) return false;
  if (typeof sc.isPaused === 'function' && sc.isPaused()) return false;
  return true;
}

/**
 * Subscribe `run` to its InputRouter's interruptions. Call from RunScene._create(); call the returned function on
 * shutdown. No router (tests, stub) is a no-op.
 * @param {{inputRouter?:object|null, registry?:object, settings?:object, pauseRun?:function():void}} run
 * @returns {function():void} unbind
 */
export function bindAutoPause(run) {
  const router = run && run.inputRouter;
  if (!router || typeof router.onInterrupt !== 'function') return () => {};
  return router.onInterrupt((reason) => {
    let settings = run.settings;
    try { settings = run.registry?.get?.(REG.SETTINGS) || settings; } catch { /* keep the cached settings */ }
    if (!autoPauseWanted(reason, settings) || !runAcceptsAutoPause(run)) return;
    try { run.pauseRun(); } catch (e) { console.warn('Auto-pause failed; the run continues', e); }
  });
}
