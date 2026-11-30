#!/usr/bin/env node
/** #535: pair-matched 27-weight fitness penalty A/B with real physical RunScene.
 * NEVER runs player AI training. First ALL 60 champions freeze, THEN blind.
 * Run a committed CLEAN source with exact 2026-11-29 real Chromium physics.
 */
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {join,resolve,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {checkedWeights,fitness} from './linear27-controller.mjs';
import {PLAN,candidates,courseSeed,select,verdict,summary} from './phase0-risk543-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const files=['tools/lab/spike/phase0-risk543-plan.json',
 'tools/lab/spike/phase0-risk543-core.mjs',
 'tools/lab/spike/phase0-risk543-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-client.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/systems/replay/ruleset.js'];
let outfile=null,smokeTrain=false;
for(let i=2;i<process.argv.length;i+=2){
 const key=process.argv[i],v=process.argv[i+1];
 if(!v||v.startsWith('--'))throw Error('RISK543_UNSUPPORTED_CLI');
 if(key==='--out'&&outfile===null)outfile=v;
 else if(key==='--smoke-train'&&!smokeTrain&&v==='true')smokeTrain=true;
 else throw Error('RISK543_UNSUPPORTED_CLI');
}
if(outfile!==null&&(!outfile.startsWith('/tmp/')||outfile.length>500||
 !/\.json(?:\.gz)?$/.test(outfile)))throw Error('RISK543_UNSAFE_OUTPUT');
const source=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())
 throw Error('RISK543_REQUIRES_COMMITTED_CLEAN_SOURCE');
const hash=createHash('sha256');
for(const f of files){hash.update(f+'\n');hash.update(await readFile(join(root,f)));}
const sourceSha=hash.digest('hex');
if(SIM_REVISION!==PLAN.simRevision)throw Error('RISK543_DIFFERENT_SIM_REVISION');
const stamp=performance.now();
let browser=null,server=null,episodes=0,trainingTicks=0,blindTicks=0;
const errors=[],temp=await mkdtemp(join(tmpdir(),'bsb535-survivor-'));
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
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/linear27.html`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&
  typeof window.__labBaseline==='function',null,{timeout:45000});
 const physics=async(seed,weights,phase)=>{
  const r=await page.evaluate(({seed,weights})=>weights===null?
   window.__labBaseline(seed,1200):window.__labPhase0(seed,weights,1200),
   {seed,weights});
  if(r.seed!==seed||!Number.isSafeInteger(r.tick)||r.tick<1||r.tick>1200||
   !Number.isFinite(r.distance)||r.distance<0||!Number.isFinite(r.score)||
   typeof r.crashed!=='boolean'||r.recorderFailures!==0||
   !Array.isArray(r.checkpoints))throw Error('RISK543_BAD_REAL_PHYSICS_RESULT');
  episodes++;
  if(phase==='training')trainingTicks+=r.tick;else blindTicks+=r.tick;
  return {seed,tick:r.tick,distance:r.distance,score:r.score,crashed:r.crashed,
   fitnessStock:fitness(r),witness:r.checkpoints.at(-1)?.combined??null};
 };
 const starts=[],planned=smokeTrain?1:PLAN.starts;
 // Training arms share a source & genesis; actual per-arm RunScene evaluations
 // run independently. All seeds are disjoint across 30 starts and blind phase.
 for(let index=0;index<planned;index++){
  const record={index,arms:{}};
  for(const arm of PLAN.arms){
   let incumbent=null,gen1=null;const generations=[];
   for(let gen=0;gen<PLAN.generations;gen++){
    const current=candidates(index,gen,incumbent),rows=[];
    const seeds=Array.from({length:4},(_,i)=>courseSeed(index,'train',gen,i));
    for(let i=0;i<8;i++){
     const runs=[];
     for(const seed of seeds)runs.push(await physics(seed,current[i],'training'));
     rows.push({index:i,weights:current[i],runs});
    }
    const chosen=select(current,rows.map(x=>x.runs),arm);
    incumbent=checkedWeights([...chosen.weights]);
    if(gen===0)gen1=checkedWeights([...incumbent]);
    generations.push({generation:gen,seeds,selectedIndex:chosen.index,
     selectedFitness:chosen.fitness,selectedStats:chosen.stats,selectedFallback:chosen.fallback,eligibleCount:chosen.eligibleCount,minMean:chosen.minMean,minWorst:chosen.minWorst,candidates:rows});
   }
   record.arms[arm]={generations,frozenGen1:[...gen1],frozenFinal:[...incumbent]};
  }
  starts.push(record);
  console.error('RISK543_TRAINED',JSON.stringify({population:index+1,of:planned,episodes,trainingTicks}));
 }
 const freezeMs=performance.now()-stamp;
 if(smokeTrain){
  if(errors.length)throw Error('RISK543_JS_ERRORS '+errors.join('|'));
  const report={kind:'RISK543_TRAIN_ONLY_NO_BLIND',source,sourceSha,episodes,
   trainingTicks,sourceClean:true,smokeTrain:true,neverReadBlind:true,errors};
  if(outfile)await writeFile(outfile,JSON.stringify(report,null,2)+'\n');
  console.log('RISK543_TRAIN_ONLY_SMOKE_PASS',JSON.stringify(report));
 }else{
  if(starts.length!==30||episodes!==30*2*2*8*4)throw Error('RISK543_PREMATURE_BLIND');
  console.error('RISK543_ALL_60_FINAL_BRAINS_FROZEN_BEFORE_FIRST_BLIND',JSON.stringify({episodes,freezeMs}));
  for(const record of starts){
   const seeds=Array.from({length:4},(_,i)=>courseSeed(record.index,'blind',0,i));
   record.reference=[];
   for(const seed of seeds)record.reference.push(await physics(seed,null,'blind'));
   for(const arm of PLAN.arms){
    const branch=record.arms[arm];
    branch.blindGen1=[];branch.blindFinal=[];
    for(const seed of seeds)branch.blindGen1.push(await physics(seed,branch.frozenGen1,'blind'));
    for(const seed of seeds)branch.blindFinal.push(await physics(seed,branch.frozenFinal,'blind'));
    branch.verdict=verdict(record.reference,branch.blindFinal);
    branch.gen1ToFinal=verdict(branch.blindGen1,branch.blindFinal);
   }
   console.error('RISK543_BLIND',JSON.stringify({population:record.index+1,
    stock:record.arms.stock.verdict.passes,
    risk:record.arms.risk.verdict.passes,
    stockCrashes:record.arms.stock.verdict.championCrashes,
    riskCrashes:record.arms.risk.verdict.championCrashes}));
  }
  if(episodes!==PLAN.fullEpisodes||errors.length)throw Error('RISK543_WRONG_EPISODES_OR_BROWSER_ERRORS');
  const trainingTicksByArm=Object.fromEntries(PLAN.arms.map(arm=>[arm,starts.reduce((sum,start)=>sum+start.arms[arm].generations.reduce((gSum,g)=>gSum+g.candidates.reduce((cSum,c)=>cSum+c.runs.reduce((rSum,r)=>rSum+r.tick,0),0),0),0)]));
  const result={kind:'PHASE0_543_UNAPPROVED_RISK_CONSISTENT_REAL_MATTER_AB',
   source,sourceClean:true,sourceFiles:files,sourceSha256:sourceSha,
   plan:PLAN,simRevision:SIM_REVISION,utcDailyRule:PLAN.utcDailyRule,
   freezeMs,allSixtyChampionsFrozenBeforeBlind:true,episodes,trainingTicksByArm,
   trainingTicks,blindTicks,starts,summary:summary(starts),
   browserErrors:errors,elapsedMs:performance.now()-stamp,
   safety:{noPlayerRewards:true,noTrainingFromAIOrTASDemonstrations:true,
    noModelAbi:true,noGameplayChanges:true,noTwoMinutePlayerProof:true}};
  if(outfile)await writeFile(outfile.endsWith('.gz')?outfile:outfile,
   outfile.endsWith('.gz')?gzipSync(JSON.stringify(result)):JSON.stringify(result,null,2)+'\n');
  console.log('RISK543_FULL_REAL_MATTER_AB',JSON.stringify({source,sourceSha256:sourceSha,
   episodes,trainingTicks,blindTicks,summary:result.summary,elapsedMs:result.elapsedMs,
   outfile}));
 }
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}
