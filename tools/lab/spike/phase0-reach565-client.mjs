/** #565 genuine Phaser Matter physics from original seed, no cheated state.
 * This module is exclusively exposed in a disposable compiled QA page.
 */
import {runPhysicsEpisode} from '../qa-real-physics-runner.mjs';
import {makeReachController,PLAN} from './phase0-reach565-controller.mjs';
export function runReach565({seed,weights,pair,armId,ticks=PLAN.episodeTicksCap}){
 const observer=makeReachController({weights,pair,armId});
 let lastScene=null;
 const pad=(scene,tick)=>{lastScene=scene;return observer.pad(scene,tick);};
 const r=runPhysicsEpisode({seed,ticks,policy:'neutral',
  dailyRuleUtcDate:PLAN.dailyRuleUtcDate,experimentalPad:pad,stubRender:true});
 const cause=lastScene?.crashInfo?.cause??(r.crashed?'unknown':'survived');
 const hazardId=lastScene?.crashInfo?.hazardId??null;
 return {seed:r.seed,armId,pairStart:pair.start,pairCourse:pair.course,
  tick:r.tick,crashed:r.crashed,cause,hazardId,
  distance:r.distance,score:r.score,
  checkpoints:r.checkpoints,recorderFailures:r.recorderFailures,
  ...observer.finish()};
}
window.__reach565=runReach565;
