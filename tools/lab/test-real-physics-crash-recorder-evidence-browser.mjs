#!/usr/bin/env node
/**
 * #122: replay the existing 36,000-tick / 43-episode real Matter workload in
 * compiled Chromium main thread and genuine module Workers, this time requiring
 * the actual crash-ending GhostRecorder and finalized GhostTape on every crash.
 * The source-pinned qa-real-physics-runner.mjs is imported unchanged.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {build} from 'vite';
import {chromium} from 'playwright';

const root=resolve(import.meta.dirname,'../..');
const dist=await mkdtemp(join(tmpdir(),'bsb122-crash-recorder-'));
let server,browser;
// A synchronous page.evaluate must not be allowed to strand the CI process.
const hostWatchdog=setTimeout(()=>{
 console.error('FAIL_CRASH_RECORDER_QA_HOST_WATCHDOG');
 process.exit(124);
},9*60*1000);
hostWatchdog.unref();
try{
 const dirty=execFileSync('git',['status','--porcelain','--untracked-files=all'],{cwd:root,encoding:'utf8'}).trim();
 assert.equal(dirty,'','source tree must be clean for attributable QA');
 const sourceSha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const baseSha=execFileSync('git',['merge-base','HEAD','origin/main'],{cwd:root,encoding:'utf8'}).trim();
 const pinnedRunnerDiff=execFileSync('git',['diff',baseSha,'HEAD','--','tools/lab/qa-real-physics-runner.mjs'],{cwd:root,encoding:'utf8'});
 assert.equal(pinnedRunnerDiff,'','historically source-pinned physics runner must remain unchanged from main');
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:dist,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/qa-real-physics-evidence.html')}}}});
 server=createServer(async(req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://local.invalid').pathname),rel=pathname.slice(1);
  if(pathname==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(dist,rel);
  if(!rel||!file.startsWith(dist+sep)){res.writeHead(403).end();return;}
  try{
   if(!(await stat(file)).isFile())throw Error('missing');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:960,height:540}}),errors=[];
 page.on('pageerror',error=>errors.push(error.stack||error.message));
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/qa-real-physics-evidence.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!window.__realPhysicsEvidenceQa,{timeout:20000});
 const longHaul=await page.evaluate(async({targetTicks,masks})=>{
  const qa=window.__realPhysicsEvidenceQa;
  const send=(spec,id)=>{
   const worker=qa.spawn();
   return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{worker.terminate();reject(Error('crash-recorder Worker timed out at episode '+id));},60000);
    worker.onmessage=e=>{
     clearTimeout(timeout);worker.terminate();
     if(e.data?.kind!=='physics-evidence-qa-result'||e.data.id!==id)
      reject(Error('invalid crash-recorder Worker response at episode '+id+': '+(e.data?.error||e.data?.kind)));
     else resolve(e.data.result);
    };
    worker.onerror=e=>{clearTimeout(timeout);worker.terminate();reject(Error('crash-recorder Worker error: '+e.message));};
    worker.onmessageerror=()=>{clearTimeout(timeout);worker.terminate();reject(Error('crash-recorder Worker message decode failure'));};
    worker.postMessage({kind:'run-physics-evidence-qa',id,spec});
   });
  };
  let actualTicks=0,episodes=0,crashes=0,causalCheckpoints=0,recorderCheckpoints=0;
  let crashTapes=0,tapeInputRows=0,tapeCheckpointRows=0,tapeTraceChars=0;
  const observedMasks=new Set(),observedPolicies=new Set(),samples=[];
  while(actualTicks<targetTicks){
   if(episodes>=1000)throw Error('crash-recorder long-haul episode safety cap reached');
   const biomeMask=masks[episodes%masks.length];
   const policy=episodes%2?'tricks':'neutral';
   const spec={seed:'BB-300S-AGGREGATE-'+episodes,biomeMask,level:12,policy,
    ticks:Math.min(1200,targetTicks-actualTicks),stubRender:true};
   const main=qa.run(spec);
   if(!Number.isSafeInteger(main.tick)||main.tick<1||main.tick>spec.ticks)
    throw Error('invalid/zero main-thread progress at episode '+episodes);
   const worker=await send(spec,episodes+2000);
   if(JSON.stringify(worker)!==JSON.stringify(main))
    throw Error('300s main/Worker recorder or causal mismatch at episode '+episodes+
     ' (seed '+spec.seed+', mask '+biomeMask+', policy '+policy+')');
   if(!main.recorderObserved||main.recorderFailures!==0||!Array.isArray(main.recorderFingerprints))
    throw Error('missing or failed recorder evidence at episode '+episodes);
   if(main.crashed){
    if(!main.recorderFinalized||!main.tapeEvidence)
     throw Error('crash-ending episode has no finished GhostTape at episode '+episodes);
    const tape=main.tapeEvidence;
    if(tape.seed!==spec.seed||tape.biomeMask!==biomeMask||tape.mode!=='normal'||
       tape.endTick!==main.recorderLastTick||tape.endTick>main.tick||
       tape.checkpoints.length!==main.recorderFingerprints.length||
       tape.inputs.length<1||tape.trace.length<1)
     throw Error('finished crash GhostTape failed source/recorder reconciliation at episode '+episodes);
    if(tape.checkpoints.some((row,i)=>row[0]!==main.recorderFingerprints[i].tick))
     throw Error('finished tape checkpoints do not align with captured fingerprints at episode '+episodes);
    crashTapes++;
    tapeInputRows+=tape.inputs.length;
    tapeCheckpointRows+=tape.checkpoints.length;
    tapeTraceChars+=tape.trace.length;
   }else if(main.recorderFinalized||main.tapeEvidence!==null){
    throw Error('surviving episode falsely claims finalized crash tape at episode '+episodes);
   }
   actualTicks+=main.tick;episodes++;observedMasks.add(biomeMask);observedPolicies.add(policy);
   causalCheckpoints+=main.checkpoints.length;
   recorderCheckpoints+=main.recorderFingerprints.length;
   if(main.crashed)crashes++;
   samples.push({seed:main.seed,biomeMask,policy,ticks:main.tick,crashed:main.crashed,
    score:main.score,distance:main.distance,causalCheckpoints:main.checkpoints.length,
    recorderCheckpoints:main.recorderFingerprints.length,recorderFinalized:main.recorderFinalized,
    tapeEndTick:main.tapeEvidence?.endTick??null,tapeInputRows:main.tapeEvidence?.inputs.length??0});
  }
  if(actualTicks!==targetTicks)throw Error('long-haul actual tick total mismatch');
  if(episodes!==43||crashes!==28)throw Error('fixed 300s episode/crash schedule changed unexpectedly');
  if(JSON.stringify([...observedMasks].sort((a,b)=>a-b))!==JSON.stringify([...masks].sort((a,b)=>a-b)))
   throw Error('long-haul did not cover every biome-mask configuration');
  if(observedPolicies.size!==2)throw Error('long-haul did not exercise both fixed input policies');
  if(crashTapes!==crashes)throw Error('not every natural crash has finalized recorder evidence');
  if(causalCheckpoints<100||recorderCheckpoints<100||tapeCheckpointRows<1||tapeTraceChars<1)
   throw Error('causal/recorder/tape coverage unexpectedly low');
  return {actualTicks,simulatedSeconds:actualTicks/120,episodes,crashes,
   causalCheckpoints,recorderCheckpoints,crashTapes,crashRecorderUnobserved:crashes-crashTapes,
   tapeInputRows,tapeCheckpointRows,tapeTraceChars,
   biomeMasks:[...observedMasks].sort((a,b)=>a-b),
   policies:[...observedPolicies].sort(),samples};
 },{targetTicks:36000,masks:[0,1,2,4,8,16,32,64,128,256,512,1024,2047]});
 assert.equal(longHaul.actualTicks,36000);
 assert.equal(longHaul.episodes,43);
 assert.equal(longHaul.crashes,28);
 assert.equal(longHaul.simulatedSeconds,300);
 assert.equal(longHaul.biomeMasks.length,13);
 assert.deepEqual(longHaul.policies,['neutral','tricks']);
 assert.equal(longHaul.crashTapes,longHaul.crashes);
 assert.equal(longHaul.crashRecorderUnobserved,0);
 assert(longHaul.episodes>=13&&longHaul.causalCheckpoints>=100);
 assert.deepEqual(errors,[],'browser errors');
 console.log('PASS_REAL_RUNSCENE_WORKER_CRASH_RECORDER_300S_AGGREGATE',JSON.stringify({sourceSha,...longHaul}));
}finally{
 clearTimeout(hostWatchdog);
 await browser?.close();
 if(server)await new Promise(done=>server.close(done));
 await rm(dist,{recursive:true,force:true});
}
