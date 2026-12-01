/** Existing #134 real-Matter batch protocol and direct QA share the same
 * authoritative SimWorld episode entrypoint; no synthetic RNG worker. */
import {runSimWorldRealQa} from './qa-simworld-real.mjs';
self.onmessage=event=>{
 const data=event.data;
 if(!data||!['run-physics-qa','simworld-qa'].includes(data.kind)||
  !Number.isSafeInteger(data.id))return;
 const batch=data.kind==='run-physics-qa';
 try{self.postMessage({kind:batch?'physics-qa-result':'simworld-qa-result',
  id:data.id,result:runSimWorldRealQa(data.spec)});}
 catch(e){self.postMessage({kind:batch?'physics-qa-error':'simworld-qa-error',
  id:data.id,error:String(e?.stack||e)});}
};
