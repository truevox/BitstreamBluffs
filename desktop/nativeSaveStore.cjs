'use strict';
/** P0 #443: versioned, conflict-aware local Steam Auto-Cloud *file substrate*.
 * No renderer IPC, Steamworks, entitlement or current SaveStore migration.
 * `cloud-v1/*.bsb` alone is intended for eventual Steam Auto-Cloud; recovery
 * copies and locks live OUTSIDE that folder, never silently synchronized.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {constants: C, promises: fsp} = fs;
const FORMAT='bsb-file-v1';
const MAX_PAYLOAD=32 * 1024 * 1024;
const MAX_FILE=45 * 1024 * 1024;
const SLOTS=new Set(['game','lab']);
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const err=(code,extra={})=>({ok:false,code,...extra});
const absent=()=>({ok:true,found:false,token:'absent'});
const validToken=t=>t==='absent'||typeof t==='string'&&/^sha256:[0-9a-f]{64}$/.test(t);

function checkedSlot(slot) {return typeof slot==='string'&&SLOTS.has(slot);}
function decode(raw) {
 if(!Buffer.isBuffer(raw)||raw.length>MAX_FILE)return err('oversized');
 let e;
 try {e=JSON.parse(raw.toString('utf8'));} catch {return err('corrupt');}
 if(!e||Array.isArray(e)||typeof e!=='object'||
  Object.keys(e).sort().join(',')!==['format','generation','id','parent','payload','payloadBytes','payloadSha256'].sort().join(','))
   return err('corrupt');
 if(e.format!==FORMAT||!Number.isSafeInteger(e.generation)||e.generation<1||
  typeof e.id!=='string'||!/^[0-9a-f-]{36}$/.test(e.id)||
  !(e.parent===null||typeof e.parent==='string'&&/^[0-9a-f-]{36}$/.test(e.parent))||
  !Number.isSafeInteger(e.payloadBytes)||e.payloadBytes<0||e.payloadBytes>MAX_PAYLOAD||
  typeof e.payloadSha256!=='string'||!/^[0-9a-f]{64}$/.test(e.payloadSha256)||
  typeof e.payload!=='string'||e.payload.length>Math.ceil(MAX_PAYLOAD/3)*4+4||
  !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(e.payload))return err('corrupt');
 const bytes=Buffer.from(e.payload,'base64');
 // Reject duplicate JSON keys, noncanonical alternate encodings and invalid
 // UTF-8. Otherwise an import/export roundtrip could silently change bytes.
 if(!Buffer.from(JSON.stringify(e)).equals(raw)||
  !Buffer.from(bytes.toString('utf8'),'utf8').equals(bytes)||
  bytes.length!==e.payloadBytes||bytes.toString('base64')!==e.payload||hash(bytes)!==e.payloadSha256)return err('corrupt');
 return {ok:true,found:true,token:'sha256:'+hash(raw),revision:e.id,generation:e.generation,
  parentRevision:e.parent,payload:bytes.toString('utf8'),payloadBytes:bytes.length};
}
function encode(payload,ancestor) {
 if(typeof payload!=='string')return err('invalid-value');
 const bytes=Buffer.from(payload,'utf8');
 if(bytes.toString('utf8')!==payload)return err('invalid-value');
 if(bytes.length>MAX_PAYLOAD)return err('oversized');
 const e={format:FORMAT,id:crypto.randomUUID(),generation:ancestor?.generation+1||1,
  parent:ancestor?.revision||null,payloadBytes:bytes.length,payloadSha256:hash(bytes),payload:bytes.toString('base64')};
 return {ok:true,raw:Buffer.from(JSON.stringify(e))};
}
async function ensureDir(dir){
 await fsp.mkdir(dir,{recursive:true,mode:0o700});
 const s=await fsp.lstat(dir);
 if(!s.isDirectory()||s.isSymbolicLink())throw Error('invalid-directory');
}
async function rawFile(file){
 let handle;
 try {
  // On platforms without O_NOFOLLOW, reject symlinks before opening; on
  // Linux/macOS O_NOFOLLOW also closes the lstat/open race.
  const before=await fsp.lstat(file);
  if(before.isSymbolicLink()||!before.isFile())return {error:'unavailable'};
  handle=await fsp.open(file,C.O_RDONLY|(C.O_NOFOLLOW||0));
  const stat=await handle.stat();
  if(!stat.isFile()||stat.size>MAX_FILE)return {error:'oversized'};
  const data=await handle.readFile();
  if(data.length>MAX_FILE)return {error:'oversized'};
  return {data};
 }catch(e){if(e.code==='ENOENT')return {missing:true};return {error:'unavailable'};}
 finally{await handle?.close();}
}
async function state(file){
 const raw=await rawFile(file);
 if(raw.missing)return {...absent(),raw:null};
 if(raw.error)return err(raw.error);
 const token='sha256:'+hash(raw.data);
 const decoded=decode(raw.data);
 if(!decoded.ok)return err(decoded.code,{token,raw:raw.data});
 return {...decoded,raw:raw.data};
}
async function syncDir(dir){
 // POSIX: fsync the parent directory after rename. On Windows directory
 // handles can refuse open/sync; leave a clear best-effort limitation in docs.
 let h;
 try {h=await fsp.open(dir,C.O_RDONLY);await h.sync();}
 catch(e){if(process.platform!=='win32'||!['EPERM','EACCES','EINVAL','EISDIR'].includes(e.code))throw e;}
 finally{await h?.close();}
}
async function atomicReplace(file,bytes,{beforeRename}={}){
 const dir=path.dirname(file),tmp=path.join(dir,'.tmp-'+crypto.randomUUID());
 let created=false;
 try {
  const handle=await fsp.open(tmp,'wx',0o600);created=true;
  try {await handle.writeFile(bytes);await handle.sync();} finally {await handle.close();}
  if(beforeRename)await beforeRename(); // crash/failure injection: old primary intact
  await fsp.rename(tmp,file);created=false;
  await syncDir(dir);
 }finally{if(created)await fsp.unlink(tmp).catch(()=>{});}
}
function paths(root,slot){
 const home=path.resolve(root);
 return {cloud:path.join(home,'cloud-v1'),recover:path.join(home,'local-recovery-v1'),
  primary:path.join(home,'cloud-v1',`${slot}.bsb`),
  backup:path.join(home,'local-recovery-v1',`${slot}.prev.bsb`),
  lock:path.join(home,'local-recovery-v1',`${slot}.lock`)};
}
function publicState(s){
 if(!s.ok)return {ok:false,code:s.code,token:s.token||null};
 if(!s.found)return absent();
 const {raw,...safe}=s;return safe;
}
function createNativeSaveStore(userData,{hooks={}}={}){
 if(typeof userData!=='string'||!path.isAbsolute(userData))throw TypeError('Trusted absolute userData required');
 const dirs=slot=>checkedSlot(slot)?paths(userData,slot):null;
 const prep=async p=>{await ensureDir(userData);await ensureDir(p.cloud);await ensureDir(p.recover);};
 const withLock=async (p,fn)=>{
  await prep(p);
  let h;
  try {h=await fsp.open(p.lock,'wx',0o600);}catch(e){return err(e.code==='EEXIST'?'locked':'unavailable');}
  try {await h.writeFile(String(process.pid));await h.sync();return await fn();}
  finally {await h.close();await fsp.unlink(p.lock).catch(()=>{});}
 };
 async function read(slot){
  const p=dirs(slot);if(!p)return err('invalid-slot');
  try {await prep(p);return publicState(await state(p.primary));}catch{return err('unavailable');}
 }
 async function backup(slot){
  const p=dirs(slot);if(!p)return err('invalid-slot');
  try {await prep(p);return publicState(await state(p.backup));}catch{return err('unavailable');}
 }
 async function write(slot,payload,{expectedToken,beforeRename}={}){
  const p=dirs(slot);if(!p)return err('invalid-slot');
  if(!validToken(expectedToken))return err('precondition-required');
  const draft=encode(payload,null);if(!draft.ok)return draft;
  try {return await withLock(p,async()=>{
   const original=await state(p.primary);
   if(!original.ok)return err(original.code,{token:original.token||null});
   if(original.token!==expectedToken)return err('conflict',{token:original.token});
   const next=encode(payload,original.found?original:null);
   if(!next.ok)return next;
   // Keep last-known-good bytes OUTSIDE the cloud dir. Never replace primary
   // if the backup itself is unreadable: preserve evidence for manual recovery.
   if(original.found){
    const oldBackup=await state(p.backup);
    if(!oldBackup.ok)return err('backup-corrupt');
    await atomicReplace(p.backup,original.raw);
   }
   if(hooks.beforeCommit)await hooks.beforeCommit({slot});
   // A sync process may modify the tracked file while we prepared the temp.
   const observed=await state(p.primary);
   if(!observed.ok)return err(observed.code,{token:observed.token||null});
   if(observed.token!==expectedToken)return err('conflict',{token:observed.token});
   await atomicReplace(p.primary,next.raw,{beforeRename});
   const committed=await state(p.primary);
   if(!committed.ok||!committed.found||!committed.raw.equals(next.raw))return err('uncertain-commit');
   return publicState(committed);
  });}catch{return err('io-failure');}
 }
 async function exportBytes(slot){
  const p=dirs(slot);if(!p)return err('invalid-slot');
  try{await prep(p);const s=await state(p.primary);
   if(!s.ok)return err(s.code,{token:s.token||null});
   if(!s.found)return err('not-found');
   return {ok:true,bytes:Buffer.from(s.raw),token:s.token};
  }catch{return err('unavailable');}
 }
 function inspectImport(bytes){
  if(typeof bytes==='string') {
   if(Buffer.byteLength(bytes,'utf8')>MAX_FILE)return err('oversized');
   bytes=Buffer.from(bytes,'utf8');
  }
  return publicState(decode(bytes));
 }
 async function importBytes(slot,bytes,{expectedToken}={}){
  const decoded=inspectImport(bytes);
  if(!decoded.ok||!decoded.found)return err('invalid-import');
  // Re-wrap import as NEW local revision; original ID never becomes authority.
  return write(slot,decoded.payload,{expectedToken});
 }
 async function restoreBackup(slot,{expectedToken}={}){
  const p=dirs(slot);if(!p)return err('invalid-slot');
  if(!validToken(expectedToken))return err('precondition-required');
  try{return await withLock(p,async()=>{
   const current=await state(p.primary);
   if(!current.token&& !current.ok)return err(current.code);
   if(current.token!==expectedToken)return err('conflict',{token:current.token});
   const previous=await state(p.backup);
   if(!previous.ok)return err(previous.code);
   if(!previous.found)return err('no-backup');
   const next=encode(previous.payload,current.ok&&current.found?current:previous);
   if(!next.ok)return next;
   // Recover is an explicit user action; quarantine existing bytes, whether
   // corrupt or valid, before touching the cloud-bound primary.
   let quarantine=null;
   if(current.raw){
    quarantine=path.join(p.recover,`${slot}.quarantine-${crypto.randomUUID()}.bsb`);
    await atomicReplace(quarantine,current.raw);
   }
   const observed=await state(p.primary);
   if(observed.token!==expectedToken)return err('conflict',{token:observed.token||null});
   await atomicReplace(p.primary,next.raw);
   const verified=await state(p.primary);
   if(!verified.ok||!verified.found||!verified.raw.equals(next.raw))return err('uncertain-commit');
   return {...publicState(verified),recovered:true,quarantine:quarantine?path.basename(quarantine):null};
  });}catch{return err('io-failure');}
 }
 return Object.freeze({read,readBackup:backup,write,exportBytes,inspectImport,importBytes,restoreBackup});
}
module.exports={FORMAT,MAX_PAYLOAD,MAX_FILE,createNativeSaveStore};
