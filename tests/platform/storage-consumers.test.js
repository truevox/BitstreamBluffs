import {TextEncoder,TextDecoder} from 'node:util';
import {webcrypto} from 'node:crypto';
globalThis.TextEncoder=TextEncoder;globalThis.TextDecoder=TextDecoder;
import {createFakePlatform,createWebPlatform} from '../../src/platform/adapter.js';
import {readWithLegacy,writeSafe} from '../../src/platform/legacyStorage.js';
import {LocalBrainCheckpoints,LAB_CHECKPOINT_ADVISORY_MARKER as KEY,LAB_CHECKPOINT_ABI}
 from '../../src/systems/brain/localBrainCheckpoints.js';

const legacy=(seed={})=>{const m=new Map(Object.entries(seed));return {m,
 getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);}};};
const throwing=name=>({getItem(){throw Object.assign(new Error(name),{name});},
 setItem(){throw Object.assign(new Error(name),{name});},removeItem(){throw Object.assign(new Error(name),{name});}});
const store=(o={})=>{const s=new LocalBrainCheckpoints({storage:{persist:async()=>false},cryptoRef:webcrypto,markerStore:legacy(),...o});
 s._write=async()=>({ok:true});s._read=async()=>({ok:false,code:'empty'});return s;};
const wire=()=>JSON.stringify({format:'bb-lab-checkpoint',version:LAB_CHECKPOINT_ABI,simRevision:9,
 modelAbi:'draft-test-1',generation:2,brain:{weights:[[1,2],[3,4]]},optimizer:{step:2,momentum:[0.1,0.2]},
 queue:[{seed:3,next:4}],rng:{seed:'abc',state:[1,2,3]}});

describe('readWithLegacy / writeSafe',()=>{
 test('adapter value wins and the legacy store is not consulted',async()=>{
  const p=createFakePlatform();await p.storage.write('k','new');
  expect(await readWithLegacy(p,'k',legacy({k:'old'}))).toEqual({ok:true,found:true,value:'new'});
 });
 test('legacy raw key is copied into the adapter once and never deleted',async()=>{
  const p=createFakePlatform(),old=legacy({k:'old'});
  expect(await readWithLegacy(p,'k',old)).toEqual({ok:true,found:true,value:'old',migrated:true});
  expect(await p.storage.read('k')).toEqual({ok:true,found:true,value:'old'});
  expect(old.m.get('k')).toBe('old');
 });
 test('real web adapter namespaces the migrated key, leaving the raw key intact',async()=>{
  const raw=legacy({k:'old'});const p=createWebPlatform({storage:raw});
  await readWithLegacy(p,'k',raw);
  expect(raw.m.get('bb.platform.v1.k')).toBe('old');expect(raw.m.get('k')).toBe('old');
 });
 test('failed adapter write still returns the legacy value (no data loss)',async()=>{
  const p=createWebPlatform({storage:{getItem:()=>null,setItem(){throw Object.assign(new Error('q'),{name:'QuotaExceededError'});},removeItem(){}}});
  expect(await readWithLegacy(p,'k',legacy({k:'old'}))).toEqual({ok:true,found:true,value:'old',migrated:false});
  expect(await writeSafe(p,'k','v')).toEqual({ok:false,code:'quota-exceeded'});
 });
 test('storage disabled: unavailable code, no throw, no legacy fallthrough',async()=>{
  const p=createFakePlatform({storageEnabled:false});
  expect(await readWithLegacy(p,'k',legacy({k:'old'}))).toEqual({ok:false,code:'unavailable'});
  expect(await writeSafe(p,'k','v')).toEqual({ok:false,code:'unavailable'});
 });
 test('throwing legacy store and throwing adapter never reject',async()=>{
  const p=createFakePlatform();
  expect(await readWithLegacy(p,'k',throwing('SecurityError'))).toEqual({ok:true,found:false,value:null});
  const boom={storage:{read:async()=>{throw Error('x');},write:async()=>{throw Error('x');}}};
  expect(await readWithLegacy(boom,'k',legacy())).toEqual({ok:false,code:'unavailable'});
  expect(await writeSafe(boom,'k','v')).toEqual({ok:false,code:'unavailable'});
 });
});

describe('LocalBrainCheckpoints advisory marker via the platform adapter',()=>{
 test('save writes the marker to the adapter, not to raw localStorage',async()=>{
  const platform=createFakePlatform(),markerStore=legacy();
  const s=store({platform,markerStore});
  expect((await s.save(wire())).ok).toBe(true);
  expect(await platform.storage.read(KEY)).toEqual({ok:true,found:true,value:'1'});
  expect(markerStore.m.size).toBe(0);
  expect((await s.read()).code).toBe('checkpoint-missing-after-save');
 });
 test('pre-adapter players: legacy raw marker still warns and is migrated',async()=>{
  const platform=createFakePlatform(),markerStore=legacy({[KEY]:'1'});
  const r=await store({platform,markerStore}).read();
  expect(r.code).toBe('checkpoint-missing-after-save');
  expect(await platform.storage.read(KEY)).toEqual({ok:true,found:true,value:'1'});
  expect(markerStore.m.get(KEY)).toBe('1');
 });
 test('no marker anywhere: plain empty result',async()=>{
  expect(await store({platform:createFakePlatform()}).read()).toEqual({ok:false,code:'empty'});
 });
 test('storage disabled: save still succeeds and read degrades to empty',async()=>{
  const s=store({platform:createFakePlatform({storageEnabled:false})});
  expect((await s.save(wire())).ok).toBe(true);
  expect(await s.read()).toEqual({ok:false,code:'empty'});
 });
 test('quota-exceeded marker write never fails the checkpoint save',async()=>{
  const platform=createWebPlatform({storage:throwing('QuotaExceededError')});
  const s=store({platform,markerStore:throwing('SecurityError')});
  expect((await s.save(wire())).ok).toBe(true);
  expect(await s.read()).toEqual({ok:false,code:'empty'});
 });
});
