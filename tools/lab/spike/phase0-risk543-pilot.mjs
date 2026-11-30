#!/usr/bin/env node
/** #543 real RunScene/Matter training-only pilot. NO blind seeds are even requested. */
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
import {PLAN,candidates,courseSeed,select} from './phase0-risk543-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const files=['tools/lab/spike/phase0-risk543-plan.json',
 'tools/lab/spike/phase0-risk543-core.mjs',
 'tools/lab/spike/phase0-risk543-pilot.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-client.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/systems/replay/ruleset.js'];
const args=process.argv.slice(2);
if(args.length!==2||args[0]!=='--out'||
 !/^\/tmp\/[a-zA-Z0-9._-]+\.json(?:\.gz)?$/.test(args[1]))
 throw Error('RISK543_PILOT_OUTPUT_MUST_BE_SAFE_TMP_JSON');
const outfile=args[1];
const source=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())
 throw Error('RISK543_PILOT_REQUIRES_COMMITTED_CLEAN_SOURCE');
if(SIM_REVISION!==PLAN.simRevision)throw Error('RISK543_DIFFERENT_SIM_REVISION');
const hash=createHash('sha256');
for(const f of files){hash.update(f+'\n');hash.update(await readFile(join(root,f)));}
const sourceSha256=hash.digest('hex');
const started=performance.now();
let browser=null,server=null,trainingEpisodes=0,actualTrainingTicks=0;
let neverReadBlind=true;
const errors=[],temp=await mkdtemp(join(tmpdir(),'bsb543-risk-'));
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
 await page.waitForFunction(()=>typeof window.__labPhase0==='function',null,{timeout:45000});
 const physics=async(seed,weights)=>{
  const r=await page.evaluate(({seed,weights})=>window.__labPhase0(seed,weights,1200),
   {seed,weights});
  if(r.seed!==seed||!Number.isSafeInteger(r.tick)||r.tick<1||r.tick>1200||
   !Number.isFinite(r.distance)||r.distance<0||!Number.isFinite(r.score)||
   typeof r.crashed!=='boolean'||r.recorderFailures!==0||
   !Array.isArray(r.checkpoints)||!r.checkpoints.length)
   throw Error('RISK543_BAD_REAL_PHYSICS_RESULT');
  trainingEpisodes++;actualTrainingTicks+=r.tick;
  return {seed,tick:r.tick,distance:r.distance,score:r.score,crashed:r.crashed,
   fitnessStock:fitness(r),witness:r.checkpoints.at(-1)?.combined??null};
 };
 const starts=[];
 for(let index=0;index<PLAN.pilotStarts;index++){
  const record={index,arms:{}};
  for(const arm of PLAN.arms){
   let incumbent=null;const generations=[];
   for(let gen=0;gen<PLAN.generations;gen++){
    const current=candidates(index,gen,incumbent),rows=[];
    const seeds=Array.from({length:PLAN.trainingCoursesPerGen},
     (_,i)=>courseSeed(index,'train',gen,i));
    for(let i=0;i<PLAN.populationSize;i++){
     const runs=[];
     for(const seed of seeds)runs.push(await physics(seed,current[i]));
     rows.push({index:i,weights:[...current[i]],runs});
    }
    const chosen=select(current,rows.map(x=>x.runs),arm);
    incumbent=checkedWeights([...chosen.weights]);
    generations.push({generation:gen,seeds,selectedIndex:chosen.index,
     selectedFitness:chosen.fitness,selectedStats:chosen.stats,
     selectedFallback:chosen.fallback,eligibleCount:chosen.eligibleCount,
     minMean:chosen.minMean,minWorst:chosen.minWorst,candidates:rows});
   }
   record.arms[arm]={generations,frozenFinal:[...incumbent]};
  }
  starts.push(record);
  console.error('RISK543_PILOT_TRAINED',JSON.stringify({population:index+1,
   of:PLAN.pilotStarts,trainingEpisodes,actualTrainingTicks}));
 }
 if(errors.length)throw Error('RISK543_JS_ERRORS '+errors.join('|'));
 const first=starts.map(s=>({stock:s.arms.stock.generations[0],
  risk:s.arms.risk.generations[0]}));
 for(const s of first){
  if(JSON.stringify(s.stock.candidates)!==JSON.stringify(s.risk.candidates))
   throw Error('RISK543_UNPAIRED_GEN0_CANDIDATES');
 }
 const changedGen0=first.filter(s=>s.stock.selectedIndex!==s.risk.selectedIndex).length;
 const gen0StockCrashes=first.reduce((s,r)=>s+r.stock.selectedStats.crashes,0);
 const gen0RiskCrashes=first.reduce((s,r)=>s+r.risk.selectedStats.crashes,0);
 const selectedRisk=starts.flatMap(s=>s.arms.risk.generations);
 const progressGuardBroken=selectedRisk.some(g=>
  g.selectedStats.meanDistance<g.minMean||g.selectedStats.worstDistance<g.minWorst);
 const zeroProgressSelected=selectedRisk.some(g=>
  g.selectedStats.meanDistance<30||g.selectedStats.worstDistance<30);
 const fallbackCount=selectedRisk.filter(g=>g.selectedFallback).length;
 const pilotGo=changedGen0>0&&gen0RiskCrashes<=gen0StockCrashes&&
  !progressGuardBroken&&!zeroProgressSelected&&fallbackCount===0;
 const report={kind:'PHASE0_543_REAL_MATTER_TRAIN_ONLY_PILOT',sourceHead:source,
  sourceClean:true,sourceFiles:files,sourceSha256,
  simRevision:SIM_REVISION,plan:PLAN,episodes:trainingEpisodes,
  actualTrainingTicks,blindEpisodes:0,neverReadBlind,
  starts,summary:{changedGen0,gen0StockCrashes,gen0RiskCrashes,
   progressGuardBroken,zeroProgressSelected,fallbackCount,pilotGo},
  browserErrors:errors,elapsedMs:performance.now()-started,
  limits:'10s horizon, developer machine, training-only: NOT an independent blind test, 20-60s survival or 2-minute player learning',
  safety:{noPlayerRewards:true,noDemonstrationTraining:true,noModelAbi:true,noGameplayChanges:true}};
 if(trainingEpisodes!==PLAN.pilotStarts*PLAN.arms.length*PLAN.generations*
  PLAN.populationSize*PLAN.trainingCoursesPerGen)throw Error('RISK543_WRONG_TRAIN_EPISODES');
 await writeFile(outfile,outfile.endsWith('.gz')?gzipSync(JSON.stringify(report)):
  JSON.stringify(report,null,2)+'\n');
 console.log('RISK543_REAL_MATTER_TRAIN_ONLY_PILOT',JSON.stringify({source,
  sourceSha256,episodes:trainingEpisodes,actualTrainingTicks,
  summary:report.summary,elapsedMs:report.elapsedMs,outfile}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}
