#!/usr/bin/env node
/** P1 #100: ORIGINAL compiled Chromium/Phaser Matter: real 850-tick run,
 * real Pause menu two-select Rollback Patch, true tick/physics fingerprint
 * re-simulation and live unranked suffix. Game state is never pre-seeded with
 * an arbitrary savestate; source bytes are original in-memory GhostRecorder.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { preview } from 'vite';
import { chromium } from 'playwright';
const root=new URL('../',import.meta.url).pathname;
if(!existsSync(root+'dist/index.html'))throw new Error('Build production dist before browser gate');
let server=null,browser=null;
try{
 server=await preview({root,base:'/',logLevel:'error',preview:{host:'127.0.0.1',port:0,strictPort:true}});
 const origin=`http://127.0.0.1:${server.httpServer.address().port}/`;
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader',
    '--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
 const ctx=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
 const page=await ctx.newPage();
 const errors=[];
 page.on('pageerror',x=>errors.push(String(x.stack||x)));
 await page.clock.setFixedTime(new Date('2026-11-30T10:00:00.000Z'));
 await page.goto(origin,{waitUntil:'domcontentloaded',timeout:40000});
 await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene')&&
  window.__bbGame.registry.get('currentRuleset')&&
  window.__bbGame.registry.get('currentBuildId'),null,{timeout:40000});
 const before=await page.evaluate(()=>{
  const g=window.__bbGame;
  window.__roll100={g,t:0,dt:1000/120,events:[],headless:false};
  const q=window.__roll100;
  q.step=(n=1)=>{for(let i=0;i<n;i++){q.t+=q.dt;g.headlessStep(q.t,q.dt);}};
  q.run=()=>g.scene.getScene('RunScene');
  q.fp=r=>{
   const c={fingerprints:[],fingerprintErrorCount:0,fingerprintErrors:[]};
   const R=window.__roll100.originalRecorder;
   R.prototype._fingerprint.call(c,r.simClock.tick,r);
   if(c.fingerprintErrorCount||c.fingerprints.length!==1)throw Error('bad actual engine fingerprint');
   return c.fingerprints[0].combined;
  };
  for(const [name,k] of [['start','bb:runStart'],['end','bb:runEnd'],
    ['abort','bb:runAbort'],['crash','bb:crash'],['takeover','bb:takeoverState']])
    g.events.on(k,p=>q.events.push({name,p:JSON.parse(JSON.stringify(p??null))}));
  const oldRecord=g.registry.get('lastRecord')||null;
  const oldTape=g.registry.get('lastGhostTape')||null;
  g.loop.sleep();
  g.scene.getScene('TitleScene').startRun('A');
  g.scene.stop('TitleScene');
  g.scene.start('RunScene');
  g.headlessStep(0,0);
  const run=q.run();
  q.originalRecorder=run.ghostRecorder.constructor;
  run.inputRouter={poll:()=>{
   const t=run.simClock.tick+1;
   return {push:t<400,variableHop:true,noAutoNudge:true,
    hop:t>=300&&t<=303,tuck:t>500&&t<540,
    tilt:t>420&&t<460?-1:0,
    pressed:{hop:t===300||t===700,reset:false,pause:false,airBrake:false,parachute:false,confirm:false}};
  },setEnabled(){}};
  const checkpoints={};
  for(let i=0;i<850;i++){
   if(run.crashed)throw Error('fixture run crashed before pause, tick '+run.simClock.tick);
   q.step(1);
   if(run.simClock.tick===480)checkpoints.at480=q.fp(run);
  }
  q.expected=checkpoints.at480;
  if(run.simClock.tick!==850||run.ghostRecorder.lastTick!==850)throw Error('fixture not at 850 actual ticks');
  return {tick:run.simClock.tick,sourceMode:run.ghostRecorder.header.mode,
    expected:checkpoints.at480,oldRecord,oldTape,
    sourceInputs:run.ghostRecorder.inputs.length,sourceCheckpoints:run.ghostRecorder.checkpoints.length,
    oldCrashed:run.crashed};
 });
 assert.equal(before.tick,850);
 assert.equal(before.sourceMode,'normal');
 assert.equal(before.oldCrashed,false);
 assert.match(before.expected,/^[a-zA-Z0-9]+:[a-z0-9]+$/);
 const paused=await page.evaluate(()=>{
  const q=window.__roll100,run=q.run();
  run.pauseRun();q.step(65); // let the REAL Phaser pause menu and its zones finish transition
  const p=q.g.scene.getScene('PauseScene');
  if(!p.sys.isActive()||!run.sys.isPaused())throw Error('genuine manual pause not active');
  const i=p.menu.items.findIndex(x=>x.label==='ROLLBACK PATCH');
  if(i<0)throw Error('real Pause menu missing ROLLBACK PATCH');
  const item=p.menu.items[i],row=p.menu.rows[i],bottom=p.menu.y+row.zone.y+row.zone.height;
  return {canRollback:p.canRollback,arm:p.rollbackArmed,row:item.label,
    bottom,panelHeight:p.panel.h,pausedTick:run.simClock.tick,
    actionCount:p.menu.items.length,index:i,oldEventCount:q.events.filter(x=>x.name==='abort').length};
 });
 assert.equal(paused.canRollback,true);
 assert.equal(paused.row,'ROLLBACK PATCH');
 assert.equal(paused.pausedTick,850);
 assert(paused.bottom<paused.panelHeight-5,'Rollback button exceeds player Pause panel');
 const first=await page.evaluate(()=>{
  const q=window.__roll100,p=q.g.scene.getScene('PauseScene');
  p.menu.setSelected(p.rollbackIndex);p.menu.activate();
  return {label:p.menu.items[p.rollbackIndex].label,armed:p.rollbackArmed,
    status:p.rollbackStatus?.main?.text,aborts:q.events.filter(e=>e.name==='abort').length,
    sourceAlive:q.run().sys.isPaused()&&q.run().ghostRecorder?.lastTick===850};
 });
 assert.equal(first.label,'CONFIRM PATCH');
 assert.equal(first.armed,true);
 assert.equal(first.aborts,0);
 assert.equal(first.sourceAlive,true);
 const committed=await page.evaluate(()=>{
  const q=window.__roll100,p=q.g.scene.getScene('PauseScene');
  p.menu.activate(p.rollbackIndex);
  q.step(2);
  const r=q.run();
  return {source:r.takeover?.descriptor?.source,phase:r.takeover?.phase,
    target:r.takeover?.targetTick,unranked:r.unrankedPractice,
    aborts:q.events.filter(e=>e.name==='abort'),
    saved:q.g.registry.get('lastRecord'),ghost:q.g.registry.get('lastGhostTape'),
    practice:q.events.filter(e=>e.name==='start').map(e=>e.p?.practice)};
 });
 assert.equal(committed.source,'rollback-patch');
 assert.equal(committed.target,480);
 assert.equal(committed.unranked,true);
 assert.equal(committed.aborts.length,1);
 assert.equal(committed.aborts[0].p.reason,'rollback-patch-unranked');
 assert.equal(committed.aborts[0].p.practice,true);
 assert.equal(committed.saved??null,before.oldRecord??null);
 assert.equal(committed.ghost??null,before.oldTape??null);
 const ready=await page.evaluate(()=>{
  const q=window.__roll100;
  for(let i=0;i<200&&q.run().takeover?.phase==='seeking';i++)q.step();
  const r=q.run();
  return {phase:r.takeover?.phase,tick:r.simClock.tick,got:q.fp(r),
    expected:q.expected,crashed:r.crashed,desync:r.tapePlayer?.desync,
    noSecondPatch:r.unrankedPractice||!!r.takeover,
    pauseActive:q.g.scene.isActive('PauseScene')};
 });
 assert.equal(ready.phase,'ready');
 assert.equal(ready.tick,480);
 assert.equal(ready.got,ready.expected,'independent exact Matter source→rollback fingerprint mismatch');
 assert.equal(ready.desync,null);
 assert.equal(ready.crashed,false);
 assert.equal(ready.pauseActive,false);
 const live=await page.evaluate(()=>{
  const q=window.__roll100,r=q.run();
  r._takeoverGo();
  if(r.takeover.phase!=='live')throw Error('no unranked live handoff');
  r.inputRouter={poll:()=>({push:false,tilt:1,pressed:{}}),setEnabled(){}};
  for(let i=0;i<5000&&!r.crashed;i++)q.step();
  if(!r.crashed)throw Error('modified branch did not reach natural crash');
  q.step(150); // let actual crash animation end and RUN_ABORT route to TakeoverEnd
  return {endState:q.g.scene.isActive('TakeoverEndScene'),
    lastRecord:q.g.registry.get('lastRecord'),lastGhost:q.g.registry.get('lastGhostTape'),
    takeaway:q.g.registry.get('lastTakeoverTape')?.mode,
    endEvents:q.events.filter(e=>e.name==='end'),aborts:q.events.filter(e=>e.name==='abort'),
    starts:q.events.filter(e=>e.name==='start').map(e=>({practice:e.p?.practice,takeover:e.p?.takeover}))};
 });
 assert.equal(live.endState,true);
 assert.equal(live.lastRecord??null,before.oldRecord??null);
 assert.equal(live.lastGhost??null,before.oldTape??null);
 assert.equal(live.takeaway,'takeover');
 assert.equal(live.endEvents.length,0);
 assert.equal(live.aborts.length,2);
 assert.equal(live.aborts[1].p.reason,'takeover-ended');
 assert.equal(live.aborts[1].p.practice,true);
 assert.deepEqual(errors,[]);
 console.log('ROLLBACK_PATCH_PRODUCTION_CHROMIUM_MATTER_850_TICK_TWO_SELECT_480_TICK_CAUSAL_REPLAY_UNRANKED_PASS',
  JSON.stringify({sourceTicks:before.tick,checkpoint:480,rewoundTicks:before.tick-480,
   originalInputs:before.sourceInputs,originalCheckpoints:before.sourceCheckpoints,
   menuRows:paused.actionCount,aborts:live.aborts.length,runEnd:0,jsErrors:errors.length}));
 // Negative control: corrupt one genuine stored checkpoint BEFORE activation.
 // The real menu must refuse the Patch and preserve the same resumable,
 // untouched paused RunScene; no transition, RUN_ABORT or invented practice.
 const negative=await ctx.newPage();
 negative.on('pageerror',x=>errors.push(String(x.stack||x)));
 await negative.goto(origin,{waitUntil:'domcontentloaded',timeout:40000});
 await negative.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene')&&
  window.__bbGame.registry.get('currentRuleset'),null,{timeout:40000});
 const refused=await negative.evaluate(()=>{
  const g=window.__bbGame,q={t:0,dt:1000/120};
  const aborts=[];
  g.events.on('bb:runAbort',x=>aborts.push(x));
  q.step=(n=1)=>{for(let i=0;i<n;i++){q.t+=q.dt;g.headlessStep(q.t,q.dt);}};
  g.loop.sleep();
  g.scene.getScene('TitleScene').startRun('A');
  g.scene.stop('TitleScene');g.scene.start('RunScene');g.headlessStep(0,0);
  const r=g.scene.getScene('RunScene');
  r.inputRouter={poll:()=>{
   const t=r.simClock.tick+1;
   return {push:t<400,variableHop:true,noAutoNudge:true,
    hop:t>=300&&t<=303,tuck:t>500&&t<540,
    tilt:t>420&&t<460?-1:0,
    pressed:{hop:t===300||t===700,reset:false,pause:false,airBrake:false,parachute:false,confirm:false}};
  },setEnabled(){}};
  q.step(850);
  if(r.crashed||r.ghostRecorder.lastTick!==850)throw Error('negative source not 850 ticks');
  r.pauseRun();q.step(65);
  const pause=g.scene.getScene('PauseScene');
  const source=r.ghostRecorder;
  const cp=source.checkpoints.shift();
  const idx=pause.menu.items.findIndex(x=>x.label==='ROLLBACK PATCH');
  if(idx<0)throw Error('negative test missing patch menu');
  pause.menu.setSelected(idx);pause.menu.activate(idx);pause.menu.activate(idx);
  const blocked={armed:pause.rollbackArmed,leaving:pause.leaving,
   status:pause.rollbackStatus?.main?.text,
   pauseActive:pause.sys.isActive(),sourcePaused:r.sys.isPaused(),
   tick:r.simClock.tick,aborts:aborts.length,
   records:g.registry.get('lastRecord')||null,ghost:g.registry.get('lastGhostTape')||null};
  source.checkpoints.unshift(cp); // repair the QA-injected corruption before resuming
  // Accelerated headlessStep has no wall-clock tween time. Call the real
  // PauseScene resume commit endpoint after verifying the refusal, bypassing
  // presentation-only fade timing (normal Resume is tested elsewhere).
  pause._doResume();q.step(2);
  return {...blocked,
   resumed:r.sys.isActive()&&!r.sys.isPaused(),
   afterResumeTick:r.simClock.tick,
   abortAfterResume:aborts.length};
 });
 assert.equal(refused.pauseActive,true);
 assert.equal(refused.sourcePaused,true);
 assert.equal(refused.leaving,false);
 assert.equal(refused.armed,false);
 assert.equal(refused.tick,850);
 assert.equal(refused.aborts,0);
 assert.equal(refused.abortAfterResume,0);
 assert.equal(refused.resumed,true);
 assert.equal(refused.records,null);
 assert.equal(refused.ghost,null);
 assert.equal(refused.status,'PATCH NOT ALLOWED / RESUME');
 assert.deepEqual(errors,[]);
 console.log('ROLLBACK_PATCH_REAL_CHROMIUM_CORRUPTED_SOURCE_REFUSAL_ORIGINAL_RUN_RESUMES_WITHOUT_ABORT_PASS',
  JSON.stringify({tick:refused.tick,sourcePaused:refused.sourcePaused,
   resumed:refused.resumed,runAbort:refused.aborts,errors:errors.length}));
 await ctx.close();
} finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(r=>server.httpServer.close(r));
}
