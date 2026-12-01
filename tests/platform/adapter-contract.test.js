import {PLATFORM_ABI,REWARD_STATES,createPlatformForTarget,isPlatformAdapter,
 createFakePlatform,createWebPlatform,createSteamPlatform} from '../../src/platform/adapter.js';

function fakeStorage(){const map=new Map();return {map,
 getItem:key=>map.has(key)?map.get(key):null,
 setItem:(key,value)=>map.set(key,value),
 removeItem:key=>map.delete(key),
};}
// In-memory stand-in for the Electron preload bridge (window.bbNativeSave).
function fakeBridge(){
 const map=new Map(),calls=[];
 const ok=key=>typeof key==='string'&&/^[a-zA-Z0-9._/-]{1,128}$/.test(key)&&!key.includes('..');
 return {map,calls,
  read:async key=>{calls.push(['read',key]);return !ok(key)?{ok:false,code:'invalid-key'}:
   map.has(key)?{ok:true,found:true,value:map.get(key)}:{ok:true,found:false,value:null};},
  write:async(key,value)=>{calls.push(['write',key]);return !ok(key)?{ok:false,code:'invalid-key'}:
   typeof value!=='string'?{ok:false,code:'invalid-value'}:(map.set(key,value),{ok:true});},
  remove:async key=>{calls.push(['remove',key]);return !ok(key)?{ok:false,code:'invalid-key'}:(map.delete(key),{ok:true});},
 };
}
const variants={
 web:{id:'web',create:()=>createWebPlatform({storage:fakeStorage()})},
 fake:{id:'fake',create:()=>createFakePlatform()},
 crazygames:{id:'crazygames',create:()=>createPlatformForTarget('crazygames')},
 // No bridge present (plain browser / current builds): unavailable, as before.
 steam:{id:'steam',create:()=>createPlatformForTarget('steam')},
 'steam with native save bridge':{id:'steam',create:()=>createPlatformForTarget('steam',{bridge:fakeBridge()})},
};

// One contract suite executed identically for ALL FOUR target surfaces.
describe.each(Object.entries(variants))('%s platform adapter contract', (name,{id,create})=>{
 test('versioned interface has explicit immutable capability flags',()=>{
  const p=create();expect(isPlatformAdapter(p)).toBe(true);
  expect(p.id).toBe(id);expect(p.abi).toBe(PLATFORM_ABI);
  expect(Object.isFrozen(p)).toBe(true);expect(Object.isFrozen(p.capabilities)).toBe(true);
 });
 test('storage reads, writes and removes consistently, or refuses without throwing',async()=>{
  const p=create(),key='a-contract-key';
  const before=await p.storage.read(key);
  const write=await p.storage.write(key,'value');
  const after=await p.storage.read(key);
  const remove=await p.storage.remove(key);
  if(p.capabilities.storage){
   expect(before).toEqual({ok:true,found:false,value:null});
   expect(write).toEqual({ok:true});expect(after).toEqual({ok:true,found:true,value:'value'});
   expect(remove).toEqual({ok:true});expect(await p.storage.read(key)).toEqual(before);
  }else{
   expect(before).toEqual({ok:false,code:'unavailable'});
   expect(write).toEqual(before);expect(after).toEqual(before);expect(remove).toEqual(before);
  }
 });
 test('invalid keys and payloads fail closed on all targets',async()=>{
  const p=create();for(const key of ['', '../\u0000', 'a'.repeat(129)]){
   expect(await p.storage.read(key)).toEqual({ok:false,code:'invalid-key'});
   expect(await p.storage.write(key,'v')).toEqual({ok:false,code:'invalid-key'});
   expect(await p.storage.remove(key)).toEqual({ok:false,code:'invalid-key'});
  }
  expect(await p.storage.write('good',{raw:true})).toEqual({ok:false,code:'invalid-value'});
 });
 test('ownership and reward API are always safe, never grant by omission',async()=>{
  const p=create();const ownership=await p.ownership.get('pro');
  if(!p.capabilities.ownership)expect(ownership).toEqual({status:'unavailable'});
  else expect(ownership).toEqual({status:'not-owned'});
  const reward=await p.requestReward({placement:'lab-speed'});
  expect(REWARD_STATES).toContain(reward.status);
  if(!p.capabilities.rewards)expect(reward.status).toBe('unavailable');
 });
});

test('own website NEVER calls an ad or ownership API; unavailable is explicit',async()=>{
 const p=createPlatformForTarget('web',{storage:fakeStorage()});
 expect(p.capabilities.rewards).toBe(false);
 expect(await p.requestReward({placement:'ride'})).toEqual({status:'unavailable'});
 expect(await p.ownership.get('steam-license')).toEqual({status:'unavailable'});
});
test('web storage failures and quotas are explicit and do not report durable success',async()=>{
 const bad=createWebPlatform({storage:()=>{throw Error('SecurityError');}});
 expect(await bad.storage.read('k')).toEqual({ok:false,code:'unavailable'});
 expect(await bad.storage.write('k','v')).toEqual({ok:false,code:'unavailable'});
 const quota=createWebPlatform({storage:{getItem:()=>null,setItem:()=>{const e=new Error('full');e.name='QuotaExceededError';throw e;},removeItem:()=>{}}});
 expect(await quota.storage.write('k','v')).toEqual({ok:false,code:'quota-exceeded'});
});
test('fake reward outcomes are controlled, double requests never both complete',async()=>{
 let release;const pending=new Promise(resolve=>{release=resolve;});
 const p=createFakePlatform({owned:['basic'],rewards:[()=>pending,'completed','closed-early','no-ad','blocked']});
 expect(await p.ownership.get('basic')).toEqual({status:'owned'});
 const first=p.requestReward({placement:'lab'});
 expect(await p.requestReward({placement:'lab'})).toEqual({status:'busy'});
 release('completed');expect(await first).toEqual({status:'completed'});
 for(const status of ['completed','closed-early','no-ad','blocked'])
  expect(await p.requestReward({placement:'lab'})).toEqual({status});
 expect(await p.requestReward({placement:'lab'})).toEqual({status:'no-ad'});
});
test('unknown target cannot silently fall back to free or pretend to be Steam',()=>{
 expect(()=>createPlatformForTarget('mystery')).toThrow('Unknown deferred platform');
});

test('web platform writes only namespaced keys and never overwrites legacy saves',async()=>{
 const s=fakeStorage();s.setItem('bb.profile','existing-profile');
 s.setItem('bb.settings','existing-settings');
 const p=createWebPlatform({storage:s});
 expect(await p.storage.write('profile','new-platform-data')).toEqual({ok:true});
 expect(s.getItem('bb.profile')).toBe('existing-profile');
 expect(s.getItem('bb.settings')).toBe('existing-settings');
 expect(s.getItem('bb.platform.v1.profile')).toBe('new-platform-data');
 expect(await p.storage.remove('profile')).toEqual({ok:true});
 expect(s.getItem('bb.profile')).toBe('existing-profile');
});

describe('steam native save bridge adapter',()=>{
 test('bridge absent or malformed falls back to the unavailable deferred port',async()=>{
  for(const bridge of [undefined,null,{},{read(){}},()=>{throw Error('x');}]){
   const p=createSteamPlatform({bridge});
   expect(p.capabilities).toEqual({storage:false,ownership:false,rewards:false});
   expect(await p.storage.read('k')).toEqual({ok:false,code:'unavailable'});
  }
  expect(createPlatformForTarget('steam').capabilities.storage).toBe(false);
 });
 test('uses globalThis.bbNativeSave by default when present',async()=>{
  globalThis.bbNativeSave=fakeBridge();
  try{
   const p=createPlatformForTarget('steam');
   expect(p.capabilities).toEqual({storage:true,ownership:false,rewards:false});
   expect(await p.storage.write('a/b','v')).toEqual({ok:true});
   expect(globalThis.bbNativeSave.map.get('a/b')).toBe('v');
  }finally{delete globalThis.bbNativeSave;}
 });
 test('never simulates ownership or rewards even with a working bridge',async()=>{
  const p=createSteamPlatform({bridge:fakeBridge()});
  expect(await p.ownership.get('anything')).toEqual({status:'unavailable'});
  expect(await p.requestReward({placement:'ride'})).toEqual({status:'unavailable'});
 });
 test('traversal-like keys never reach the bridge',async()=>{
  const bridge=fakeBridge(),p=createSteamPlatform({bridge});
  for(const key of ['..','a/../b','/abs','a//b','a/','..\\x','C:\\x'])
   expect(await p.storage.write(key,'v')).toEqual({ok:false,code:'invalid-key'});
  expect(bridge.calls).toEqual([]);
 });
 test('hostile or throwing bridge replies are normalized to plain results',async()=>{
  const evil={read:async()=>({ok:true,found:true,value:{x:1},path:'/etc'}),
   write:async()=>{throw Error('/home/user/secret path');},
   remove:async()=>({ok:false,code:'C:\\leak\\path',path:'/x'})};
  const p=createSteamPlatform({bridge:evil});
  expect(await p.storage.read('k')).toEqual({ok:true,found:false,value:null});
  expect(await p.storage.write('k','v')).toEqual({ok:false,code:'unavailable'});
  expect(await p.storage.remove('k')).toEqual({ok:false,code:'unavailable'});
  const conflict=createSteamPlatform({bridge:{...evil,write:async()=>({ok:false,code:'conflict',token:'sha256:x'})}});
  expect(await conflict.storage.write('k','v')).toEqual({ok:false,code:'conflict'});
 });
});
