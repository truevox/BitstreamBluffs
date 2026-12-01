#!/usr/bin/env node
/** Build a QA-only RunScene/Matter image using a Phaser presentation shell
 * alias, then run the SAME code in main thread and a real Chromium Worker.
 * Production Phaser and game bundle are not changed by this build.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {build} from 'vite';
import {chromium} from 'playwright';
import {PHYSICS_QA_CASES} from './qa-real-physics-policy.mjs';
const root=resolve(import.meta.dirname,'../..');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const uncommitted=execFileSync('git',['status','--porcelain=v1','--untracked-files=all'],{
 cwd:root,encoding:'utf8'
}).trim();
if(uncommitted)throw Error('Refusing to source-stamp a dirty QA build at '+sourceSha+
 ': '+uncommitted.split('\n').slice(0,6).join('; '));
// A browser main-thread evaluate can block before the per-Worker 60s timer
// exists. This standalone-process deadline still fires in the Node host.
// Workflow timeout is 12min; kill the actual QA process after 9min instead of
// hanging forever or emitting a misleading partially complete PASS.
const qaWatchdog=setTimeout(()=>{
 console.error('FAIL_REAL_RUNSCENE_WORKER_QA_WATCHDOG: exceeded 9min at '+sourceSha);
 process.exit(124);
},9*60*1000);
qaWatchdog.unref();
const dist=await mkdtemp(join(tmpdir(),'bsb122-realphysics-'));
let server,browser;
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:dist,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/qa-real-physics.html')}}}});
 server=createServer(async(req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://local.invalid').pathname),rel=pathname.slice(1);
  if(pathname==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(dist,rel);
  if(!rel||!file.startsWith(dist+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('missing');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:960,height:540}}),errors=[];
 page.on('pageerror',error=>errors.push(error.stack||error.message));
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/qa-real-physics.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!window.__realPhysicsQa&&
  !!window.__physicsThroughputQa&&!!window.__physicsMainThroughputQa,{timeout:15000});
 const cases=PHYSICS_QA_CASES;
 const golden=JSON.parse(await readFile(resolve(root,'tools/lab/qa-real-physics-golden.json'),'utf8'));
 const reports=await page.evaluate(async cases=>{
  const results=[];
  const send=(spec,id)=>{
   const worker=window.__realPhysicsQa.spawn();
   return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('worker timed out')),30000);
    worker.onmessage=e=>{clearTimeout(timeout);resolve(e.data);};
    worker.onerror=e=>{clearTimeout(timeout);reject(Error('worker error: '+e.message));};
    worker.postMessage({kind:'run-physics-qa',id,spec});
   }).finally(()=>worker.terminate());
  };
  for(const spec of cases){
   const main=window.__realPhysicsQa.runPhysicsEpisode(spec);
   const got=await send(spec,7);
   results.push({spec,main,worker:got});
  }
  // Every new Worker recreates independent physics state; no hidden runId,
  // current date or previous episode may contaminate a fixed seed.
  const repeated=await send(cases[0],8);
  if(repeated.kind!=='physics-qa-result'||
   JSON.stringify(repeated.result)!==JSON.stringify(results[0].main))
   throw Error('Repeated Worker run drifted from fixed-seed real physics');
  const refused=await send({...cases[0],ticks:36001},9);
  if(refused.kind!=='physics-qa-error'||refused.id!==9||
   !refused.error.includes('Invalid real physics QA episode'))
   throw Error('Invalid oversized physics request not rejected');
  return results;
 },cases);
 for(const r of reports){
  assert.equal(r.worker.kind,'physics-qa-result',r.worker.error);
  assert.deepEqual(r.worker.result,r.main,'worker/main physics evidence mismatch');
  assert.ok(r.main.checkpoints.length>=2);
  assert.deepEqual({seed:r.main.seed,tick:r.main.tick,crashed:r.main.crashed,
   score:r.main.score,checkpoints:r.main.checkpoints.map(x=>[x.tick,x.combined])},
   golden.find(g=>g.seed===r.spec.seed),'compiled Chromium deviated from pinned golden');
 }
 // A sequential MAIN-thread reference for the same 12 authoritative
 // physics episodes, independently equal to every worker's golden result.
 const mainBaseline=await page.evaluate(({cases,expected})=>
  window.__physicsMainThroughputQa({
   runPhysicsEpisode:window.__realPhysicsQa.runPhysicsEpisode,cases,expected}),
  {cases,expected:reports.map(x=>x.main)});
 assert.equal(mainBaseline.kind,'main-thread');
 assert.equal(mainBaseline.jobs,cases.length*4);
 assert.equal(mainBaseline.actualTicks,4*reports.reduce((s,r)=>s+r.main.tick,0));
 assert(mainBaseline.elapsedMs>0&&mainBaseline.throughputTicksPerWallSec>0);
 assert.equal(mainBaseline.memoryMiB,null);
 // Real-world throughput diagnostics, NOT a device entitlement grant or
 // physical low-end Chromebook QA. Each lane starts an actual Worker running
 // the exact same previously golden-validated RunScene/Matter physics.
 const measured=await page.evaluate(async({cases,expected})=>{
  const qa=window.__realPhysicsQa;
  return window.__physicsThroughputQa({
   spawn:qa.spawn,cases,expected,workerCountLevels:[1,2,4]});
 },{cases,expected:reports.map(x=>x.main)});
 assert.deepEqual(measured.results.map(x=>x.lanes),[1,2,4]);
 assert.equal(measured.baseWebAuthorizedSimSlots,1);
 for(const metric of measured.results){
  assert.equal(metric.jobs,cases.length*4);
  assert.equal(metric.workersStarted,metric.lanes);
  assert.equal(metric.workerTerminationRequests,metric.lanes);
  assert.equal(metric.peakActiveTasks,metric.lanes);
  assert.equal(metric.actualTicks,4*reports.reduce((s,r)=>s+r.main.tick,0));
  assert(metric.throughputTicksPerWallSec>0&&metric.elapsedMs>0);
  assert.equal(metric.memoryMiB,null);
  assert.equal(metric.thermalC,null);
 }
 // Extend short fixed witnesses to the same cumulative 300 simulated-second
 // exposure already used by the native render-on/off gate. Every episode is a
 // fresh production RunScene/Matter world; crashes terminate only that episode.
 // Main and genuine module Worker receive byte-identical specs and are compared
 // at every native 120-tick causal checkpoint plus terminal recorder/score state.
 const longHaul=await page.evaluate(async({targetTicks,masks})=>{
  const qa=window.__realPhysicsQa;
  const send=(spec,id)=>{
   const worker=qa.spawn();
   return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{worker.terminate();reject(Error('long-haul Worker timed out at episode '+id));},60000);
    worker.onmessage=e=>{
     clearTimeout(timeout);worker.terminate();
     if(e.data?.kind!=='physics-qa-result'||e.data.id!==id)
      reject(Error('invalid long-haul Worker response at episode '+id));
     else resolve(e.data.result);
    };
    worker.onerror=e=>{clearTimeout(timeout);worker.terminate();reject(Error('long-haul Worker error: '+e.message));};
    worker.onmessageerror=()=>{clearTimeout(timeout);worker.terminate();reject(Error('long-haul Worker message decode failure'));};
    worker.postMessage({kind:'run-physics-qa',id,spec});
   });
  };
  let actualTicks=0,episodes=0,crashes=0,checkpointCount=0,recorderCheckpoints=0;
  let crashRecorderUnobserved=0,recorderVerifiedEpisodes=0;
  const observedMasks=new Set(),observedPolicies=new Set(),samples=[];
  while(actualTicks<targetTicks){
   if(episodes>=1000)throw Error('long-haul episode safety cap reached');
   const biomeMask=masks[episodes%masks.length];
   const policy=episodes%2?'tricks':'neutral';
   const spec={seed:'BB-300S-AGGREGATE-'+episodes,biomeMask,level:12,policy,
    ticks:Math.min(1200,targetTicks-actualTicks),stubRender:true};
   const main=qa.runPhysicsEpisode(spec);
   if(!Number.isSafeInteger(main.tick)||main.tick<1||main.tick>spec.ticks)
    throw Error('invalid/zero main-thread progress at episode '+episodes);
   const worker=await send(spec,episodes+1000);
   if(JSON.stringify(worker)!==JSON.stringify(main))
    throw Error('300s main/Worker causal or terminal mismatch at episode '+episodes+
     ' (seed '+spec.seed+', mask '+biomeMask+', policy '+policy+')');
   // Existing source-pinned QA runner clears the recorder at Game Over.
   // Its default recorderFailures:0 is not evidence if its recorder is gone.
   // Compare available native receipts, never pretend a missing receipt passed.
   const hasRecorder=Array.isArray(main.recorderFingerprints);
   if(!main.crashed&&!hasRecorder)
    throw Error('live GhostRecorder absent on surviving episode '+episodes);
   if(hasRecorder){
    recorderVerifiedEpisodes++;
    if(main.recorderFailures!==0)throw Error('GhostRecorder failure at episode '+episodes);
   }else if(main.crashed)crashRecorderUnobserved++;
   actualTicks+=main.tick;episodes++;observedMasks.add(biomeMask);observedPolicies.add(policy);
   checkpointCount+=main.checkpoints.length;
   recorderCheckpoints+=hasRecorder?main.recorderFingerprints.length:0;
   if(main.crashed)crashes++;
   samples.push({seed:main.seed,biomeMask,policy,ticks:main.tick,crashed:main.crashed,
    score:main.score,distance:main.distance,checkpoints:main.checkpoints.length,
    recorderObserved:hasRecorder,
    recorderCheckpoints:hasRecorder?main.recorderFingerprints.length:0});
  }
  if(actualTicks!==targetTicks)throw Error('long-haul actual tick total mismatch');
  if(JSON.stringify([...observedMasks].sort((a,b)=>a-b))!==JSON.stringify([...masks].sort((a,b)=>a-b)))
   throw Error('long-haul did not cover every biome-mask configuration');
  if(observedPolicies.size!==2)throw Error('long-haul did not exercise both fixed input policies');
  if(checkpointCount<100||recorderCheckpoints<100)
   throw Error('long-haul causal/recorder checkpoint coverage unexpectedly low');
  if(recorderVerifiedEpisodes+crashRecorderUnobserved!==episodes)
   throw Error('incomplete GhostRecorder observation accounting');
  return {actualTicks,simulatedSeconds:actualTicks/120,episodes,crashes,
   causalCheckpoints:checkpointCount,recorderCheckpoints,
   recorderVerifiedEpisodes,crashRecorderUnobserved,
   biomeMasks:[...observedMasks].sort((a,b)=>a-b),
   policies:[...observedPolicies].sort(),samples};
 },{targetTicks:36000,masks:[0,1,2,4,8,16,32,64,128,256,512,1024,2047]});
 assert.equal(longHaul.actualTicks,36000);
 assert.equal(longHaul.simulatedSeconds,300);
 assert.equal(longHaul.biomeMasks.length,13);
 assert.deepEqual(longHaul.policies,['neutral','tricks']);
 assert(longHaul.episodes>=13&&longHaul.causalCheckpoints>=100);
 assert.equal(longHaul.recorderVerifiedEpisodes+longHaul.crashRecorderUnobserved,longHaul.episodes);
 assert.ok(longHaul.crashRecorderUnobserved<=longHaul.crashes);
 assert.deepEqual(errors,[],'browser errors');
 console.log('PASS_REAL_RUNSCENE_WORKER_300S_AGGREGATE_PARITY',JSON.stringify({sourceSha,...longHaul}));
 console.log('PASS_REAL_RUNSCENE_WORKER_THROUGHPUT_QA',JSON.stringify({
  browserHints:await page.evaluate(()=>({hardwareConcurrency:navigator.hardwareConcurrency??null,
   deviceMemoryGiB:navigator.deviceMemory??null,visibility:document.visibilityState})),
  mainBaseline,
  // Descriptive end-to-end ratios, NOT a CI threshold or a Chromebook forecast.
  ratiosVsMain:measured.results.map(m=>({lanes:m.lanes,
   workerToMainTicksPerSecRatio:Math.round(100*m.throughputTicksPerWallSec/
    mainBaseline.throughputTicksPerWallSec)/100})),
  ...measured}));
 console.log('PASS_REAL_RUNSCENE_MATTER_MAIN_VS_WORKER',JSON.stringify(reports.map(r=>({
  seed:r.spec.seed,tick:r.main.tick,crashed:r.main.crashed,score:r.main.score,
  checkpoints:r.main.checkpoints.map(x=>[x.tick,x.combined])}))));
}finally{await browser?.close();if(server)await new Promise(done=>server.close(done));
 await rm(dist,{recursive:true,force:true});}
