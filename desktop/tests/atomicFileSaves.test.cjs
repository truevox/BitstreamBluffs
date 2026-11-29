'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {promises:fs}=require('node:fs');
const {tmpdir}=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {createAtomicFileSaveStore}=require('../storage/atomicFileSaves.cjs');
const key='profile/progression';
let dirs=[];
async function store(name='device-A', opts={}){
 const directory=await fs.mkdtemp(path.join(tmpdir(),'bsb443-'));
 dirs.push(directory);
 return {s:createAtomicFileSaveStore({directory,deviceId:name,...opts}),directory};
}
function fileFor(directory,k=key){
 const hash=createHash('sha256').update('bb.steam.v1:'+k).digest('hex').slice(0,40);
 return path.join(directory,hash+'.json');
}
async function clean(){for(const dir of dirs)await fs.rm(dir,{recursive:true,force:true});dirs=[];}
test.afterEach(clean);

test('fresh save is explicit; writes durable-verified string and version 1 envelope',async()=>{
 const {s,directory}=await store();
 assert.deepEqual(await s.read(key),{ok:true,found:false,value:null,revision:null});
 assert.deepEqual(await s.write(key,'hello'),{ok:false,code:'expected-revision-required'});
 const w=await s.write(key,'{"world":"hello","value":-0} ',{expectedRevision:null});
 assert.equal(w.ok,true);assert.equal(typeof w.directorySynced,'boolean');
 if(process.platform==='linux')assert.equal(w.directorySynced,true); // Linux dir sync proven
 const got=await s.read(key);
 assert.equal(got.found,true);assert.equal(got.value,'{"world":"hello","value":-0} ');
 assert.equal(got.revision,w.revision);assert.equal(got.deviceId,'device-A');
 if(process.platform!=='win32')assert.equal((await fs.stat(fileFor(directory))).mode&0o777,0o600);
 const record=JSON.parse(await fs.readFile(fileFor(directory),'utf8'));
 assert.equal(record.version,1);assert.equal(record.format,'bb.steam-file-save');
 assert.equal(record.key,key);assert.equal(record.revision,w.revision);assert.equal(record.parentRevision,null);
 assert.equal(record.sha256,createHash('sha256').update(record.value).digest('hex'));
});

test('revision CAS prevents silent overwrite by concurrent sessions and bad inputs',async()=>{
 const {s,directory}=await store();
 for(const bad of ['', '../\u0000', 'k'.repeat(129)]){
  assert.equal((await s.read(bad)).code,'invalid-key');
  assert.equal((await s.write(bad,'x',{expectedRevision:null})).code,'invalid-key');
 }
 assert.equal((await s.write(key,{}, {expectedRevision:null})).code,'invalid-value');
 const a=await s.write(key,'first',{expectedRevision:null});
 assert.equal(a.ok,true);
 assert.equal((await s.write(key,'clobber',{expectedRevision:null})).code,'conflict');
 assert.equal((await s.write(key,'clobber',{expectedRevision:'unknown'})).code,'expected-revision-required');
 const [one,two]=await Promise.all([
  s.write(key,'device-A-v2',{expectedRevision:a.revision}),
  s.write(key,'device-A-v2-again',{expectedRevision:a.revision}),
 ]);
 assert.equal([one.ok,two.ok].filter(Boolean).length,1);
 assert.equal((await s.read(key)).value,one.ok?'device-A-v2':'device-A-v2-again');
 assert.equal((await s.inspectBackup(key)).revision,a.revision);
 const tmp=await fs.readdir(directory);
 assert.equal(tmp.filter(x=>x.includes('.tmp-')).length,0);
 assert.equal(tmp.filter(x=>x.endsWith('.lock')).length,0);
});

test('old generation is atomically preserved in .bak and manual recovery never silently overwrites',async()=>{
 const {s,directory}=await store();
 const a=await s.write(key,'V1',{expectedRevision:null});
 const b=await s.write(key,'V2',{expectedRevision:a.revision});
 assert.equal(b.ok,true);
 assert.equal((await s.inspectBackup(key)).revision,a.revision);
 await fs.writeFile(fileFor(directory),'CORRUPT / interrupted cloud sync','utf8');
 assert.deepEqual(await s.read(key),{ok:false,code:'needs-recovery',backupRevision:a.revision});
 assert.equal((await s.write(key,'NOT ALLOWED',{expectedRevision:b.revision})).code,'needs-recovery');
 assert.deepEqual(await s.recoverBackup(key),{ok:false,code:'confirmation-required'});
 const restored=await s.recoverBackup(key,{confirm:true});
 assert.equal(restored.ok,true);assert.equal(restored.recoveredRevision,a.revision);
 assert.equal(restored.preservedPrevious,true);
 assert.equal((await s.read(key)).value,'V1');
 assert.equal((await fs.readdir(directory)).some(x=>x.includes('.before-recovery-')),true);
});

test('simulated disk rename interruption leaves current valid and old backup readable',async()=>{
 const {s,directory}=await store();
 const a=await s.write(key,'V1',{expectedRevision:null});
 const b=await s.write(key,'V2',{expectedRevision:a.revision});
 assert.equal(b.ok,true);
 const rename=fs.rename;
 try{
  fs.rename=async(src,dst)=>{
   if(dst===fileFor(directory)&&src.includes('.tmp-')){
    const e=new Error('test simulated power loss before atomic replace');e.code='EIO';throw e;
   }
   return rename(src,dst);
  };
  const failed=await s.write(key,'V3',{expectedRevision:b.revision});
  assert.equal(failed.ok,false);assert.equal(failed.code,'io-error');
 }finally{fs.rename=rename;}
 assert.equal((await s.read(key)).value,'V2');
 assert.equal((await s.inspectBackup(key)).revision,b.revision);
 assert.equal((await fs.readdir(directory)).filter(x=>x.includes('.tmp-')).length,0);
 assert.equal((await fs.readdir(directory)).filter(x=>x.endsWith('.lock')).length,0);
});

test('corrupt primary with no backup reports failure and never silently starts blank',async()=>{
 const {s,directory}=await store();
 const a=await s.write(key,'good',{expectedRevision:null});
 await fs.writeFile(fileFor(directory),'not json');
 assert.deepEqual(await s.read(key),{ok:false,code:'corrupt-save'});
 assert.equal((await s.write(key,'reset',{expectedRevision:a.revision})).code,'corrupt-save');
});

test('offline two-device edits produce explicit import-conflict; confirmed import retains overwritten backup',async()=>{
 const a=await store('offline-A');const b=await store('offline-B');
 const first=await a.s.write(key,'common',{expectedRevision:null});
 const exported=(await a.s.exportPortable(key)).bytes;
 assert.equal((await b.s.inspectImport(key,exported)).status,'new');
 const clone=await b.s.importPortable(key,exported,{expectedRevision:null});
 assert.equal(clone.ok,true);assert.equal((await b.s.read(key)).value,'common');
 const aRevision=(await a.s.read(key)).revision,bRevision=(await b.s.read(key)).revision;
 await a.s.write(key,'offline-A-progress',{expectedRevision:aRevision});
 await b.s.write(key,'offline-B-progress',{expectedRevision:bRevision});
 const remote=(await b.s.exportPortable(key)).bytes;
 const conflict=await a.s.inspectImport(key,remote);
 assert.equal(conflict.status,'conflict');
 assert.equal(conflict.localRevision,(await a.s.read(key)).revision);
 assert.equal((await a.s.importPortable(key,remote,{expectedRevision:conflict.localRevision})).code,'import-conflict');
 assert.equal((await a.s.read(key)).value,'offline-A-progress');
 const replaced=await a.s.importPortable(key,remote,
  {expectedRevision:conflict.localRevision,confirmReplace:true});
 assert.equal(replaced.ok,true);assert.equal((await a.s.read(key)).value,'offline-B-progress');
 assert.equal((await a.s.inspectBackup(key)).revision,conflict.localRevision);
 const after=(await a.s.exportPortable(key)).bytes;
 assert.equal(JSON.parse(after).importedFrom.revision,conflict.importedRevision);
 assert.equal(JSON.parse(after).importedFrom.deviceId,'offline-B');
 assert.equal((await a.s.inspectImport(key,after)).status,'identical');
});

test('invalid or cross-key exports cannot be imported or overwrite an existing save',async()=>{
 const a=await store();const b=await store('B');
 const local=await a.s.write(key,'local',{expectedRevision:null});
 const other=await b.s.write('other','unrelated',{expectedRevision:null});
 const cross=(await b.s.exportPortable('other')).bytes;
 assert.equal((await a.s.importPortable(key,cross,{expectedRevision:local.revision,confirmReplace:true})).code,'corrupt-save');
 const corrupted=Buffer.from((await a.s.exportPortable(key)).bytes);
 corrupted[corrupted.length-3]^=1;
 const refusal=await a.s.inspectImport(key,corrupted);
 assert.equal(refusal.ok,false);
 assert.equal((await a.s.read(key)).value,'local');
 assert.equal((await a.s.importPortable(key,Buffer.alloc(99),{expectedRevision:local.revision,confirmReplace:true})).ok,false);
});

test('opaque file naming does not leak keys and hostile symlinks fail closed',async()=>{
 const {s,directory}=await store();
 await s.write(key,'A',{expectedRevision:null});
 const name=path.basename(fileFor(directory));
 assert.equal(name.includes('profile'),false);
 const linkKey='profile/other';
 try{await fs.symlink(fileFor(directory),fileFor(directory,linkKey));}
 catch(e){if(process.platform==='win32'&&['EPERM','EACCES'].includes(e?.code))return;
  throw e;}
 assert.equal((await s.read(linkKey)).code,'unsafe-file');
 assert.equal((await s.write(linkKey,'B',{expectedRevision:null})).code,'unsafe-file');
});

test('size limits and unexpected initial lock never consume existing save',async()=>{
 const {s,directory}=await store('A',{maxBytes:32});
 assert.equal((await s.write(key,'x'.repeat(33),{expectedRevision:null})).code,'value-too-large');
 const rev=(await s.write(key,'x'.repeat(30),{expectedRevision:null})).revision;
 const lock=fileFor(directory)+'.lock';
 await fs.writeFile(lock,JSON.stringify({pid:process.pid,createdAt:Date.now(),deviceId:'A'}));
 assert.equal((await s.write(key,'changed',{expectedRevision:rev})).code,'busy');
 assert.equal((await s.clearAbandonedLock(key,{confirm:true})).code,'lock-not-stale');
 assert.equal((await s.read(key)).value,'x'.repeat(30));
 await fs.unlink(lock);
 assert.equal((await s.write(key,'changed',{expectedRevision:rev})).ok,true);
});

test('only explicit stale-lock recovery of a demonstrably dead writer can resume saving',async()=>{
 const {s,directory}=await store();
 await s.read(key);
 const lock=fileFor(directory)+'.lock';
 await fs.writeFile(lock,JSON.stringify({pid:99999999,createdAt:Date.now()-600000,deviceId:'died'}));
 assert.equal((await s.write(key,'new',{expectedRevision:null})).code,'busy');
 assert.equal((await s.clearAbandonedLock(key)).code,'confirmation-required');
 assert.equal((await s.clearAbandonedLock(key,{confirm:true})).ok,true);
 assert.equal((await s.write(key,'new',{expectedRevision:null})).ok,true);
});

test('same revision with different valid remote data is a conflict, not identical',async()=>{
 const {s}=await store();const initial=await s.write(key,'original',{expectedRevision:null});
 const bytes=(await s.exportPortable(key)).bytes;
 const changed=JSON.parse(bytes);changed.value='tampered';changed.byteLength=8;
 changed.sha256=createHash('sha256').update(changed.value).digest('hex');
 const divergent=JSON.stringify(changed);
 const preview=await s.inspectImport(key,divergent);
 assert.equal(preview.status,'conflict');assert.equal(preview.sameRevisionDifferentContents,true);
 assert.equal((await s.importPortable(key,divergent,{expectedRevision:initial.revision})).code,'revision-content-conflict');
 assert.equal((await s.read(key)).value,'original');
 const consent=await s.importPortable(key,divergent,{expectedRevision:initial.revision,confirmReplace:true});
 assert.equal(consent.ok,true);assert.notEqual(consent.revision,initial.revision);
 assert.equal((await s.read(key)).value,'tampered');
});

test('directory-fsync failure AFTER atomic rename reports unknown durability and exposes new revision',async()=>{
 const {s,directory}=await store();const initial=await s.write(key,'old',{expectedRevision:null});
 const open=fs.open;
 try{
  fs.open=async(name,flags,...rest)=>{
   if(name===directory&&flags==='r')return {sync:async()=>{const e=new Error('I/O fsync');e.code='EIO';throw e;},close:async()=>{}};
   return open(name,flags,...rest);
  };
  const outcome=await s.write(key,'new',{expectedRevision:initial.revision});
  assert.equal(outcome.code,'durability-unconfirmed');
  assert.equal(typeof outcome.revision,'string');
  const read=await s.read(key);
  assert.equal(read.value,'new');assert.equal(read.revision,outcome.revision);
 }finally{fs.open=open;}
 assert.equal((await s.inspectBackup(key)).revision,initial.revision);
});


test('an encoded JSON payload larger than the wire cap is refused before replacement',async()=>{
 const {s}=await store('A',{maxBytes:64});
 const a=await s.write(key,'safe',{expectedRevision:null});
 // 64 ASCII control characters become 384 escaped JSON characters.
 const refused=await s.write(key,'\u0001'.repeat(64),{expectedRevision:a.revision});
 assert.equal(refused.code,'file-too-large');
 assert.equal((await s.read(key)).value,'safe');
 assert.equal((await s.inspectBackup(key)).found,false);
});

test('interrupted backup recovery leaves damaged primary AND backup intact, with no empty-file window',async()=>{
 const {s,directory}=await store();
 const original=await s.write(key,'survivor',{expectedRevision:null});
 const latest=await s.write(key,'latest',{expectedRevision:original.revision});
 assert.equal(latest.ok,true);
 await fs.writeFile(fileFor(directory),'corrupt-primary');
 const rename=fs.rename;
 try{
  fs.rename=async(src,dst)=>{
   if(dst===fileFor(directory)&&src.includes('.tmp-')){
    const e=new Error('simulated recovery rename failure');e.code='EIO';throw e;
   }
   return rename(src,dst);
  };
  const failed=await s.recoverBackup(key,{confirm:true});
  assert.equal(failed.code,'io-error');
 }finally{fs.rename=rename;}
 assert.equal(await fs.readFile(fileFor(directory),'utf8'),'corrupt-primary');
 assert.equal((await s.read(key)).code,'needs-recovery');
 assert.equal((await s.inspectBackup(key)).revision,original.revision);
 const backups=(await fs.readdir(directory)).filter(x=>x.includes('.before-recovery-'));
 assert.equal(backups.length,1);
 assert.equal(await fs.readFile(path.join(directory,backups[0]),'utf8'),'corrupt-primary');
 assert.equal((await s.recoverBackup(key,{confirm:true})).ok,true);
 assert.equal((await s.read(key)).value,'survivor');
});
