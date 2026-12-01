#!/usr/bin/env node
/** Chromium-only QA, isolated ephemeral browser profile, loopback Vite site.
 * Fails on any console/page error or nonmatching actual rendered physics.
 */
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import evidence from '../../../docs/lab/evidence/phase0-linear27-sim9-20261129.json' with {type:'json'};
const root=resolve(import.meta.dirname,'../../..');
const port=await new Promise((yes,no)=>{
 const s=createServer();s.on('error',no);s.listen(0,'127.0.0.1',()=>{
  const p=s.address().port;s.close(()=>yes(p));});
});
const server=spawn(join(root,'node_modules/.bin/vite'),[
 '--host','127.0.0.1','--port',String(port),'--strictPort'],
 {cwd:root,stdio:['ignore','pipe','pipe'],env:{...process.env,BROWSER:'none'}});
let browser;
try{
 const site=`http://127.0.0.1:${port}/tools/lab/spike/champion-viewer.html`;
 let up=false;
 for(let i=0;i<300;i++){
  try{if((await fetch(site)).ok){up=true;break;}}catch{}
  await new Promise(r=>setTimeout(r,100));
 }
 assert.ok(up,'Vite did not start');
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1300,height:790},
  serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push('CONSOLE '+m.text());});
 // This page hosts TWO actual game iframes. The parent-only DailyPatch QA
 // wrapper cannot freeze child realms; pin their browser Date before boot.
 // setFixedTime leaves rAF/Phaser timers running and changes no game source.
 await page.clock.setFixedTime(new Date(evidence.qaRuleDateUTC+'T12:00:00.000Z'));
 await page.goto(site,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__devChampionViewer?.state?.().ready,
  null,{timeout:45000});
 const childDays=await page.evaluate(()=>[...document.querySelectorAll('iframe')]
  .map(f=>new f.contentWindow.Date().toISOString().slice(0,10)));
 assert.deepEqual(childDays,[evidence.qaRuleDateUTC,evidence.qaRuleDateUTC],
  'Both real RunScene iframes must use the immutable experiment Daily date');
 const initial=await page.evaluate(()=>{
  const a=window.__devChampionViewer.state();
  const iframes=[...document.querySelectorAll('iframe')];
  return {state:a,canvases:iframes.map(f=>{
   const c=f.contentWindow.__bbGame.canvas;
   return {width:c.width,height:c.height,context:c.getContext('webgl2')||c.getContext('webgl')};
  }).map(x=>({width:x.width,height:x.height,hasContext:!!x.context}))};
 });
 assert.equal(initial.state.seed.endsWith('03'),true);
 assert.equal(initial.canvases.length,2);
 assert.ok(initial.canvases.every(c=>c.width===480&&c.height===270&&c.hasContext));
 const sample=await page.evaluate(()=>{
  const state=window.__devChampionViewer.step(4);
  return {...state,framebuffer:window.__devChampionViewer.framebufferWitness('baseline')};
 });
 assert.ok(sample.lanes.every(l=>l.tick>0));
 const final=await page.evaluate(()=>{
  let state;for(let i=0;i<300;i++){
   state=window.__devChampionViewer.step(4);
   if(state.allFinished)break;
  }
  return {...state,framebuffer:window.__devChampionViewer.framebufferWitness('baseline')};
 });
 console.log('VIEWER_STEP_1200_REAL_MATTER',JSON.stringify({initial,sample,final}));
 assert.ok(final.allFinished,'both real games did not finish');
 assert.equal(final.integrity,'both verified','rendered physics did not reproduce original experiment');
 // Reject a blank/non-rendering framebuffer or a movie that never changes.
 assert.ok(sample.framebuffer.nonzero>10000&&sample.framebuffer.distinctSampledColors>=4,
  'Initial real Phaser framebuffer is blank');
 assert.ok(final.framebuffer.nonzero>10000&&final.framebuffer.distinctSampledColors>=4,
  'Final real Phaser framebuffer is blank');
 assert.notEqual(sample.framebuffer.hash,final.framebuffer.hash,
  'Real Phaser framebuffer did not change despite simulated movement');
 assert.equal(await page.locator('#status-baseline').textContent().then(x=>x.includes('MATCH')),true);
 assert.equal(await page.locator('#status-champion').textContent().then(x=>x.includes('MATCH')),true);
 // Buttons must work after a completed run, including preparing a different
 // formerly heldout seed without carrying over the old model state.
 await page.selectOption('#seed',final.seed.replace(/03$/, '01'));
 await page.click('#restart',{timeout:10000});
 console.log('AFTER_RESTART',JSON.stringify(await page.evaluate(()=>({state:window.__devChampionViewer.state(),summary:document.querySelector('#summary').textContent}))));
 await page.waitForFunction(()=>window.__devChampionViewer.state().ready
  &&window.__devChampionViewer.state().seed.endsWith('01'),null,{timeout:5000});
 const reset=await page.evaluate(()=>window.__devChampionViewer.state());
 assert.ok(reset.lanes.every(x=>x.tick===0));
 assert.ok(reset.lanes.every(x=>x.practice&&!x.hasRecorder&&!x.hasRecord&&x.actualWebGL),
  'Baseline and champion MUST remain explicitly unranked before first tick');
 // New viewer mode: real FIRST GENERATION (not a hand-selected scripted
 // comparator) must retain its own weights, while the frozen champion stays
 // identical across resets. Gen 1 was not evaluated as an independent frozen
 // heldout witness during the original training experiment; never say MATCH.
 await page.selectOption('#compare','gen1');
 await page.click('#restart',{timeout:10000});
 await page.waitForFunction(()=>window.__devChampionViewer.state().ready&&
  window.__devChampionViewer.state().compareMode==='gen1',null,{timeout:5000});
 const gen1start=await page.evaluate(()=>window.__devChampionViewer.state());
 assert.ok(gen1start.lanes.every(x=>x.tick===0&&x.practice&&!x.hasRecorder&&!x.hasRecord));
 const generations=await page.evaluate(()=>{
  let state;for(let i=0;i<300;i++){
   state=window.__devChampionViewer.step(4);
   if(state.allFinished)break;
  }
  return state;
 });
 assert.equal(generations.compareMode,'gen1');
 assert.equal(generations.allFinished,true);
 assert.equal(generations.lanes[0].integrity.startsWith('UNBENCHMARKED'),true,
  'Gen 1 has NO original independent heldout record; do not claim MATCH');
 assert.equal(generations.lanes[1].integrity.startsWith('MATCH'),true,
  'Frozen champion failed archived independent reference on same course');
 assert.ok(generations.lanes.every(x=>x.practice&&!x.hasRecorder&&!x.hasRecord&&x.actualWebGL));
 assert.ok(generations.lanes.every(x=>x.tick===1200));
 const [first,trained]=generations.lanes;
 assert.equal(first.crashed,false);assert.equal(trained.crashed,false);
 assert(Math.abs(first.distance-231.66634879635072)<0.5,'Real Gen 1 diverged from separate rendered QA');
 assert(Math.abs(trained.distance-evidence.heldoutChampion.runs[0].distance)<1,
  'Rendered champion disagrees with original measured physics');
 assert(trained.distance>first.distance+10,'No observed Gen1 to frozen champion difference on known seed');
 assert.equal(await page.locator('#status-baseline').textContent().then(x=>x.includes('UNBENCHMARKED')),true);
 const proofDir=process.env.LAB_CHAMPION_VIEWER_PROOF_DIR;
 if(proofDir){
  await mkdir(proofDir,{recursive:true});
  await writeFile(`${proofDir}/first-generation-vs-final.png`,await page.screenshot({fullPage:true}));
  await writeFile(`${proofDir}/evidence.json`,JSON.stringify({
   kind:'DEV_ONLY_REAL_WEBGL_MATTER_GEN1_VS_FINAL',seed:reset.seed,
   originalFixtureCommit:evidence.sourceCommit,simRevision:evidence.simRevision,
   sourceRuleDay:evidence.qaRuleDateUTC,first,trained,generationOneBenchmarked:false,
   noRankedRuns:true,noGhostRecorder:true,noUserProgress:true,
   browserErrors:errors},null,2)+'\n');
 }
 console.log('PASS_REAL_RENDERED_GEN1_VS_FINAL_UNRANKED',JSON.stringify({
  seed:reset.seed,gen1Distance:first.distance,finalDistance:trained.distance,
  gainM:trained.distance-first.distance,allUnranked:true,
  gen1SourceIndependentHeldout:false,finalOriginalWitness:generations.lanes[1].integrity}));
 console.log('PASS_CHAMPION_VIEWER_RESTART_AND_PHASER_FRAMEBUFFER',JSON.stringify({
  firstDigest:sample.framebuffer.hash,lastDigest:final.framebuffer.hash,resetSeed:reset.seed}));
 assert.deepEqual(errors,[],'browser console errors');
}finally{await browser?.close();server.kill('SIGTERM');}
