import {runPhysicsEpisodeWithRecorderEvidence} from './qa-real-physics-evidence-runner.mjs';
self.onmessage=event=>{
 const data=event.data;
 if(!data||data.kind!=='run-physics-evidence-qa'||!Number.isSafeInteger(data.id))return;
 try{
  self.postMessage({kind:'physics-evidence-qa-result',id:data.id,
   result:runPhysicsEpisodeWithRecorderEvidence(data.spec)});
 }catch(error){
  self.postMessage({kind:'physics-evidence-qa-error',id:data.id,error:String(error?.stack||error)});
 }
};
