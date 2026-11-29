/** Dev-only compiled QA. No production game or rewards import. */
import {runPhysicsEpisode} from '../qa-real-physics-runner.mjs';
import {neverHop} from './controller.mjs';
import {runAlgorithmBakeoff,createBakeoffController} from './bakeoff-core.mjs';
window.__bsbPhase0Bakeoff={
 async run(plan){
  return runAlgorithmBakeoff(plan,async({seed,policy,ticks,hz})=>{
   const controller=policy?createBakeoffController(policy,{hz}):neverHop();
   const result=runPhysicsEpisode({seed,ticks,experimentalPad:controller,
    dailyRuleUtcDate:'2026-11-29',stubRender:true});
   return {seed,distance:result.distance,tick:result.tick,
    crashed:result.crashed,hops:controller.stats().hops};
  });
 },
};
