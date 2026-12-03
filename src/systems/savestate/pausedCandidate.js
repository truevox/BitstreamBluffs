/**
 * #424: manual-pause capture adapter for a future player Suspend action.
 * This does NOT save, resume or grant ranked/Verified status.
 *
 * The paused source keeps its transient UI pause flag; the canonical
 * candidate intentionally contains the playable, unpaused flag so a
 * fresh replacement RunScene can accept subsequent Pause inputs.
 */
import {createCandidateStateCodec} from './candidateState.js';

/** A single fail-closed eligibility list powers both the actual capture guard
 * and the read-only Pause explanation. No UI hint ever attempts a save.
 * Reasons are conservative: the first disqualifying state wins.
 */
function unsupportedReason(run) {
 if(!run)return 'no-active-run';
 if(run.crashed)return 'crashed-run';
 if(run.unrankedPractice)return 'unranked-practice';
 if(run.tapePlayer||run._replayTape)return 'replay-mode';
 if(run.takeover)return 'replay-takeover';
 if(run.coachSim)return 'coach-sim';
 if(run.guestPractice)return 'guest-practice';
 if(run.bsodGym)return 'bsod-gym';
 if(run.dailyOfficial)return 'official-daily';
 // Permanent-upgrade ranks and a Run Glitch Mod are run constants recorded in the capture's recorder header; Resume rebuilds the
 // fresh scene from THAT (REG.RESUME_LOADOUT), never from the live profile or registry, so such runs are suspendable.
 // Some high-level profiles enable magnets AND Kodiaks. Show the more
 // specific combination, not an arbitrary generic magnet diagnosis.
 if(run.kodiaksOn)return 'kodiaks-enabled';
 if(run.magnetsDrop)return 'magnets-enabled';
 if(run.appliedBoosts?.length)return 'boosted-run';
 // `modded` is also set by upgrades and/or a Glitch Mod, which are restorable. Any OTHER modding (boost
 // effects, a draft Daily) stays refused, after the more specific restrictions above.
 if(run.boostFx?.modded||run.dailyMode==='draft')return 'modded-run';
 if(run.modded&&!(run.upgradeRun?.enabled===true||run.glitchModId))return 'modded-run';
 if(!Number.isSafeInteger(run.simClock?.tick)||run.simClock.tick<=0)
  return 'invalid-run-tick';
 if(!run.ghostRecorder)return 'no-ghost-recorder';
 return null;
}
const supported=run=>unsupportedReason(run)===null;

/** Human-readable, non-authoritative reason for a hidden Suspend action.
 * Null is allowed only for a genuinely eligible, manually paused source.
 */
export function manualSuspendUnavailableReason(run){
 const unsupported=unsupportedReason(run);
 if(unsupported!==null)return unsupported;
 if(run._manualPausePending!==true||run.scene?.isPaused?.('RunScene')!==true)
  return 'manual-pause-required';
 return null;
}

/** Conservative preflight for the menu affordance. Actual capture repeats
 * all guards before touching the current native causal state or storage.
 */
export function canCaptureManualPauseCandidate(run){
 return manualSuspendUnavailableReason(run)===null;
}

/** Return complete internal candidate bytes or throw before a storage write.
 * Only the transient manual-pause guard is normalized during capture;
 * the original scene's guard is always restored, even if the codec fails.
 */
export function captureManualPauseCandidate(run,Phaser) {
 if(!supported(run))throw Error('suspend:unsupported-active-run');
 if(run._manualPausePending!==true||!run.scene?.isPaused?.('RunScene'))
  throw Error('suspend:manual-pause-required');
 const tick=run.simClock.tick,original=run._manualPausePending;
 try {
  run._manualPausePending=false;
  const bytes=createCandidateStateCodec(Phaser).capture(run);
  if(run.simClock.tick!==tick)throw Error('suspend:tick-changed');
  return bytes;
 } finally {
  run._manualPausePending=original;
 }
}
