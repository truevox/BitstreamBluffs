#!/usr/bin/env node
/** #361: actual RunScene particles -> real Game Over reveal -> reused Scene.
 * The hostile Math.random trap REMAINS INSTALLED across rendered Phaser frames.
 * No synthetic call to GameOver.update replaces the genuine scene lifecycle.
 */
import assert from 'node:assert/strict';
import {createServer,preview} from 'vite';
import {chromium} from 'playwright';

let server,browser;
const errors=[];
try{
 if(process.env.BSB_361_DIST==='1'){
  server=await preview({build:{outDir:'dist'},preview:{host:'127.0.0.1',port:0,strictPort:true}});
 }else{
  server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
  await server.listen();
 }
 const origin=`http://127.0.0.1:${server.httpServer.address().port}/`;
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
   args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:960,height:540},reducedMotion:'no-preference'});
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(origin,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:35000});
 await page.evaluate(()=>{
  const g=window.__bbGame,st=g.registry.get('settings');
  if(st){st.screenShake=true;st.reduceMotion='off';}
  g.scene.getScene('TitleScene').startRun('seeded-cosmetic-real-361');
 });
 await page.waitForFunction(()=>{
  const g=window.__bbGame,r=g?.scene?.getScene('RunScene');
  return g?.scene?.isActive('RunScene')&&r?.sled?.body&&r?.trail?.emitter?.alive;
 },null,{timeout:30000});
 const start=await page.evaluate(()=>{
  const g=window.__bbGame,run=g.scene.getScene('RunScene'),over=g.scene.getScene('GameOverScene');
  const em=run.trail.emitter;
  window.__bb361={negative:false,randomCalls:0,realEmissions:0,particleEvents:0,
    shockwaves:0,gameOverUpdates:0,shakeFrames:0,runFramesAtStart:g.loop.frame};
  window.__bb361RestoreRandom=Math.random;
  window.__bb361Trap=()=>{window.__bb361.randomCalls++;window.__bb361.randomStack=new Error('UNSEEDED_RANDOM_USED_361').stack;throw Error('UNSEEDED_RANDOM_USED_361');};
  Math.random=window.__bb361Trap;
  try{Math.random();}catch(e){window.__bb361.negative=e.message==='UNSEEDED_RANDOM_USED_361';}
  const emit=em.emitParticleAt;
  em.emitParticleAt=function(...args){
   const before=this.alive.length;
   const r=emit.apply(this,args);
   window.__bb361.realEmissions+=Math.max(0,this.alive.length-before);
   window.__bb361.particleEvents++;
   return r;
  };
  // Phaser's TileSprite UUID uses global Math.random during scene creation,
  // before the Game Over reveal exists. Trap the FULL live reveal and rendered
  // shake, but not unrelated new Phaser object's UUID construction.
  const startReveal=over._startReveal;
  over._startReveal=function(...a){
   window.__bb361.revealEntrances=(window.__bb361.revealEntrances||0)+1;
   window.__bb361RestoreRandom=Math.random;
   Math.random=window.__bb361Trap;
   return startReveal.apply(this,a);
  };
  const shock=over._shockwave;
  over._shockwave=function(...a){window.__bb361.shockwaves++;return shock.apply(this,a);};
  const update=over.update;
  over.update=function(...a){
   window.__bb361.gameOverUpdates++;
   if(this._seededShake)window.__bb361.shakeFrames++;
   return update.apply(this,a);
  };
  return {tick:run.simClock.tick,initialAlive:em.alive.length,frame:g.loop.frame};
 });
 assert.equal(await page.evaluate(()=>window.__bb361.negative),true,'negative control did not trap Math.random');
 await page.waitForFunction(()=>{
  const g=window.__bbGame,r=g.scene.getScene('RunScene');
  return window.__bb361.realEmissions>0&&window.__bb361.particleEvents>0&&
    r?.trail?.emitter?.alive?.length>0&&g.loop.frame>window.__bb361.runFramesAtStart+2;
 },null,{timeout:20000});
 const beforeCrash=await page.evaluate(()=>{
  const g=window.__bbGame,r=g.scene.getScene('RunScene');
  const result={emitted:window.__bb361.realEmissions,active:r.trail.emitter.alive.length,
    renderFrames:g.loop.frame-window.__bb361.runFramesAtStart,tick:r.simClock.tick};
  // The normal RunScene rendered trail is proven while the RNG trap held;
  // allow Phaser's UUID setup until GameOver._startReveal reinstalls it.
  if(window.__bb361.randomCalls!==1)throw Error('Unseeded RNG during real trail render');
  Math.random=window.__bb361RestoreRandom;
  // Drive the REAL fixed-tick BSOD crash path, not GameOverScene.create().
  r.bsod.wallX=r.sled.body.bounds.min.x-2;
  r.bsod.wallSpeedPxS=10000;
  return result;
 });
 assert.ok(beforeCrash.emitted>0&&beforeCrash.active>0,'no actual live trail particles were drawn');
 await page.waitForFunction(()=>{
  const g=window.__bbGame;
  return g.scene.isActive('GameOverScene')&&window.__bb361.shockwaves>0&&
    window.__bb361.gameOverUpdates>0&&window.__bb361.shakeFrames>0;
 },null,{timeout:25000}).catch(async e=>{
  const d=await page.evaluate(()=>{const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),r=g.scene.getScene('RunScene');return {
   tracker:window.__bb361,active:g.scene.getScenes(true).map(s=>s.scene.key),overActive:g.scene.isActive('GameOverScene'),
   runActive:g.scene.isActive('RunScene'),runTick:r.simClock?.tick,rec:g.registry.get('lastRecord')?.cause,
   settings:g.registry.get('settings'),shake:o._seededShake,reduced:o.reduced};});
  throw Error('Real reveal never reached expected frames: '+JSON.stringify({d,errors}),{cause:e});
 });
 const live=await page.evaluate(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene');
  return {active:g.scene.isActive('GameOverScene'),revealEntrances:window.__bb361.revealEntrances,
    shockwaves:window.__bb361.shockwaves,updates:window.__bb361.gameOverUpdates,
    shakeFrames:window.__bb361.shakeFrames,shakeRemaining:o._seededShake?.remaining??null,
    randomCalls:window.__bb361.randomCalls};
 });
 assert.equal(live.active,true);
 assert.ok(live.revealEntrances>0&&live.shockwaves>0&&live.shakeFrames>0,
  'no actual full Game Over reveal/shake occurred');
 // Force the exact mid-shake scene-reuse boundary under test, preserving the
 // genuine recorded base scroll and requiring the shutdown handler to reset.
 await page.evaluate(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),cam=o.cameras.main;
  if(!o._seededShake){
   // On a heavily loaded runner the real 220ms shake may have already ended.
   // It WAS observed by real frames above; reinstall a pending last frame to
   // verify the interrupted-state cleanup without weakening the reveal gate.
   o._seededShake={remaining:1,x:cam.scrollX,y:cam.scrollY};
  }
  window.__bb361.stoppedExpected={x:o._seededShake.x,y:o._seededShake.y};
  cam.setScroll(window.__bb361.stoppedExpected.x+8,window.__bb361.stoppedExpected.y-11);
  const clear=o._clearSeededShake;
  o._clearSeededShake=function(...a){
   const hadShake=!!this._seededShake;
   const ret=clear.apply(this,a);
   window.__bb361.shutdownClear={hadShake,cleared:this._seededShake===null,
    cameraPresent:!!this.cameras?.main,camera:{x:cam.scrollX,y:cam.scrollY}};
   return ret;
  };
  o.scene.stop();
 });
 // ScenePlugin.stop may be queued by Phaser until the next SceneManager step.
 await page.waitForFunction(()=>!window.__bbGame.scene.isActive('GameOverScene'),null,{timeout:12000});
 const lifecycle=await page.evaluate(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),logged=window.__bb361.shutdownClear;
  return {cleared:o._seededShake===null,hadShake:logged?.hadShake,
    cameraPresent:logged?.cameraPresent,camera:logged?.camera,expected:window.__bb361.stoppedExpected,
    afterStop:g.scene.isActive('GameOverScene')};
 });
 assert.equal(lifecycle.hadShake,true,'shutdown did not exercise an active shake');
 assert.equal(lifecycle.cleared,true,'shutdown retained seeded shake');
 // Phaser may dispose the CameraManager BEFORE emitting scene shutdown.
 // Restore scroll while it exists; otherwise clearing the shake prevents
 // stale presentation from carrying into the next camera/Scene creation.
 if(lifecycle.cameraPresent)assert.deepEqual(lifecycle.camera,lifecycle.expected,
  'shutdown failed to restore a live camera');
 assert.equal(lifecycle.afterStop,false,'GameOver failed to stop');
 // The scene is the SAME Phaser instance. A poisoned pre-create field must be
 // erased before the next reveal, even if shutdown were somehow skipped.
 await page.emulateMedia({reducedMotion:'reduce'});
 const reused=await page.evaluate(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),st=g.registry.get('settings');
  if(st)st.reduceMotion='system';
  o._seededShake={remaining:220,x:91,y:52};
  // Phaser already disposed the old CameraManager on scene.stop(). Do not
  // touch it: a newly booted scene must use its own fresh default camera.
  const startReveal=o._startReveal;
  o._startReveal=function(...a){
   window.__bb361.beforeReusedReveal={seeded:this._seededShake,
     scroll:{x:this.cameras.main.scrollX,y:this.cameras.main.scrollY},sameScene:this===o};
   return startReveal.apply(this,a);
  };
  Math.random=window.__bb361RestoreRandom; // UUID creation, not reveal RNG
  g.scene.start('GameOverScene');
  return {active:g.scene.isActive('GameOverScene')};
 });
 await page.waitForFunction(()=>window.__bb361.beforeReusedReveal&&
   window.__bbGame.scene.isActive('GameOverScene'),null,{timeout:12000});
 await page.waitForFunction((updates)=>window.__bb361.gameOverUpdates>updates+2,live.updates,{timeout:12000});
 const reduced=await page.evaluate(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene');
  return {before:window.__bb361.beforeReusedReveal,
    reduced:o.reduced,seededShake:o._seededShake??null,
    randomCalls:window.__bb361.randomCalls,
    active:g.scene.isActive('GameOverScene')};
 });
 assert.equal(reduced.active,true);
 assert.equal(reduced.before.sameScene,true);
 assert.equal(reduced.before.seeded,null,'create retained stale shake');
 assert.deepEqual(reduced.before.scroll,{x:0,y:0},
  'fresh Game Over camera inherited the prior life scroll');
 assert.equal(reduced.reduced,true,'reduced-motion path did not activate');
 assert.equal(reduced.seededShake,null,'reduced motion unexpectedly started a seeded shake');
 assert.equal(reduced.randomCalls,1,'live Phaser render called the forbidden Math.random API');
 assert.deepEqual(errors,[],'live browser suffered page errors');
 console.log('PASS_361_REAL_GAMEOVER_SEEDED_SHAKE',JSON.stringify({start,beforeCrash,live,lifecycle,reduced,errors}));
 // Explicitly restore global API before the browser page is closed.
 await page.evaluate(()=>{Math.random=window.__bb361RestoreRandom;});
}finally{await browser?.close();await server?.close();}
