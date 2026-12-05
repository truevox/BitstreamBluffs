/** #451: fail-closed, LOCAL-ONLY, unprivileged Lab checkpoint substrate.
 *
 * A complete model/optimizer/queue/RNG snapshot is committed as ONE IDB row;
 * no learner is wired to this substrate yet. In particular, valid JSON is NOT
 * a validated model, trained policy, authorized reward, or Verified claim.
 * Files enter only a quarantined syntax lane until #24's model ABI exists.
 */
import {preflightBrainJson,BRAIN_PREFLIGHT_LIMITS} from './brainFilePreflight.js';
import {assessBrainRevision} from './brainRevisionPolicy.js';
import {CAMPAIGN_ID_PREFIX,isGeneratedCampaignId} from './campaignId.js';
import {createWebPlatform} from '../../platform/adapter.js';
import {readWithLegacy,writeSafe} from '../../platform/legacyStorage.js';

export const LAB_CHECKPOINT_DB='bb-lab-checkpoint-v1';
export const LAB_CHECKPOINT_STORE='checkpoints';
export const LAB_CHECKPOINT_ABI=1; // historical storage-only snapshot: no campaign identity
export const LAB_CAMPAIGN_CHECKPOINT_ABI=2; // bounded campaign identity; still storage-only
const validCampaignId=v=>typeof v==='string'&&/^[a-zA-Z0-9._-]{1,128}$/.test(v)&&
 (!v.startsWith(CAMPAIGN_ID_PREFIX)||isGeneratedCampaignId(v));
const ACTIVE='active',QUARANTINE='quarantine';
const REEVALUATE='reevaluation';
export const LAB_REEVALUATION_TICKET_ABI=1;
const reevaluationKeys=['id','kind','version','status','campaignId','checkpointSha256',
 'generation','storedSimRevision','targetSimRevision','modelAbi'];
export const validReevaluationRow=r=>isObject(r)&&
 Object.keys(r).length===reevaluationKeys.length&&
 Object.keys(r).every(k=>reevaluationKeys.includes(k))&&
 r.id===REEVALUATE&&r.kind==='bb-lab-reevaluation'&&
 r.version===LAB_REEVALUATION_TICKET_ABI&&r.status==='pending'&&
 validCampaignId(r.campaignId)&&validChecksum(r.checkpointSha256)&&
 Number.isSafeInteger(r.generation)&&r.generation>=0&&
 Number.isSafeInteger(r.storedSimRevision)&&r.storedSimRevision>0&&
 Number.isSafeInteger(r.targetSimRevision)&&r.targetSimRevision>0&&
 typeof r.modelAbi==='string'&&/^[a-zA-Z0-9._-]{1,128}$/.test(r.modelAbi);
export const LAB_CHECKPOINT_ADVISORY_MARKER='bb.lab.checkpoint.v1.ever-saved';
const fail=code=>({ok:false,code});
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const failure=e=>e?.name==='QuotaExceededError'?'quota-exceeded':'storage-unavailable';
const validChecksum=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);

/** Syntax-safe, bounded storage envelope only. Never executes a brain. */
export function inspectLabCheckpoint(input){
 const parsed=preflightBrainJson(input);
 if(!parsed.ok)return parsed;
 const t=parsed.tree;
 if(t.format!=='bb-lab-checkpoint'||![LAB_CHECKPOINT_ABI,LAB_CAMPAIGN_CHECKPOINT_ABI].includes(t.version)||
  (t.version===LAB_CAMPAIGN_CHECKPOINT_ABI&&!validCampaignId(t.campaignId))||
  (t.version===LAB_CHECKPOINT_ABI&&Object.hasOwn(t,'campaignId'))||
  !Number.isSafeInteger(t.simRevision)||t.simRevision<1||
  typeof t.modelAbi!=='string'||!/^[a-zA-Z0-9._-]{1,128}$/.test(t.modelAbi)||
  !Number.isSafeInteger(t.generation)||t.generation<0||
  !isObject(t.brain)||!isObject(t.optimizer)||!Array.isArray(t.queue)||!isObject(t.rng)||
  Object.keys(t).some(k=>!['format','version','simRevision','modelAbi','generation',
   'brain','optimizer','queue','rng',...(t.version===LAB_CAMPAIGN_CHECKPOINT_ABI?['campaignId']:[])].includes(k)))return fail('checkpoint-layout');
 const canonical=new TextEncoder().encode(JSON.stringify(t));
 if(!canonical.length||canonical.length>BRAIN_PREFLIGHT_LIMITS.maxBytes)return fail('file-too-large');
 return {ok:true,admission:'storage-only',bytes:canonical,
  version:t.version,simRevision:t.simRevision,modelAbi:t.modelAbi,generation:t.generation,
  campaignId:t.version===LAB_CAMPAIGN_CHECKPOINT_ABI?t.campaignId:null};
}

async function digest(bytes,cryptoRef){
 if(typeof cryptoRef?.subtle?.digest!=='function')throw Error('no crypto digest');
 const result=await cryptoRef.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,'0')).join('');
}

/** Always surface volatile-memory-only writes as FAILED durable saves.
 * A pending export stays available if the browser refuses/evicts storage.
 */
export class LocalBrainCheckpoints{
 constructor({idb=globalThis.indexedDB,storage=globalThis.navigator?.storage,
  cryptoRef=globalThis.crypto,markerStore=globalThis.localStorage,
  platform=createWebPlatform()}={}){
  this.idb=idb;this.storage=storage;this.cryptoRef=cryptoRef;
  // #441: the advisory marker lives in the platform adapter. `markerStore` is only the
  // LEGACY raw-localStorage key written by builds before the adapter (read, never deleted).
  this.platform=platform;this.markerStore=markerStore;
  this.pending=null;this.persistAttempt=null;this.saving=false;
 }
 async _open(){
  if(typeof this.idb?.open!=='function')throw Error('IndexedDB unavailable');
  return new Promise((resolve,reject)=>{
   let req;
   try{req=this.idb.open(LAB_CHECKPOINT_DB,1);}catch(e){reject(e);return;}
   req.onupgradeneeded=()=>{
    if(!req.result.objectStoreNames.contains(LAB_CHECKPOINT_STORE))
     req.result.createObjectStore(LAB_CHECKPOINT_STORE,{keyPath:'id'});
   };
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(req.error||Error('cannot open checkpoint DB'));
   req.onblocked=()=>reject(Error('checkpoint DB blocked'));
  });
 }
 async _persistence(){
  if(this.persistAttempt)return this.persistAttempt;
  // Only the first attempted save requests durable storage this session.
  this.persistAttempt=(async()=>{
   if(typeof this.storage?.persist!=='function')return 'unavailable';
   try{
    if(typeof this.storage.persisted==='function'&&await this.storage.persisted())return 'granted';
    return await this.storage.persist()?'granted':'refused';
   }catch{return 'unavailable';}
  })();
  return this.persistAttempt;
 }
 /** Actual compare-and-swap happens inside the SAME IDB readwrite transaction
  * that performs store.put. An earlier read is only the expected-version token;
  * it does not confer ownership outside the transaction. Imported quarantined
  * blobs never touch the active checkpoint or its CAS protocol.
  */
 async _write(row,expectedSha256=null){
  let db;
  try{
   db=await this._open();
   const tx=db.transaction(LAB_CHECKPOINT_STORE,'readwrite');
   const store=tx.objectStore(LAB_CHECKPOINT_STORE);
   let verdict=fail('storage-unavailable');
   const finished=new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error||Error('checkpoint aborted'));
    tx.onerror=()=>reject(tx.error||Error('checkpoint transaction failed'));
   });
   const req=store.get(row.id);
   req.onsuccess=()=>{
    try{
     const prev=req.result;
     // No silent AI downgrade, cross-model replacement or revision migration.
     // A legacy, unbound checkpoint can be exported but cannot be claimed
     // by a new campaign, even with a valid checksum token. Different
     // versioned campaign envelopes never silently replace one another.
     if(row.id===ACTIVE&&prev&&(
      (prev.version??LAB_CHECKPOINT_ABI)!==row.version||
      (prev.campaignId??null)!==(row.campaignId??null)))
      verdict=fail('campaign-mismatch');
     else if(row.id===ACTIVE&&prev&&prev.modelAbi!==row.modelAbi)
      verdict=fail('model-abi-mismatch');
     else if(row.id===ACTIVE&&prev&&prev.simRevision!==row.simRevision)
      verdict=fail('sim-revision-mismatch');
     else if(row.id===ACTIVE&&prev&&prev.generation>row.generation)
      verdict=fail('stale-generation');
     // Two tabs may read the same snapshot. Only the FIRST successful
     // transaction may advance it; the second sees a different checksum.
     // null means EXPLICITLY expect an absent active row, never 'overwrite'.
     else if(row.id===ACTIVE&&(
      (prev&&!validChecksum(prev.sha256))||
      (prev&&prev.sha256!==expectedSha256)||
      (!prev&&expectedSha256!==null)))
      verdict=fail('checkpoint-conflict');
     // A changed checkpoint with the SAME generation silently loses
     // independent progress, even if the caller has a fresh CAS token.
     else if(row.id===ACTIVE&&prev&&prev.generation===row.generation&&
      prev.sha256!==row.sha256)
      verdict=fail('generation-conflict');
     else{store.put(row);verdict={ok:true};}
    }catch{try{tx.abort();}catch{}}
   };
   await finished;
   return verdict;
  }catch(e){return fail(failure(e));}
  finally{db?.close?.();}
 }
 /** No in-memory-only success status is allowed. `pending` is EXPORTABLE but
  * never durable until the real transaction completes.
  */
 /** First save expects no previous row. Subsequent generations MUST use
  * the SHA-256 from a verified `read()` or the prior successful `save()`.
  * This is a local optimistic-concurrency token, not a verified brain or
  * a secret credential. An old tab must never overwrite the winner.
  */
 async save(input,{expectedSha256=null}={}){
  if(this.saving)return fail('save-in-progress');
  if(expectedSha256!==null&&!validChecksum(expectedSha256))
   return fail('invalid-checkpoint-token');
  this.saving=true;
  try{return await this._save(input,expectedSha256);}
  finally{this.saving=false;}
 }
 async _save(input,expectedSha256){
  const inspected=inspectLabCheckpoint(input);
  if(!inspected.ok)return inspected;
  const stable=Uint8Array.from(inspected.bytes);
  this.pending=stable;
  let checksum;
  try{checksum=await digest(stable,this.cryptoRef);}catch{return {ok:false,code:'checksum-unavailable',durability:'memory-only',canExport:true};}
  const persistence=await this._persistence();
  const result=await this._write({id:ACTIVE,bytes:Uint8Array.from(stable),sha256:checksum,
   version:inspected.version,campaignId:inspected.campaignId,
   simRevision:inspected.simRevision,modelAbi:inspected.modelAbi,generation:inspected.generation},expectedSha256);
  if(!result.ok)return {...result,durability:'memory-only',canExport:true,
   warning:'CHECKPOINT NOT SAVED - EXPORT YOUR BRAIN NOW'};
  if(this.pending===stable)this.pending=null;
  // Advisory only. If IndexedDB disappears while localStorage survives, warn
  // rather than presenting an empty brain as a normal first-run experience.
  // The marker is NOT an independent backup and cannot survive all evictions.
  await writeSafe(this.platform,LAB_CHECKPOINT_ADVISORY_MARKER,'1');
  return {ok:true,saved:true,admission:'storage-only',
   durability:persistence==='granted'?'persistent-storage':'best-effort',
   warning:persistence==='granted'?null:
    'BROWSER MAY EVICT THIS BRAIN - EXPORT A BACKUP',
   persistence,bytes:inspected.bytes.length,sha256:checksum};
 }
 async _read(id){
  let db;
  try{
   db=await this._open();
   const tx=db.transaction(LAB_CHECKPOINT_STORE,'readonly');
   let row=null;
   const finished=new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error||Error('checkpoint read aborted'));
    tx.onerror=()=>reject(tx.error||Error('checkpoint read failed'));
   });
   const req=tx.objectStore(LAB_CHECKPOINT_STORE).get(id);
   req.onsuccess=()=>{row=req.result||null;};
   await finished;
   if(!row)return fail('empty');
   if(!(row.bytes instanceof Uint8Array)||!row.bytes.length||
    row.bytes.byteLength>BRAIN_PREFLIGHT_LIMITS.maxBytes)return fail('invalid-bytes');
   const bytes=Uint8Array.from(row.bytes);
   if((await digest(bytes,this.cryptoRef))!==row.sha256)return fail('integrity-mismatch');
   const inspected=inspectLabCheckpoint(bytes);
   if(!inspected.ok||(row.version??LAB_CHECKPOINT_ABI)!==inspected.version||
    (row.campaignId??null)!==inspected.campaignId||
    row.simRevision!==inspected.simRevision||
    row.modelAbi!==inspected.modelAbi||row.generation!==inspected.generation)
    return fail('checkpoint-mismatch');
   return {ok:true,admission:id===QUARANTINE?'quarantine-only':'storage-only',
    bytes,sha256:row.sha256,simRevision:inspected.simRevision,modelAbi:inspected.modelAbi,
    generation:inspected.generation,version:inspected.version,
    campaignId:inspected.campaignId};
  }catch(e){return fail(failure(e));}
  finally{db?.close?.();}
 }
 async read(){
  const record=await this._read(ACTIVE);
  if(record.code!=='empty')return record;
  const marker=await readWithLegacy(this.platform,LAB_CHECKPOINT_ADVISORY_MARKER,this.markerStore);
  if(marker.ok&&marker.value==='1')
   return {ok:false,code:'checkpoint-missing-after-save',
    warning:'BRAIN CHECKPOINT MISSING - RESTORE AN EXPORTED BACKUP'};
  return record;
 }
 /** Read-only compatibility summary of a checksum-verified stored checkpoint.
  * The installed game's SIM_REVISION and the approved model ABI string must
  * be provided by trusted callers, never loaded from the brain file. This
  * helper *never* returns model bytes or grants live Idle/model execution.
  * Even matching revisions require a separately certified evaluation, so
  * forced `hasTrustedEvaluation:false` cannot be bypassed by local metadata.
  */
 async inspectCompatibility({currentSimRevision,currentModelAbi,expectedCampaignId=null}={}){
  // Trusted callers must supply the installed campaign ID. Without it this
  // remains a legacy *informational* freshness check, not a model admission.
  if(expectedCampaignId!==null&&!validCampaignId(expectedCampaignId))
   return Object.freeze({ok:false,code:'invalid-campaign-id',admission:'none',
    idle:'baseline',stats:'stale',warning:null});
  const saved=await this.read();
  if(!saved.ok)return Object.freeze({ok:false,code:saved.code,
   admission:'none',idle:'baseline',stats:'stale',warning:saved.warning??null});
  if(expectedCampaignId!==null&&saved.campaignId!==expectedCampaignId)
   return Object.freeze({ok:false,code:saved.campaignId===null?'legacy-unbound-campaign':'campaign-mismatch',
    admission:'none',idle:'baseline',stats:'stale',warning:null});
  const verdict=assessBrainRevision({storedSimRevision:saved.simRevision,
   storedModelAbi:saved.modelAbi,currentSimRevision,currentModelAbi,
   hasTrustedEvaluation:false});
  return Object.freeze({ok:true,admission:'storage-only',checkpointPresent:true,
   simRevision:saved.simRevision,modelAbi:saved.modelAbi,
   generation:saved.generation,campaignBound:expectedCampaignId!==null,
   compatibility:verdict,idle:'baseline',stats:'stale'});
 }
 /** #452: Queue a RE-EVALUATION REQUEST, never a new fitness fact.
  * Requires an exact, checksum-verified ACTIVE v2 campaign checkpoint and
  * trusted current installed SIM revision/ABI. A historical weight file is
  * preserved even when its performance is stale; no model is executed here.
  * The readwrite transaction atomically checks that active's SHA/generation/
  * campaign still equal the verified preflight, before replacing a pending
  * request. Concurrent tabs cannot schedule a request for a superseded brain.
  *
  * There is intentionally NO 'complete' or Idle-activation function until
  * #24 defines a genuinely validated evaluator/fitness contract.
  */
 async queueReevaluation({expectedCampaignId,currentSimRevision,currentModelAbi}={}){
  if(!validCampaignId(expectedCampaignId))
   return Object.freeze({ok:false,code:'invalid-campaign-id',idle:'baseline',stats:'stale'});
  const identity=assessBrainRevision({storedSimRevision:currentSimRevision,
   storedModelAbi:currentModelAbi,currentSimRevision,currentModelAbi,
   hasTrustedEvaluation:false});
  if(!identity.ok)
   return Object.freeze({ok:false,code:identity.reason,idle:'baseline',stats:'stale'});
  const source=await this.read();
  if(!source.ok)return Object.freeze({ok:false,code:source.code,idle:'baseline',
   stats:'stale',warning:source.warning??null});
  if(source.version!==LAB_CAMPAIGN_CHECKPOINT_ABI||source.campaignId!==expectedCampaignId)
   return Object.freeze({ok:false,code:source.campaignId===null?'legacy-unbound-campaign':'campaign-mismatch',
    idle:'baseline',stats:'stale'});
  const verdict=assessBrainRevision({storedSimRevision:source.simRevision,
   storedModelAbi:source.modelAbi,currentSimRevision,currentModelAbi,
   hasTrustedEvaluation:false});
  if(!verdict.ok)return Object.freeze({ok:false,code:verdict.reason,
   idle:'baseline',stats:'stale'});
  const ticket=Object.freeze({id:REEVALUATE,kind:'bb-lab-reevaluation',
   version:LAB_REEVALUATION_TICKET_ABI,status:'pending',
   campaignId:expectedCampaignId,checkpointSha256:source.sha256,
   generation:source.generation,storedSimRevision:source.simRevision,
   targetSimRevision:currentSimRevision,modelAbi:currentModelAbi});
  const result=await this._queueReevaluation(ticket);
  if(!result.ok)return Object.freeze({ok:false,code:result.code,
   idle:'baseline',stats:'stale',
   warning:'RE-EVALUATION NOT QUEUED - IDLE WILL USE BASELINE'});
  return Object.freeze({ok:true,queued:true,alreadyQueued:result.alreadyQueued,
   admission:'pending-reevaluation-only',idle:'baseline',stats:'stale',
   reason:verdict.reason,ticket});
 }
 async _queueReevaluation(ticket){
  let db;
  try{
   db=await this._open();
   const tx=db.transaction(LAB_CHECKPOINT_STORE,'readwrite');
   const store=tx.objectStore(LAB_CHECKPOINT_STORE);
   let verdict=fail('storage-unavailable');
   const finished=new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error||Error('reevaluation aborted'));
    tx.onerror=()=>reject(tx.error||Error('reevaluation transaction failed'));
   });
   const req=store.get(ACTIVE);
   req.onsuccess=()=>{
    try{
     const active=req.result;
     if(!active||active.sha256!==ticket.checkpointSha256||
      active.campaignId!==ticket.campaignId||
      active.generation!==ticket.generation||
      active.simRevision!==ticket.storedSimRevision||
      active.modelAbi!==ticket.modelAbi||
      active.version!==LAB_CAMPAIGN_CHECKPOINT_ABI){
      verdict=fail('checkpoint-changed');return;
     }
     const pending=store.get(REEVALUATE);
     pending.onsuccess=()=>{
      try{
       const prior=pending.result;
       if(prior&&!validReevaluationRow(prior)){
        verdict=fail('invalid-reevaluation-record');return;
       }
       if(prior&&reevaluationKeys.every(k=>prior[k]===ticket[k])){
        verdict={ok:true,alreadyQueued:true};return;
       }
       store.put({...ticket});
       verdict={ok:true,alreadyQueued:false};
      }catch{try{tx.abort();}catch{}}
     };
    }catch{try{tx.abort();}catch{}}
   };
   await finished;
   return verdict;
  }catch(e){return fail(failure(e));}
  finally{db?.close?.();}
 }
 /** Read current pending re-evaluation METADATA only. The caller is still
  * prohibited from executing a brain or claiming independently valid stats.
  * Never return a stale request as if it targeted the current checkpoint.
  */
 async inspectReevaluation({expectedCampaignId,currentSimRevision,currentModelAbi}={}){
  if(!validCampaignId(expectedCampaignId)||!Number.isSafeInteger(currentSimRevision)||
   currentSimRevision<1||typeof currentModelAbi!=='string'||
   !/^[a-zA-Z0-9._-]{1,128}$/.test(currentModelAbi))
   return Object.freeze({ok:false,code:'invalid-current-identity',idle:'baseline'});
  let db;
  try{
   db=await this._open();
   const tx=db.transaction(LAB_CHECKPOINT_STORE,'readonly');
   const store=tx.objectStore(LAB_CHECKPOINT_STORE);
   let active=null,row=null;
   const complete=new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error||Error('reevaluation read aborted'));
    tx.onerror=()=>reject(tx.error||Error('reevaluation read failed'));
   });
   store.get(ACTIVE).onsuccess=e=>{active=e.target.result;};
   store.get(REEVALUATE).onsuccess=e=>{row=e.target.result;};
   await complete;
   if(!row)return Object.freeze({ok:false,code:'no-pending-reevaluation',idle:'baseline'});
   if(!validReevaluationRow(row))
    return Object.freeze({ok:false,code:'invalid-reevaluation-record',idle:'baseline'});
   if(row.campaignId!==expectedCampaignId||row.targetSimRevision!==currentSimRevision||
    row.modelAbi!==currentModelAbi||active?.sha256!==row.checkpointSha256||
    active?.campaignId!==row.campaignId||active?.generation!==row.generation||
    active?.simRevision!==row.storedSimRevision||
    active?.modelAbi!==row.modelAbi||
    active?.version!==LAB_CAMPAIGN_CHECKPOINT_ABI)
    return Object.freeze({ok:false,code:'stale-reevaluation-request',idle:'baseline'});
   // A forged IDB row could retain stale metadata SHA while changing active
   // bytes. Rehash through the ordinary strict read path before reporting
   // even an inert pending ticket. No 'trusted fitness' grant is possible.
   const verified=await this.read();
   if(!verified.ok||verified.sha256!==row.checkpointSha256||
    verified.campaignId!==row.campaignId||
    verified.generation!==row.generation||
    verified.simRevision!==row.storedSimRevision||
    verified.modelAbi!==row.modelAbi)
    return Object.freeze({ok:false,code:'checkpoint-integrity-or-generation-changed',idle:'baseline'});
   return Object.freeze({ok:true,status:'pending',admission:'pending-reevaluation-only',
    idle:'baseline',stats:'stale',ticket:Object.freeze({...row})});
  }catch(e){return Object.freeze({ok:false,code:failure(e),idle:'baseline'});}
  finally{db?.close?.();}
 }
 /** Export returns a DETACHED snapshot, including after a failed disk write.
  * The caller must perform actual download on a separate user gesture.
  */
 async export({pending=false}={}){
  if(pending){
   return this.pending?{ok:true,bytes:Uint8Array.from(this.pending),
    warning:'NOT SAVED IN BROWSER - DOWNLOAD REQUIRED'}:fail('no-pending-export');
  }
  const record=await this.read();
  return record.ok?{ok:true,bytes:record.bytes,admission:'storage-only'}:record;
 }
 /** Import is deliberately INERT until a reviewed #24 model ABI validator
  * exists. It never overwrites an existing trained checkpoint or runs code.
  * Preserved quarantine is a separate single atomic IDB record.
  */
 async importForReview(input){
  const inspected=inspectLabCheckpoint(input);
  if(!inspected.ok)return inspected;
  let checksum;
  try{checksum=await digest(inspected.bytes,this.cryptoRef);}catch{return fail('checksum-unavailable');}
  const result=await this._write({id:QUARANTINE,bytes:Uint8Array.from(inspected.bytes),
   sha256:checksum,simRevision:inspected.simRevision,
   modelAbi:inspected.modelAbi,generation:inspected.generation,
   version:inspected.version,campaignId:inspected.campaignId});
  return result.ok?{ok:true,admission:'quarantine-only',saved:true,
   warning:'FILE STORED FOR REVIEW - NOT A RUNNABLE BRAIN'}:result;
 }
 async readQuarantine(){return this._read(QUARANTINE);}
}

/** Must be called directly by a genuine user gesture. Successful result means
 * the BROWSER DOWNLOAD WAS REQUESTED, not that a file is safely on disk.
 */
export function requestLabCheckpointDownload(input,{
 documentRef=globalThis.document,urlRef=globalThis.URL,BlobCtor=globalThis.Blob,
 deferRevoke=cb=>globalThis.setTimeout(cb,60000),
 now=()=>new Date(),
}={}){
 const inspected=inspectLabCheckpoint(input);
 if(!inspected.ok)return inspected;
 if(!documentRef?.body||typeof urlRef?.createObjectURL!=='function'||
  typeof BlobCtor!=='function')return fail('download-unavailable');
 let link=null,url=null;
 try{
  const blob=new BlobCtor([Uint8Array.from(inspected.bytes)],
   {type:'application/octet-stream'});
  url=urlRef.createObjectURL(blob);
  link=documentRef.createElement('a');
  link.href=url;
  link.download='bitstream-bluffs-brain-'+now().toISOString().replace(/[.:]/g,'-')+'.bbbrain';
  link.style.display='none';
  documentRef.body.appendChild(link);
  link.click();
  return {ok:true,requested:true,admission:'backup-file-only'};
 }catch{return fail('download-unavailable');}
 finally{
  try{link?.remove();}catch{}
  if(url)try{deferRevoke(()=>urlRef.revokeObjectURL(url));}catch{}
 }
}
