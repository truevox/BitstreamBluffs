#!/usr/bin/env node
/** The ACTUAL Vite production bundle/Phaser TitleScene, not a mocked UI.
 * Attract motion is decoration; never start, save, rank, train or replay.
 */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';
const root=resolve(import.meta.dirname,'../..');
const port=await new Promise((resolvePort,reject)=>{
 const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{
  const p=s.address().port;s.close(()=>resolvePort(p));});
});
const server=spawn(join(root,'node_modules/.bin/vite'),[
 'preview','--host','127.0.0.1','--port',String(port),'--strictPort'],
 {cwd:root,stdio:['ignore','pipe','pipe']});
let browser;
try{
 let ready=false;
 for(let i=0;i<220;i++){
  try{if((await fetch(`http://127.0.0.1:${port}/`)).ok){ready=true;break;}}catch{}
  if(server.exitCode!==null)break;
  await new Promise(ok=>setTimeout(ok,80));
 }
 assert.equal(ready,true,'compiled Vite preview did not start');
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__bbGame?.scene?.isActive?.('TitleScene'),
  null,{timeout:30000});
 const first=await page.evaluate(()=>{
  const g=window.__bbGame,s=g.scene.getScene('TitleScene');
  if(s.attract||s.starting||!s.backdrop)throw Error('Wrong real Title initial state');
  // The same production TitleScene method that idle time normally invokes.
  // Trigger the same idle path as the player (without a 20s wall wait).
  s.lastInputAt=s.time.now-21000;
  s._updateAttract(s.time.now,false);
  const reel=s.backdrop.physicsAttract?.reel;
  if(!reel||reel.frames.length!==100)throw Error('Actual physics reel did not enter');
  return {attract:s.attract,starting:s.starting,hasReel:s.backdrop.hasPhysicsAttractReel(),
   firstTick:s.backdrop.physicsAttract.reel.frames[0][0],
   dataFormat:reel.format,simRevision:reel.simRevision,
   titleRunActive:g.scene.isActive('RunScene')};
 });
 assert.deepEqual(first,{attract:true,starting:false,hasReel:true,
  firstTick:4,dataFormat:'bb-title-visual-reel',simRevision:9,titleRunActive:false});
 const before=await page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('TitleScene');
  return {alpha:s.attractPrompt.alpha,riderAngle:(s.backdrop.riderParts?.[0]||s.backdrop.riderG).rotation,
   x:(s.backdrop.riderParts?.[0]||s.backdrop.riderG).x,
   y:(s.backdrop.riderParts?.[0]||s.backdrop.riderG).y};
 });
 await page.waitForTimeout(520);
 const after=await page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('TitleScene');
  return {reel:s.backdrop.hasPhysicsAttractReel(),riderAngle:(s.backdrop.riderParts?.[0]||s.backdrop.riderG).rotation,
   x:(s.backdrop.riderParts?.[0]||s.backdrop.riderG).x,
   y:(s.backdrop.riderParts?.[0]||s.backdrop.riderG).y,
   stillTitle:s.game.scene.isActive('TitleScene'),stillNoRun:!s.game.scene.isActive('RunScene')};
 });
 assert.equal(after.reel,true);assert.equal(after.stillTitle,true);assert.equal(after.stillNoRun,true);
 assert.notEqual(before.riderAngle,after.riderAngle,'Physics-derived rider angle did not animate');
 assert.notEqual(before.y,after.y,'Physics-derived rider altitude did not animate');
 // Wake via actual button. Title's wake gate must SWALLOW this press.
 await page.keyboard.press('Space');
 const woken=await page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('TitleScene');
  return {attract:s.attract,hasReel:s.backdrop.hasPhysicsAttractReel(),
   starting:s.starting,stillTitle:s.game.scene.isActive('TitleScene'),
   stillNoRun:!s.game.scene.isActive('RunScene')};
 });
 assert.deepEqual(woken,{attract:false,hasReel:false,starting:false,
  stillTitle:true,stillNoRun:true});
 // Reduced motion must suppress the physics-sampled trick/altitude motion,
 // while preserving the ordinary idle/menu wake behavior and first screen.
 const reduced=await browser.newContext({viewport:{width:960,height:540},
  reducedMotion:'reduce',serviceWorkers:'block'});
 try{
  const rp=await reduced.newPage();rp.on('pageerror',e=>errors.push(e.message));
  await rp.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
  await rp.waitForFunction(()=>window.__bbGame?.scene?.isActive?.('TitleScene'),null,{timeout:30000});
  const still1=await rp.evaluate(()=>{
   const s=window.__bbGame.scene.getScene('TitleScene');
   s._enterAttract();s.backdrop.update(s.time.now);
   const a=s.backdrop.riderParts?.[0]||s.backdrop.riderG;
   return {reduced:s.backdrop.reduced,angle:a.rotation,y:a.y};
  });
  await rp.waitForTimeout(420);
  const still2=await rp.evaluate(()=>{
   const s=window.__bbGame.scene.getScene('TitleScene');
   const a=s.backdrop.riderParts?.[0]||s.backdrop.riderG;
   return {reduced:s.backdrop.reduced,angle:a.rotation,y:a.y};
  });
  assert.equal(still1.reduced,true,'OS reduced-motion preference ignored');
  assert.deepEqual(still2,still1,'Reduced-motion rider should remain static');
 }finally{await reduced.close();}
 assert.deepEqual(errors,[],'real game Title browser errors');
 console.log('PASS_COMPILED_TITLE_GENUINE_PHYSICS_REEL',JSON.stringify({first,before,after,woken}));
}finally{await browser?.close();server.kill('SIGTERM');}
