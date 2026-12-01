/** Private v2 executable test ONLY. Real RunScene+Matter; zero training writes. */
import {runPhysicsEpisode} from '../qa-real-physics-runner.mjs';
import {makeV2Controller,PLAN} from './phase0-reach565-v2-controller.mjs';
export function runReach565V2({seed,weights,pair,armId,ticks=PLAN.episodeTicksCap}){
 const observer=makeV2Controller({weights,pair,armId});
 let lastScene=null;
 const pad=(scene,tick)=>{lastScene=scene;return observer.pad(scene,tick);};
 const r=runPhysicsEpisode({seed,ticks,policy:'neutral',
  dailyRuleUtcDate:PLAN.dailyRuleUtcDate,experimentalPad:pad,stubRender:true});
 const cause=lastScene?.crashInfo?.cause??(r.crashed?'unknown':'survived');
 return {seed:r.seed,armId,pairStart:pair.start,pairCourse:pair.course,
  tick:r.tick,crashed:r.crashed,cause,
  hazardId:lastScene?.crashInfo?.hazardId??null,
  distance:r.distance,score:r.score,
  checkpoints:r.checkpoints,recorderFailures:r.recorderFailures,
  ...observer.finish()};
}
window.__reach565V2=runReach565V2;
