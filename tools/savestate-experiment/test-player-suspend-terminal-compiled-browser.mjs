/**
 * P0 #424 — Independent terminal equivalence of a physical one-use offline
 * player Resume against a fresh, unsuspended production PWA control.
 *
 * No diagnostic restore APIs, injected simulation ticks, posed hazards or
 * fake input tapes. Each context starts the same stock seed at a fixed wall
 * date; the only difference is the player's genuine Pause/Suspend/Resume.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {chromium} from 'playwright';

const root=resolve(process.argv[2]||'dist');
const maskArg=process.argv.find(x=>x.startsWith('--mask='));
const mask=maskArg?Number(maskArg.slice('--mask='.length)):1;
assert(Number.isSafeInteger(mask)&&mask>0&&mask<=0xffffffff,'invalid stock biome mask');
assert((await stat(resolve(root,'sw.js'))).isFile(),'compiled offline PWA required');
const seed='compiled-biome-mask';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
 '.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2',
 '.webmanifest':'application/manifest+json','.bin':'application/octet-stream'};
const errors=[],outbound=[];
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://local.invalid'),rel=url.pathname==='/'?'index.html':url.pathname.slice(1);
 if(!rel||rel.split('/').some(x=>!x||x==='..'||x==='.')||!resolve(root,rel).startsWith(root+sep)){
  res.writeHead(403).end();return;
 }
 try{
  const path=resolve(root,rel);
  if(!(await stat(path)).isFile())throw Error('not file');
  res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','Cache-Control':'no-store'}).end(await readFile(path));
 }catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const boot=async(context)=>{
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene'),null,{timeout:60000});
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
   !!navigator.serviceWorker.controller,null,{timeout:45000});
  return page;
 };
 const begin=async page=>{
  await page.evaluate(({seed,mask})=>window.__bbGame.scene.getScene('TitleScene').startRun(seed,mask),{seed,mask});
  await page.waitForFunction(()=>window.__bbGame?.scene.isActive('RunScene')&&
   window.__bbGame.scene.getScene('RunScene').simClock?.tick>=1,null,{timeout:30000}).catch(async(error)=>{
    console.error('RUN_START_DIAG',JSON.stringify(await page.evaluate(()=>{
     const g=window.__bbGame,r=g?.scene.getScene('RunScene');
     return {active:g?.scene.isActive('RunScene'),tick:r?.simClock?.tick,runId:r?.runId,
      crashed:r?.crashed,record:g?.registry.get('lastRecord'),
      scenes:g?.scene.scenes.map(s=>[s.sys.settings.key,s.sys.settings.status]),
      date:Date.now(),time:performance.now()};
    })));
    throw error;
   });
 };
 const results=async page=>{
  // Actual production end-of-run writes, including the deferred local replay
  // evidence. Never manufacture a completed tape by calling finish().
  await page.waitForFunction(()=>{
   const r=window.__bbGame?.registry,t=r?.get('lastGhostTape'),rec=r?.get('lastRecord');
   const s=r?.get('evidenceStatusByRun')?.get(t?.runId);
   return t?.runId&&rec?.id===t.runId&&s?.runId===t.runId&&s.ok===true&&
    s.detail==='combined'&&r.get('pwaEvidencePending')===0;
  },null,{timeout:180000});
  return page.evaluate(async()=>{
   const reg=window.__bbGame.registry,tape=reg.get('lastGhostTape');
   const record=reg.get('lastRecord');
   const status=reg.get('evidenceStatusByRun').get(tape.runId);
   const req=indexedDB.open('bitstream-replay-evidence',3);
   const evidence=await new Promise((resolve,reject)=>{
    req.onsuccess=()=>{
     const db=req.result,tx=db.transaction('bundles','readonly'),q=tx.objectStore('bundles').get(status.digest);
     q.onsuccess=()=>{
      try{resolve(JSON.parse(new TextDecoder().decode(q.result.bytes)));}
      catch(e){reject(e);}finally{db.close();}
     };
     q.onerror=()=>{reject(q.error);db.close();};
    };
    req.onerror=()=>reject(req.error);
   });
   return {tape:JSON.parse(JSON.stringify(tape)),record:JSON.parse(JSON.stringify(record)),
    evidence,status:JSON.parse(JSON.stringify(status))};
  });
 };
 const slot=async page=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('bb-single-use-suspend-v1',1);
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('slots','readonly'),q=tx.objectStore('slots').get('local-suspend');
   q.onsuccess=()=>{db.close();resolve(q.result?{status:q.result.status,
    runId:q.result.runId,tick:q.result.tick}:null);};
   q.onerror=()=>{db.close();reject(q.error);};
  };
  req.onerror=()=>reject(req.error);
 }));
 const clickGame=async(page,point)=>{assert(Number.isFinite(point.x)&&Number.isFinite(point.y));await page.mouse.click(point.x,point.y);};
 // Distinct contexts intentionally prevent a baseline run from touching the
 // saved player's IndexedDB, replay evidence or GhostLibrary.
 const controlCtx=await browser.newContext({serviceWorkers:'allow',viewport:{width:960,height:540}});
 // v2.30.0: upgrades default ON and START RUN then opens the Glitch Mod draft. These probes are about a STOCK run (no draft, no mod), so a fresh profile explicitly chooses upgrades off (set only when absent, so persistence checks are untouched).
 await controlCtx.addInitScript(()=>{try{if(!localStorage.getItem('bb.profile'))localStorage.setItem('bb.profile',JSON.stringify({v:1,upgradesChosen:true,upgradesEnabled:false}));}catch{}});
 await controlCtx.route('**/*',route=>{
  if(route.request().url().startsWith(origin+'/'))return route.continue();
  outbound.push(route.request().method()+':'+route.request().url());return route.abort();
 });
 const control=await boot(controlCtx);
 await begin(control);
 const baseline=await results(control);
 assert(baseline.tape.endTick>720,'stock baseline ends before a useful 537-tick save suffix');
 assert(baseline.evidence.checkpoints.length===baseline.tape.checkpoints.length,
  'control lacks full canonical checkpoint fingerprints');
 await controlCtx.close();

 const playerCtx=await browser.newContext({serviceWorkers:'allow',viewport:{width:960,height:540}});
 await playerCtx.addInitScript(()=>{try{if(!localStorage.getItem('bb.profile'))localStorage.setItem('bb.profile',JSON.stringify({v:1,upgradesChosen:true,upgradesEnabled:false}));}catch{}});
 await playerCtx.route('**/*',route=>{
  if(route.request().url().startsWith(origin+'/'))return route.continue();
  outbound.push(route.request().method()+':'+route.request().url());return route.abort();
 });
 const source=await boot(playerCtx);
 await begin(source);
 await source.waitForFunction(()=>window.__bbGame.scene.getScene('RunScene').simClock.tick>=180,null,{timeout:60000});
 const paused=await source.evaluate(()=>{
  const r=window.__bbGame.scene.getScene('RunScene');
  r.pauseRun();
  return {runId:r.runId,tick:r.simClock.tick,
   inputs:JSON.parse(JSON.stringify(r.ghostRecorder?.inputs||[])),
   checkpoints:JSON.parse(JSON.stringify(r.ghostRecorder?.checkpoints||[])),
   fingerprints:JSON.parse(JSON.stringify(r.ghostRecorder?.fingerprints||[]))};
 });
 assert(baseline.tape.inputs.length>=paused.inputs.length,'control has fewer input rows than source');
 assert.deepEqual(baseline.tape.inputs.slice(0,paused.inputs.length),paused.inputs,
  'control and source input prefixes differ before saving');
 assert.deepEqual(baseline.tape.checkpoints.slice(0,paused.checkpoints.length),paused.checkpoints,
  'control and source checkpoint prefixes differ before saving');
 assert(paused.tick+537<=baseline.tape.endTick,'not enough post-save suffix before genuine crash');
 await source.waitForFunction(()=>window.__bbGame.scene.isActive('PauseScene')&&
  window.__bbGame.scene.getScene('PauseScene')._menuOpening===false,null,{timeout:15000});
 const suspend=await source.evaluate(()=>{
  const g=window.__bbGame,p=g.scene.getScene('PauseScene');
  const i=p.menu.items.findIndex(row=>row.label==='SUSPEND RUN');
  if(i<0||!p.canSuspend)throw Error('real Pause has no available stock SUSPEND RUN');
  const z=p.menu.rows[i].zone,m=z.getWorldTransformMatrix(),pt=m.transformPoint(z.width/2,z.height/2);
  const rect=g.canvas.getBoundingClientRect();
  return {x:rect.x+pt.x*rect.width/g.scale.gameSize.width,
   y:rect.y+pt.y*rect.height/g.scale.gameSize.height};
 });
 await clickGame(source,suspend);
 await source.waitForFunction(()=>window.__bbGame.scene.isActive('TitleScene')&&
  window.__bbGame.scene.getScene('TitleScene')._suspendReady,null,{timeout:30000});
 const saved=await slot(source);
 assert(saved?.status==='ready'&&saved.runId===paused.runId&&saved.tick===paused.tick,
  'production one-use slot did not preserve source');
 await source.close();
 await playerCtx.setOffline(true);
 const resumed=await playerCtx.newPage();
 resumed.on('pageerror',e=>errors.push(e.message));
 await resumed.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
 await resumed.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  window.__bbGame.scene.getScene('TitleScene')._suspendReady&&
  !!navigator.serviceWorker.controller,null,{timeout:45000});
 await resumed.evaluate(()=>{
  window.__resumedEvents=[];
  window.__bbGame.events.on('bb:runStart',payload=>{
   if(payload?.resumed)window.__resumedEvents.push({
    runId:payload.runId,tick:window.__bbGame.scene.getScene('RunScene').simClock.tick});
  });
 });
 const resumePoint=await resumed.evaluate(()=>{
  const g=window.__bbGame,b=g.scene.getScene('TitleScene').suspendButton,
   m=b.getWorldTransformMatrix(),pt=m.transformPoint(b.w/2,b.h/2),rect=g.canvas.getBoundingClientRect();
  if(!b.visible||b.disabled||b.label.main.text!=='R RESUME SAVE')throw Error('offline one-use Resume unavailable');
  return {x:rect.x+pt.x*rect.width/g.scale.gameSize.width,
   y:rect.y+pt.y*rect.height/g.scale.gameSize.height};
 });
 await clickGame(resumed,resumePoint);
 await resumed.waitForFunction(()=>window.__bbGame?.scene.isActive('RunScene')&&
  window.__resumedEvents?.length===1,null,{timeout:30000});
 const started=await resumed.evaluate(()=>window.__resumedEvents[0]);
 assert.deepEqual(started,{runId:paused.runId,tick:paused.tick},'Resume changed source identity/tick');
 assert.equal(await slot(resumed),null,'Resume did not consume one-use slot');
 const actual=await results(resumed);
 // Independent human-style starts have different real wall-time IDs. Ignore
 // ONLY timestamp-derived envelope identity/ledger hashes, never causal fields.
 const comparableRecord=record=>{
  const {id,startedAt,endedAt,ledgerHash,...causal}=record;return causal;
 };
 const comparableTape=tape=>{
  const {runId,startedAt,endedAt,...causal}=tape;return causal;
 };
 assert.deepEqual(comparableRecord(actual.record),comparableRecord(baseline.record),
  'resumed terminal RunRecord gameplay fields diverged from uninterrupted control');
 assert.deepEqual(comparableTape(actual.tape),comparableTape(baseline.tape),
  'resumed terminal GhostTape causal fields diverged from uninterrupted control');
 assert.deepEqual(actual.evidence.checkpoints,baseline.evidence.checkpoints,
  'real resumed terminal causal fingerprints diverged from unsuspended stock control');
 for(const key of ['inputs','checkpoints','exact','claims'])
  assert.deepEqual(actual.evidence[key],baseline.evidence[key],
   'canonical evidence '+key+' diverged from control');
 assert.equal(actual.tape.endTick,baseline.tape.endTick);
 assert.equal(actual.tape.checkpoints.length,actual.evidence.checkpoints.length);
 assert.equal(actual.evidence.checkpoints.length>=6,true,'insufficient checkpoint suffix');
 assert.deepEqual(errors,[],'browser errors');
 assert(!outbound.some(x=>!x.startsWith('GET:')&&!x.startsWith('HEAD:')),
  'unauthorized outbound mutation');
 console.log('PASS_P0_424_PHYSICAL_OFFLINE_TERMINAL_EQUIVALENCE',JSON.stringify({
  mask,seed,sourceTick:paused.tick,terminalTick:actual.tape.endTick,
  suffixTicks:actual.tape.endTick-paused.tick,
  checkpointCount:actual.evidence.checkpoints.length,
  identity:actual.tape.runId,score:actual.record.score,distanceM:actual.record.distanceM,
  digest:actual.status.digest,offline:true,oneUseConsumed:true,
  matchedCausalRunRecord:true,matchedCausalGhostTape:true,matchedCausalEvidence:true,errors,outbound}));
 await playerCtx.close();
}finally{
 await browser?.close();
 await new Promise(done=>server.close(done));
}
