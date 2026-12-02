#!/usr/bin/env node
/**
 * #447 QA-only natural-play Steam screenshot scout.
 * Reuses the existing pinned-date real RunScene/Matter controller and renderer,
 * but sets a normal all-biomes-enabled mask BEFORE the real run starts. No
 * teleport, pose writes, invulnerability, forced score, or compositing.
 *
 * Usage:
 *   node tools/store/capture-steam-diverse-natural.mjs <out-dir> '<options-json>'
 *
 * The steamNatural runner caps at 7,200 render frames (SIM12's 1500 m biome
 * regions put the first non-Debutmont biome past ~1.9 km, beyond 3,600). Every saved
 * image is a genuine full-frame Phaser render; output is candidate evidence,
 * not owner-approved Steam media or human-play proof.
 */
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {createServer} from 'node:net';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'../..');
const sim=path.resolve(root,'tools/sim');
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const [outArg,optionsArg]=process.argv.slice(2);
if(!outArg||!optionsArg)throw Error('Usage: capture-steam-diverse-natural.mjs <out-dir> <options-json>');
const outDir=path.resolve(outArg);
mkdirSync(outDir,{recursive:true});
const options=JSON.parse(optionsArg);
const mask=Number.isSafeInteger(options.biomeMask)?options.biomeMask:2047;
if(mask<0||mask>2047)throw Error('biomeMask must be a valid 11-biome mask');
if(!Array.isArray(options.seeds)||options.seeds.length<1||options.seeds.length>12)
 throw Error('Provide 1..12 deterministic seed strings');
if(!Number.isSafeInteger(options.frames)||options.frames<100||options.frames>7200)
 throw Error('frames must be 100..7200 (the steamNatural runner cap)');
const port=await new Promise(resolve=>{
 const server=createServer();
 server.listen(0,'127.0.0.1',()=>{const p=server.address().port;server.close(()=>resolve(p));});
});
const vite=spawn(path.join(root,'node_modules/.bin/vite'),
 ['--port',String(port),'--strictPort','--host','127.0.0.1'],
 {cwd:root,env:{...process.env,BROWSER:'none'},stdio:'ignore'});
let browser;
try{
 let ready=false;
 for(let i=0;i<300;i++){
  try{if((await fetch('http://127.0.0.1:'+port+'/')).ok){ready=true;break;}}
  catch{/* wait for Vite */}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 if(!ready)throw Error('Vite did not become ready');
 browser=await chromium.launch({args:[
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist','--mute-audio'
 ]});
 const context=await browser.newContext({
  viewport:{width:960,height:540},deviceScaleFactor:2
 });
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.addInitScript({path:path.join(sim,'browser.js')});
 await page.addInitScript({path:path.join(sim,'shots-page.js')});
 await page.addInitScript({path:path.join(sim,'shots-steam-natural.js')});
 const shots=[];
 await page.exposeFunction('__shot',async(name,meta)=>{
  const file=path.join(outDir,name+'.png');
  await page.screenshot({path:file});
  shots.push({file:path.basename(file),meta});
  console.log('shot',path.basename(file),JSON.stringify(meta));
 });
 await page.goto('http://127.0.0.1:'+port+'/');
 await page.waitForFunction(()=>window.__bbGame&&
  window.__bbGame.scene.isActive('TitleScene'),null,{timeout:60000});
 const result=await page.evaluate(async({mask,options})=>{
  const {REG}=await window.__shots.loadMods();
  // This is a normal profile-equivalent selection of every available biome,
  // installed before RunScene.create reads the run's immutable biome mask.
  window.__bbGame.registry.set(REG.BIOME_MASK,mask);
  const defs=Object.values(window.__bbGame.registry.get(REG.CONTENT).biomes||{});
  if(options.mode==='bsod'){
   const seed=options.seeds[0],env=await window.__shots.boot(seed,{preserveDailyRule:true});
   const scene=env.scene,st={lastHop:-1e9},frames=options.frames;
   const accelerateFrames=Number.isSafeInteger(options.accelerateFrames)?options.accelerateFrames:90;
   const target=Number.isFinite(options.targetProximity)?options.targetProximity:0.55;
   const targetSpeed=Number.isFinite(options.targetSpeedPxS)?options.targetSpeedPxS:250;
   let capture=null,crashedAt=null,highestProximity=0;
   const observations=[];
   for(let i=0;i<frames;i++){
    window.__shots.hopPolicy(env,st);
    const sledBefore=scene.sled;
    if(i<accelerateFrames){
     env.pad.push=true;env.pad.brake=false;
    }else if(sledBefore?.speed>targetSpeed+12){
     env.pad.push=false;env.pad.brake=true;
    }else if(sledBefore?.speed<targetSpeed-12){
     env.pad.push=true;env.pad.brake=false;
    }else{
     env.pad.push=false;env.pad.brake=false;
    }
    window.__shots.frame(env,false);
    const sled=scene.sled;
    if(!sled)throw Error('Native sled disappeared before BSOD witness');
    const bs=scene.bsodState||{};
    const obs={seed,tick:scene.simClock.tick,ms:Math.round(scene.runTimeMs),
     runDistanceMeters:+scene.score.distanceM.toFixed(2),xPx:Math.round(sled.x),
     grounded:!!sled.grounded,crashed:!!scene.crashed,score:scene.score.getTotal(),
     biome:scene.terrain.biomeAtX(sled.x),speedPxS:Math.round(sled.speed),
     bsodGapPx:Number.isFinite(bs.gapPx)?Math.round(bs.gapPx):null,
     bsodProximity:+(bs.proximity01||0).toFixed(3),
     bsodTimeToImpactMs:Number.isFinite(bs.timeToImpactMs)?Math.round(bs.timeToImpactMs):null};
    highestProximity=Math.max(highestProximity,obs.bsodProximity);
    if(i%60===0)observations.push(obs);
    if(obs.bsodProximity>=target&&!scene.crashed){
     window.__shots.frame(env,true);
     const now={...obs,tick:scene.simClock.tick,ms:Math.round(scene.runTimeMs),
      runDistanceMeters:+scene.score.distanceM.toFixed(2),xPx:Math.round(scene.sled.x),
      grounded:!!scene.sled.grounded,crashed:!!scene.crashed,score:scene.score.getTotal(),
      biome:scene.terrain.biomeAtX(scene.sled.x),speedPxS:Math.round(scene.sled.speed),
      bsodGapPx:Number.isFinite(scene.bsodState?.gapPx)?Math.round(scene.bsodState.gapPx):null,
      bsodProximity:+(scene.bsodState?.proximity01||0).toFixed(3),
      bsodTimeToImpactMs:Number.isFinite(scene.bsodState?.timeToImpactMs)?
       Math.round(scene.bsodState.timeToImpactMs):null,
      generatedBy:'native RunScene + actual Phaser Matter / fixed-date Daily Rule / legal pad inputs / nonteleported / 960x540 canvas @ 2x'};
     const file='steam-bsod-'+seed;
     await window.__shot(file,now);
     capture={file:file+'.png',meta:now};
     break;
    }
    if(scene.crashed){crashedAt=obs;break;}
   }
   return {mode:'bsod',biomeMask:mask,seed,frames,accelerateFrames,targetSpeedPxS:targetSpeed,
    targetProximity:target,highestProximity,observations,capture,crashedAt,
    method:'actual RunScene/Matter, ordinary push/brake/hop pad inputs, no teleport or pose edits'};
  }
  const run=await window.__shotsSteamNatural.run(options);
  return {mode:'natural-biome',biomeMask:mask,enabledBiomeIds:defs.filter(d=>(mask&d.bit)!==0).map(d=>d.id),...run};
 },{mask,options});
 if(errors.length)throw Error('Browser errors: '+errors.join('\n'));
 const captures=result.mode==='bsod'
  ? (result.capture?[result.capture]:[])
  : result.records.flatMap(r=>r.captures);
 if(captures.length!==shots.length)throw Error('Screenshot/capture metadata count mismatch');
 writeFileSync(path.join(outDir,'steamNatural.json'),JSON.stringify({
  result,shots,errors
 },null,2));
 if(result.mode==='bsod'){
  console.log('PASS_STEAM_DIVERSE_NATURAL_SCOUT',JSON.stringify({
   mode:result.mode,biomeMask:mask,seed:result.seed,
   targetSpeedPxS:result.targetSpeedPxS,targetProximity:result.targetProximity,
   highestProximity:result.highestProximity,crashed:!!result.crashedAt,
   capture:result.capture?{file:result.capture.file,tick:result.capture.meta.tick,
    distanceM:result.capture.meta.runDistanceMeters,speedPxS:result.capture.meta.speedPxS,
    gapPx:result.capture.meta.bsodGapPx,proximity:result.capture.meta.bsodProximity}:null,
   errors:errors.length,ownerApproval:false,humanPlayed:false
  }));
 }else{
  console.log('PASS_STEAM_DIVERSE_NATURAL_SCOUT',JSON.stringify({
   mode:result.mode,biomeMask:mask,enabledBiomeIds:result.enabledBiomeIds,
   records:result.records.map(r=>({seed:r.seed,crashed:!!r.crashedAt,
    finalTick:r.crashedAt?.tick??r.observations.at(-1)?.tick??null,
    finalDistanceM:r.crashedAt?.runDistanceMeters??r.observations.at(-1)?.runDistanceMeters??null,
    highestProximity:r.highestProximity,captures:r.captures.map(c=>({
     file:c.file,tick:c.meta.tick,biome:c.meta.biome,
     distanceM:c.meta.runDistanceMeters,bsodProximity:c.meta.bsodProximity
    }))})),
   errors:errors.length,ownerApproval:false,humanPlayed:false
  }));
 }
}finally{
 await browser?.close();
 vite.kill('SIGKILL');
}
