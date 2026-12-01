#!/usr/bin/env node
/** #453: REAL built game -> Lab resource governor admission via real signals.
 * Serves dist/ (run `npm run build` first, or set BSB_BUILD=1 to build here),
 * boots the real game in Chromium, and drives labPlaySignals+governor:
 * title -> real Ride (TitleScene.startRun) -> back to Title; plus visibility.
 * Read-only observer only: the page never touches game state except to
 * start the Ride through the Title scene's own startRun() entry point.
 */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {build as esbuild} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createServer} from 'node:http';
const root=resolve(import.meta.dirname,'../..'),dist=resolve(root,'dist');
if(process.env.BSB_BUILD==='1')execFileSync('npm',['run','build'],{cwd:root,stdio:'inherit'});
await stat(resolve(dist,'index.html'));
const bundle=await esbuild({stdin:{contents:`
 import {createLabPlaySignals} from './src/systems/lab/labPlaySignals.js';
 import {evaluateLabWorkerBudget} from './src/systems/lab/LabResourceGovernor.js';
 window.__labGov={createLabPlaySignals,evaluateLabWorkerBudget};`,
 resolveDir:root,loader:'js'},bundle:true,format:'iife',write:false});
const MIME={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json',
 '.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.ogg':'audio/ogg','.mp3':'audio/mpeg','.wav':'audio/wav','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 const p=decodeURIComponent(new URL(req.url,'http://x.invalid').pathname);
 const file=resolve(dist,p==='/'?'index.html':p.slice(1));
 if(!file.startsWith(dist+sep)){res.writeHead(403).end();return;}
 try{if(!(await stat(file)).isFile())throw 0;
  res.writeHead(200,{'Content-Type':MIME[extname(file)]??'application/octet-stream'}).end(await readFile(file));}
 catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),headless:true,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
 await page.waitForFunction(()=>window.__bbGame?.scene?.getScene('TitleScene')?.sys?.isActive(),null,{timeout:60000});
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 const obs=await page.evaluate(async()=>{
  const {createLabPlaySignals,evaluateLabWorkerBudget}=window.__labGov,game=window.__bbGame;
  const sig=createLabPlaySignals({game});await sig.start();window.__sig=sig;
  window.__events=[];sig.subscribe(s=>window.__events.push({rideActive:s.rideActive,visibility:s.visibility}));
  window.__row=label=>{const s=sig.snapshot();
   const b=evaluateLabWorkerBudget(sig.budgetInputs({authorizedSlots:3,requestedSlots:3,activeWorkers:0}));
   return {label,rideActive:s.rideActive,visibility:s.visibility,hardwareConcurrency:s.hardwareConcurrency,
    deviceMemoryGiB:s.deviceMemoryGiB,batterySource:s.batterySource,batteryLevel:s.batteryLevel??null,
    batteryCharging:s.batteryCharging??null,admissionLimit:b.admissionLimit,startsAvailable:b.startsAvailable,
    admission:b.admission,reasons:[...b.reasons],observations:b.observations,
    runSceneActive:game.scene.getScene('RunScene').sys.isActive(),
    titleActive:game.scene.getScene('TitleScene').sys.isActive()};};
  return window.__row('title');
 });
 const rows=[obs];
 assert.equal(obs.rideActive,false);assert.equal(obs.admission,'allow');
 assert.ok(obs.admissionLimit>=1,'title admits >=1');
 // Start a REAL Ride through the Title scene's own entry point.
 await page.evaluate(()=>window.__bbGame.scene.getScene('TitleScene').startRun('governor-453-seed'));
 await page.waitForFunction(()=>window.__bbGame.scene.getScene('RunScene').sys.isActive()&&window.__bbGame.scene.getScene('RunScene').sled,null,{timeout:60000});
 await page.waitForTimeout(500);
 const ride=await page.evaluate(()=>window.__row('ride-running'));rows.push(ride);
 assert.equal(ride.runSceneActive,true);assert.equal(ride.rideActive,true);
 assert.equal(ride.admissionLimit,0);assert.equal(ride.admission,'hold');assert.ok(ride.reasons.includes('ride-priority'));
 // Visibility: try REAL hidden state (second page in front), else report limitation.
 const other=await ctx.newPage();await other.goto('about:blank');await other.bringToFront();await page.waitForTimeout(300);
 let realHidden=await page.evaluate(()=>document.visibilityState);
 let vis={realHiddenViaBringToFront:realHidden==='hidden'};
 if(realHidden==='hidden'){
  vis.hiddenRow=await page.evaluate(()=>window.__row('ride+hidden(real)'));
  await page.bringToFront();await page.waitForTimeout(300);
 }else{
  // Headless Chromium keeps both pages 'visible'. Emulate by overriding the
  // property and dispatching the genuine event: this proves the wiring reads
  // visibilityState/visibilitychange but is NOT a real browser hide.
  vis.note='headless: bringToFront did not hide the page; visibility is EMULATED via defineProperty+visibilitychange';
 }
 await other.close();
 // Back to Title through the scene manager (what Quit/GameOver do).
 await page.evaluate(()=>{const g=window.__bbGame;g.scene.stop('RunScene');g.scene.stop('UIScene');g.scene.start('TitleScene');});
 await page.waitForFunction(()=>window.__bbGame.scene.getScene('TitleScene').sys.isActive()&&!window.__bbGame.scene.getScene('RunScene').sys.isActive(),null,{timeout:30000});
 const back=await page.evaluate(()=>window.__row('title-after-ride'));rows.push(back);
 assert.equal(back.rideActive,false);assert.equal(back.admission,'allow');assert.equal(back.admissionLimit,obs.admissionLimit);
 // Visibility reflected (emulated unless real hide worked above).
 const hid=await page.evaluate(()=>{
  const d=document,orig=Object.getOwnPropertyDescriptor(Document.prototype,'visibilityState');
  Object.defineProperty(d,'visibilityState',{configurable:true,get:()=>'hidden'});
  d.dispatchEvent(new Event('visibilitychange'));
  const hidden=window.__row('title+hidden(emulated)');
  delete d.visibilityState;d.dispatchEvent(new Event('visibilitychange'));
  return {hidden,restored:window.__row('title+visible-again')};
 });
 rows.push(hid.hidden,hid.restored);
 assert.equal(hid.hidden.visibility,'hidden');assert.equal(hid.hidden.admissionLimit,0);
 assert.ok(hid.hidden.reasons.includes('tab-hidden'));
 assert.equal(hid.restored.admissionLimit,obs.admissionLimit);
 const events=await page.evaluate(()=>{window.__sig.dispose();return window.__events;});
 assert.ok(events.some(e=>e.rideActive===true)&&events.some(e=>e.rideActive===false));
 // After dispose, no further notifications.
 await page.evaluate(()=>{window.__events.length=0;window.__bbGame.scene.getScene('RunScene').events.emit('start');window.__bbGame.scene.getScene('RunScene').events.emit('shutdown');});
 assert.equal((await page.evaluate(()=>window.__events.length)),0);
 assert.deepEqual(errors,[]);
 console.log('PASS_LAB_PLAY_SIGNALS_REAL_GAME',JSON.stringify({rows,visibility:vis,events},null,1));
}finally{await browser.close();await new Promise(r=>server.close(r));}
