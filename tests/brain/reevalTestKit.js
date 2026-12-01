// Test-only: minimal in-memory IndexedDB double (fake-indexeddb is not a dependency).
// Readwrite transactions are strictly serialised, reads see committed data, abort rolls back.
import {webcrypto} from 'node:crypto';
import {LocalBrainCheckpoints} from '../../src/systems/brain/localBrainCheckpoints.js';
const clone=r=>r&&Object.fromEntries(Object.entries(r).map(([k,v])=>
 [k,v instanceof Uint8Array?Uint8Array.from(v):v]));
export function createFakeIdb(){
 const data=new Map();let lock=Promise.resolve();
 const db={
  objectStoreNames:{contains:()=>true},createObjectStore(){},close(){},
  transaction(_name,mode){
   let undo=null,pending=0,aborted=false,finished=false,release=()=>{};
   const prev=lock;
   if(mode==='readwrite')lock=new Promise(r=>{release=r;});
   const ready=mode==='readwrite'?prev:Promise.resolve();
   const tx={error:null};
   const settle=()=>{
    if(finished||aborted||pending>0)return;
    finished=true;setTimeout(()=>{tx.oncomplete?.();release();},0);
   };
   const issue=(fn)=>{
    const req={};pending++;
    ready.then(()=>new Promise(r=>setTimeout(r,0))).then(()=>{
     if(aborted)return;
     fn(req);req.onsuccess?.({target:req});pending--;settle();
    });
    return req;
   };
   const mutate=(fn)=>{if(!undo)undo=new Map(data);fn();};
   tx.objectStore=()=>({
    get:id=>issue(req=>{req.result=clone(data.get(id));}),
    put:row=>issue(req=>{mutate(()=>data.set(row.id,clone(row)));req.result=row.id;}),
    delete:id=>issue(req=>{mutate(()=>data.delete(id));}),
   });
   tx.abort=()=>{
    if(aborted||finished)return;
    aborted=true;if(undo){data.clear();for(const [k,v] of undo)data.set(k,v);}
    tx.error=Error('aborted');setTimeout(()=>{tx.onabort?.();release();},0);
   };
   return tx;
  },
 };
 const idb={open(){const req={};
  setTimeout(()=>{req.result=db;req.onupgradeneeded?.();req.onsuccess?.();},0);return req;}};
 idb._data=data;
 return idb;
}
export const stubClock=(start=1_000_000)=>{let t=start;const f=()=>t;f.advance=ms=>{t+=ms;};return f;};
export const brainWeights=(bias=1)=>Array.from({length:27},(_,i)=>i===0?bias:0);
export const checkpointJson=({simRevision=8,modelAbi='phase0-linear27-preview-v0',generation=3,
 campaignId='alpha-01',brain={weights:brainWeights()}}={})=>JSON.stringify({
 format:'bb-lab-checkpoint',version:2,campaignId,simRevision,modelAbi,generation,
 brain,optimizer:{step:1},queue:[],rng:{seed:'x'}});
export async function makeEnv({simRevision=8,modelAbi='phase0-linear27-preview-v0',
 generation=3,brain,currentSimRevision=9}={}){
 const idb=createFakeIdb();
 const checkpoints=new LocalBrainCheckpoints({idb,storage:null,cryptoRef:webcrypto,markerStore:null});
 const saved=await checkpoints.save(checkpointJson({simRevision,modelAbi,generation,brain}));
 if(!saved.ok)throw Error('fixture save failed '+saved.code);
 const queued=await checkpoints.queueReevaluation({expectedCampaignId:'alpha-01',
  currentSimRevision,currentModelAbi:modelAbi});
 if(!queued.ok)throw Error('fixture queue failed '+queued.code);
 return {idb,checkpoints,saved,queued,currentSimRevision};
}
export const stubRunner=(calls=[])=>async spec=>{
 calls.push(spec.seed);
 const n=Number(spec.seed.slice(-2));
 const w=spec.weights[0];
 return {seed:spec.seed,tick:spec.ticks,crashed:n%2===0,distance:100*n+w+spec.simRevision,score:n*7};
};
