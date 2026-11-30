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
 * The existing steamNatural runner caps at 3,600 render frames. Every saved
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
if(!Number.isSafeInteger(options.frames)||options.frames<100||options.frames>3600)
 throw Error('frames must be 100..3600 (the certified capture runner cap)');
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
  const run=await window.__shotsSteamNatural.run(options);
  return {biomeMask:mask,enabledBiomeIds:defs.filter(d=>(mask&d.bit)!==0).map(d=>d.id),
   ...run};
 },{mask,options});
 if(errors.length)throw Error('Browser errors: '+errors.join('\n'));
 const captures=result.records.flatMap(r=>r.captures);
 if(captures.length!==shots.length)throw Error('Screenshot/capture metadata count mismatch');
 writeFileSync(path.join(outDir,'steamNatural.json'),JSON.stringify({
  result,shots,errors
 },null,2));
 console.log('PASS_STEAM_DIVERSE_NATURAL_SCOUT',JSON.stringify({
  biomeMask:mask,enabledBiomeIds:result.enabledBiomeIds,
  records:result.records.map(r=>({seed:r.seed,crashed:!!r.crashedAt,
   finalTick:r.crashedAt?.tick??r.observations.at(-1)?.tick??null,
   finalDistanceM:r.crashedAt?.runDistanceMeters??r.observations.at(-1)?.runDistanceMeters??null,
   highestProximity:r.highestProximity,captures:r.captures.map(c=>({
    file:c.file,tick:c.meta.tick,biome:c.meta.biome,
    distanceM:c.meta.runDistanceMeters,bsodProximity:c.meta.bsodProximity
   }))})),
  errors:errors.length,ownerApproval:false,humanPlayed:false
 }));
}finally{
 await browser?.close();
 vite.kill('SIGKILL');
}
