/** #452: DEVELOPER-SCOPE, PREVIEW-ONLY re-evaluation executor.
 *
 * Consumes the durable pending-only request queued by
 * LocalBrainCheckpoints.queueReevaluation(), re-runs the stored brain under the
 * CURRENT SIM_REVISION on a fixed, documented evaluation set, and records a
 * digest-stamped result. It is NOT wired to Idle or any player UI, grants no
 * score/reward/Verified/rank, and never turns stale stats into trusted ones:
 * every result is labelled `preview-non-production` and the player-facing
 * compatibility answer stays `idle:'baseline', stats:'stale'`.
 *
 * Evaluation only. Nothing here trains, and no human/TAS/oracle trajectory is
 * ever consumed. The #24 production ABI does not exist yet, so the ONLY runnable
 * model ABI is the quarantined developer preview `phase0-linear27-preview-v0`.
 *
 * Persistence: the immutable ticket row is never rewritten. Execution state
 * lives in two sibling rows of the SAME IndexedDB store, every transition done
 * in one readwrite transaction (IDB serialises these, so it is the CAS):
 *   reevaluation-lease  claim token + expiry (crash/abort => reclaimable)
 *   reevaluation-result terminal done|failed record for exactly one ticket
 */
import {LAB_CHECKPOINT_STORE,LAB_CAMPAIGN_CHECKPOINT_ABI,validReevaluationRow}
 from './localBrainCheckpoints.js';
import {SIM_REVISION} from '../replay/ruleset.js';

export const REEVALUATION_EXECUTOR_ABI=1;
/** Mirrors tools/lab/preview/linear27-model-preview.mjs (pinned by a test). */
export const RUNNABLE_PREVIEW_ABI='phase0-linear27-preview-v0';
export const PREVIEW_WEIGHT_COUNT=27;
export const PREVIEW_ADMISSION='preview-non-production';
const ACTIVE='active',TICKET='reevaluation',LEASE='reevaluation-lease',RESULT='reevaluation-result';
export const REEVALUATION_LEASE_KIND='bb-lab-reevaluation-lease';
export const REEVALUATION_RESULT_KIND='bb-lab-reevaluation-result';
export const DEFAULT_LEASE_MS=10*60*1000;
export const MAX_LEASE_MS=60*60*1000;

/** Frozen evaluation sets. Seeds/ticks/daily-rule date are the existing
 * Phase-0 linear27 held-out conventions (docs/lab/evidence/
 * phase0-linear27-sim9-20261129.json: ticks 1200, dailyRule 2026-11-29,
 * seeds phase0-independent-v2-20261128-heldout-NN, biomeMask 0, level 1).
 * Changing any field requires a NEW id; ids are stamped into every result. */
const heldout=n=>Array.from({length:n},(_,i)=>
 'phase0-independent-v2-20261128-heldout-'+String(i+1).padStart(2,'0'));
const makeSet=(id,count,ticks)=>Object.freeze({id,ticks,biomeMask:0,level:1,
 dailyRuleUtcDate:'2026-11-29',seeds:Object.freeze(heldout(count))});
export const EVALUATION_SETS=Object.freeze({
 'phase0-heldout4-t1200-v1':makeSet('phase0-heldout4-t1200-v1',4,1200),
 // Short developer smoke set (same seeds/rules, 2 courses, 120 ticks).
 'phase0-smoke2-t120-v1':makeSet('phase0-smoke2-t120-v1',2,120),
});
export const DEFAULT_EVALUATION_SET_ID='phase0-heldout4-t1200-v1';

const fail=(code,extra={})=>Object.freeze({ok:false,code,idle:'baseline',stats:'stale',...extra});
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const sha=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const failure=e=>e?.name==='QuotaExceededError'?'quota-exceeded':'storage-unavailable';
const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
async function sha256Hex(text,cryptoRef){
 if(typeof cryptoRef?.subtle?.digest!=='function')throw Error('no crypto digest');
 return hex(new Uint8Array(await cryptoRef.subtle.digest('SHA-256',new TextEncoder().encode(text))));
}
export const ticketKey=t=>[t.campaignId,t.checkpointSha256,t.generation,
 t.storedSimRevision,t.targetSimRevision,t.modelAbi].join('|');

const leaseValid=r=>isObject(r)&&r.id===LEASE&&r.kind===REEVALUATION_LEASE_KIND&&
 r.version===REEVALUATION_EXECUTOR_ABI&&typeof r.ticketKey==='string'&&
 typeof r.leaseId==='string'&&r.leaseId.length>=8&&r.leaseId.length<=128&&
 Number.isSafeInteger(r.claimedAtMs)&&Number.isSafeInteger(r.expiresAtMs)&&
 Number.isSafeInteger(r.attempt)&&r.attempt>=1;
const resultValid=r=>isObject(r)&&r.id===RESULT&&r.kind===REEVALUATION_RESULT_KIND&&
 r.version===REEVALUATION_EXECUTOR_ABI&&typeof r.ticketKey==='string'&&
 r.admission===PREVIEW_ADMISSION&&r.productionTrusted===false&&
 ((r.status==='done'&&sha(r.digest)&&sha(r.brainSha256)&&Array.isArray(r.episodes))||
  (r.status==='failed'&&typeof r.code==='string'&&!('digest' in r)));

/** One IDB transaction over `ids`; `decide(rows,store)` runs once all reads
 * arrived and may put/delete synchronously. Throwing aborts the transaction. */
async function transact(checkpoints,mode,ids,decide){
 let db;
 try{
  db=await checkpoints._open();
  const tx=db.transaction(LAB_CHECKPOINT_STORE,mode);
  const store=tx.objectStore(LAB_CHECKPOINT_STORE);
  let verdict=fail('storage-unavailable');
  const finished=new Promise((resolve,reject)=>{
   tx.oncomplete=resolve;
   tx.onabort=()=>reject(tx.error||Error('re-evaluation transaction aborted'));
   tx.onerror=()=>reject(tx.error||Error('re-evaluation transaction failed'));
  });
  const rows={};let left=ids.length;
  for(const id of ids){
   const req=store.get(id);
   req.onsuccess=()=>{
    rows[id]=req.result??null;
    if(--left===0){
     try{verdict=decide(rows,store);}catch{verdict=fail('storage-unavailable');try{tx.abort();}catch{}}
    }
   };
  }
  await finished;
  return verdict;
 }catch(e){return fail(failure(e));}
 finally{db?.close?.();}
}

function ticketMatches(rows,ticket){
 const active=rows[ACTIVE],row=rows[TICKET];
 if(!validReevaluationRow(row)||ticketKey(row)!==ticketKey(ticket))
  return 'stale-reevaluation-request';
 if(!active||active.sha256!==ticket.checkpointSha256||active.campaignId!==ticket.campaignId||
  active.generation!==ticket.generation||active.simRevision!==ticket.storedSimRevision||
  active.modelAbi!==ticket.modelAbi||active.version!==LAB_CAMPAIGN_CHECKPOINT_ABI)
  return 'checkpoint-changed';
 return null;
}

/** Atomic claim: only one caller can hold an unexpired lease for a ticket. */
function claimTicket(checkpoints,ticket,{now,leaseMs,owner,leaseId}){
 const key=ticketKey(ticket);
 return transact(checkpoints,'readwrite',[ACTIVE,TICKET,LEASE,RESULT],(rows,store)=>{
  const bad=ticketMatches(rows,ticket);
  if(bad)return fail(bad);
  const res=rows[RESULT];
  if(res&&!resultValid(res))return fail('invalid-result-record');
  if(res&&res.ticketKey===key)return fail(res.status==='done'?'already-done':'already-failed');
  const prior=rows[LEASE];
  let attempt=1;
  if(prior){
   if(!leaseValid(prior))return fail('invalid-lease-record');
   if(prior.ticketKey===key){
    if(prior.expiresAtMs>now)return fail('lease-held');
    attempt=prior.attempt+1;
   }
  }
  const lease={id:LEASE,kind:REEVALUATION_LEASE_KIND,version:REEVALUATION_EXECUTOR_ABI,
   ticketKey:key,leaseId,owner,claimedAtMs:now,expiresAtMs:now+leaseMs,attempt};
  store.put(lease);
  return Object.freeze({ok:true,lease:Object.freeze(lease)});
 });
}

/** Terminal write. Requires the caller still owns the lease token and the
 * ticket/checkpoint are unchanged; otherwise NOTHING is written. */
function finishTicket(checkpoints,ticket,lease,record){
 return transact(checkpoints,'readwrite',[ACTIVE,TICKET,LEASE,RESULT],(rows,store)=>{
  const held=rows[LEASE];
  if(!held||!leaseValid(held)||held.leaseId!==lease.leaseId||held.ticketKey!==lease.ticketKey)
   return fail('lease-lost');
  const bad=ticketMatches(rows,ticket);
  if(bad){store.delete(LEASE);return fail(bad);}
  store.put({id:RESULT,kind:REEVALUATION_RESULT_KIND,version:REEVALUATION_EXECUTOR_ABI,
   ticketKey:lease.ticketKey,campaignId:ticket.campaignId,
   checkpointSha256:ticket.checkpointSha256,generation:ticket.generation,
   storedSimRevision:ticket.storedSimRevision,targetSimRevision:ticket.targetSimRevision,
   modelAbi:ticket.modelAbi,admission:PREVIEW_ADMISSION,productionTrusted:false,
   attempt:lease.attempt,...record});
  store.delete(LEASE);
  return Object.freeze({ok:true});
 });
}

/** Metadata-only execution state for the CURRENT ticket (never weights). */
export async function inspectReevaluationExecution(checkpoints,{now=Date.now()}={}){
 const out=await transact(checkpoints,'readonly',[TICKET,LEASE,RESULT],rows=>{
  const t=rows[TICKET];
  if(!validReevaluationRow(t))return fail('no-valid-reevaluation-request');
  const key=ticketKey(t);
  const res=rows[RESULT],lease=rows[LEASE];
  if(res){
   if(!resultValid(res))return fail('invalid-result-record');
   if(res.ticketKey===key)return Object.freeze({ok:true,state:res.status,
    admission:PREVIEW_ADMISSION,idle:'baseline',stats:'stale',
    result:Object.freeze({...res})});
  }
  if(lease){
   if(!leaseValid(lease))return fail('invalid-lease-record');
   if(lease.ticketKey===key&&lease.expiresAtMs>now)
    return Object.freeze({ok:true,state:'leased',idle:'baseline',stats:'stale',
     lease:Object.freeze({owner:lease.owner,expiresAtMs:lease.expiresAtMs,attempt:lease.attempt})});
  }
  return Object.freeze({ok:true,state:'pending',idle:'baseline',stats:'stale'});
 });
 return out;
}

function decodeBrain(bytes){
 let tree;
 try{tree=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{return null;}
 const brain=tree?.brain;
 if(!isObject(brain)||Object.keys(brain).length!==1||!Array.isArray(brain.weights)||
  brain.weights.length!==PREVIEW_WEIGHT_COUNT||
  brain.weights.some(x=>typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>12))return null;
 return Object.freeze(brain.weights.map(x=>Object.is(x,-0)?0:x));
}
function cleanEpisode(raw,spec){
 if(!isObject(raw)||raw.seed!==spec.seed||!Number.isSafeInteger(raw.tick)||raw.tick<0||
  raw.tick>spec.ticks||typeof raw.crashed!=='boolean'||
  !Number.isFinite(raw.distance)||raw.distance<0||!Number.isFinite(raw.score))return null;
 return Object.freeze({seed:raw.seed,tick:raw.tick,crashed:raw.crashed,
  distance:raw.distance,score:raw.score});
}

/**
 * Claim -> validate -> re-execute -> commit. See module header.
 * `runEpisode({seed,biomeMask,level,ticks,dailyRuleUtcDate,weights,simRevision,signal})`
 * is dependency-injected (SimWorld-backed in tools/lab/preview/
 * linear27-reevaluation-runner.mjs) and returns {seed,tick,crashed,distance,score}.
 * Abort (`signal`) or a process crash writes nothing; the lease then expires and
 * the request becomes reclaimable. A runner exception records `failed` (no
 * metrics, no digest).
 */
export async function runReevaluation({checkpoints,expectedCampaignId,
 currentSimRevision=SIM_REVISION,evaluationSetId=DEFAULT_EVALUATION_SET_ID,
 runEpisode,now=()=>Date.now(),leaseMs=DEFAULT_LEASE_MS,owner='dev-executor',
 newLeaseId,signal}={}){
 const evalSet=Object.hasOwn(EVALUATION_SETS,evaluationSetId)?EVALUATION_SETS[evaluationSetId]:null;
 if(!checkpoints||typeof runEpisode!=='function'||
  typeof checkpoints.inspectCompatibility!=='function')return fail('invalid-executor-arguments');
 if(!evalSet)return fail('unknown-evaluation-set');
 if(!Number.isSafeInteger(leaseMs)||leaseMs<1000||leaseMs>MAX_LEASE_MS||
  typeof owner!=='string'||!/^[a-zA-Z0-9._-]{1,64}$/.test(owner))return fail('invalid-executor-arguments');
 if(signal?.aborted)return fail('aborted');
 // 1. Fail-closed ABI gate through the existing read-only compatibility check.
 const compat=await checkpoints.inspectCompatibility({currentSimRevision,
  currentModelAbi:RUNNABLE_PREVIEW_ABI,expectedCampaignId});
 if(!compat.ok)return fail(compat.code);
 if(compat.compatibility?.ok!==true)return fail('abi-not-approved-for-execution',
  {modelAbi:compat.modelAbi});
 const pending=await checkpoints.inspectReevaluation({expectedCampaignId,
  currentSimRevision,currentModelAbi:RUNNABLE_PREVIEW_ABI});
 if(!pending.ok)return fail(pending.code);
 const ticket=pending.ticket;
 const saved=await checkpoints.read();
 if(!saved.ok)return fail(saved.code);
 if(saved.sha256!==ticket.checkpointSha256||saved.modelAbi!==RUNNABLE_PREVIEW_ABI||
  saved.simRevision!==ticket.storedSimRevision||saved.generation!==ticket.generation)
  return fail('checkpoint-changed');
 // 2. Atomic claim.
 const leaseId=typeof newLeaseId==='function'?newLeaseId():hex(
  checkpoints.cryptoRef.getRandomValues(new Uint8Array(16)));
 const claim=await claimTicket(checkpoints,ticket,{now:now(),leaseMs,owner,leaseId});
 if(!claim.ok)return claim;
 const {lease}=claim;
 const finish=record=>finishTicket(checkpoints,ticket,lease,record);
 const reject=async code=>{
  const w=await finish({status:'failed',code,simRevision:currentSimRevision,
   evaluationSetId:evalSet.id});
  return w.ok?fail(code,{recorded:'failed'}):w;
 };
 // 3. Validate brain, then re-execute under the current SIM_REVISION.
 const weights=decodeBrain(saved.bytes);
 if(!weights)return reject('invalid-brain');
 const episodes=[];
 for(const seed of evalSet.seeds){
  if(signal?.aborted)return fail('aborted'); // no write: lease expiry frees it
  let raw;
  try{
   raw=await runEpisode(Object.freeze({seed,biomeMask:evalSet.biomeMask,level:evalSet.level,
    ticks:evalSet.ticks,dailyRuleUtcDate:evalSet.dailyRuleUtcDate,weights,
    simRevision:currentSimRevision,signal}));
  }catch{
   if(signal?.aborted)return fail('aborted');
   return reject('episode-failed');
  }
  const ep=cleanEpisode(raw,{seed,ticks:evalSet.ticks});
  if(!ep)return reject('invalid-episode-report');
  episodes.push(ep);
 }
 if(signal?.aborted)return fail('aborted');
 // 4. Deterministic digest and atomic commit.
 let brainSha256,digest;
 try{
  brainSha256=await sha256Hex(JSON.stringify(weights),checkpoints.cryptoRef);
  digest=await sha256Hex(JSON.stringify({v:REEVALUATION_EXECUTOR_ABI,
   simRevision:currentSimRevision,modelAbi:RUNNABLE_PREVIEW_ABI,evaluationSetId:evalSet.id,
   brainSha256,episodes}),checkpoints.cryptoRef);
 }catch{return fail('checksum-unavailable');}
 const meanDistance=episodes.reduce((a,e)=>a+e.distance,0)/episodes.length;
 const record={status:'done',simRevision:currentSimRevision,evaluationSetId:evalSet.id,
  brainSha256,digest,episodes,meanDistance,
  completedAtMs:now()};
 const written=await finish(record);
 if(!written.ok)return written;
 return Object.freeze({ok:true,status:'done',admission:PREVIEW_ADMISSION,
  stats:'preview-evaluated-non-production',idle:'baseline',productionTrusted:false,
  simRevision:currentSimRevision,modelAbi:RUNNABLE_PREVIEW_ABI,
  evaluationSetId:evalSet.id,brainSha256,digest,episodes:Object.freeze(episodes),
  meanDistance,attempt:lease.attempt});
}
