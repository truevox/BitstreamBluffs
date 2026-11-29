'use strict';
/**
 * #443: main-process ONLY, node filesystem boundary for versioned Steam saves.
 * No renderer, browser, Steam SDK, IPC, entitlement or leaderboard authority.
 *
 * All game saves require a caller-supplied expectedRevision (null=create).
 * New local revisions are UUIDs; remote/import revisions never take ownership
 * silently. Steam Cloud orchestration MUST stop syncing while a local write
 * is in progress, then call inspectImport() before accepting remote changes.
 */
const {promises:fs}=require('node:fs');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');

const FORMAT='bb.steam-file-save';
const VERSION=1;
const MAX_BYTES=64*1024*1024; // per-save cap, not a neural-brain ABI limit
const MAX_WIRE_MULT=2;
const keyIsSafe=k=>typeof k==='string'&&k.length>0&&k.length<=128&&/^[a-zA-Z0-9._/-]+$/.test(k);
const fail=(code,detail={})=>({ok:false,code,...detail});
const hash=b=>createHash('sha256').update(b).digest('hex');
const validRevision=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const isNoEntry=e=>e?.code==='ENOENT';
const ioCode=e=>e?.code==='ENOSPC'||e?.code==='EDQUOT'?'quota-exceeded':
 e?.code==='EACCES'||e?.code==='EPERM'?'permission-denied':'io-error';
const fileNames=(directory,key)=>{
 const stem=hash(Buffer.from('bb.steam.v1:'+key,'utf8')).slice(0,40);
 const file=path.join(directory,stem+'.json');
 return {file,backup:file+'.bak',lock:file+'.lock'};
};
function encodeEnvelope(key,value,{revision=randomUUID(),parentRevision=null,deviceId='unknown',importedFrom=null}={}){
 const data=Buffer.from(value,'utf8');
 return JSON.stringify({format:FORMAT,version:VERSION,key,revision,parentRevision,deviceId,
  importedFrom,byteLength:data.length,sha256:hash(data),value});
}
function decodeEnvelope(raw,key,maxBytes){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>maxBytes*MAX_WIRE_MULT+512)
  return fail('file-too-large');
 let obj;
 try{obj=JSON.parse(raw);}catch{return fail('corrupt-save');}
 if(!obj||Array.isArray(obj)||typeof obj!=='object'||Object.getPrototypeOf(obj)!==Object.prototype)
  return fail('corrupt-save');
 if(obj.format!==FORMAT||obj.version!==VERSION)return fail('unsupported-format');
 if(obj.key!==key||!validRevision(obj.revision)||
    (obj.parentRevision!==null&&!validRevision(obj.parentRevision))||
    typeof obj.deviceId!=='string'||obj.deviceId.length>128||
    typeof obj.value!=='string'||typeof obj.sha256!=='string'||
    !Number.isSafeInteger(obj.byteLength)||obj.byteLength<0||obj.byteLength>maxBytes)
  return fail('corrupt-save');
 if(obj.importedFrom!==null && (typeof obj.importedFrom!=='object'||
    !validRevision(obj.importedFrom.revision)||
    typeof obj.importedFrom.deviceId!=='string'))return fail('corrupt-save');
 const data=Buffer.from(obj.value,'utf8');
 if(data.length!==obj.byteLength||hash(data)!==obj.sha256)return fail('corrupt-save');
 return {ok:true,record:obj};
}
async function readOne(file,key,maxBytes){
 try{
  const stat=await fs.lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink())return fail('unsafe-file');
  if(stat.size>maxBytes*MAX_WIRE_MULT+512)return fail('file-too-large');
  const buf=await fs.readFile(file);
  return decodeEnvelope(buf.toString('utf8'),key,maxBytes);
 }catch(e){if(isNoEntry(e))return {ok:true,missing:true};return fail(ioCode(e));}
}
async function fsyncDir(directory){
 // Windows may not permit fsync on directories; report it, NEVER pretend.
 let fd;
 try{fd=await fs.open(directory,'r');await fd.sync();return true;}
 catch(e){if(process.platform==='win32'&&['EPERM','EACCES','EINVAL','ENOTSUP'].includes(e?.code))return false;throw e;}
 finally{await fd?.close();}
}
async function safeTempWrite(target,contents){
 const tmp=target+'.tmp-'+randomUUID();let fd;
 try{
  fd=await fs.open(tmp,'wx',0o600);await fd.writeFile(contents,'utf8');await fd.sync();await fd.close();fd=null;
  return tmp;
 }catch(e){try{await fd?.close();}catch{}try{await fs.unlink(tmp);}catch{}throw e;}
}
async function removeIfPresent(name){try{await fs.unlink(name);}catch(e){if(!isNoEntry(e))throw e;}}

function createAtomicFileSaveStore({directory,deviceId='unknown',maxBytes=MAX_BYTES}={}){
 if(typeof directory!=='string'||!path.isAbsolute(directory))throw new TypeError('directory must be absolute');
 if(typeof deviceId!=='string'||deviceId.length>128||!deviceId)throw new TypeError('invalid device ID');
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>MAX_BYTES)throw new TypeError('invalid maximum byte size');
 const loc=key=>fileNames(directory,key);
 const prepare=async()=>{
  // Caller owns this private directory; never traverse a symlink root.
  try{await fs.mkdir(directory,{recursive:true,mode:0o700});const stat=await fs.lstat(directory);
   if(!stat.isDirectory()||stat.isSymbolicLink())return fail('unsafe-directory');return {ok:true};}
  catch(e){return fail(ioCode(e));}
 };
 const readCurrent=async(key)=>{
  const p=loc(key);
  const primary=await readOne(p.file,key,maxBytes);
  if(primary.ok&&!primary.missing)return {ok:true,found:true,value:primary.record.value,
   revision:primary.record.revision,deviceId:primary.record.deviceId};
  if(primary.ok&&primary.missing){
   const bak=await readOne(p.backup,key,maxBytes);
   if(bak.ok&&bak.missing)return {ok:true,found:false,value:null,revision:null};
   if(bak.ok)return fail('needs-recovery',{backupRevision:bak.record.revision});
   return fail('corrupt-backup');
  }
  if(primary.code==='corrupt-save'||primary.code==='unsupported-format'||primary.code==='file-too-large'){
   const bak=await readOne(p.backup,key,maxBytes);
   return fail(bak.ok&&!bak.missing?'needs-recovery':'corrupt-save',
    bak.ok&&!bak.missing?{backupRevision:bak.record.revision}:{});
  }
  return primary;
 };
 async function read(key){
  if(!keyIsSafe(key))return fail('invalid-key');
  const ready=await prepare();if(!ready.ok)return ready;
  return readCurrent(key);
 }
 // O_EXCL lock serializes simultaneous independent local processes. Stale
 // locks are NOT reaped automatically: a live slow writer must never be stolen.
 async function acquireLock(p){
  let fd=null,created=false;
  try{
   fd=await fs.open(p.lock,'wx',0o600);created=true;
   await fd.writeFile(JSON.stringify({pid:process.pid,createdAt:Date.now(),deviceId}));
   await fd.sync();await fd.close();fd=null;return {ok:true};
  }catch(e){
   try{await fd?.close();}catch{}
   if(created)try{await removeIfPresent(p.lock);}catch{}
   return fail(e?.code==='EEXIST'?'busy':ioCode(e));
  }
 }
 async function withLock(key,work){
  const ready=await prepare();if(!ready.ok)return ready;
  const p=loc(key),lock=await acquireLock(p);if(!lock.ok)return lock;
  try{return await work(p);}catch(e){return fail(ioCode(e));}
  finally{try{await removeIfPresent(p.lock);}catch{}}
 }
 async function writeLocked(p,key,value,expectedRevision,{importedFrom=null}={}){
  if(typeof value!=='string')return fail('invalid-value');
  const val=Buffer.from(value,'utf8');if(val.length>maxBytes)return fail('value-too-large');
  const before=await readCurrent(key);
  if(!before.ok)return before;
  if(before.revision!==expectedRevision)return fail('conflict',
   {expectedRevision,actualRevision:before.revision});
  const committedRevision=randomUUID();
  const json=encodeEnvelope(key,value,{revision:committedRevision,
   parentRevision:before.revision,deviceId,importedFrom});
  // JSON escapes can expand control-heavy strings 6x. Enforce the wire cap
  // BEFORE replacing the current save, not just after successful rename.
  if(Buffer.byteLength(json,'utf8')>maxBytes*MAX_WIRE_MULT+512)
   return fail('file-too-large');
  let tmp=null,bakTmp=null;
  try{
   tmp=await safeTempWrite(p.file,json);
   // Copy old file to an atomic backup before touching the current save.
   // A crash at any stage leaves old current OR new current with old backup.
   if(before.found){
    bakTmp=await safeTempWrite(p.backup,await fs.readFile(p.file,'utf8'));
    // External Steam Cloud/local process might replace a source while we work;
    // deny the expected revision mismatch. Cloud still MUST be quiescent here.
    const recheck=await readCurrent(key);
    if(!recheck.ok||recheck.revision!==expectedRevision)
     return fail('conflict',{expectedRevision,actualRevision:recheck.revision??null});
    await fs.rename(bakTmp,p.backup);bakTmp=null;
   }
   await fs.rename(tmp,p.file);tmp=null;
   // The atomic rename has already happened. If directory fsync fails,
   // the SAVE MAY BE COMMITTED; never return an ordinary retryable error.
   let directorySynced=false;
   try{directorySynced=await fsyncDir(directory);}
   catch{return fail('durability-unconfirmed',{revision:committedRevision});}
   const current=await readCurrent(key);
   if(!current.ok||!current.found||current.revision!==committedRevision)
    return fail('write-verification-failed',{revision:committedRevision,
     actualRevision:current.revision??null});
   return {ok:true,revision:committedRevision,directorySynced};
  }finally{
   if(tmp)await removeIfPresent(tmp).catch(()=>{});
   if(bakTmp)await removeIfPresent(bakTmp).catch(()=>{});
  }
 }
 async function write(key,value,{expectedRevision}={}){
  if(!keyIsSafe(key))return fail('invalid-key');
  if(expectedRevision===undefined||!(expectedRevision===null||validRevision(expectedRevision)))
   return fail('expected-revision-required');
  return withLock(key,p=>writeLocked(p,key,value,expectedRevision));
 }
 async function exportPortable(key){
  if(!keyIsSafe(key))return fail('invalid-key');
  const current=await read(key);if(!current.ok)return current;
  if(!current.found)return fail('not-found');
  // Strictly validated and regenerated for a portable transport: no caller
  // ever receives a raw path or a filesystem handle.
  const record=await readOne(loc(key).file,key,maxBytes);
  if(!record.ok)return record;
  return {ok:true,bytes:Buffer.from(JSON.stringify(record.record),'utf8'),
   revision:record.record.revision};
 }
 async function inspectImport(key,input){
  if(!keyIsSafe(key))return fail('invalid-key');
  if(!(Buffer.isBuffer(input)||typeof input==='string'))return fail('invalid-input');
  if(Buffer.byteLength(input)>maxBytes*MAX_WIRE_MULT+512)return fail('file-too-large');
  const imported=decodeEnvelope(Buffer.isBuffer(input)?input.toString('utf8'):input,key,maxBytes);
  if(!imported.ok)return imported;
  const local=await read(key);if(!local.ok)return local;
  const sameRevision=local.revision===imported.record.revision;
  const sameContent=sameRevision&&local.found&&local.value===imported.record.value;
  return {ok:true,status:sameContent?'identical':local.found?'conflict':'new',
    sameRevisionDifferentContents:sameRevision&&!sameContent,
    localRevision:local.revision??null,importedRevision:imported.record.revision,
    importedDeviceId:imported.record.deviceId};
 }
 async function importPortable(key,input,{expectedRevision,confirmReplace=false}={}){
  if(!keyIsSafe(key))return fail('invalid-key');
  if(expectedRevision===undefined||!(expectedRevision===null||validRevision(expectedRevision)))
   return fail('expected-revision-required');
  if(!(Buffer.isBuffer(input)||typeof input==='string'))return fail('invalid-input');
  if(Buffer.byteLength(input)>maxBytes*MAX_WIRE_MULT+512)return fail('file-too-large');
  const parsed=decodeEnvelope(Buffer.isBuffer(input)?input.toString('utf8'):input,key,maxBytes);
  if(!parsed.ok)return parsed;
  return withLock(key,async p=>{
   const current=await readCurrent(key);if(!current.ok)return current;
   if(current.revision!==expectedRevision)return fail('conflict',
    {expectedRevision,actualRevision:current.revision});
   if(current.revision===parsed.record.revision){
    if(current.value===parsed.record.value)
     return {ok:true,unchanged:true,revision:current.revision};
    if(!confirmReplace)return fail('revision-content-conflict',
     {localRevision:current.revision,importedRevision:parsed.record.revision});
   }
   if(current.found&&!confirmReplace)return fail('import-conflict',
    {localRevision:current.revision,importedRevision:parsed.record.revision});
   return writeLocked(p,key,parsed.record.value,expectedRevision,
    {importedFrom:{revision:parsed.record.revision,deviceId:parsed.record.deviceId}});
  });
 }
 async function clearAbandonedLock(key,{confirm=false,minimumAgeMs=300000}={}){
  if(!keyIsSafe(key))return fail('invalid-key');
  if(!confirm)return fail('confirmation-required');
  const ready=await prepare();if(!ready.ok)return ready;
  const p=loc(key);
  let lock;
  try{
   const stat=await fs.lstat(p.lock);
   if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1024)
    return fail('unsafe-lock');
   const raw=await fs.readFile(p.lock,'utf8');lock=JSON.parse(raw);
   if(!lock||!Number.isSafeInteger(lock.pid)||lock.pid<1||
      typeof lock.deviceId!=='string'||!Number.isFinite(lock.createdAt))return fail('unsafe-lock');
   if(Date.now()-lock.createdAt<Math.max(300000,minimumAgeMs))return fail('lock-not-stale');
   try{process.kill(lock.pid,0);return fail('writer-may-be-active');}
   catch(e){if(e.code!=='ESRCH')return fail('writer-may-be-active');}
   // Re-read before unlinking; never silently delete a changed/reacquired lock.
   if(await fs.readFile(p.lock,'utf8')!==raw)return fail('writer-may-be-active');
   await fs.unlink(p.lock);return {ok:true,cleared:true};
  }catch(e){if(isNoEntry(e))return {ok:true,cleared:false};
   if(e instanceof SyntaxError)return fail('unsafe-lock');return fail(ioCode(e));}
 }
 async function inspectBackup(key){
  if(!keyIsSafe(key))return fail('invalid-key');
  const ready=await prepare();if(!ready.ok)return ready;
  const backup=await readOne(loc(key).backup,key,maxBytes);
  return backup.ok&&!backup.missing?{ok:true,found:true,revision:backup.record.revision}:
   backup.ok?{ok:true,found:false}:backup;
 }
 async function recoverBackup(key,{confirm=false}={}){
  if(!keyIsSafe(key))return fail('invalid-key');
  if(!confirm)return fail('confirmation-required');
  return withLock(key,async p=>{
   const backup=await readOne(p.backup,key,maxBytes);
   if(!backup.ok)return backup;if(backup.missing)return fail('not-found');
   // Copy old primary into an unsynced quarantine BEFORE touching it. Never
   // create a gap where neither original nor recovered save exists.
   let preservedPrevious=false,tmp=null;
   try{
    let oldStat=null;
    try{oldStat=await fs.lstat(p.file);}catch(e){if(!isNoEntry(e))throw e;}
    if(oldStat){
     if(!oldStat.isFile()||oldStat.isSymbolicLink()||
        oldStat.size>maxBytes*MAX_WIRE_MULT+512)return fail('unsafe-file');
     const quarantine=p.file+'.before-recovery-'+randomUUID();
     await fs.copyFile(p.file,quarantine,require('node:fs').constants.COPYFILE_EXCL);
     let fd=null;
     // Windows FlushFileBuffers requires a write-capable handle for fsync.
     try{fd=await fs.open(quarantine,'r+');await fd.sync();}
     finally{await fd?.close();}
     preservedPrevious=true;
    }
    tmp=await safeTempWrite(p.file,JSON.stringify(backup.record));
    await fs.rename(tmp,p.file);tmp=null;
    let directorySynced=false;
    try{directorySynced=await fsyncDir(directory);}
    catch{return fail('recovery-durability-unconfirmed',
     {recoveredRevision:backup.record.revision});}
    const verified=await readCurrent(key);
    if(!verified.ok||verified.revision!==backup.record.revision)
     return fail('recovery-verification-failed');
    return {ok:true,recoveredRevision:backup.record.revision,directorySynced,
     preservedPrevious};
   }catch(e){return fail(ioCode(e));}
   finally{if(tmp)await removeIfPresent(tmp).catch(()=>{});}
  });
 }
 // Node-side only; not a general renderer-accessible API.
 return Object.freeze({read,write,exportPortable,inspectImport,importPortable,inspectBackup,recoverBackup,clearAbandonedLock});
}
module.exports={createAtomicFileSaveStore,decodeEnvelope,encodeEnvelope};
