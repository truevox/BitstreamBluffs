'use strict';
/** P0 #443: the ONLY preload. Sandboxed preloads cannot require local files, so
 * the channel names and key/value limits below are mirrored from saveBridge.cjs
 * (pinned equal by desktop/tests/saveBridge.test.cjs). Main re-validates all of
 * it; these checks only fail fast. Exposes no Node, no ipcRenderer, no paths.
 */
const {contextBridge,ipcRenderer}=require('electron');
const CH=Object.freeze({read:'bb-native-save:read',write:'bb-native-save:write',remove:'bb-native-save:remove'});
const MAX_KEY=128,MAX_VALUE=4*1024*1024;
const validKey=k=>typeof k==='string'&&k.length>=1&&k.length<=MAX_KEY&&/^[a-zA-Z0-9._/-]+$/.test(k)&&
  !k.includes('..')&&!k.startsWith('/')&&!k.endsWith('/')&&!k.includes('//');
const CODES=['invalid-key','invalid-value','invalid-request','forbidden','oversized','conflict','locked','corrupt',
  'unavailable','io-failure','uncertain-commit','backup-corrupt','quota-exceeded'];
const fail=code=>({ok:false,code:CODES.includes(code)?code:'unavailable'});
// Rebuild every reply from primitives so nothing but the plain shape crosses back.
function plain(r){
  if(!r||typeof r!=='object'||typeof r.ok!=='boolean')return fail('unavailable');
  if(!r.ok)return fail(r.code);
  if('found' in r)return r.found===true&&typeof r.value==='string'?{ok:true,found:true,value:r.value}:{ok:true,found:false,value:null};
  return {ok:true};
}
const call=async(channel,...args)=>{try{return plain(await ipcRenderer.invoke(channel,...args));}catch{return fail('unavailable');}};
const api=Object.freeze({
  read:async key=>validKey(key)?call(CH.read,key):fail('invalid-key'),
  write:async(key,value)=>!validKey(key)?fail('invalid-key'):typeof value!=='string'?fail('invalid-value'):
    value.length>MAX_VALUE?fail('oversized'):call(CH.write,key,value),
  remove:async key=>validKey(key)?call(CH.remove,key):fail('invalid-key'),
});
contextBridge.exposeInMainWorld('bbNativeSave',api);
