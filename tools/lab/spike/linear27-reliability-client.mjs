/** Private compiled Chromium QA endpoint. Player game never imports it. */
import {runPhysicsEpisode} from '../qa-real-physics-runner.mjs';
import {makeLinearPadProvider} from './linear27-controller.mjs';
import {runReliabilityStudy} from './linear27-reliability-core.mjs';
window.__bbReliabilityStudy=async plan=>runReliabilityStudy(plan,async({seed,weights,ticks})=>{
 const result=runPhysicsEpisode({seed,ticks,policy:'neutral',
  experimentalPad:weights?makeLinearPadProvider(weights):undefined,
  dailyRuleUtcDate:'2026-11-29',stubRender:true});
 return {seed,tick:result.tick,distance:result.distance,score:result.score,
  crashed:result.crashed,recorderFailures:result.recorderFailures,
  witness:result.checkpoints.at(-1)?.combined??null};
},{onPopulation:progress=>console.log('BB_POPULATION_PROGRESS',JSON.stringify(progress))});
