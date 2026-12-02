#!/usr/bin/env node
/** #424: two independent production-built PWA RunScenes, one uninterrupted,
 * the other physically suspended then restored offline from its one-use slot.
 * Only deterministic test-owned neutral controls are applied; all actual
 * physics, recorder, user-facing save, resume and terminal writers are live.
 * NO training, ranked origin proof or use of diagnostic restore shortcuts.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';

const root=resolve(process.argv[2]||'dist');
const K=Number(process.argv[3]||481);
assert([481,936].includes(K),'only pinned #424 terminal suffix boundaries 481 and 936');
assert((await stat(resolve(root,'sw.js'))).isFile(),'real installed-PWA service worker required');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
 '.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2',
 '.webmanifest':'application/manifest+json'};
const errors=[],outbound=[];
let server,browser;
// Dated practice seed pins the rule, without falsifying wall-clock UI timing.
const seed='daily-2026-01-01';
function capture(page){return page.evaluate(()=>{
 const g=window.__bbGame,r=g.scene.getScene('RunScene'),rec=r.ghostRecorder;
 return {runId:r.runId,tick:r.simClock.tick,crashed:r.crashed,
  score:r.score.getTotal(),distance:r.score.distanceM,
  fingerprints:rec?.fingerprints?.map(f=>({tick:f.tick,combined:f.combined,subsystems:f.subsystems}))||[],
  inputs:rec?.inputs,checkpoints:rec?.checkpoints,trace:rec?.trace,
  errorCount:rec?.fingerprintErrorCount??0};
});}
function bootOriginal(page){return page.evaluate(seed=>{
 const g=window.__bbGame;
 if(!g?.scene?.isActive('TitleScene'))throw Error('not on Title before original birth');
 g.loop.sleep();
 g.scene.getScene('TitleScene').startRun(seed,0);
 g.scene.stop('TitleScene');g.scene.start('RunScene');g.headlessStep(0,0);
 const r=g.scene.getScene('RunScene');
 if(!r.sys.isActive()||r.simClock.tick!==0||r.crashed||!r.ghostRecorder||
    r.tapePlayer||r.upgradeRun?.enabled||r.magnetsDrop||r.kodiaksOn||
    r.appliedBoosts?.length)throw Error('reference is not a real clean stock RunScene');
 r.inputRouter.poll=()=>({push:false,tilt:0,heli:0,tuck:false,hop:false,pressed:{}});
 window.__terminalFrameTime=0;
 window.__terminalStepTo=target=>{
  while(r.simClock.tick<target&&!r.crashed){
   window.__terminalFrameTime+=1000/120;
   g.headlessStep(window.__terminalFrameTime,1000/120);
  }
  return {tick:r.simClock.tick,crashed:r.crashed};
 };
 window.__terminalResult=()=>{
  const record=g.registry.get('lastRecord'),tape=g.registry.get('lastGhostTape');
  return {runId:r.runId,tick:r.simClock.tick,crashed:r.crashed,
   ledgerValid:!!record&&r.saveStore?.constructor?.computeLedgerHash(record)===record.ledgerHash,
   record:JSON.parse(JSON.stringify(record??null)),
   tape:JSON.parse(JSON.stringify(tape??null))};
 };
 return {runId:r.runId,tick:r.simClock.tick};
},seed);}
function stepTo(page,target){return page.evaluate(tick=>window.__terminalStepTo(tick),target);}
function result(page){return page.evaluate(()=>window.__terminalResult());}
const clickPoint=async(page,point)=>{
 assert(Number.isFinite(point?.x)&&Number.isFinite(point?.y),'missing physical UI target');
 await page.mouse.click(point.x,point.y);
};
const inspectSlot=async page=>page.evaluate(async()=>{
 const request=indexedDB.open('bb-single-use-suspend-v1',1);
 return await new Promise((resolve,reject)=>{
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('slots','readonly'),
    get=tx.objectStore('slots').get('local-suspend');
   get.onerror=()=>{db.close();reject(get.error);};
   get.onsuccess=()=>{
    const x=get.result;
    db.close();
    resolve(x?{status:x.status,tick:x.tick,runId:x.runId,size:x.bytes?.length}:null);
   };
  };
 });
});
function normalizedTerminal(v){
 const copy=JSON.parse(JSON.stringify(v));
 if(copy.record){delete copy.record.id;delete copy.record.startedAt;delete copy.record.endedAt;
  delete copy.record.runId;
  // Ledger hash includes the independent session identity and wall clock.
  // Recompute and validate each native ledger separately before stripping.
  delete copy.record.ledgerHash;}
 if(copy.tape){delete copy.tape.runId;delete copy.tape.startedAt;delete copy.tape.endedAt;
  delete copy.tape.id;}
 delete copy.runId;
 delete copy.ledgerValid;
 return copy;
}
try{
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://invalid').pathname,
   rel=path==='/'?'index.html':path.slice(1);
  if(!rel||rel.split('/').some(x=>!x||x==='.'||x==='..')){res.writeHead(403).end();return;}
  const p=resolve(root,rel);
  if(!p.startsWith(root+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(p)).isFile())throw Error('file absent');
   res.writeHead(200,{'Content-Type':mime[extname(p)]||'application/octet-stream',
    'Cache-Control':'no-store'}).end(await readFile(p));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const sourceContext=await browser.newContext({serviceWorkers:'allow',viewport:{width:960,height:540}});
 // v2.30.0: upgrades default ON and START RUN then opens the Glitch Mod draft. These probes are about a STOCK run (no draft, no mod), so a fresh profile explicitly chooses upgrades off (set only when absent, so persistence checks are untouched).
 await sourceContext.addInitScript(()=>{try{if(!localStorage.getItem('bb.profile'))localStorage.setItem('bb.profile',JSON.stringify({v:1,upgradesChosen:true,upgradesEnabled:false}));}catch{}});
 const referenceContext=await browser.newContext({serviceWorkers:'allow',viewport:{width:960,height:540}});
 await referenceContext.addInitScript(()=>{try{if(!localStorage.getItem('bb.profile'))localStorage.setItem('bb.profile',JSON.stringify({v:1,upgradesChosen:true,upgradesEnabled:false}));}catch{}});
 const watch=p=>p.on('pageerror',e=>errors.push(e.message));
 await sourceContext.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith(origin+'/'))return route.continue();
  outbound.push(route.request().method()+':'+url);return route.abort();
 });
 const p=await sourceContext.newPage();watch(p);
 await p.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene'),null,{timeout:60000});
 await p.evaluate(()=>navigator.serviceWorker.ready);
 await p.reload({waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  navigator.serviceWorker.controller,null,{timeout:30000});
 const ref=await referenceContext.newPage();watch(ref);
 await ref.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await ref.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene'),null,{timeout:60000});
 const sourceBoot=await bootOriginal(p),referenceBoot=await bootOriginal(ref);
 const sourceK=await stepTo(p,K),referenceK=await stepTo(ref,K);
 assert.deepEqual(sourceK,{tick:K,crashed:false});
 assert.deepEqual(referenceK,sourceK);
 assert.notEqual(sourceBoot.runId,referenceBoot.runId,
  'independent control run must have a distinct native identity');
 const sourceBefore=await capture(p),referenceBefore=await capture(ref);
 for(const k of ['tick','crashed','score','distance','fingerprints','inputs','checkpoints','trace','errorCount'])
  assert.deepEqual(sourceBefore[k],referenceBefore[k],'independent direct RunScene prefix divergence: '+k);
 console.log('PASS_COMPILED_INDEPENDENT_UNINTERRUPTED_PREFIX',JSON.stringify({
  K,sourceRun:sourceBoot.runId,referenceRun:referenceBoot.runId,
  checkpoints:sourceBefore.fingerprints.length,score:sourceBefore.score}));
 // Source now pauses using the real production scene, not direct savestate.
 const paused=await p.evaluate(()=>{
  const g=window.__bbGame,r=g.scene.getScene('RunScene'),t=window.__terminalFrameTime;
  r.pauseRun();g.headlessStep(t,0);
  // Re-enable REAL pointer dispatch during Pause: RunScene itself stays
  // paused, so the captured causal tick is unchanged.
  g.loop.wake();
  return {tick:r.simClock.tick,paused:g.scene.isPaused('RunScene'),
   pauseActive:g.scene.isActive('PauseScene'),
   notice:g.scene.getScene('PauseScene')?.suspendNotice?.main?.text??null};
 });
 assert(paused.paused&&paused.pauseActive&&paused.tick===K,'real paused source unavailable '+JSON.stringify(paused));
 const suspendPoint=await p.evaluate(()=>{
  const g=window.__bbGame,scene=g.scene.getScene('PauseScene');
  if(!scene.canSuspend)throw Error('stock run Suspend refused');
  const index=scene.menu.items.findIndex(x=>x.label==='SUSPEND RUN');
  if(index<0)throw Error('no SUSPEND RUN physical item');
  const z=scene.menu.rows[index].zone,m=z.getWorldTransformMatrix(),
   xy=m.transformPoint(z.width/2,z.height/2),rect=g.canvas.getBoundingClientRect();
  return {x:rect.x+xy.x*rect.width/g.scale.gameSize.width,
   y:rect.y+xy.y*rect.height/g.scale.gameSize.height};
 });
 await p.waitForTimeout(650);
 await clickPoint(p,suspendPoint);
 await p.waitForFunction(()=>window.__bbGame.scene.isActive('TitleScene')&&
  window.__bbGame.scene.getScene('TitleScene')._suspendReady===true,null,{timeout:10000});
 const slot=await inspectSlot(p);
 assert(slot?.status==='ready'&&slot.tick===K&&slot.runId===sourceBoot.runId&&slot.size>60000,
  'physical one-use Suspend missing '+JSON.stringify(slot));
 await p.close();
 await sourceContext.setOffline(true);
 const cold=await sourceContext.newPage();watch(cold);
 await cold.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
 await cold.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  navigator.serviceWorker.controller&&window.__bbGame.scene.getScene('TitleScene')._suspendReady,
 null,{timeout:30000});
 await cold.evaluate(()=>{
  window.__terminalResumeEvents=[];
  window.__bbGame.events.on('bb:runStart',e=>{
   if(!e?.resumed)return;
   const g=window.__bbGame,r=g.scene.getScene('RunScene');
   window.__terminalResumeEvents.push({runId:r.runId,tick:r.simClock.tick});
   g.loop.sleep();
   r.inputRouter.poll=()=>({push:false,tilt:0,heli:0,tuck:false,hop:false,pressed:{}});
   window.__terminalFrameTime=r.simClock.tick*1000/120;
   window.__terminalStepTo=target=>{
    while(r.simClock.tick<target&&!r.crashed){
     window.__terminalFrameTime+=1000/120;
     g.headlessStep(window.__terminalFrameTime,1000/120);
    }
    return {tick:r.simClock.tick,crashed:r.crashed};
   };
   window.__terminalResult=()=>{
    const record=g.registry.get('lastRecord'),tape=g.registry.get('lastGhostTape');
    return {runId:r.runId,tick:r.simClock.tick,crashed:r.crashed,
     ledgerValid:!!record&&r.saveStore?.constructor?.computeLedgerHash(record)===record.ledgerHash,
     record:JSON.parse(JSON.stringify(record??null)),
     tape:JSON.parse(JSON.stringify(tape??null))};
   };
   window.__terminalAtResume={
    runId:r.runId,tick:r.simClock.tick,
    fingerprints:r.ghostRecorder?.fingerprints?.map(f=>({
     tick:f.tick,combined:f.combined,subsystems:f.subsystems})),
    inputs:r.ghostRecorder?.inputs,checkpoints:r.ghostRecorder?.checkpoints,
    trace:r.ghostRecorder?.trace,
    errors:r.ghostRecorder?.fingerprintErrorCount};
  });
 });
 const resumePoint=await cold.evaluate(()=>{
  const g=window.__bbGame,b=g.scene.getScene('TitleScene').suspendButton,
   m=b.getWorldTransformMatrix(),xy=m.transformPoint(b.w/2,b.h/2),
   rect=g.canvas.getBoundingClientRect();
  if(!b.visible||b.disabled||b.label.main.text!=='R RESUME SAVE')
   throw Error('offline Resume button not available');
  return {x:rect.x+xy.x*rect.width/g.scale.gameSize.width,
   y:rect.y+xy.y*rect.height/g.scale.gameSize.height};
 });
 await clickPoint(cold,resumePoint);
 await cold.waitForFunction(()=>window.__bbGame?.scene.isActive('RunScene')&&
  window.__terminalResumeEvents?.length===1,null,{timeout:30000});
 const revived=await cold.evaluate(()=>({
  events:window.__terminalResumeEvents,at:window.__terminalAtResume}));
 assert.deepEqual(revived.events,[{runId:sourceBoot.runId,tick:K}]);
 assert.equal(revived.at?.errors,0);
 for(const k of ['fingerprints','inputs','checkpoints','trace'])
  assert.deepEqual(revived.at[k],sourceBefore[k],'offline native GhostTape prefix changed at '+k);
 assert.equal(await inspectSlot(cold),null,'slot not consumed exactly once');
 console.log('PASS_COMPILED_PHYSICAL_OFFLINE_ONE_USE_RESUME',JSON.stringify({
  K,slotBytes:slot.size,sourceRunId:sourceBoot.runId,
  nativePrefixFingerprintCount:revived.at.fingerprints.length}));
 const refStep=await stepTo(ref,2500),offStep=await stepTo(cold,2500);
 assert(refStep.crashed&&offStep.crashed,'both full original and resumed runs must naturally crash');
 assert.deepEqual(offStep,refStep,'original and resumed native fatal ticks disagree');
 const original=await result(ref),restored=await result(cold);
 assert(original.record&&original.tape&&restored.record&&restored.tape,
  'missing native terminal GhostTape/RunRecord');
 assert(original.ledgerValid&&restored.ledgerValid,
  'independent SaveStore ledger hash validation failed');
 assert.equal(original.tick,1991,
  'date-pinned real Matter practice course unexpected fatal tick; revalidate if simulation changes');
 assert.equal(original.record.score,385,'date-pinned stock score diverged');
 assert.equal(original.tape.endTick,1990,'native fatal GhostTape boundary changed');
 assert.equal(original.tape.checkpoints.length,16,
  'expected all native 120-tick causal checkpoints through tick 1920');
 for(const item of [original,restored]){
  assert.equal(item.record.id,item.tape.runId);
  assert.equal(item.record.id,item.runId);
  assert.equal(item.record.startedAt,item.tape.startedAt);
  assert.equal(item.record.endedAt,item.tape.endedAt);
 }
 console.log('TERMINAL_META',JSON.stringify({
  K,refTick:original.tick,resumedTick:restored.tick,
  originalRecordKeys:Object.keys(original.record),
  originalTapeKeys:Object.keys(original.tape),
  score:[original.record.score,restored.record.score]}));
 assert.deepEqual(normalizedTerminal(restored),normalizedTerminal(original),
  'one-use player resumed terminal GhostTape/RunRecord differs from independent uninterrupted game');
 assert.deepEqual(errors,[]);
 assert(!outbound.some(x=>!x.startsWith('GET:')&&!x.startsWith('HEAD:')),
  'unexpected outbound writes');
 console.log('PASS_COMPILED_UNINTERRUPTED_VS_OFFLINE_RESUMED_TERMINAL',JSON.stringify({
  K,terminalTick:original.tick,score:original.record.score,checkpointCount:original.tape.checkpoints?.length,
  originalRun:referenceBoot.runId,savedRun:sourceBoot.runId,
  identicalNormalizedNativeRecordAndTape:true,
  nativeOneUse:true,zeroBrowserErrors:true}));
 await sourceContext.close();await referenceContext.close();
}finally{
 await browser?.close();
 if(server)await new Promise(ok=>server.close(ok));
}
