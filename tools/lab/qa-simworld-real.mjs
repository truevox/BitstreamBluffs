/** QA-only integration of the production SimWorld stepping contract with
 * authoritative RunScene/Matter in an isolated browser presentation shell.
 * NO ranked play, trainer approval, save, or paid worker entitlement.
 */
import {createIsolatedRunScene} from './qa-simworld-host.mjs';
import {createSimWorld} from '../../src/systems/lab/SimWorld.js';
import {physicsQaPad} from './qa-real-physics-policy.mjs';
import {withQaDailyRule,GOLDEN_QA_UTC_DAY} from './qa-real-physics-clock.mjs';
export function runSimWorldRealQa({seed,biomeMask=0,level=1,policy='neutral',ticks=360,
 stubRender=true}={}){
 if(typeof seed!=='string'||!seed||seed.length>200||
  !Number.isSafeInteger(biomeMask)||biomeMask<0||biomeMask>2047||
  !Number.isSafeInteger(level)||level<1||level>50||
  !['neutral','tricks'].includes(policy)||!Number.isSafeInteger(ticks)||ticks<1||ticks>1200||
  typeof stubRender!=='boolean')throw TypeError('Invalid SimWorld real QA spec');
 const scene=withQaDailyRule(GOLDEN_QA_UTC_DAY,()=>
  createIsolatedRunScene({seed,biomeMask,level,stubRender}));
 const world=createSimWorld(scene),checkpoints=[];
 const recorder=scene.ghostRecorder;
 if(!recorder||!Array.isArray(recorder.fingerprints))
  throw Error('Native GhostRecorder unavailable');
 let outcome=world.status();
 for(let i=0;i<ticks&&!scene.crashed;i++){
  const tick=scene.simClock.tick+1;
  const {variableHop,noAutoNudge,...pad}=physicsQaPad(policy,tick);
  outcome=world.step(pad);
  // Capture the native causal snapshot before production GameOver clears its
  // recorder: the historical RunScene runner likewise records each 120th tick.
  if(outcome.tick%120===0){
   const f=world.fingerprint();
   const native=recorder.fingerprints.at(-1);
   if(recorder.fingerprintErrorCount!==0||!native||native.tick!==f.tick||
    native.combined!==f.combined)
    throw Error('Native GhostRecorder checkpoint missing or corrupt at tick '+f.tick);
   checkpoints.push({tick:f.tick,combined:f.combined,subsystems:f.subsystems});
  }
 }

 if(recorder.fingerprintErrorCount!==0||recorder.fingerprints.length!==checkpoints.length)
  throw Error('Native GhostRecorder final checkpoint ledger mismatch');
 return {seed,biomeMask,policy,tick:outcome.tick,crashed:outcome.crashed,
  score:outcome.score,distance:outcome.distanceM,
  checkpoints,
  recorderFingerprints:recorder.fingerprints.map(f=>({tick:f.tick,combined:f.combined})),
  recorderFailures:recorder.fingerprintErrorCount};
}
