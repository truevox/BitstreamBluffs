/** Real compiled RunScene/Matter test surface. No fake physics or saving. */
import {runPhysicsEpisode} from '../qa-real-physics-runner.mjs';
import {createActionVariant} from './phase0-action563-controller.mjs';
export function runAction563({seed,weights,arm,ticks=7200}){
 const intervention=createActionVariant({arm,weights});
 let lastScene=null;
 const pad=(scene,tick)=>{lastScene=scene;return intervention.pad(scene,tick);};
 const r=runPhysicsEpisode({seed,ticks,policy:'neutral',dailyRuleUtcDate:'2026-11-29',
  experimentalPad:pad,stubRender:true});
 const cause=lastScene?.crashInfo?.cause??(r.crashed?'unknown':'survived');
 return {seed:r.seed,tick:r.tick,crashed:r.crashed,distance:r.distance,score:r.score,
  cause,hazardId:lastScene?.crashInfo?.hazardId??null,
  witness:r.checkpoints.at(-1)?.combined??null,
  witness2400:r.checkpoints.find(x=>x.tick===2400)?.combined??null,
  recorderFailures:r.recorderFailures,
  counts:intervention.counts,events:intervention.events};
}
window.__labAction563=runAction563;
