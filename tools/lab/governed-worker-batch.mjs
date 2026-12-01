/** #453/#134: admission AND cancellation bridge around the REAL #134
 * browser Worker transport. Still a Rng DIAGNOSTIC, NOT #122 SimWorld.
 * Requires explicit owner-authorized slots and honest active-worker count.
 * No score/payment/Verified/training authority or app-side auto boot.
 */
import {evaluateLabWorkerBudget,readBrowserLabSignals} from '../../src/systems/lab/LabResourceGovernor.js';
import {runBrowserWorkerBatch} from './worker-episode-batch.mjs';

const denied=budget=>({ok:false,code:'admission-held',budget});
// Local reservations prevent same-tab double spend before the first await.
// A separate browser Web Locks lease below closes the same-origin multi-tab
// overlap gap. Both are only cooperative QA-only admission tools, not proof
// of paid entitlements or per-slot Steam Cloud ownership.
let reservedWorkerSlots=0;
// Coarse origin-exclusive training lease: at most one governed QA worker batch
// across all same-origin tabs. Deliberately underutilizes multi-slot leases;
// future campaign-aware per-slot leasing needs an approved entitlement layer.
// Never use this generic lock name for unrelated gameplay/save resources.
export const LAB_TRAINING_ORIGIN_LEASE='bsb:lab:governed-worker-batch:v1';
const isVisible=documentRef=>{
 try{if(documentRef?.visibilityState==='visible')return true;
  if(documentRef?.visibilityState==='hidden')return false;
  return documentRef?.hidden===false;}
 catch{return false;}
};

export async function runGovernedBrowserWorkerBatch({
 campaignSeed,count,authorizedSlots,requestedSlots,activeWorkers,rideActive,
 schoolPreset=false,signal,rideStartSignal,
 navigatorRef=globalThis.navigator,documentRef=globalThis.document,
 workerFactory,timeoutMs,lockManagerRef=globalThis.navigator?.locks,
 playSignals,
}={}){
 // #453: optional real-signal source (labPlaySignals). When supplied its
 // Ride state replaces the caller's boolean, and a Ride starting mid-batch
 // aborts the batch (in-flight workers are terminated by the batch itself).
 if(playSignals!==undefined){
  if(typeof playSignals?.snapshot!=='function'||typeof playSignals?.subscribe!=='function')
   throw new TypeError('playSignals must come from createLabPlaySignals');
  rideActive=playSignals.snapshot().rideActive;
 }
 // Missing/invalid authorization is a programmer error, not permission to
 // default to three Steam Sim-Slots or fabricate available worker count.
 if(!Number.isSafeInteger(authorizedSlots)||!Number.isSafeInteger(requestedSlots)||
  !Number.isSafeInteger(activeWorkers)||typeof rideActive!=='boolean'||
  (rideStartSignal!==undefined&&(!rideStartSignal||typeof rideStartSignal.aborted!=='boolean'))||
  (signal!==undefined&&(!signal||typeof signal.aborted!=='boolean')))
  throw new TypeError('Explicit Lab slots, active workers, Ride state and signals required');
 if(signal?.aborted||rideStartSignal?.aborted)return {ok:false,code:'aborted'};
 const sampled=await readBrowserLabSignals({navigatorRef,documentRef});
 // Visibility may change while an async Battery API resolves: sample again
 // immediately before admission rather than trusting an earlier value.
 let visibility=sampled.visibility;
 try{
  if(documentRef?.visibilityState==='hidden')visibility='hidden';
  else if(documentRef?.visibilityState==='visible')visibility='visible';
  else if(documentRef?.hidden===true)visibility='hidden';
 }catch{visibility='unknown';}
 const budget=evaluateLabWorkerBudget({authorizedSlots,requestedSlots,
  activeWorkers,rideActive,schoolPreset,visibility,
  hardwareConcurrency:sampled.hardwareConcurrency,
  deviceMemoryGiB:sampled.deviceMemoryGiB,
  batteryLevel:sampled.batteryLevel,batteryCharging:sampled.batteryCharging,
  pressure:sampled.pressure});
 if(signal?.aborted||rideStartSignal?.aborted)return {ok:false,code:'aborted'};
 const admittedLanes=Math.min(budget.startsAvailable,
  Math.max(0,budget.admissionLimit-reservedWorkerSlots));
 if(admittedLanes===0)return denied(budget);
 // If Web Locks are unavailable (unsupported browser, nonsecure origin,
 // disabled API), do NOT create a Worker and pretend cross-tab exclusivity.
 // The Lab targets Chromium, where localhost and HTTPS permit Web Locks.
 if(!lockManagerRef||typeof lockManagerRef.request!=='function'||
  globalThis.isSecureContext===false)
  return {ok:false,code:'origin-lock-unavailable',budget};
 reservedWorkerSlots+=admittedLanes; // synchronized before any more awaits
 const ctrl=new AbortController();
 let unsubPlay;
 const abort=()=>ctrl.abort();
 const onVisibility=()=>{
  if(!isVisible(documentRef))abort();
 };
 try{
  signal?.addEventListener?.('abort',abort,{once:true});
  rideStartSignal?.addEventListener?.('abort',abort,{once:true});
  documentRef?.addEventListener?.('visibilitychange',onVisibility);
  unsubPlay=playSignals?.subscribe(snap=>{if(snap.rideActive)abort();});
  if(signal?.aborted||rideStartSignal?.aborted)abort();
  onVisibility(); // Fail closed if state changed during listener wiring.
  if(ctrl.signal.aborted)return {ok:false,code:'aborted'};
  // `ifAvailable` must fail immediately rather than queue a background tab
  // to train after the player has switched away. The Web Locks promise holds
  // the lease through completion and through Worker termination in the
  // runBrowserWorkerBatch finally path; any exit automatically releases it.
  try{
   return await lockManagerRef.request(LAB_TRAINING_ORIGIN_LEASE,
    {mode:'exclusive',ifAvailable:true},async lock=>{
     if(!lock)return {...denied(budget),reason:'other-tab-training'};
     // Ride/visibility could change while the Web Locks request resolves.
     if(ctrl.signal.aborted||!isVisible(documentRef))return {ok:false,code:'aborted'};
     const result=await runBrowserWorkerBatch({campaignSeed,count,
      concurrency:admittedLanes,signal:ctrl.signal,
      ...(workerFactory!==undefined?{workerFactory}:{}),
      ...(timeoutMs!==undefined?{timeoutMs}:{})});
     return {...result,budget};
    });
  }catch{
   // No lock means no permission to allocate Workers. A browser API error
   // cannot silently downgrade to the old per-tab-only reservation.
   return {ok:false,code:'origin-lock-failed',budget};
  }
 }finally{
  reservedWorkerSlots-=admittedLanes;
  ctrl.abort();
  signal?.removeEventListener?.('abort',abort);
  rideStartSignal?.removeEventListener?.('abort',abort);
  documentRef?.removeEventListener?.('visibilitychange',onVisibility);
  unsubPlay?.();
 }
}
