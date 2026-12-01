/** #452 DEVELOPER-ONLY episode runner for the quarantined linear27 preview ABI.
 * Drives the authoritative RunScene through the production SimWorld facade (no
 * second physics). `createScene({seed,biomeMask,level})` must return a fresh,
 * initialised, unowned RunScene (tests/replay/headlessRun.js createRun in Jest,
 * tools/lab/qa-simworld-host.mjs createIsolatedRunScene in a browser).
 * Evaluation only: no training, no reward, no persistence.
 */
import {createSimWorld} from '../../../src/systems/lab/SimWorld.js';
import {makeLinearPadProvider} from '../spike/linear27-controller.mjs';
import {withQaDailyRule} from '../qa-real-physics-clock.mjs';

export function makeLinear27SimWorldRunner({createScene}={}){
 if(typeof createScene!=='function')throw new TypeError('createScene required');
 return ({seed,biomeMask,level,ticks,dailyRuleUtcDate,weights})=>{
  const scene=withQaDailyRule(dailyRuleUtcDate,()=>createScene({seed,biomeMask,level}));
  const world=createSimWorld(scene);
  const provider=makeLinearPadProvider(weights);
  let out=world.status();
  for(let i=0;i<ticks&&!scene.crashed;i++){
   const tick=scene.simClock.tick+1;
   // SimWorld admits only plain input fields; the policy's QA-only hints are dropped.
   const {variableHop,noAutoNudge,...pad}=provider(scene,tick);
   out=world.step(pad);
  }
  return {seed,tick:out.tick,crashed:out.crashed,distance:out.distanceM,score:out.score};
 };
}
