import {runSimWorldRealQa} from './qa-simworld-real.mjs';
import {runPhysicsEpisode} from './qa-real-physics-runner.mjs';
import {runRealPhysicsQaBatch} from './qa-real-physics-batch.mjs';
import {GhostRecorder} from '../../src/systems/ghost/GhostTape.js';
const spawn=()=>new Worker(new URL('./qa-simworld-worker.mjs',import.meta.url),{type:'module'});
window.__simWorldQa={
 faultRecorderAt120:()=>{
  const original=GhostRecorder.prototype._fingerprint;
  GhostRecorder.prototype._fingerprint=function(tick,scene){
   if(tick===120){this.fingerprintErrorCount++;return;}
   return original.call(this,tick,scene);
  };
  try{runSimWorldRealQa({seed:'PHYSICS-WORKER-VERTIGO',biomeMask:1024,
   policy:'tricks',ticks:720});return 'UNEXPECTED_SUCCESS';}
  catch(err){return String(err?.message||err);}
  finally{GhostRecorder.prototype._fingerprint=original;}
 },
 batch:async opts=>{
 let started=0,active=0,peak=0,terminated=0;
 const countedFactory=()=>{
  const worker=spawn();started++;active++;peak=Math.max(peak,active);
  const terminate=worker.terminate.bind(worker);
  let done=false;
  worker.terminate=()=>{
   if(!done){done=true;terminated++;active--;}
   return terminate();
  };
  return worker;
 };
 const result=await runRealPhysicsQaBatch({...opts,workerFactory:countedFactory});
 return {...result,observed:{started,peak,terminated,active}};
},run:runSimWorldRealQa,legacy:runPhysicsEpisode,spawn};
