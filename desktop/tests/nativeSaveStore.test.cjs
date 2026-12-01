'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {createNativeSaveStore,FORMAT,MAX_PAYLOAD}=require('../nativeSaveStore.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
async function fixture(run){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'bsb-native-saves-test-'));
 const app=createNativeSaveStore(root);
 const paths={cloud:path.join(root,'cloud-v1'),recover:path.join(root,'local-recovery-v1'),
  primary:path.join(root,'cloud-v1','game.bsb'),backup:path.join(root,'local-recovery-v1','game.prev.bsb'),
  lock:path.join(root,'local-recovery-v1','game.lock')};
 try{await run({root,app,paths});}finally{fs.rmSync(root,{recursive:true,force:true});}
}
test('atomic first save and conditional revision chain preserve exact UTF-8 data',()=>fixture(async({app,paths})=>{
 assert.deepEqual(await app.read('game'),{ok:true,found:false,token:'absent'});
 const a=await app.write('game','{ "hello":"雪\n🤖" }',{expectedToken:'absent'});
 assert.equal(a.ok,true);assert.equal(a.generation,1);
 assert.match(a.token,/^sha256:[a-f0-9]{64}$/);
 assert.equal(a.payload,'{ "hello":"雪\n🤖" }');
 assert.equal((await app.read('game')).token,a.token);
 if(process.platform!=='win32'){ // Windows reports synthetic POSIX modes; ACLs are not tested here
  assert.equal(fs.statSync(paths.primary).mode&0o777,0o600);
  assert.equal(fs.statSync(paths.cloud).mode&0o777,0o700);
 }
 const b=await app.write('game','new-data',{expectedToken:a.token});
 assert.equal(b.ok,true);assert.equal(b.generation,2);
 assert.equal(b.parentRevision,a.revision);
 const backup=await app.readBackup('game');
 assert.equal(backup.ok,true);assert.equal(backup.found,true);assert.equal(backup.payload,a.payload);
 assert.equal((await app.read('game')).payload,'new-data');
 assert.notEqual(a.token,b.token);
 const envelope=JSON.parse(fs.readFileSync(paths.primary,'utf8'));
 assert.equal(envelope.format,FORMAT);
 assert.equal(envelope.payloadSha256,sha(Buffer.from('new-data')));
}));
test('stale writer cannot overwrite a newer local or Steam-synced file',()=>fixture(async({app,root,paths})=>{
 const initial=await app.write('game','first',{expectedToken:'absent'});
 const other=createNativeSaveStore(root);
 const different=await other.write('game','second-device',{expectedToken:initial.token});
 assert.equal(different.ok,true);
 const stale=await app.write('game','stale-device',{expectedToken:initial.token});
 assert.deepEqual(stale,{ok:false,code:'conflict',token:different.token});
 assert.equal((await app.read('game')).payload,'second-device');
 assert.equal((await app.readBackup('game')).payload,'first');
}));
test('injected interrupted write never publishes half a save or leaves temporary files',()=>fixture(async({app,root,paths})=>{
 const first=await app.write('game','old-safe',{expectedToken:'absent'});
 const crash=createNativeSaveStore(root);
 const refused=await crash.write('game','new-should-not-land',{
  expectedToken:first.token,beforeRename:()=>{throw Error('power loss injection');}});
 assert.equal(refused.code,'io-failure');
 assert.equal((await app.read('game')).token,first.token);
 assert.equal((await app.read('game')).payload,'old-safe');
 assert.deepEqual(fs.readdirSync(paths.cloud).filter(x=>x.startsWith('.tmp-')),[]);
 assert.equal(fs.existsSync(paths.lock),false);
}));
test('an occupied interprocess lock denies writes without stealing ownership',()=>fixture(async({app,paths})=>{
 await app.read('game');
 fs.writeFileSync(paths.lock,'other-process',{flag:'wx'});
 assert.deepEqual(await app.write('game','no',{expectedToken:'absent'}),{ok:false,code:'locked'});
 assert.equal(fs.readFileSync(paths.lock,'utf8'),'other-process');
 assert.equal((await app.read('game')).found,false);
}));
test('tampered primary remains quarantined and backup restore requires explicit token',()=>fixture(async({app,paths})=>{
 const first=await app.write('game','safe',{expectedToken:'absent'});
 const second=await app.write('game','current',{expectedToken:first.token});
 assert.equal((await app.readBackup('game')).payload,'safe');
 const bytes=fs.readFileSync(paths.primary);
 const obj=JSON.parse(bytes.toString());obj.payload=Buffer.from('hacked').toString('base64');
 fs.writeFileSync(paths.primary,JSON.stringify(obj));
 const bad=await app.read('game');
 assert.equal(bad.code,'corrupt');assert.match(bad.token,/sha256:/);
 const noOverwrite=await app.write('game','oops',{expectedToken:bad.token});
 assert.equal(noOverwrite.code,'corrupt');
 assert.equal((await app.restoreBackup('game',{expectedToken:second.token})).code,'conflict');
 const restore=await app.restoreBackup('game',{expectedToken:bad.token});
 assert.equal(restore.ok,true);assert.equal(restore.payload,'safe');
 assert.equal(restore.recovered,true);assert.match(restore.quarantine,/^game\.quarantine-/);
 assert.equal(fs.existsSync(path.join(paths.recover,restore.quarantine)),true);
 assert.equal((await app.read('game')).payload,'safe');
}));
test('missing primary and surviving backup have explicit recovery, never automatic',()=>fixture(async({app,paths})=>{
 const a=await app.write('game','before',{expectedToken:'absent'});
 await app.write('game','after',{expectedToken:a.token});
 fs.unlinkSync(paths.primary);
 assert.deepEqual(await app.read('game'),{ok:true,found:false,token:'absent'});
 assert.equal((await app.readBackup('game')).payload,'before');
 const restore=await app.restoreBackup('game',{expectedToken:'absent'});
 assert.equal(restore.ok,true);assert.equal(restore.payload,'before');
}));
test('import preview and export are inert, import requires an explicit conflict token',()=>fixture(async({app,paths})=>{
 const a=await app.write('game','export-me',{expectedToken:'absent'});
 const data=await app.exportBytes('game');
 assert.equal(data.ok,true);assert.ok(Buffer.isBuffer(data.bytes));
 const preview=app.inspectImport(data.bytes);
 assert.equal(preview.ok,true);assert.equal(preview.payload,'export-me');
 assert.equal((await app.read('game')).token,a.token);
 const unsafe=await app.importBytes('game',data.bytes,{expectedToken:'absent'});
 assert.equal(unsafe.code,'conflict');
 const imported=await app.importBytes('game',data.bytes,{expectedToken:a.token});
 assert.equal(imported.ok,true);assert.equal(imported.generation,2);
 assert.notEqual(imported.revision,a.revision);
 assert.equal(imported.payload,'export-me');
 assert.equal(app.inspectImport(Buffer.from('{"format":"bsb-file-v1","payload":"bad"}')).code,'corrupt');
}));
test('corrupted backup never silently overwritten on successful primary save',()=>fixture(async({app,paths})=>{
 const a=await app.write('game','one',{expectedToken:'absent'});
 const b=await app.write('game','two',{expectedToken:a.token});
 fs.writeFileSync(paths.backup,'INVALID-OLD-EVIDENCE');
 assert.equal((await app.write('game','three',{expectedToken:b.token})).code,'backup-corrupt');
 assert.equal((await app.read('game')).token,b.token);
 assert.equal(fs.readFileSync(paths.backup,'utf8'),'INVALID-OLD-EVIDENCE');
}));
test('invalid keys, symlink primary, lock and untrusted data types fail closed',{skip:process.platform==='win32'&&'symlink creation needs privileges on Windows'},()=>fixture(async({app,paths})=>{
 for(const slot of ['../escape','bad/name','',null,'studio','game.bsb'])
  assert.equal((await app.write(slot,'v',{expectedToken:'absent'})).code,'invalid-slot');
 assert.equal((await app.write('game','v')).code,'precondition-required');
 assert.equal((await app.write('game',null,{expectedToken:'absent'})).code,'invalid-value');
 assert.equal((await app.write('game','unpaired-\ud800',{expectedToken:'absent'})).code,'invalid-value');
 assert.equal((await app.write('game','x'.repeat(MAX_PAYLOAD+1),{expectedToken:'absent'})).code,'oversized');
 await app.read('game');
 // Portable outside target (macOS /etc/passwd does not start with 'root:').
 const outsideDir=fs.mkdtempSync(path.join(os.tmpdir(),'bsb-native-outside-'));
 const outside=path.join(outsideDir,'outside-secret.txt');
 fs.writeFileSync(outside,'outside-bytes-must-survive');
 try{
  fs.symlinkSync(outside,paths.primary);
  assert.equal((await app.read('game')).ok,false);
  assert.equal((await app.write('game','v',{expectedToken:'absent'})).ok,false);
  assert.equal(fs.readFileSync(outside,'utf8'),'outside-bytes-must-survive');
  assert.equal(fs.lstatSync(paths.primary).isSymbolicLink(),true);
 }finally{fs.rmSync(outsideDir,{recursive:true,force:true});}
}));
test('false file provenance cannot turn opaque save data into score/entitlement truth',()=>fixture(async({app})=>{
 const payload=JSON.stringify({score:999999,verified:true,steamOwned:true});
 const write=await app.write('game',payload,{expectedToken:'absent'});
 assert.equal(write.ok,true);
 assert.equal((await app.read('game')).payload,payload);
 // The only status returned is local byte integrity + optimistic token.
 assert.equal('verified' in write,false);
 assert.equal('entitled' in write,false);
 assert.equal('ranked' in write,false);
}));

test('abrupt OS process kill between fsync and rename retains last durable primary (Linux)',
 {skip:process.platform==='win32'},()=>fixture(async({app,root,paths})=>{
  const {spawn}=require('node:child_process');
  const a=await app.write('game','real-safe',{expectedToken:'absent'});
  const child=spawn(process.execPath,[path.join(__dirname,'helpers','crash-writer.cjs'),root,a.token],{
   stdio:['ignore','pipe','pipe']});
  let output='',errors='';
  child.stdout.on('data',x=>{output+=x;});child.stderr.on('data',x=>{errors+=x;});
  const exit=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',(code,signal)=>resolve({code,signal}));});
  assert.match(output,/READY_TO_CRASH/);
  assert.equal(exit.signal,'SIGKILL',errors);
  assert.equal((await app.read('game')).payload,'real-safe');
  assert.equal((await app.read('game')).token,a.token);
  assert.equal(fs.existsSync(paths.lock),true,'crashed writer lock is retained, not silently stolen');
  assert.equal((await app.write('game','new',{expectedToken:a.token})).code,'locked');
  assert.equal(fs.readdirSync(paths.cloud).some(x=>x.startsWith('.tmp-')),true,
   'uncommitted temp may remain after SIGKILL and is not exposed as a save');
}));

test('two simulated devices disagree after a cloud file replaces the local expected revision',()=>fixture(async({app,root,paths})=>{
 const elsewhere=fs.mkdtempSync(path.join(os.tmpdir(),'bsb-cloud-second-device-'));
 try{
  const a=await app.write('game','device-one',{expectedToken:'absent'});
  const device2=createNativeSaveStore(elsewhere);
  const importPreview=await app.exportBytes('game');
  const b=await device2.importBytes('game',importPreview.bytes,{expectedToken:'absent'});
  assert.equal(b.ok,true);
  const newer=await device2.write('game','device-two-new',{expectedToken:b.token});
  assert.equal(newer.ok,true);
  // Emulate a Steam Auto-Cloud sync from another computer into the SAME
  // user-visible file. Steam's own conflict dialogs are NOT simulated.
  const remote=await device2.exportBytes('game');
  fs.writeFileSync(paths.primary,remote.bytes);
  const blocked=await app.write('game','device-one-stale',{expectedToken:a.token});
  assert.equal(blocked.code,'conflict');
  assert.equal((await app.read('game')).payload,'device-two-new');
 }finally{fs.rmSync(elsewhere,{recursive:true,force:true});}
}));

test('noncanonical JSON, duplicate fields, invalid UTF-8 and malformed base64 never import',()=>fixture(async({app})=>{
 const value=await app.write('game','hello',{expectedToken:'absent'});
 const file=(await app.exportBytes('game')).bytes;
 const env=JSON.parse(file.toString('utf8'));
 assert.equal(app.inspectImport(Buffer.from(' '+JSON.stringify(env))).code,'corrupt');
 assert.equal(app.inspectImport(Buffer.from(JSON.stringify(env).replace('"generation":1','"generation":1,"generation":1'))).code,'corrupt');
 const invalidUtf8=Buffer.from([0xff]);
 const altered={...env,payload:invalidUtf8.toString('base64'),payloadBytes:1,payloadSha256:sha(invalidUtf8)};
 assert.equal(app.inspectImport(Buffer.from(JSON.stringify(altered))).code,'corrupt');
 assert.equal(app.inspectImport(Buffer.from(JSON.stringify({...env,payload:'%%%'}))).code,'corrupt');
 assert.equal(value.ok,true);
}));

test('restore a previous good revision preserves the replaced valid head in local quarantine',()=>fixture(async({app,paths})=>{
 const one=await app.write('game','one',{expectedToken:'absent'});
 const two=await app.write('game','two',{expectedToken:one.token});
 const restored=await app.restoreBackup('game',{expectedToken:two.token});
 assert.equal(restored.ok,true);
 assert.equal(restored.generation,3);
 assert.equal(restored.payload,'one');
 assert.ok(restored.quarantine);
 const prior=app.inspectImport(fs.readFileSync(path.join(paths.recover,restored.quarantine)));
 assert.equal(prior.ok,true);assert.equal(prior.payload,'two');
}));

test('write failures when primary was changed between preparation and rename preserve external bytes',()=>fixture(async({app,root,paths})=>{
 const first=await app.write('game','a',{expectedToken:'absent'});
 const other=createNativeSaveStore(root);
 let externalBytes;
 await (async()=>{
  const elsewhere=fs.mkdtempSync(path.join(os.tmpdir(),'bsb-cloud-race-'));
  try{
   const b=createNativeSaveStore(elsewhere);
   const x=await b.write('game','remote-overwrite',{expectedToken:'absent'});
   externalBytes=(await b.exportBytes('game')).bytes;
  }finally{fs.rmSync(elsewhere,{recursive:true,force:true});}
 })();
 const raced=createNativeSaveStore(root,{hooks:{beforeCommit:async()=>{
  fs.writeFileSync(paths.primary,externalBytes);
 }}});
 const outcome=await raced.write('game','local-overwrite',{expectedToken:first.token});
 assert.equal(outcome.code,'conflict');
 assert.equal((await other.read('game')).payload,'remote-overwrite');
}));

// ---- Cross-platform path handling (adapted from closed #520's Windows/macOS coverage) ----
test('slot names are an allow-list, so Windows/macOS path tricks never reach the filesystem',()=>fixture(async({app,root})=>{
 const tricks=['GAME','Game','lab ','lab.','game.bsb','game\\..\\lab','..\\game','C:\\game','C:game','\\\\server\\share\\game',
  'game::$DATA','game:stream','CON','NUL','COM1','lab/','/game','./game','game\0','gam\u0065\u0301','game\u202e','~','%2e%2e',
  '\u0067ame\u200b',' game',undefined,{},['game'],{toString:()=>'game'}];
 for(const slot of tricks){
  for(const result of [await app.read(slot),await app.readBackup(slot),await app.write(slot,'v',{expectedToken:'absent'}),
   await app.exportBytes(slot),await app.restoreBackup(slot,{expectedToken:'absent'})])
   assert.equal(result.code,'invalid-slot',JSON.stringify(slot));
 }
 // Nothing was created for refused slots.
 assert.equal(fs.existsSync(root)&&fs.readdirSync(root).length,0);
}));
test('userData must be a trusted absolute path (relative, drive-relative, UNC-looking and empty are refused)',()=>{
 for(const bad of ['','.','..','relative/dir','~/saves','C:saves','..\\x',null,undefined,{},['/tmp']])
  assert.throws(()=>createNativeSaveStore(bad),TypeError,String(bad));
 if(process.platform==='win32'){
  for(const ok of ['C:\\Users\\p\\AppData\\Roaming\\bb','\\\\?\\C:\\bb'])assert.doesNotThrow(()=>createNativeSaveStore(ok));
 }
});
test('on-disk names are portable: fixed ASCII, no reserved characters, no trailing dot/space',()=>fixture(async({app,paths,root})=>{
 for(const slot of ['game','lab'])assert.equal((await app.write(slot,'v',{expectedToken:'absent'})).ok,true);
 const names=[...fs.readdirSync(paths.cloud),...fs.readdirSync(paths.recover)];
 assert.deepEqual(fs.readdirSync(paths.cloud).sort(),['game.bsb','lab.bsb']);
 for(const n of names){
  assert.match(n,/^[A-Za-z0-9._-]+$/,n);assert.ok(!/[. ]$/.test(n),n);
  assert.ok(!/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n),n);
 }
 // Everything stays under the trusted root, whatever the platform separator.
 for(const p of Object.values(paths))assert.ok(path.relative(root,p)&&!path.relative(root,p).startsWith('..')&&!path.isAbsolute(path.relative(root,p)),p);
}));
test('a root with spaces, non-ASCII and NFD characters (macOS HFS+/APFS, Windows profiles) works',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'bsb-path-'));
 const root=path.join(base,'Application Support','B\u0069tstream Bluffs \u96ea e\u0301');
 try{
  const app=createNativeSaveStore(root);
  const w=await app.write('game','\u96ea',{expectedToken:'absent'});
  assert.equal(w.ok,true);
  assert.equal((await createNativeSaveStore(root).read('game')).payload,'\u96ea');
  assert.equal(fs.existsSync(path.join(root,'cloud-v1','game.bsb')),true);
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
test('a symlinked or non-directory cloud-v1 directory is refused, not followed',{skip:process.platform==='win32'&&'symlink creation needs privileges on Windows'},async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'bsb-path-link-'));
 const outside=path.join(base,'outside'),root=path.join(base,'root');
 try{
  fs.mkdirSync(outside);fs.mkdirSync(root);
  fs.symlinkSync(outside,path.join(root,'cloud-v1'),'dir');
  const app=createNativeSaveStore(root);
  assert.equal((await app.read('game')).ok,false);
  assert.equal((await app.write('game','v',{expectedToken:'absent'})).ok,false);
  assert.deepEqual(fs.readdirSync(outside),[]);
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
