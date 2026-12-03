/** #424: end-to-end production-minified Pages PWA, offline cold-reopen.
 * Real stock RunScene + physical Suspend and Resume pointers; no test
 * restore imports, no source-world handoff or simulated IDB claim.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';

const root=resolve(process.argv[2]||'dist');
const denyArg=process.argv.find(x=>x.startsWith('--deny='));
const deny=denyArg?.split('=')[1]||'';
const preexistingReady=process.argv.includes('--preexisting-ready');
const occupiedStock=process.argv.includes('--occupied-stock');
const contactMatter=process.argv.includes('--contact-matter');
const hazardEffect=process.argv.includes('--hazard-effect');
assert(!deny||['magnet','kodiak'].includes(deny),'unsupported denial scenario (upgraded and Glitch Mod runs are SUSPENDABLE: use --upgraded=nomod|mod)');
// v2.30.0 rule (owner decision): an UPGRADED run, with or without a drafted Glitch Mod, CAN Suspend and Resumes exactly. The run's ranks and
// mod are restored from the SAVE; a profile change between Suspend and Resume (a purchase / UPGRADE MODE off) must not alter the resumed run.
const upgradedArg=process.argv.find(x=>x.startsWith('--upgraded'));
const upgraded=upgradedArg?(upgradedArg.split('=')[1]||'mod'):'';
assert(!upgraded||['nomod','mod'].includes(upgraded),'--upgraded must be nomod or mod');
assert(!upgraded||!deny&&!preexistingReady&&!occupiedStock&&!contactMatter&&!hazardEffect,
 'upgraded resume probe runs on its own, without denial/slot/contact/hazard modes');
assert(!occupiedStock||preexistingReady&&!deny,'occupied stock requires a preexisting READY slot and no denial');
assert(!preexistingReady||occupiedStock||deny,'preexisting READY must be exercised against an existing-mode denial');
assert(!contactMatter||!preexistingReady&&!occupiedStock&&!deny,
 'contact Matter check requires an independent, eligible stock run');
assert(!hazardEffect||!contactMatter&&!preexistingReady&&!occupiedStock&&!deny,
 'hazard effect witness requires an independent stock run without other probe modes');
const seedArg=process.argv.find(x=>x.startsWith('--seed='));
const runSeed=seedArg?seedArg.slice(7):'compiled-biome-mask'; // the seed fixes the draft's three cards (GlitchMods.draftCards)
const maskArg=process.argv.find(x=>x.startsWith('--mask='));
const mask=maskArg?Number(maskArg.split('=')[1]):3;
assert(Number.isSafeInteger(mask)&&mask>0&&mask<=0xffffffff,'positive uint32 biome mask needed');
assert((await stat(resolve(root,'sw.js'))).isFile(),'compiled PWA worker required');
assert((await stat(resolve(root,'index.html'))).isFile(),'compiled game required');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
 '.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2',
 '.webmanifest':'application/manifest+json','.bin':'application/octet-stream'};
const errors=[],outbound=[],actions=[];
// v2.31.0 polish: Pause shows player-language failure text and logs the code as `[savestate] suspend failed: <code>`
// (it used to print `SUSPEND FAILED: SLOT OCCUPIED`). Keep the probe's intent by checking the logged code as well.
const failureCodes=[];
let browser,server;
const slotRead=async page=>page.evaluate(async()=>{
 const req=indexedDB.open('bb-single-use-suspend-v1',1);
 return new Promise((resolve,reject)=>{
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('slots','readonly'),get=tx.objectStore('slots').get('local-suspend');
   get.onsuccess=async()=>{
    try{
     const row=get.result;
     if(!row){resolve(null);return;}
     const bytes=Uint8Array.from(row.bytes);
     const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
     resolve({status:row.status,runId:row.runId,tick:row.tick,bytes:bytes.length,
      sha256:Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')});
    }catch(error){reject(error);}finally{db.close();}
   };
   get.onerror=()=>{reject(get.error);db.close();};
  };
  req.onerror=()=>reject(req.error);
 });
});
const center=async(page,get)=>page.evaluate(get);
const clickGame=async(page,point)=>{
 assert(point?.x>=0&&point?.y>=0,'bad pointer target');
 await page.mouse.click(point.x,point.y);
};
try{
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://local.invalid').pathname;
  const rel=path==='/'?'index.html':path.slice(1);
  if(!rel||rel.split('/').some(x=>!x||x==='.'||x==='..')){res.writeHead(403).end();return;}
  const target=resolve(root,rel);
  if(!target.startsWith(root+sep)){res.writeHead(403).end();return;}
  try{
   if(!(await stat(target)).isFile())throw Error('not file');
   res.writeHead(200,{'Content-Type':mime[extname(target)]||'application/octet-stream',
    'Cache-Control':'no-store'}).end(await readFile(target));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({serviceWorkers:'allow',viewport:{width:960,height:540}});
 // v2.30.0: upgrades default ON and START RUN then opens the Glitch Mod draft. These probes are about a STOCK run (no draft, no mod), so a fresh profile explicitly chooses upgrades off (set only when absent, so persistence checks are untouched).
 // The upgraded probe instead starts with UPGRADE MODE on and a purchased rank, so START RUN opens the real Glitch Mod draft.
 await context.addInitScript(up=>{try{if(!localStorage.getItem('bb.profile'))localStorage.setItem('bb.profile',JSON.stringify(up?{v:1,upgradesChosen:true,upgradesEnabled:true,upgrades:{speed:1,hop:2}}:{v:1,upgradesChosen:true,upgradesEnabled:false}));}catch{}},!!upgraded);
 // Read-only witness of every run constant the saved loadout must reproduce (ranks, mod, composed effects, flags, header).
 await context.addInitScript(()=>{
  window.__suspendLoadoutProbe=()=>{
   const r=window.__bbGame?.scene?.getScene('RunScene');
   if(!r?.score)return null;
   return JSON.parse(JSON.stringify({upgradeRun:r.upgradeRun,glitchModId:r.glitchModId,modded:r.modded,
    upgradeFx:r.upgradeFx,scoreOptions:r.score.options,overclock:r.overclock,magnetMs:r.magnetMs,magnetId:r.magnetId,
    bsodAccel:r.bsod?.accelerationPxS2,header:{upgradeRanks:r.ghostRecorder?.header?.upgradeRanks??null,
     glitchMod:r.ghostRecorder?.header?.glitchMod??null}}));
  };
 });
 // Independent read-only Matter witness on BOTH PWA pages. It observes the
 // actual active contact cache; no manual simulation step, snapshot edit or
 // synthetic collision is allowed. Resume event is sampled at its source tick
 // before the new scene gets its next physical update.
 if(contactMatter||hazardEffect)await context.addInitScript(()=>{
  // Read-only canonical recorder witness, copied before production Pause.
  // The same function runs in the freshly offline-booted PWA.
  window.__suspendRecorderProbe=()=>{
   const r=window.__bbGame?.scene?.getScene('RunScene'),rec=r?.ghostRecorder;
   if(!rec)return null;
   return JSON.parse(JSON.stringify({runId:r.runId,tick:r.simClock.tick,
    header:rec.header,inputs:rec.inputs,checkpoints:rec.checkpoints,
    fingerprints:rec.fingerprints,trace:rec.trace,
    lastTick:rec.lastTick,lastInputTick:rec._lastTick,lastInput:rec._last,
    fingerprintErrorCount:rec.fingerprintErrorCount,fingerprintErrors:rec.fingerprintErrors}));
  };
  window.__suspendContactProbe=()=>{
   const run=window.__bbGame?.scene?.getScene('RunScene');
   if(!run?.sled?.body||!run.matter?.world?.engine?.pairs)return null;
   const sled=run.sled.body;
   const all=run.matter.world.engine.pairs.list;
   const active=all.filter(p=>p.isActive&&p.contactCount>0&&!p.isSensor);
   const contacts=active.filter(p=>p.collision?.parentA===sled||p.collision?.parentB===sled);
   const pairStamp=p=>({id:p.id,contacts:p.contactCount,
    depth:p.collision?.depth??null,separation:p.separation,
    normal:[p.collision?.normal?.x??null,p.collision?.normal?.y??null]});
   return {tick:run.simClock?.tick,runId:run.runId,crashed:run.crashed,
    terrainActive:run.mesh?.chunks?.size??null,activePairCount:active.length,
    sledContactCount:contacts.length,
    sledContacts:contacts.map(pairStamp).sort((a,b)=>a.id.localeCompare(b.id)),
    sled:{x:sled.position.x,y:sled.position.y,angle:sled.angle,
     vx:sled.velocity.x,vy:sled.velocity.y,angularVelocity:sled.angularVelocity}};
  };
  window.__suspendHazardProbe=()=>{
   const run=window.__bbGame?.scene?.getScene('RunScene');
   if(!run?.sled?.body||!run.simClock)return null;
   const hits=Array.from(run.hazards?.values?.()||[]).flat()
    .filter(h=>h.hit===true).map(h=>({id:h.def?.id||null,spawnX:h.spawn?.x??null,
     x:h.cx??null,y:h.cy??null})).sort((a,b)=>a.x-b.x);
   return {tick:run.simClock.tick,runId:run.runId,crashed:run.crashed,
    slowMs:run.slowMs,slowFactor:run.slowFactor,scrambleMs:run.scrambleMs,
    blindMs:run.blindMs,blindTotalMs:run.blindTotalMs,blindVis:run.blindVis,
    hits,originHit:window.__sourceHazardHit||null,
    sled:{x:run.sled.body.position.x,y:run.sled.body.position.y,
     vx:run.sled.body.velocity.x,vy:run.sled.body.velocity.y}};
  };
 });
 await context.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith(origin+'/'))return route.continue();
  outbound.push(route.request().method()+':'+url);
  return route.abort();
 });
 const watch=p=>{p.on('pageerror',error=>errors.push(String(error.message)));
   p.on('console',m=>{const k=/^\[savestate\] suspend failed: (.+)$/.exec(m.text());if(k)failureCodes.push(k[1]);});};
 const p=await context.newPage();watch(p);
 await p.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene'),null,{timeout:60000});
 await p.evaluate(()=>navigator.serviceWorker.ready);
 await p.reload({waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  navigator.serviceWorker.controller,null,{timeout:30000});
 const installed=await p.evaluate(async()=>({
  controller:!!navigator.serviceWorker.controller,registration:!!(await navigator.serviceWorker.getRegistration()),
  shells:(await caches.keys()).filter(k=>k.startsWith('bitstream-shell-v1-')),
 }));
 assert(installed.controller&&installed.registration&&installed.shells.length>=1,'not installed offline PWA');

 // A real stock RunScene first creates an occupied READY slot via a physical
 // Suspend click. Subsequent runs must not silently erase, claim or replace it.
 let originalReady=null;
 if(preexistingReady){
  await p.evaluate(()=>window.__bbGame.scene.getScene('TitleScene').startRun('occupied-slot-original',0));
  await p.waitForFunction(()=>window.__bbGame.scene.isActive('RunScene')&&
   window.__bbGame.scene.getScene('RunScene').simClock?.tick>=180,null,{timeout:80000});
  await p.evaluate(()=>window.__bbGame.scene.getScene('RunScene').pauseRun());
  await p.waitForFunction(()=>window.__bbGame.scene.isActive('PauseScene'),null,{timeout:20000});
  await p.waitForTimeout(650);
  const sourcePoint=await p.evaluate(()=>{
   const g=window.__bbGame,pause=g.scene.getScene('PauseScene');
   if(!pause.canSuspend)throw Error('original stock run cannot Suspend');
   const i=pause.menu.items.findIndex(row=>row.label==='SUSPEND RUN');
   const zone=pause.menu.rows[i].zone,m=zone.getWorldTransformMatrix(),point=m.transformPoint(zone.width/2,zone.height/2);
   const rect=g.canvas.getBoundingClientRect();
   return {x:rect.x+point.x*rect.width/g.scale.gameSize.width,
    y:rect.y+point.y*rect.height/g.scale.gameSize.height};
  });
  await clickGame(p,sourcePoint);actions.push('physical-original-stock-suspend');
  await p.waitForFunction(()=>window.__bbGame.scene.isActive('TitleScene')&&
   window.__bbGame.scene.getScene('TitleScene')._suspendReady===true,null,{timeout:30000});
  originalReady=await slotRead(p);
  assert(originalReady?.status==='ready'&&originalReady.runId&&originalReady.tick>=180&&
   originalReady.bytes>60000&&originalReady.sha256?.length===64,
   'original stock READY missing '+JSON.stringify(originalReady));
 }
 await p.evaluate(({mask,deny,seed})=>{
  const g=window.__bbGame,reg=g.registry,prof={...(reg.get('profile')||{})};
  if(deny==='magnet')Object.assign(prof,{level:5});
  if(deny==='kodiak')Object.assign(prof,{level:999});
  if(deny)reg.set('profile',prof);
  g.scene.getScene('TitleScene').startRun(seed,mask);
 },{mask,deny,seed:runSeed});
 let sourceLoadout=null;
 if(upgraded){
  // The REAL pre-run draft: START RUN opens it for an upgraded profile. Press a card key (or Esc = NO MOD) like a player.
  await p.waitForFunction(()=>window.__bbGame.scene.isActive('ModDraftScene')&&
   !window.__bbGame.scene.isActive('RunScene'),null,{timeout:60000});
  await p.waitForTimeout(400); // past the draft's input grace
  await p.keyboard.press(upgraded==='mod'?'1':'Escape');actions.push('draft-'+(upgraded==='mod'?'card-1':'no-mod'));
 }
 await p.waitForFunction(()=>window.__bbGame.scene.isActive('RunScene')&&
  window.__bbGame.scene.getScene('RunScene').simClock?.tick>=180,null,{timeout:80000});
 if(upgraded){
  sourceLoadout=await p.evaluate(()=>window.__suspendLoadoutProbe());
  assert(sourceLoadout?.upgradeRun?.enabled===true&&sourceLoadout.upgradeRun.ranks.speed===1&&sourceLoadout.upgradeRun.ranks.hop===2&&
   sourceLoadout.modded===true&&sourceLoadout.header.upgradeRanks?.speed===1&&
   (upgraded==='mod'?typeof sourceLoadout.glitchModId==='string'&&sourceLoadout.header.glitchMod===sourceLoadout.glitchModId
    :sourceLoadout.glitchModId===null&&sourceLoadout.header.glitchMod===null),
   'upgraded source run did not carry its ranks/mod '+JSON.stringify(sourceLoadout));
 }
 if(hazardEffect)await p.evaluate(()=>{
  const g=window.__bbGame;
  g.events.on('bb:hazardHit',payload=>{
   const r=g.scene.getScene('RunScene');
   if(!r.crashed&&payload?.effect!=='crash'&&!window.__sourceHazardHit)
    window.__sourceHazardHit={tick:r.simClock.tick,id:payload.hazardId,
     effect:payload.effect,durationMs:payload.durationMs};
  });
 });
 let hazardSource=null,contactSource=null,recorderSource=null;
 if(contactMatter){
  await p.waitForFunction(()=>{
   const run=window.__bbGame?.scene?.getScene('RunScene');
   if(!run||run.simClock.tick<180||run.crashed)return false;
   const witness=window.__suspendContactProbe?.();
   if(!witness?.sledContactCount)return false;
   window.__sourceContactAtPause=witness;
   window.__sourceRecorderAtPause=window.__suspendRecorderProbe();
   run.pauseRun();
   return true;
  },null,{timeout:80000,polling:'raf'});
  contactSource=await p.evaluate(()=>window.__sourceContactAtPause);
  recorderSource=await p.evaluate(()=>window.__sourceRecorderAtPause);
  assert(recorderSource?.tick===contactSource?.tick&&
   recorderSource.lastTick===contactSource.tick&&
   recorderSource.fingerprintErrorCount===0,'real source recorder prefix invalid');
  assert(contactSource?.sledContactCount>0&&contactSource.activePairCount>0&&
   !contactSource.crashed&&contactSource.tick>=180,'real contact-positive stock source missing');
 } else if(hazardEffect){
  await p.waitForFunction(()=>{
   const run=window.__bbGame?.scene?.getScene('RunScene');
   if(!run||run.crashed||!window.__sourceHazardHit)return false;
   const snap=window.__suspendHazardProbe?.();
   if(!snap||snap.slowMs<=0||snap.originHit.effect!=='slow'||
    !snap.hits.some(h=>h.id===snap.originHit.id))return false;
   window.__sourceHazardAtPause=snap;
   window.__sourceRecorderAtPause=window.__suspendRecorderProbe();
   run.pauseRun();
   return true;
  },null,{timeout:80000,polling:'raf'});
  hazardSource=await p.evaluate(()=>window.__sourceHazardAtPause);
  recorderSource=await p.evaluate(()=>window.__sourceRecorderAtPause);
  assert(recorderSource?.tick===hazardSource?.tick&&
   recorderSource.lastTick===hazardSource.tick&&
   recorderSource.fingerprintErrorCount===0,
   'hazard-hit source had an incomplete native GhostRecorder');
  assert(hazardSource?.slowMs>0&&hazardSource?.slowMs<=900&&
   hazardSource?.slowFactor===0.7&&hazardSource?.originHit?.id==='groomerCat'&&
   hazardSource?.originHit?.effect==='slow'&&hazardSource?.originHit?.durationMs===900&&
   hazardSource?.hits.some(h=>h.id===hazardSource.originHit.id&&h.spawnX===2895),
   'no real expected Groomer Cat 900ms slowdown contact before Suspend');
 } else await p.evaluate(()=>window.__bbGame.scene.getScene('RunScene').pauseRun());
 await p.waitForFunction(()=>window.__bbGame.scene.isActive('PauseScene'),null,{timeout:20000});
 // The source's run constants AND mutable mod state (Overclock tier / idle timer, magnet timer) at the paused tick: Resume must reproduce all.
 if(upgraded)sourceLoadout=await p.evaluate(()=>window.__suspendLoadoutProbe());
 if(deny){
  const evidence=await p.evaluate(()=>{
   const g=window.__bbGame,r=g.scene.getScene('RunScene'),pause=g.scene.getScene('PauseScene');
   return {runId:r.runId,tick:r.simClock.tick,mask:r.biomeMask,
    magnet:r.magnetsDrop,kodiak:r.kodiaksOn,
    paused:g.scene.isPaused('RunScene'),canSuspend:pause.canSuspend,
    suspendRows:pause.menu.items.filter(x=>x.label==='SUSPEND RUN').length,
    resumeRows:pause.menu.items.filter(x=>x.label==='RESUME').length,
    suspendNotice:pause.suspendNotice?.main?.text};
  });
  assert(evidence[deny]===true,'nonstock scenario failed '+JSON.stringify(evidence));
  assert(evidence.paused&&!evidence.canSuspend&&evidence.suspendRows===0&&evidence.resumeRows===1,
   'unsafe nonstock suspend affordance '+JSON.stringify(evidence));
  const reason={magnet:"CAN'T SUSPEND WITH MAGNETS ON",kodiak:"CAN'T SUSPEND WITH KODIAKS ON"}[deny];
  assert(evidence.suspendNotice===reason,
   'Pause did not explain unavailable save '+JSON.stringify(evidence));
  assert.deepEqual(await slotRead(p),originalReady,
   'unsupported run changed existing READY slot (or created phantom slot)');
  // Reopening the installed PWA must not turn the old slot into a bad/new run.
  if(preexistingReady){
   await p.reload({waitUntil:'domcontentloaded'});
   await p.waitForFunction(()=>window.__bbGame.scene.isActive('TitleScene')&&
    window.__bbGame.scene.getScene('TitleScene')._suspendReady===true,null,{timeout:30000});
   assert.deepEqual(await slotRead(p),originalReady,'old READY lost on cold Title reopen');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS_COMPILED_PWA_SUSPEND_DENIAL',JSON.stringify({deny,evidence,
   originalReady,preexistingPreserved:preexistingReady,noPhantomSlot:!preexistingReady,errors,outbound}));
  await context.close();
 } else if(occupiedStock){
  await p.waitForTimeout(650);
  const before=await p.evaluate(()=>{
   const g=window.__bbGame,r=g.scene.getScene('RunScene'),pause=g.scene.getScene('PauseScene');
   const i=pause.menu.items.findIndex(row=>row.label==='SUSPEND RUN');
   if(i<0||!pause.canSuspend)throw Error('second stock source not Suspend-eligible');
   const zone=pause.menu.rows[i].zone,m=zone.getWorldTransformMatrix(),pt=m.transformPoint(zone.width/2,zone.height/2),rect=g.canvas.getBoundingClientRect();
   return {runId:r.runId,tick:r.simClock.tick,paused:g.scene.isPaused('RunScene'),
    point:{x:rect.x+pt.x*rect.width/g.scale.gameSize.width,
     y:rect.y+pt.y*rect.height/g.scale.gameSize.height}};
  });
  assert(before.paused&&before.runId!==originalReady.runId,'second stock source invalid');
  await clickGame(p,before.point);actions.push('physical-occupied-stock-suspend');
  await p.waitForFunction(()=>{
   const g=window.__bbGame,pause=g.scene.getScene('PauseScene');
   return g.scene.isActive('PauseScene')&&pause.suspendStatus?.main?.text==="COULDN'T SAVE. TRY AGAIN";
  },null,{timeout:30000});
  const denied=await p.evaluate(()=>{
   const g=window.__bbGame,pause=g.scene.getScene('PauseScene'),r=g.scene.getScene('RunScene');
   return {pauseSceneActive:g.scene.isActive('PauseScene'),paused:g.scene.isPaused('RunScene'),
    runId:r.runId,tick:r.simClock.tick,leaving:pause.leaving,status:pause.suspendStatus.main.text};
  });
  assert.equal(failureCodes.at(-1),'slot-occupied','occupied-slot refusal must be the slot-occupied failure');
  assert(denied.pauseSceneActive&&denied.paused&&!denied.leaving&&denied.runId===before.runId&&
   denied.tick===before.tick,'occupied slot damaged second paused source '+JSON.stringify(denied));
  assert.deepEqual(await slotRead(p),originalReady,'occupied stock overwritten original READY');
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
   window.__bbGame.scene.getScene('TitleScene')._suspendReady===true,null,{timeout:60000});
  assert.deepEqual(await slotRead(p),originalReady,'occupied stock lost READY after reload');
  // The preserved source is not merely a matching hash: it must still
  // complete the original one-use player Resume after the rejected save.
  await p.evaluate(()=>{
   window.__occupiedResumeEvents=[];
   const g=window.__bbGame;
   g.events.on('bb:runStart',event=>{
    if(event?.resumed)window.__occupiedResumeEvents.push({runId:event.runId,
     tick:g.scene.getScene('RunScene').simClock.tick});
   });
  });
  const resumePoint=await p.evaluate(()=>{
   const g=window.__bbGame,b=g.scene.getScene('TitleScene').suspendButton,
    m=b.getWorldTransformMatrix(),pt=m.transformPoint(b.w/2,b.h/2),rect=g.canvas.getBoundingClientRect();
   if(!b.visible||b.disabled||b.label.main.text!=='R RESUME SAVE')
    throw Error('occupied original not offered for Resume');
   return {x:rect.x+pt.x*rect.width/g.scale.gameSize.width,
    y:rect.y+pt.y*rect.height/g.scale.gameSize.height};
  });
  await clickGame(p,resumePoint);actions.push('physical-original-resume-after-denial');
  await p.waitForFunction(()=>window.__bbGame.scene.isActive('RunScene')&&
   !window.__bbGame.scene.isActive('TitleScene'),null,{timeout:30000});
  const resume=await p.evaluate(()=>({
   runId:window.__bbGame.scene.getScene('RunScene').runId,
   events:window.__occupiedResumeEvents,
  }));
  assert(resume.runId===originalReady.runId&&resume.events.length===1&&
   resume.events[0].runId===originalReady.runId&&resume.events[0].tick===originalReady.tick,
   'original READY did not resume exact source run after occupied-slot denial '+JSON.stringify(resume));
  assert.equal(await slotRead(p),null,'one-use original slot was not consumed on resume');
  assert.deepEqual(errors,[]);
  console.log('PASS_COMPILED_PWA_OCCUPIED_STOCK_SUSPEND_REFUSAL',JSON.stringify({
   installed,originalReady,before,denied,resume,originalPreservedOnReload:true,actions,errors,outbound}));
  await context.close();
 } else {

 // Scene transition has a 260ms CRT animation. Wait for its hit zone to
 // settle before computing the pointer position from the actual native matrix.
 await p.waitForTimeout(650);
 const before=await p.evaluate(()=>{
  const g=window.__bbGame,r=g.scene.getScene('RunScene'),pause=g.scene.getScene('PauseScene');
  const i=pause.menu.items.findIndex(row=>row.label==='SUSPEND RUN');
  if(i<0)throw Error('no player Suspend item');
  const zone=pause.menu.rows[i].zone,m=zone.getWorldTransformMatrix();
  const point=m.transformPoint(zone.width/2,zone.height/2);
  const rect=g.canvas.getBoundingClientRect();
  return {runId:r.runId,tick:r.simClock.tick,biomeMask:r.biomeMask,buttonIndex:i,
   point:{x:rect.x+point.x*rect.width/g.scale.gameSize.width,
    y:rect.y+point.y*rect.height/g.scale.gameSize.height}};
 });
 await clickGame(p,before.point);actions.push('physical-suspend');
 await p.waitForFunction(()=>window.__bbGame.scene.isActive('TitleScene')&&
  !window.__bbGame.scene.isActive('RunScene')&&
  window.__bbGame.scene.getScene('TitleScene')._suspendReady===true,null,{timeout:30000});
 assert.equal(before.biomeMask,mask,'source biome mask not applied');
 const saved=await slotRead(p);
 assert(saved?.status==='ready'&&saved.runId===before.runId&&saved.tick===before.tick
  &&saved.bytes>60000,'durable native suspend slot missing');
 await p.close();actions.push('source-page-closed');
 await context.setOffline(true);
 const cold=await context.newPage();watch(cold);
 await cold.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
 await cold.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  navigator.serviceWorker.controller&&window.__bbGame.scene.getScene('TitleScene')._suspendReady,
 null,{timeout:30000});
 actions.push('cold-offline-title');
 await cold.evaluate(({contactMatter,hazardEffect})=>{
  window.__offlineResumeEvents=[];
  if(hazardEffect){
   window.__offlineHazardEvents=[];
   window.__bbGame.events.on('bb:hazardHit',payload=>{
    const run=window.__bbGame.scene.getScene('RunScene');
    window.__offlineHazardEvents.push({tick:run.simClock?.tick??null,
     id:payload?.hazardId||null,effect:payload?.effect||null});
   });
  }
  window.__bbGame.events.on('bb:runStart',payload=>{
   if(payload?.resumed){
    const r=window.__bbGame.scene.getScene('RunScene');
    window.__offlineResumeEvents.push({runId:payload.runId,tick:r.simClock.tick,loadout:window.__suspendLoadoutProbe(),
     ...(contactMatter?{contact:window.__suspendContactProbe()}:{}),
     ...(hazardEffect?{hazard:window.__suspendHazardProbe()}:{}),
     ...((contactMatter||hazardEffect)?{recorder:window.__suspendRecorderProbe()}:{}),
    });
   }
  });
 },{contactMatter,hazardEffect});
 if(upgraded){
  // The player changes their profile between Suspend and Resume: UPGRADE MODE off, other ranks, a new bank.
  // The resumed run must keep the SAVED ranks and Glitch Mod (never the live profile or registry).
  await cold.evaluate(()=>{
   const g=window.__bbGame,prof={...(g.registry.get('profile')||{}),upgradesEnabled:false,upgrades:{speed:5,flip:3},bank:123456};
   g.registry.set('profile',prof);
   try{localStorage.setItem('bb.profile',JSON.stringify(prof));}catch{}
  });
  actions.push('profile-changed-before-resume');
 }
 const resumePoint=await cold.evaluate(()=>{
  const g=window.__bbGame,b=g.scene.getScene('TitleScene').suspendButton,
   m=b.getWorldTransformMatrix(),pt=m.transformPoint(b.w/2,b.h/2),
   rect=g.canvas.getBoundingClientRect();
  if(b.label.main.text!=='R RESUME SAVE'||!b.visible||b.disabled)
   throw Error('offline Resume unavailable');
  return {x:rect.x+pt.x*rect.width/g.scale.gameSize.width,
   y:rect.y+pt.y*rect.height/g.scale.gameSize.height};
 });
 await clickGame(cold,resumePoint);actions.push('physical-offline-resume');
 await cold.waitForFunction(()=>window.__bbGame?.scene.isActive('RunScene')&&
  !window.__bbGame.scene.isActive('TitleScene'),null,{timeout:30000});
 const resumed=await cold.evaluate(()=>({
  runId:window.__bbGame.scene.getScene('RunScene').runId,
  biomeMask:window.__bbGame.scene.getScene('RunScene').biomeMask,
  tick:window.__bbGame.scene.getScene('RunScene').simClock.tick,
  events:window.__offlineResumeEvents,
  controller:!!navigator.serviceWorker.controller,
 }));
 const finalSlot=await slotRead(cold);
 let postResume=null;
 if(upgraded){
  const restored=resumed.events[0]?.loadout;
  assert.deepEqual(restored,sourceLoadout,'resumed run did not reproduce the SAVED ranks / Glitch Mod / effects / flags');
  assert(restored.upgradeRun.ranks.speed===1&&restored.modded===true,'profile change leaked into the resumed run '+JSON.stringify(restored));
  // The resumed run keeps going from the restored world with its original (modded) recorder alive.
  await cold.waitForFunction(t=>{
   const r=window.__bbGame?.scene?.getScene('RunScene');
   return r?.crashed||r?.simClock?.tick>=t+60;
  },before.tick,{timeout:30000});
  postResume=await cold.evaluate(()=>({loadout:window.__suspendLoadoutProbe(),
   tick:window.__bbGame.scene.getScene('RunScene').simClock.tick}));
  // After 60 more ticks the mutable mod state (Overclock timers, magnet countdown) has legitimately moved; the run constants must not.
  const constants=({overclock,magnetMs,...rest})=>({...rest,decayMul:overclock?.decayMul});
  assert.deepEqual(constants(postResume.loadout),constants(sourceLoadout),'run constants drifted after Resume');
 }
 if(hazardEffect){
  assert.equal(hazardSource.tick,before.tick,'hazard witness tick must match saved source');
  // sourceHazardHit is telemetry only, and is NOT part of the native RunScene.
  // Compare only the actual source world and authoritatively restored state.
  const restored=resumed.events[0]?.hazard;
  assert(restored,'missing hazard-state witness at exact restored RUN_START');
  assert.deepEqual({...restored,originHit:null},{...hazardSource,originHit:null},
   'original actual hazard, effect timer and sled motion did not restore');
  assert.deepEqual(resumed.events[0]?.recorder,recorderSource,
   'hazard-hit GhostRecorder full original prefix changed across offline one-use Resume');
  await cold.waitForFunction(tick=>{
   const r=window.__bbGame?.scene?.getScene('RunScene');
   return r?.crashed||r?.simClock?.tick>=tick+120;
  },before.tick,{timeout:30000});
  postResume=await cold.evaluate(()=>{
   const r=window.__bbGame.scene.getScene('RunScene');
   return {tick:r.simClock.tick,runId:r.runId,crashed:r.crashed,
    slowMs:r.slowMs,recorderTick:r.ghostRecorder?.lastTick??null,
    recorderErrors:r.ghostRecorder?.fingerprintErrorCount??null,
    recorder:window.__suspendRecorderProbe()};
  });
  const recorder=postResume.recorder;
  assert(recorder?.runId===recorderSource.runId&&
   recorder.lastTick===postResume.tick&&recorder.fingerprintErrorCount===0,
   'resumed hazard-hit recorder identity or tick invalid');
  for(const name of ['inputs','checkpoints','fingerprints','trace']){
   assert(recorder[name].length>=recorderSource[name].length,
    'resumed hazard-hit GhostRecorder truncated '+name);
   assert.deepEqual(recorder[name].slice(0,recorderSource[name].length),recorderSource[name],
    'resumed hazard-hit GhostRecorder changed original '+name+' prefix');
  }
  assert(recorder.fingerprints.every(f=>f.combined&&Number.isSafeInteger(f.tick))&&
   recorder.fingerprints.every((f,i)=>i===0||f.tick>recorder.fingerprints[i-1].tick),
   'hazard-hit continuation recorder has invalid or out-of-order fingerprints');
  const replayedHits=await cold.evaluate(()=>window.__offlineHazardEvents);
  assert.deepEqual(replayedHits,[],
   'already-hit pre-suspend Groomer Cat was erroneously triggered again after Resume');
  assert(postResume.tick>=before.tick+120&&!postResume.crashed&&
   postResume.runId===before.runId&&postResume.recorderTick===postResume.tick&&
   postResume.recorderErrors===0&&postResume.slowMs===0,
   'hazard effect not deterministically expired after offline Resume '+JSON.stringify(postResume));
 }
 if(contactMatter){
  assert.equal(contactSource.tick,before.tick,'contact witness tick changed before physical Suspend');
  assert.deepEqual(resumed.events[0]?.contact,contactSource,
   'real contact/pose/velocity cache changed during offline native one-use restore');
  assert.deepEqual(resumed.events[0]?.recorder,recorderSource,
   'original GhostRecorder header/inputs/checkpoints/fingerprints/trace changed across player one-use restore');
  // The restored Matter cache also has to survive real physics advancement;
  // an exact stationary snapshot is insufficient to claim a useful Resume.
  await cold.waitForFunction(sourceTick=>{
   const run=window.__bbGame?.scene?.getScene('RunScene');
   return run?.crashed||run?.simClock?.tick>=sourceTick+120;
  },before.tick,{timeout:20000});
  postResume=await cold.evaluate(()=>{
   const r=window.__bbGame.scene.getScene('RunScene');
   return {runId:r.runId,tick:r.simClock.tick,crashed:r.crashed,
    recorderTick:r.ghostRecorder?.lastTick??null,
    recorderErrors:r.ghostRecorder?.fingerprintErrorCount??null,
    x:r.sled?.body?.position?.x??null,y:r.sled?.body?.position?.y??null,
    activeScene:window.__bbGame.scene.isActive('RunScene'),
    recorder:window.__suspendRecorderProbe()};
  });
  const rec=postResume.recorder;
  assert(rec?.lastTick===postResume.tick&&rec.fingerprintErrorCount===0&&
   rec.runId===recorderSource.runId&&
   rec.inputs.length>=recorderSource.inputs.length&&
   rec.checkpoints.length>=recorderSource.checkpoints.length&&
   rec.fingerprints.length>=recorderSource.fingerprints.length,
   'continued recorder truncated or changed identity');
  for(const name of ['inputs','checkpoints','fingerprints','trace'])
   assert.deepEqual(rec[name].slice(0,recorderSource[name].length),recorderSource[name],
    'continued recorder changed original '+name+' prefix');
  assert(rec.fingerprints.every(f=>f.combined&&Number.isSafeInteger(f.tick))&&
   rec.fingerprints.every((f,i)=>i===0||f.tick>rec.fingerprints[i-1].tick),
   'resumed recorder has invalid or out-of-order causal fingerprints');
  assert(postResume.activeScene&&!postResume.crashed&&
   postResume.runId===before.runId&&postResume.tick>=before.tick+120&&
   postResume.recorderTick===postResume.tick&&
   postResume.recorderErrors===0&&Number.isFinite(postResume.x)&&Number.isFinite(postResume.y),
   'contact-positive saved run failed to advance 120 real Matter ticks '+JSON.stringify(postResume));
 }
 assert(resumed.runId===before.runId&&resumed.tick>=before.tick&&
  resumed.events.length===1&&resumed.events[0].runId===before.runId&&
  resumed.events[0].tick===before.tick&&resumed.biomeMask===before.biomeMask&&resumed.controller&&finalSlot===null,
  'offline one-use native resume wrong '+JSON.stringify({before,resumed,finalSlot}));
 const q=await context.newPage();watch(q);
 await q.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await q.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  window.__bbGame.scene.getScene('TitleScene')._suspendStatus==='empty',null,{timeout:30000});
 assert.equal(await slotRead(q),null,'competing tab observed spent save');
 actions.push('offline-reopen-empty');
 assert.deepEqual(errors,[]);
 assert(!outbound.some(x=>!x.startsWith('GET:')&&!x.startsWith('HEAD:')),'outbound mutating request attempted');
 console.log('PASS_COMPILED_PWA_OFFLINE_BIOME_MASK_RESUME',JSON.stringify({
  installed,before:{runId:before.runId,tick:before.tick,biomeMask:before.biomeMask},saved,
  offlineColdOpen:true,resumed:{...resumed,events:resumed.events.map(e=>({...e,recorder:undefined}))},slotEmpty:true,actions,errors,outbound,
  ...(upgraded?{upgraded,sourceLoadout,loadoutEqualAfterProfileChange:true}:{}),
  ...(contactMatter?{contactSource,contactEqual:true,
   recorderPrefixEqual:true,sourceRecorderRows:{inputs:recorderSource.inputs.length,
    checkpoints:recorderSource.checkpoints.length,fingerprints:recorderSource.fingerprints.length},
   postResume:{...postResume,recorderRows:{inputs:postResume.recorder.inputs.length,
    checkpoints:postResume.recorder.checkpoints.length,
    fingerprints:postResume.recorder.fingerprints.length},recorder:undefined}}:{}),
  ...(hazardEffect?{hazardSource,hazardEqual:true,recorderPrefixEqual:true,
   sourceRecorderRows:{inputs:recorderSource.inputs.length,
    checkpoints:recorderSource.checkpoints.length,fingerprints:recorderSource.fingerprints.length},
   postResume:{...postResume,recorderRows:{inputs:postResume.recorder.inputs.length,
    checkpoints:postResume.recorder.checkpoints.length,
    fingerprints:postResume.recorder.fingerprints.length},recorder:undefined}}:{}),
 }));
 await context.close();
 }
}finally{
 await browser?.close();
 if(server)await new Promise(done=>server.close(done));
}
