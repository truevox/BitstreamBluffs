/** #100: terminate the ranked parent before launching a validated unranked
 * branch. The only replay engine is #72's existing authoritative takeover.
 * The Pause UI owns a two-click explicit irreversible confirmation.
 */
import { SCENES } from '../constants.js';
import { EVT } from '../events.js';
import { rollbackPatchAvailable } from '../systems/replay/RollbackPatch.js';
import { validateTakeoverDescriptor } from '../systems/replay/Takeover.js';
import { CURRENT_RULESET_ID } from '../systems/replay/currentRulesetId.js';
import { launchTakeover } from './TakeoverLauncher.js';

export function commitRollbackPatch(pause, prepared) {
  const run = pause?.scene?.get?.(SCENES.RUN);
  if (!prepared?.ok || !run || !rollbackPatchAvailable(run).ok ||
      run.simClock.tick !== prepared.abandonedTick ||
      prepared.descriptor?.source !== 'rollback-patch')
    return Object.freeze({ok:false,reason:'stale-source'});
  const verified = validateTakeoverDescriptor(prepared.descriptor,{rulesetId:CURRENT_RULESET_ID});
  if (!verified.ok) return Object.freeze({ok:false,reason:verified.reason});
  // No RunRecord, GhostLibrary write, evidence capture or ranked score from the
  // abandoned source. Its partial prefix is carried IN MEMORY for the branch.
  pause.leaving = true;
  try {
    pause.game.events.emit(EVT.RUN_ABORT,{
      runId: pause._runId(),reason:'rollback-patch-unranked',
      practice:true,takeover:true,rollback:true,pauseToken:pause.manualPauseToken,
    });
  } catch { /* observer must not allow the original ranked run to continue */ }
  pause.scene.stop(SCENES.RUN);
  pause.scene.stop(SCENES.UI);
  // This primes REG.TAKEOVER, seed, loadout selector and clears Official/Gym/
  // guest/replay flags. RunScene independently checks before ANY sim tick.
  launchTakeover(pause,prepared.descriptor);
  return Object.freeze({ok:true});
}
