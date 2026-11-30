#!/usr/bin/env node
/** P0 #554: independent 30-start FROZEN controller 20s/60s real-Matter horizon study.
 * Commit source BEFORE opening any new fresh blind courses. No policy training.
 */
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {join,resolve,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {PLAN,weightsAt,courseSeed,verdict,summarize} from './phase0-horizon554-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const sourceFiles=['tools/lab/spike/phase0-horizon554-plan.json',
 'tools/lab/spike/phase0-horizon554-core.mjs',
 'tools/lab/spike/phase0-horizon554-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-client.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/systems/replay/ruleset.js'];
const args=process.argv.slice(2),smoke=args[0]==='--smoke';
if((smoke&&args.length!==1)||(!smoke&&(args.length!==2||args[0]!=='--out'||
 !/^\/tmp\/[A-Za-z0-9._-]+\.json(?:\.gz)?$/.test(args[1]))))
 throw Error('HORIZON554_CLI_ONLY_SMOKE_OR_SAFE_TMP_OUT');
const outfile=smoke?null:args[1];
const source=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())
 throw Error('HORIZON554_REQUIRES_CLEAN_COMMITTED_SOURCE');
if(SIM_REVISION!==PLAN.simRevision)throw Error('HORIZON554_DIFFERENT_SIM_REVISION');
const archiveCompressed=await readFile(join(root,PLAN.originalArchivedReceipt));
const archiveSha=createHash('sha256').update(archiveCompressed).digest('hex');
if(archiveSha!==PLAN.originalArchivedReceiptSha256)
 throw Error('HORIZON554_TRAINED_POLICY_ARCHIVE_TAMPERED');
const archive=JSON.parse(gunzipSync(archiveCompressed).toString());
if(archive.source!==PLAN.originalTrainSource||archive.starts.length!==30||
 !archive.allSixtyChampionsFrozenBeforeBlind||archive.sourceClean!==true||
 archive.simRevision!==PLAN.simRevision)throw Error('HORIZON554_WRONG_ORIGINAL_PROVENANCE');
const sourceDigest=createHash('sha256');
for(const f of sourceFiles){sourceDigest.update(f+'\n');sourceDigest.update(await readFile(join(root,f)));}
const sourceSha256=sourceDigest.digest('hex');
const frozen=Array.from({length:30},(_,i)=>({index:i,
 stock:[...weightsAt(archive,i,'stock')],risk:[...weightsAt(archive,i,'risk')]}));
const started=performance.now(),errors=[];
let server=null,browser=null,episodes=0,totalTicks=0;
const temp=await mkdtemp(join(tmpdir(),'bsb554-horizon-'));
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,
   'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:temp,emptyOutDir:true,rollupOptions:{
   input:{qa:resolve(root,'tools/lab/spike/linear27.html')}}}});
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(temp,decodeURIComponent(path).slice(1));
  if(!file.startsWith(temp+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('not file');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'});
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/linear27.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&
  typeof window.__labBaseline==='function',null,{timeout:45000});
 const evaluate=async(seed,weights,ticks)=>{
  const r=await page.evaluate(({seed,weights,ticks})=>weights===null?
   window.__labBaseline(seed,ticks):window.__labPhase0(seed,weights,ticks),
   {seed,weights,ticks});
  if(r.seed!==seed||!Number.isSafeInteger(r.tick)||r.tick<1||r.tick>ticks||
   !Number.isFinite(r.distance)||r.distance<0||!Number.isFinite(r.score)||
   typeof r.crashed!=='boolean'||r.recorderFailures!==0||
   !Array.isArray(r.checkpoints))throw Error('HORIZON554_BAD_PHYSICS_RESULT');
  episodes++;totalTicks+=r.tick;
  return {seed,tick:r.tick,crashed:r.crashed,distance:r.distance,score:r.score,
   witness:r.checkpoints.at(-1)?.combined??null,
   witness2400:r.checkpoints.find(x=>x.tick===2400)?.combined??null};
 };
 if(smoke){
  const oldSeed=archive.starts[0].arms.stock.generations[0].seeds[0];
  const a=await evaluate(oldSeed,null,2400);
  const b=await evaluate(oldSeed,frozen[0].stock,7200);
  if(errors.length)throw Error('HORIZON554_BROWSER_SMOKE_ERRORS '+errors.join('|'));
  console.log('HORIZON554_REAL_MATTER_SMOKE_TRAIN_SEED_NO_NEW_BLIND',
   JSON.stringify({source,sourceSha256,episodes,totalTicks,short:a,long:b,
    neverOpenedFreshStudySeeds:true}));
 }else{
  const starts=[];
  for(let i=0;i<PLAN.populations;i++){
   const record={index:i,horizons:{}};
   for(const ticks of PLAN.horizonTicks){
    const h={reference:{runs:[]},stock:{runs:[]},risk:{runs:[]}};
    for(let c=0;c<PLAN.freshCoursesPerPopulation;c++){
     const seed=courseSeed(i,c);
     for(const arm of PLAN.arms){
      const weights=arm==='reference'?null:frozen[i][arm];
      h[arm].runs.push(await evaluate(seed,weights,ticks));
     }
    }
    for(const arm of ['stock','risk'])h[arm].verdict=verdict(h.reference.runs,h[arm].runs);
    record.horizons[String(ticks)]=h;
   }
   starts.push(record);
   console.error('HORIZON554_REAL_PHYSICS_START',JSON.stringify({start:i+1,
    of:PLAN.populations,episodes,totalTicks}));
  }
  if(episodes!==PLAN.episodeBudget||errors.length)
   throw Error('HORIZON554_BROKEN_EPISODE_BUDGET_OR_BROWSER_ERRORS');
  const consistency={prefixChecked:0,reachedLongAfterShort:0,shortHorizonCrashStable:0};
  for(const s of starts){
   const short=s.horizons['2400'],long=s.horizons['7200'];
   for(const arm of PLAN.arms){
    for(let c=0;c<4;c++){
     const a=short[arm].runs[c],b=long[arm].runs[c];
     if(a.seed!==b.seed)throw Error('HORIZON554_PAIRED_COURSE_MISMATCH');
     if(a.crashed){
      if(JSON.stringify(a)!==JSON.stringify(b))
       throw Error('HORIZON554_SHORT_CRASH_REPLAY_DRIFT');
      consistency.shortHorizonCrashStable++;
     }else{
      if(a.tick!==2400||b.tick<2400||a.witness!==b.witness2400)
       throw Error('HORIZON554_20S_CAUSAL_PREFIX_DRIFT');
      consistency.reachedLongAfterShort++;
     }
     consistency.prefixChecked++;
    }
   }
  }
  const summary=summarize(starts);
  const receipt={kind:'PHASE0_554_FROZEN_MULTISTART_20S_60S_REAL_MATTER',
   source,sourceClean:true,sourceFiles,sourceSha256,
   archivedTrainedReceiptSha256:archiveSha,
   allFrozenBeforeFreshEvaluation:true,noNewTraining:true,neverReoptimized:true,
   plan:PLAN,simRevision:SIM_REVISION,frozen,
   starts,episodes,totalTicks,summary,consistency,
   browserErrors:errors,elapsedMs:performance.now()-started,
   safety:{noPlayerRewards:true,noDemonstrationTraining:true,
    noModelAbi:true,noGameplayChanges:true,noTwoMinutePlayerProof:true}};
  await writeFile(outfile,outfile.endsWith('.gz')?gzipSync(JSON.stringify(receipt)):
   JSON.stringify(receipt,null,2)+'\n');
  console.log('HORIZON554_FULL_REAL_MATTER_MULTISTART',JSON.stringify({
   source,sourceSha256,episodes,totalTicks,summary,consistency,
   outfile,elapsedMs:receipt.elapsedMs}));
 }
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}
