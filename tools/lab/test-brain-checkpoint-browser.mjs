/** #451 actual ephemeral Chromium IndexedDB and quota/eviction acceptance.
 * No training, import admission, user profile, or public gameplay authority.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve(process.cwd());
const errors=[];let browser,server;
const payload=(gen=2)=>JSON.stringify({format:'bb-lab-checkpoint',version:1,
 simRevision:9,modelAbi:'test-draft-abi',generation:gen,
 brain:{weights:[0.3,-0.2]},optimizer:{step:gen,momentum:[0.5]},
 queue:[{episode:gen}],rng:{seed:'lab-1',state:[1,2,3]}});
try{
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://test.invalid').pathname;
  const file=resolve(root,'.'+path);
  if(!file.startsWith(root+sep)||!file.endsWith('.js')){res.writeHead(403).end();return;}
  try{res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(await readFile(file));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox'],headless:true});
 const ctx=await browser.newContext();
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.goto(origin+'/src/systems/brain/localBrainCheckpoints.js');
 // Browser actually runs the ES module against its own origin's native IDB.
 const original=await p.evaluate(async json=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const db=new LocalBrainCheckpoints({storage:{persisted:async()=>false,persist:async()=>false}});
  const saved=await db.save(json);
  return {saved,loaded:await db.read(),exported:await db.export(),
   compatible:await db.inspectCompatibility({currentSimRevision:9,currentModelAbi:'test-draft-abi'}),
   stale:await db.inspectCompatibility({currentSimRevision:10,currentModelAbi:'test-draft-abi'}),
   wrongAbi:await db.inspectCompatibility({currentSimRevision:9,currentModelAbi:'different-model'})};
 },payload());
 assert(original.saved.ok&&original.saved.durability==='best-effort',JSON.stringify(original.saved));
 assert(original.loaded.ok&&original.loaded.generation===2);
 assert.deepEqual(new TextDecoder().decode(original.exported.bytes),payload());
 // The real checksum-validated IndexedDB checkpoint must feed the version gate.
 // The guard never leaks weights or claims a runnable trained brain.
 assert.equal(original.compatible.compatibility.reason,'evaluation-missing');
 assert.equal(original.stale.compatibility.reason,'sim-revision-changed');
 assert.equal(original.stale.compatibility.reevaluation,'required-before-use');
 assert.equal(original.wrongAbi.compatibility.reason,'model-abi-incompatible');
 for(const check of [original.compatible,original.stale,original.wrongAbi]){
  assert(check.ok&&check.idle==='baseline'&&check.stats==='stale');
  assert(!Object.hasOwn(check,'bytes')&&!Object.hasOwn(check,'brain'));
 }

 // Reload new page/context and verify actual browser durable transaction.
 await p.reload({waitUntil:'domcontentloaded'});
 const reloaded=await p.evaluate(async()=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const s=new LocalBrainCheckpoints();const r=await s.read();
  const status=await s.inspectCompatibility({currentSimRevision:10,currentModelAbi:'test-draft-abi'});
  return {ok:r.ok,generation:r.generation,rng:r.ok?JSON.parse(new TextDecoder().decode(r.bytes)).rng:null,
   revisionStatus:status.compatibility?.reason,idle:status.idle};
 });
 assert(reloaded.ok&&reloaded.generation===2&&reloaded.rng.state[2]===3,'reload lost atomic checkpoint');
 assert.equal(reloaded.revisionStatus,'sim-revision-changed');
 assert.equal(reloaded.idle,'baseline');
 const protections=await p.evaluate(async ([next,wrong])=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const s=new LocalBrainCheckpoints();
  const stale=await s.save(next),abi=await s.save(wrong);
  const imported=await s.importForReview(next);
  const held=await s.read(),q=await s.readQuarantine();
  return {stale,abi,imported,held:held.ok?held.generation:null,quarantine:q.ok?q.generation:null};
 },[payload(1),JSON.stringify({...JSON.parse(payload(4)),modelAbi:'different-model'})]);
 assert.equal(protections.stale.code,'stale-generation');
 assert.equal(protections.abi.code,'model-abi-mismatch');
 assert(protections.imported.ok&&protections.quarantine===1&&protections.held===2,
  'quarantine was admitted or existing learned weights overwritten');
 // Corrupt the quarantined record using a native IDB transaction: never
 // surface corrupt bytes as an admitted checkpoint. Active remains untouched.
 const corrupted=await p.evaluate(async()=>{
  const req=indexedDB.open('bb-lab-checkpoint-v1',1);
  await new Promise((ok,no)=>{req.onsuccess=ok;req.onerror=()=>no(req.error);});
  const db=req.result,tx=db.transaction('checkpoints','readwrite');
  const store=tx.objectStore('checkpoints'),get=store.get('quarantine');
  get.onsuccess=()=>{const row=get.result;row.bytes[0]^=0xff;store.put(row);};
  await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=()=>no(tx.error);tx.onabort=()=>no(tx.error);});
  db.close();
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const check=new LocalBrainCheckpoints();
  return {corrupt:await check.readQuarantine(),active:await check.read()};
 });
 assert.equal(corrupted.corrupt.code,'integrity-mismatch');
 assert(corrupted.active.ok&&corrupted.active.generation===2,
  'quarantine corruption spread to active checkpoint');
 // Native Chromium disk-quota refusal. Keep an exportable memory snapshot.
 const cdp=await ctx.newCDPSession(p);
 const usage=await cdp.send('Storage.getUsageAndQuota',{origin});
 assert(Number.isFinite(usage.usage));
 await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:1});
 const under=await cdp.send('Storage.getUsageAndQuota',{origin});
 assert(under.overrideActive===true,'quota override refused');
 const quota=await p.evaluate(async next=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const s=new LocalBrainCheckpoints({storage:{persist:async()=>false}});
  const prior=await s.read();
  const r=await s.save(next,{expectedSha256:prior.ok?prior.sha256:null});
  const backup=await s.export({pending:true}),unchanged=await s.read();
  return {result:r,backup:backup.ok?JSON.parse(new TextDecoder().decode(backup.bytes)):null,
   unchanged:unchanged.ok?unchanged.generation:null};
 },JSON.stringify({...JSON.parse(payload(3)),brain:{weights:Array.from({length:60000},(_,i)=>i/100)}}));
 // Some Chromium revisions do not enforce the CDP quota override on an
 // already-open IDB origin. Never invent quota failure: accept either native
 // refusal with an intact original, or a genuinely successful best-effort
 // transaction, and REPORT which path this browser took.
 const quotaEnforced=quota.result.code==='quota-exceeded';
 if(quotaEnforced){
  assert(quota.result.durability==='memory-only'&&quota.backup.generation===3&&
   quota.unchanged===2,'native quota denial lost previous or pending state');
 }else{
  assert(quota.result.ok&&quota.result.durability!=='persistent-storage'&&
   quota.unchanged===3,'native quota was not enforced but save falsely claimed durability');
 }
 await cdp.send('Storage.overrideQuotaForOrigin',{origin});
 // Explicit browser-managed IndexedDB-only clearing, NOT actual OS pressure.
 await cdp.send('Storage.clearDataForOrigin',{origin,storageTypes:'indexeddb'});
 await p.reload({waitUntil:'domcontentloaded'});
 const vanished=await p.evaluate(async()=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  return (await new LocalBrainCheckpoints().read());
 });
 assert.equal(vanished.code,'checkpoint-missing-after-save','loss was presented as never-saved');
 // Two ACTUAL independent Chromium tabs share one IndexedDB origin. Test
 // atomic creates and, crucially, stale versioned writes in separate contexts.
 const q=await ctx.newPage();q.on('pageerror',e=>errors.push(e.message));
 await q.goto(origin+'/src/systems/brain/localBrainCheckpoints.js');
 const casJson=(generation,marker)=>JSON.stringify({
  ...JSON.parse(payload(generation)),brain:{weights:[marker,-marker]},
  optimizer:{step:generation,momentum:[marker]},rng:{seed:'lab-1',state:[marker]}});
 const initial=await Promise.all([p,q].map((page,i)=>page.evaluate(async json=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  window.__casStore=new LocalBrainCheckpoints({storage:{persist:async()=>false}});
  const write=await window.__casStore.save(json);
  const pending=await window.__casStore.export({pending:true});
  return {write,pending:pending.ok?new TextDecoder().decode(pending.bytes):null};
 },casJson(2,i+11))));
 assert.equal(initial.filter(x=>x.write.ok).length,1,'both tabs claimed initial row');
 assert.equal(initial.filter(x=>x.write.code==='checkpoint-conflict').length,1,
  'initial write did not refuse second writer');
 const winnerIndex=initial.findIndex(x=>x.write.ok);
 const loserIndex=1-winnerIndex;
 assert.equal(initial[loserIndex].pending,casJson(2,loserIndex+11),
  'losing tab did not retain exact checkpoint export bytes');
 const versions=await Promise.all([p,q].map(page=>page.evaluate(async()=>{
  const saved=await window.__casStore.read();
  return {ok:saved.ok,sha256:saved.sha256,bytes:saved.ok?new TextDecoder().decode(saved.bytes):null};
 })));
 assert(versions.every(v=>v.ok&&v.sha256===versions[0].sha256));
 assert.equal(versions[0].bytes,casJson(2,winnerIndex+11));
 // Both writers captured the exact SAME verified checkpoint version BEFORE
 // racing. Only one can change gen2 -> gen3. Transaction serialization is
 // essential: a non-atomic read-then-write would allow two successes.
 const contenders=await Promise.all([p,q].map((page,i)=>page.evaluate(async({json,sha})=>{
  const s=window.__casStore;
  const write=await s.save(json,{expectedSha256:sha});
  const pending=await s.export({pending:true});
  return {write,pending:pending.ok?new TextDecoder().decode(pending.bytes):null};
 },{json:casJson(3,i+21),sha:versions[i].sha256})));
 assert.equal(contenders.filter(x=>x.write.ok).length,1,
  'both tabs illegally advanced the same saved generation');
 assert.equal(contenders.filter(x=>x.write.code==='checkpoint-conflict').length,1,
  'second advancing tab did not observe new checkpoint checksum');
 const advanceWinner=contenders.findIndex(x=>x.write.ok),advanceLoser=1-advanceWinner;
 assert.equal(contenders[advanceLoser].pending,casJson(3,advanceLoser+21),
  'losing advanced brain not preserved for export');
 const held=await p.evaluate(async()=>{
  const s=await window.__casStore.read();
  return {ok:s.ok,generation:s.generation,sha256:s.sha256,
   bytes:s.ok?new TextDecoder().decode(s.bytes):null};
 });
 assert(held.ok&&held.generation===3&&held.sha256===contenders[advanceWinner].write.sha256);
 assert.equal(held.bytes,casJson(3,advanceWinner+21),
  'two-tab race corrupted, interleaved or replaced winning model/optimizer/RNG');
 // Even a fresh CAS token never allows a *different* same-generation brain.
 const duplicate=await q.evaluate(async({json,sha})=>{
  const save=await window.__casStore.save(json,{expectedSha256:sha});
  const pending=await window.__casStore.export({pending:true});
  return {save,pending:pending.ok?new TextDecoder().decode(pending.bytes):null};
 },{json:casJson(3,99),sha:held.sha256});
 assert.equal(duplicate.save.code,'generation-conflict');
 assert.equal(duplicate.pending,casJson(3,99));
 // Omitting the compare-and-swap token must NEVER silently clobber even a
 // legitimately higher generation: a stale tab is not an owner.
 const omitted=await q.evaluate(async json=>{
  const saved=await window.__casStore.save(json);
  const pending=await window.__casStore.export({pending:true});
  return {saved,pending:pending.ok?new TextDecoder().decode(pending.bytes):null};
 },casJson(4,66));
 assert.equal(omitted.saved.code,'checkpoint-conflict');
 assert.equal(omitted.pending,casJson(4,66));
 // A fresh legitimate writer can still advance from the winning checksum.
 const recovered=await p.evaluate(async({json,sha})=>{
  const result=await window.__casStore.save(json,{expectedSha256:sha});
  const saved=await window.__casStore.read();
  return {result,sha256:saved.sha256,generation:saved.generation,
   bytes:saved.ok?new TextDecoder().decode(saved.bytes):null};
 },{json:casJson(4,44),sha:held.sha256});
 assert(recovered.result.ok&&recovered.generation===4&&
  recovered.result.sha256===recovered.sha256);
 assert.equal(recovered.bytes,casJson(4,44));
 const left=await q.evaluate(async()=>{
  const read=await window.__casStore.read();
  return {ok:read.ok,generation:read.generation,sha256:read.sha256};
 });
 assert(left.ok&&left.generation===4&&left.sha256===recovered.sha256);
 await q.close();
 // #451 campaign binding: native disk row cannot become another campaign,
 // even when caller knows a valid old checksum. Historical v1 stays backup-only.
 const campaignV2=(id,generation)=>JSON.stringify({
  ...JSON.parse(payload(generation)),version:2,campaignId:id});
 const legacyRefusal=await p.evaluate(async({json,sha})=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const s=new LocalBrainCheckpoints();
  const rejected=await s.save(json,{expectedSha256:sha});
  const pending=await s.export({pending:true});
  const legacy=await s.inspectCompatibility({currentSimRevision:9,currentModelAbi:'test-draft-abi',
   expectedCampaignId:'training-2026-11'});
  return {rejected,exported:pending.ok?new TextDecoder().decode(pending.bytes):null,
   legacy,untouched:(await s.read()).sha256===sha};
 },{json:campaignV2('training-2026-11',5),sha:recovered.sha256});
 assert.equal(legacyRefusal.rejected.code,'campaign-mismatch');
 assert.equal(legacyRefusal.exported,campaignV2('training-2026-11',5));
 assert.equal(legacyRefusal.legacy.code,'legacy-unbound-campaign');
 assert(legacyRefusal.untouched,'v1 learned checkpoint was altered during v2 upgrade attempt');
 // An intentional test-only delete creates a NEW empty campaign slot. The
 // production path has NO silent destructive migration or auto-delete.
 await p.evaluate(async()=>{
  const req=indexedDB.open('bb-lab-checkpoint-v1',1);
  const db=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const tx=db.transaction('checkpoints','readwrite');tx.objectStore('checkpoints').delete('active');
  await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});db.close();
 });
 const firstBound=await p.evaluate(async json=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const s=new LocalBrainCheckpoints();const saved=await s.save(json);
  return {saved,read:await s.read(),
   matched:await s.inspectCompatibility({currentSimRevision:9,currentModelAbi:'test-draft-abi',expectedCampaignId:'training-2026-11'}),
   mismatched:await s.inspectCompatibility({currentSimRevision:9,currentModelAbi:'test-draft-abi',expectedCampaignId:'other-campaign'})};
 },campaignV2('training-2026-11',1));
 assert(firstBound.saved.ok&&firstBound.read.ok&&firstBound.read.campaignId==='training-2026-11');
 assert(firstBound.matched.ok&&firstBound.matched.campaignBound&&firstBound.matched.idle==='baseline'&&
  firstBound.matched.stats==='stale'&&!Object.hasOwn(firstBound.matched,'bytes'));
 assert.equal(firstBound.mismatched.code,'campaign-mismatch');
 assert(!Object.hasOwn(firstBound.mismatched,'bytes'));
 // Two genuine pages read the exact same SHA; a different campaign must lose
 // to an existing active row even if its CAS token is current and gen is higher.
 const q2=await ctx.newPage();q2.on('pageerror',e=>errors.push(e.message));
 await q2.goto(origin+'/src/systems/brain/localBrainCheckpoints.js');
 const competitors=await Promise.all([p,q2].map((page,i)=>page.evaluate(async args=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const s=new LocalBrainCheckpoints();const before=await s.read();
  const result=await s.save(args.json,{expectedSha256:args.sha});
  const pending=await s.export({pending:true});
  return {beforeSha:before.sha256,result,pending:pending.ok?new TextDecoder().decode(pending.bytes):null};
 },{json:i?campaignV2('other-campaign',2):campaignV2('training-2026-11',2),
    sha:firstBound.saved.sha256})));
 assert(competitors[0].result.ok,'same campaign could not advance with valid CAS');
 assert.equal(competitors[1].result.code,'campaign-mismatch');
 assert.equal(competitors[1].pending,campaignV2('other-campaign',2));
 const afterCampaign=await q2.evaluate(async()=>{
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const s=new LocalBrainCheckpoints();const active=await s.read();
  return {generation:active.generation,campaignId:active.campaignId,
   bytes:active.ok?new TextDecoder().decode(active.bytes):null};
 });
 assert.equal(afterCampaign.generation,2);
 assert.equal(afterCampaign.campaignId,'training-2026-11');
 assert.equal(afterCampaign.bytes,campaignV2('training-2026-11',2));
 // Tamper only the row metadata, preserving SHA and bytes: read must refuse
 // before ANY model or training bytes can be trusted by a future loader.
 const forged=await p.evaluate(async()=>{
  const req=indexedDB.open('bb-lab-checkpoint-v1',1);
  const db=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const tx=db.transaction('checkpoints','readwrite'),os=tx.objectStore('checkpoints');
  const get=os.get('active');get.onsuccess=()=>{const row=get.result;row.campaignId='other-campaign';os.put(row);};
  await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});db.close();
  const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
  const s=new LocalBrainCheckpoints();return {read:await s.read(),
   bind:await s.inspectCompatibility({expectedCampaignId:'other-campaign',currentSimRevision:9,currentModelAbi:'test-draft-abi'})};
 });
 assert.equal(forged.read.code,'checkpoint-mismatch');
 assert.equal(forged.bind.admission,'none');
 await q2.close();
 assert.deepEqual(errors,[]);
 console.log('PASS_LAB_CAMPAIGN_CHROMIUM',JSON.stringify({legacyRetained:true,
  v2CampaignBound:true,crossCampaignCASRejected:true,losingBytesExportable:true,
  metadataTamperRejected:true,neverRunnable:true}));
 console.log('PASS_LAB_CHECKPOINT_CHROMIUM',JSON.stringify({saved:{durability:original.saved.durability,
  bytes:original.saved.bytes},reloaded,protections,quarantinedCorruption:corrupted.corrupt.code,quota:{overrideActive:under.overrideActive,configuredBytes:under.quota,
  enforced:quotaEnforced,code:quota.result.code,pendingExport:quotaEnforced,
  previousGeneration:quota.unchanged},evicted:{code:vanished.code},
  cas:{initialOneWinner:true,sameBaseOneWinner:true,sameGenMutationRejected:true,omittedTokenRejected:true,
  preservedLosingExport:true,winnerSha256:recovered.sha256,advancedGeneration:recovered.generation},
  caveat:'CDP quota override may not enforce writes on this Chromium; IDB clearing simulates partition loss, not real OS pressure.',errors}));
 await ctx.close();
}finally{
 await browser?.close();
 if(server)await new Promise(done=>server.close(done));
}
