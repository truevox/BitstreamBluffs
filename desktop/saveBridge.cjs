'use strict';
/** P0 #443: main-process side of the ONE reviewed renderer->native save bridge.
 * The renderer is untrusted: every argument is re-validated here, the sender
 * frame must be the app's own asset origin, and replies are plain
 * `{ok,code,found,value}` objects (never Errors, paths, tokens or revisions).
 * `preload.cjs` is sandboxed and cannot require this file, so it mirrors the
 * constants below; desktop/tests/saveBridge.test.cjs pins that they match.
 */
const {APP_ORIGIN}=require('./secureAssets.cjs');

const CHANNELS=Object.freeze({
  read:'bb-native-save:read',
  write:'bb-native-save:write',
  remove:'bb-native-save:remove',
});
const MAX_KEY=128;
const MAX_VALUE_BYTES=4*1024*1024;
// Same character rules as src/platform/adapter.js badKey, plus: no `..`, no
// leading/trailing `/`, no empty `//` segment. Keys are NEVER used as paths
// (they are entries inside one JSON document), this is defence in depth.
const KEY_RE=/^[a-zA-Z0-9._/-]+$/;
function validKey(key){
  return typeof key==='string'&&key.length>=1&&key.length<=MAX_KEY&&KEY_RE.test(key)&&
    !key.includes('..')&&!key.startsWith('/')&&!key.endsWith('/')&&!key.includes('//');
}
function validValue(value){
  return typeof value==='string'&&value.length<=MAX_VALUE_BYTES&&Buffer.byteLength(value,'utf8')<=MAX_VALUE_BYTES;
}
// `lab/...` keys live in the 'lab' slot, everything else in 'game'.
const slotFor=key=>key.startsWith('lab/')?'lab':'game';

const PUBLIC_CODES=new Set(['invalid-key','invalid-value','invalid-request','forbidden','oversized','conflict',
  'locked','corrupt','unavailable','io-failure','uncertain-commit','backup-corrupt','quota-exceeded']);
const fail=code=>({ok:false,code:PUBLIC_CODES.has(code)?code:'unavailable'});

function trustedSender(event,origin=APP_ORIGIN){
  const frame=event&&event.senderFrame;
  if(!frame||typeof frame.url!=='string')return false;
  if(frame.parent!=null)return false; // top-level frame only
  let url;
  try{url=new URL(frame.url);}catch{return false;}
  return `${url.protocol}//${url.host}`===origin&&!url.username&&!url.password;
}

/** The KV document stored as ONE payload per slot. Entries are a Map so keys
 * such as `__proto__` are plain data. */
function parseDoc(payload){
  let doc;
  try{doc=JSON.parse(payload);}catch{return null;}
  if(!doc||typeof doc!=='object'||Array.isArray(doc)||doc.v!==1||
    !doc.entries||typeof doc.entries!=='object'||Array.isArray(doc.entries))return null;
  const map=new Map();
  for(const [k,v] of Object.entries(doc.entries)){
    if(!validKey(k)||typeof v!=='string')return null;
    map.set(k,v);
  }
  return map;
}
const serializeDoc=map=>JSON.stringify({v:1,entries:Object.fromEntries(map)});

function createSaveBridgeHandlers({store,origin=APP_ORIGIN}){
  const queues=new Map(); // serialise read-modify-write per slot within this process
  const enqueue=(slot,fn)=>{
    const run=(queues.get(slot)||Promise.resolve()).then(fn,fn);
    queues.set(slot,run.catch(()=>{}));
    return run;
  };
  async function load(slot){
    const state=await store.read(slot);
    if(!state.ok)return {error:state.code};
    if(!state.found)return {map:new Map(),token:state.token};
    const map=parseDoc(state.payload);
    return map?{map,token:state.token}:{error:'corrupt'};
  }
  async function readKey(key){
    const loaded=await load(slotFor(key));
    if(loaded.error)return fail(loaded.error);
    return loaded.map.has(key)?{ok:true,found:true,value:loaded.map.get(key)}:{ok:true,found:false,value:null};
  }
  const mutate=(key,change)=>enqueue(slotFor(key),async()=>{
    const slot=slotFor(key);
    const loaded=await load(slot);
    if(loaded.error)return fail(loaded.error);
    if(!change(loaded.map))return {ok:true};
    const result=await store.write(slot,serializeDoc(loaded.map),{expectedToken:loaded.token});
    return result.ok?{ok:true}:fail(result.code);
  });
  const guarded=(argc,fn)=>async(event,...args)=>{
    try{
      if(!trustedSender(event,origin))return fail('forbidden');
      if(args.length!==argc)return fail('invalid-request');
      return await fn(...args);
    }catch{return fail('unavailable');}
  };
  return Object.freeze({
    [CHANNELS.read]:guarded(1,async key=>validKey(key)?readKey(key):fail('invalid-key')),
    [CHANNELS.write]:guarded(2,async(key,value)=>{
      if(!validKey(key))return fail('invalid-key');
      if(typeof value!=='string')return fail('invalid-value');
      if(!validValue(value))return fail('oversized');
      return mutate(key,map=>{map.set(key,value);return true;});
    }),
    [CHANNELS.remove]:guarded(1,async key=>validKey(key)?mutate(key,map=>map.delete(key)):fail('invalid-key')),
  });
}

/** Registers EXACTLY the three channels; nothing else in main may use ipcMain. */
function registerSaveBridge(ipcMain,{store,origin=APP_ORIGIN}){
  const handlers=createSaveBridgeHandlers({store,origin});
  for(const channel of Object.values(CHANNELS))ipcMain.handle(channel,handlers[channel]);
  return handlers;
}
module.exports={CHANNELS,MAX_KEY,MAX_VALUE_BYTES,validKey,validValue,slotFor,trustedSender,
  createSaveBridgeHandlers,registerSaveBridge};
