'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const {createNativeSaveStore}=require('../nativeSaveStore.cjs');
const {CHANNELS,MAX_KEY,MAX_VALUE_BYTES,validKey,validValue,slotFor,trustedSender,
  createSaveBridgeHandlers,registerSaveBridge}=require('../saveBridge.cjs');
const GOOD={senderFrame:{url:'app://game/',parent:null}};
const BAD_KEYS=['','..','a/../b','../x','/abs','a//b','a/','a\\b','C:\\x','a b','a\0b','a'.repeat(MAX_KEY+1),
  'game.bsb:stream','é',null,undefined,5,{},['a']];

async function fixture(run){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'bsb-bridge-test-'));
  const store=createNativeSaveStore(root);
  const handlers=createSaveBridgeHandlers({store});
  const call=(channel,...args)=>handlers[channel](GOOD,...args);
  try{await run({root,store,handlers,call});}finally{fs.rmSync(root,{recursive:true,force:true});}
}
const J=x=>JSON.parse(JSON.stringify(x)); // normalise cross-realm (vm) objects
const listTree=dir=>fs.readdirSync(dir,{recursive:true}).map(String).sort();

test('exactly three fixed channels are registered, nothing else',()=>{
  assert.deepEqual(CHANNELS,{read:'bb-native-save:read',write:'bb-native-save:write',remove:'bb-native-save:remove'});
  const seen=[];
  const handlers=registerSaveBridge({handle:(c,fn)=>seen.push([c,typeof fn]),on(){throw Error('no on');}},{store:{}});
  assert.deepEqual(seen.map(x=>x[0]).sort(),Object.values(CHANNELS).sort());
  assert.ok(seen.every(x=>x[1]==='function'));
  assert.equal(Object.keys(handlers).length,3);
});
test('key and value validation',()=>{
  for(const k of ['profile','lab/checkpoint.1','a-b_c.d/e','x'.repeat(MAX_KEY)])assert.equal(validKey(k),true,k);
  for(const k of BAD_KEYS)assert.equal(validKey(k),false,String(k));
  assert.equal(validValue(''),true);
  assert.equal(validValue('x'.repeat(MAX_VALUE_BYTES)),true);
  assert.equal(validValue('x'.repeat(MAX_VALUE_BYTES+1)),false);
  assert.equal(validValue('\u96ea'.repeat(MAX_VALUE_BYTES/3+1)),false); // byte, not char, cap
  for(const v of [null,undefined,1,{},['a'],Buffer.from('a')])assert.equal(validValue(v),false);
  assert.equal(slotFor('lab/x'),'lab');assert.equal(slotFor('profile'),'game');assert.equal(slotFor('laboratory'),'game');
});
test('key rules match the platform adapter badKey plus the extra bridge rejections',async()=>{
  const {createSteamPlatform}=await import(pathToFileURL(path.resolve(__dirname,'../../src/platform/adapter.js')).href);
  const calls=[];
  const p=createSteamPlatform({bridge:{read:async k=>(calls.push(k),{ok:true,found:false}),write:async()=>({ok:true}),remove:async()=>({ok:true})}});
  for(const k of [...BAD_KEYS,'ok','lab/ok','a.b','x'.repeat(MAX_KEY)]){
    const adapterAccepts=(await p.storage.read(k)).ok===true;
    assert.equal(adapterAccepts,validKey(k),`parity for ${JSON.stringify(k)}`);
  }
});
test('round trips, slots, removal and persistence through the real native store',()=>fixture(async({call,root,store})=>{
  assert.deepEqual(await call(CHANNELS.read,'profile'),{ok:true,found:false,value:null});
  assert.deepEqual(await call(CHANNELS.write,'profile','{"雪":"🤖"}'),{ok:true});
  assert.deepEqual(await call(CHANNELS.write,'lab/cp','L'),{ok:true});
  assert.deepEqual(await call(CHANNELS.read,'profile'),{ok:true,found:true,value:'{"雪":"🤖"}'});
  assert.deepEqual(await call(CHANNELS.read,'lab/cp'),{ok:true,found:true,value:'L'});
  assert.equal(fs.existsSync(path.join(root,'cloud-v1','game.bsb')),true);
  assert.equal(fs.existsSync(path.join(root,'cloud-v1','lab.bsb')),true);
  assert.deepEqual(await call(CHANNELS.remove,'profile'),{ok:true});
  assert.deepEqual(await call(CHANNELS.remove,'profile'),{ok:true}); // idempotent, no write
  assert.deepEqual(await call(CHANNELS.read,'profile'),{ok:true,found:false,value:null});
  assert.equal((await store.read('lab')).found,true);
  // `__proto__` is just data.
  assert.deepEqual(await call(CHANNELS.write,'__proto__','p'),{ok:true});
  assert.deepEqual(await call(CHANNELS.read,'__proto__'),{ok:true,found:true,value:'p'});
  assert.equal({}.p,undefined);
}));
test('concurrent writes in one process are serialised, none lost',()=>fixture(async({call})=>{
  const rs=await Promise.all(Array.from({length:12},(_,i)=>call(CHANNELS.write,'k'+i,'v'+i)));
  assert.deepEqual(rs,rs.map(()=>({ok:true})));
  for(let i=0;i<12;i++)assert.equal((await call(CHANNELS.read,'k'+i)).value,'v'+i);
}));
test('path traversal and malformed keys are refused and touch nothing on disk',()=>fixture(async({call,root,handlers})=>{
  const before=listTree(root);
  for(const k of BAD_KEYS)for(const [ch,args] of [[CHANNELS.read,[k]],[CHANNELS.write,[k,'v']],[CHANNELS.remove,[k]]])
    assert.deepEqual(await call(ch,...args),{ok:false,code:'invalid-key'},`${ch} ${JSON.stringify(k)}`);
  assert.deepEqual(listTree(root),before);
  assert.equal(fs.existsSync(path.join(root,'..','escape')),false);
}));
test('non-string, oversize and wrong-arity requests are refused',()=>fixture(async({call})=>{
  for(const v of [null,undefined,5,{a:1},['x'],true,Buffer.from('x')])
    assert.deepEqual(await call(CHANNELS.write,'k',v),{ok:false,code:'invalid-value'});
  assert.deepEqual(await call(CHANNELS.write,'k','x'.repeat(MAX_VALUE_BYTES+1)),{ok:false,code:'oversized'});
  assert.deepEqual(await call(CHANNELS.write,'k','\u96ea'.repeat(MAX_VALUE_BYTES/3+1)),{ok:false,code:'oversized'});
  // Lone surrogates survive losslessly (JSON escapes them) exactly like localStorage; no data is mangled.
  assert.deepEqual(await call(CHANNELS.write,'u','unpaired-\ud800'),{ok:true});
  assert.equal((await call(CHANNELS.read,'u')).value,'unpaired-\ud800');
  assert.deepEqual(await call(CHANNELS.remove,'u'),{ok:true});
  assert.deepEqual(await call(CHANNELS.write,'k'),{ok:false,code:'invalid-request'});
  assert.deepEqual(await call(CHANNELS.write,'k','v','extra'),{ok:false,code:'invalid-request'});
  assert.deepEqual(await call(CHANNELS.read),{ok:false,code:'invalid-request'});
  assert.deepEqual(await call(CHANNELS.read,'k','extra'),{ok:false,code:'invalid-request'});
  assert.deepEqual(await call(CHANNELS.remove,'k',{}),{ok:false,code:'invalid-request'});
  assert.deepEqual(await call(CHANNELS.read,'k'),{ok:true,found:false,value:null});
}));
test('foreign, missing or nested sender origin is refused before any storage access',async()=>{
  let touched=0;
  const store=new Proxy({},{get:()=>()=>{touched++;throw Error('touched');}});
  const handlers=createSaveBridgeHandlers({store});
  const bad=[undefined,null,{},{senderFrame:null},{senderFrame:{}},{senderFrame:{url:5}},
    {senderFrame:{url:'https://evil.example/',parent:null}},{senderFrame:{url:'file:///x/index.html',parent:null}},
    {senderFrame:{url:'http://game/',parent:null}},{senderFrame:{url:'app://game.evil.com/',parent:null}},
    {senderFrame:{url:'app://other/',parent:null}},{senderFrame:{url:'app://game:99/',parent:null}},
    {senderFrame:{url:'app://user@game/',parent:null}},{senderFrame:{url:'app://game@evil.com/',parent:null}},
    {senderFrame:{url:'about:blank',parent:null}},{senderFrame:{url:'not a url',parent:null}},
    {senderFrame:{url:'app://game/',parent:{url:'app://game/'}}}];
  for(const event of bad)for(const ch of Object.values(CHANNELS))
    assert.deepEqual(await handlers[ch](event,'k','v'),{ok:false,code:'forbidden'},JSON.stringify(event));
  assert.equal(touched,0);
  assert.equal(trustedSender(GOOD),true);
  assert.equal(trustedSender({senderFrame:{url:'app://game/assets/x.js',parent:null}}),true);
});
test('replies are plain, path-free objects; storage faults never leak Errors or paths',()=>fixture(async({call,root,store})=>{
  const ok=await call(CHANNELS.write,'k','v');
  assert.deepEqual(Object.keys(ok),['ok']);
  const found=await call(CHANNELS.read,'k');
  assert.deepEqual(Object.keys(found).sort(),['found','ok','value']);
  // Corrupt primary: only a code comes back.
  fs.writeFileSync(path.join(root,'cloud-v1','game.bsb'),'garbage '+root);
  const corrupt=await call(CHANNELS.read,'k');
  assert.deepEqual(corrupt,{ok:false,code:'corrupt'});
  assert.deepEqual(await call(CHANNELS.write,'k','v2'),{ok:false,code:'corrupt'});
  assert.equal(fs.readFileSync(path.join(root,'cloud-v1','game.bsb'),'utf8').startsWith('garbage'),true); // never overwritten
  const throwing=createSaveBridgeHandlers({store:{read:async()=>{throw new Error(root+'/secret');}}});
  const r=await throwing[CHANNELS.read](GOOD,'k');
  assert.deepEqual(r,{ok:false,code:'unavailable'});
  assert.ok(!JSON.stringify(r).includes(root));
  const odd=createSaveBridgeHandlers({store:{read:async()=>({ok:false,code:'/etc/passwd',token:'t'})}});
  assert.deepEqual(await odd[CHANNELS.read](GOOD,'k'),{ok:false,code:'unavailable'});
}));
test('a stale/foreign-synced save document is a conflict, never a silent overwrite',()=>fixture(async({call,root,store})=>{
  await call(CHANNELS.write,'k','mine');
  // Simulate a second writer between our read and write by wrapping the store.
  const other=createNativeSaveStore(root);
  const racing=createSaveBridgeHandlers({store:{...store,read:async s=>{
    const r=await store.read(s);
    await other.write(s,JSON.stringify({v:1,entries:{k:'theirs'}}),{expectedToken:r.token});
    return r;
  },write:store.write}});
  assert.deepEqual(await racing[CHANNELS.write](GOOD,'k','stale'),{ok:false,code:'conflict'});
  assert.equal((await call(CHANNELS.read,'k')).value,'theirs');
}));

// ---- preload.cjs, executed in a vm with a fake sandbox `require('electron')` ----
function loadPreload(invoke){
  const exposed={};const required=[];
  const sandbox={require:id=>{required.push(id);if(id!=='electron')throw Error('sandbox forbids '+id);
    return {contextBridge:{exposeInMainWorld:(n,api)=>{exposed[n]=api;}},ipcRenderer:{invoke}};}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../preload.cjs'),'utf8'),sandbox,{filename:'preload.cjs'});
  return {exposed,required};
}
test('preload exposes one frozen 3-function API and requires only electron',async()=>{
  const {exposed,required}=loadPreload(async()=>({ok:true}));
  assert.deepEqual(required,['electron']);
  assert.deepEqual(Object.keys(exposed),['bbNativeSave']);
  const api=exposed.bbNativeSave;
  assert.deepEqual(Object.keys(api).sort(),['read','remove','write']);
  assert.equal(Object.isFrozen(api),true);
  for(const f of Object.values(api))assert.equal(typeof f,'function');
});
test('preload invokes only the three main-side channel names and pre-validates',async()=>{
  const calls=[];
  const {exposed}=loadPreload(async(ch,...a)=>{calls.push([ch,...a]);return {ok:true,found:true,value:'v',path:'/leak',token:'t'};});
  const api=exposed.bbNativeSave;
  assert.deepEqual(J(await api.read('k')),{ok:true,found:true,value:'v'});
  assert.deepEqual(J(await api.write('k','v')),{ok:true,found:true,value:'v'}); // mock echoes; shape is rebuilt from primitives
  await api.remove('k');
  assert.deepEqual(calls.map(c=>c[0]),[CHANNELS.read,CHANNELS.write,CHANNELS.remove]);
  calls.length=0;
  for(const k of BAD_KEYS)assert.deepEqual(J(await api.read(k)),{ok:false,code:'invalid-key'});
  assert.deepEqual(J(await api.write('k',5)),{ok:false,code:'invalid-value'});
  assert.deepEqual(J(await api.write('k','x'.repeat(MAX_VALUE_BYTES+1))),{ok:false,code:'oversized'});
  assert.deepEqual(calls,[]);
  assert.deepEqual(J(await loadPreload(async()=>{throw new Error('/secret/path');}).exposed.bbNativeSave.read('k')),{ok:false,code:'unavailable'});
  assert.deepEqual(J(await loadPreload(async()=>({ok:false,code:'/etc/passwd',path:'/p'})).exposed.bbNativeSave.read('k')),{ok:false,code:'unavailable'});
  assert.deepEqual(J(await loadPreload(async()=>'junk').exposed.bbNativeSave.read('k')),{ok:false,code:'unavailable'});
});
test('preload constants mirror saveBridge.cjs (it cannot require files when sandboxed)',()=>{
  const src=fs.readFileSync(path.join(__dirname,'../preload.cjs'),'utf8');
  for(const ch of Object.values(CHANNELS))assert.ok(src.includes(`'${ch}'`),ch);
  assert.ok(src.includes(`MAX_KEY=${MAX_KEY}`));
  assert.ok(src.includes('MAX_VALUE=4*1024*1024')&&MAX_VALUE_BYTES===4*1024*1024);
  assert.equal((src.match(/bb-native-save:/g)||[]).length,3);
  // Behavioural parity of the preload key check with validKey.
  const seen=[];
  const {exposed:e2}=loadPreload(async(c,k)=>{seen.push(k);return {ok:true,found:false};});
  return (async()=>{for(const k of [...BAD_KEYS,'ok','lab/x','a.b','x'.repeat(MAX_KEY)]){
    const before=seen.length;await e2.bbNativeSave.read(k);
    assert.equal(seen.length>before,validKey(k),`preload parity ${JSON.stringify(k)}`);}
  })();
});
