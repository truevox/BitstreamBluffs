#!/usr/bin/env node
/** #565 PREREGISTERED PRIVATE finite search of NORMAL PAD ACTIONS in REAL
 * RunScene + Matter. TRAIN-ONLY old courses; never save ghosts, rank or
 * import machine/TAS trajectories into learning demos or model updates.
 */
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdtemp,rm,stat} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {resolve,join,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {PLAN} from './phase0-reach565-v2-controller.mjs';
import {weightsAt} from './phase0-horizon554-core.mjs';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
const root=resolve(import.meta.dirname,'../../..');
export const SOURCE_FILES=['tools/lab/spike/phase0-reach565-plan-v2.json',
 'tools/lab/spike/phase0-reach565-v2-controller.mjs',
 'tools/lab/spike/phase0-reach565-v2-client.mjs',
 'tools/lab/spike/phase0-reach565-v2-run.mjs',
 'tools/lab/spike/phase0-reach565-controller.mjs',
 'tools/lab/spike/phase0-reach565-plan.json',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/phase0-action563-controller.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/entities/Sled.js',
 'src/systems/replay/ruleset.js'];
const args=process.argv.slice(2);
if(args.length!==2||args[0]!=='--out'||
 !/^\/tmp\/[a-zA-Z0-9._-]+\.json(?:\.gz)?$/.test(args[1]))
 throw Error('REACH565_V2_SAFE_TMP_RECEIPT_ONLY');
const outfile=args[1];
const source=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())
 throw Error('REACH565_V2_REQUIRES_COMMITTED_CLEAN_SOURCE');
if(SIM_REVISION!==PLAN.rulesetRevision)throw Error('REACH565_V2_RULESET_MISMATCH');
const originalV1=await readFile(join(root,PLAN.v1Receipt));
if(createHash('sha256').update(originalV1).digest('hex')!==PLAN.v1Sha256)throw Error('REACH565_V2_V1_EVIDENCE_HASH_DRIFT');
const oldV1=JSON.parse(gunzipSync(originalV1));
if(oldV1.source!==PLAN.v1SourceCommit||oldV1.episodeCount!==28||oldV1.results.some(r=>r.seen.forcedHops>0))throw Error('REACH565_V2_V1_MISLABELED');
const ab=await readFile(join(root,PLAN.original543Receipt));
const archivedSha=createHash('sha256').update(ab).digest('hex');
if(archivedSha!==PLAN.original543Sha256)throw Error('REACH565_V2_OLD_TRAIN_CONTROLLER_DRIFT');
const archive=JSON.parse(gunzipSync(ab));
if(archive.starts.length!==30||archive.sourceClean!==true||
 archive.allSixtyChampionsFrozenBeforeBlind!==true)throw Error('REACH565_V2_OLD_TRAIN_NOT_LOCKED');
const priorPath=join(root,'docs/lab/evidence/phase0-action563-pilot-20261130.json.gz');
const priorRaw=await readFile(priorPath);
const priorSha=createHash('sha256').update(priorRaw).digest('hex');
if(priorSha!=='e19d8e4bc88d6c2568c778fac803131986c439aefabc2672034ce95927796488')
 throw Error('REACH565_V2_UNTRUSTED_OLD_FATALITY_COUPLES');
const prior=JSON.parse(gunzipSync(priorRaw));
const paired=PLAN.trainPairs.map(pair=>{
 const seeds=archive.starts[pair.start].arms.risk.generations[0].seeds;
 const seed=seeds[pair.course];
 const original=prior.results.find(r=>r.start===pair.start&&r.course===pair.course&&r.arm==='risk');
 if(!seed?.startsWith('phase0-543-train-')||!original||original.seed!==seed||
  original.cause!==pair.originalFatalCause||original.hazardId!==pair.originalHazardId||
  Math.abs(original.distance-pair.originalRiskCrashDistanceM)>1e-9)
  throw Error('REACH565_V2_ORIGINAL_TRAIN_SEED_FATALITY_MISMATCH');
 return {pair,seed,weights:weightsAt(archive,pair.start,'risk'),original};
});
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceSha256=sha256(Buffer.concat(await Promise.all(SOURCE_FILES.map(async p=>
 Buffer.concat([Buffer.from(p+'\n'),await readFile(join(root,p))])))));
let browser=null,server=null;
const temp=await mkdtemp(join(tmpdir(),'bsb565-legal-v2-'));
const errors=[],started=performance.now();
const results=[];let executedTicks=0;
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,
    'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:temp,emptyOutDir:true,
   rollupOptions:{input:{qa:join(root,'tools/lab/spike/phase0-reach565-v2.html')}}}});
 server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(temp,decodeURIComponent(pathname).slice(1));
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
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/phase0-reach565-v2.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__reach565V2==='function',null,{timeout:45000});
 for(const group of paired){
  for(const arm of PLAN.candidateArms){
   const run=await page.evaluate(input=>window.__reach565V2(input),{
    seed:group.seed,weights:group.weights,pair:group.pair,
    armId:arm.id,ticks:PLAN.episodeTicksCap});
   if(run.seed!==group.seed||run.armId!==arm.id||run.pairStart!==group.pair.start||
    run.pairCourse!==group.pair.course||!Number.isSafeInteger(run.tick)||
    run.tick<1||run.tick>PLAN.episodeTicksCap||
    typeof run.crashed!=='boolean'||!Number.isFinite(run.distance)||
    run.distance<0||!Number.isFinite(run.score)||run.recorderFailures!==0||
    (run.crashed&&run.cause==='survived')||(!run.crashed&&run.cause!=='survived')||
    run.overrideCount>1||run.events.length>205||
    run.firstTouchdown&&run.firstTouchdown.grounded!==true)
    throw Error('REACH565_V2_INVALID_MATTER_EPISODE');
   results.push({start:group.pair.start,course:group.pair.course,
    arm:arm.id,...run});executedTicks+=run.tick;
  }
  console.error('REACH565_V2_PAIR_DONE',JSON.stringify({start:group.pair.start,
   course:group.pair.course,episodes:results.length,
   executedTicks,safeTouchdowns:results.filter(x=>x.clearTick!==null).length}));
 }
 if(results.length!==PLAN.totalEpisodeBudget||
   executedTicks>PLAN.totalPhysicsTickBudget||errors.length)
  throw Error('REACH565_V2_WRONG_BUDGET_OR_BROWSER_ERRORS');
 const report={kind:PLAN.kind,source,sourceClean:true,
  sourceFiles:SOURCE_FILES,sourceSha256,archivedSha,priorSha,plan:PLAN,
  trainOnly:true,forbiddenForModelTraining:true,neverPublicGhost:true,
  noNewBlind:true,noGameWrites:true,
  episodeCount:results.length,executedTicks,results,browserErrors:errors,
  elapsedMs:performance.now()-started};
 await writeFile(outfile,outfile.endsWith('.gz')?gzipSync(JSON.stringify(report)):
  JSON.stringify(report,null,2)+'\n');
 const summary=results.map(r=>({start:r.start,course:r.course,arm:r.arm,
  tick:r.tick,distance:r.distance,crashed:r.crashed,cause:r.cause,
  firstHopTick:r.firstHopTick,target:r.target,
  clearTick:r.clearTick,firstTouchdown:r.firstTouchdown,
  nativeHops:r.seen.nativeHops,forcedHops:r.seen.forcedHops}));
 console.log('REACH565_V2_ACTUAL_MATTER_TRAIN_ONLY',JSON.stringify({source,sourceSha256,
  episodes:results.length,executedTicks,safeTouchdowns:results.filter(r=>r.clearTick!==null).length,
  results:summary,outfile,elapsedMs:report.elapsedMs}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}
