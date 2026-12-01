#!/usr/bin/env node
/** P0 #529. Preregistered matched original #516 64-episode training budget.
 * All 30 champions frozen BEFORE even running the first blind course.
 * Read-only QA: no player saves, model ABI, ranking or rewards.
 */
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {join,resolve,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {fitness,checkedWeights} from './linear27-controller.mjs';
import {PLAN,trainingSeeds,blindSeeds,population,selectWinner,blindVerdict,summarize}
 from './phase0-matched64-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const requiredFiles=['tools/lab/spike/phase0-matched64-plan.json',
 'tools/lab/spike/phase0-matched64-core.mjs',
 'tools/lab/spike/phase0-matched64-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-client.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs'];
let out=null,starts=30;
for(let i=2;i<process.argv.length;i+=2){
 const flag=process.argv[i],value=process.argv[i+1];
 if(!value||value.startsWith('--'))throw Error('MATCHED64_BAD_CLI');
 if(flag==='--out'&&out===null)out=value;
 else if(flag==='--starts'&&starts===30)starts=Number(value);
 else throw Error('MATCHED64_UNSUPPORTED_CLI_OPTION');
}
if(!Number.isSafeInteger(starts)||starts<1||starts>30||
 out!==null&&(!out.trim()||out.length>900||!resolve(out).startsWith('/tmp/')))
 throw Error('MATCHED64_UNBOUNDED_OR_UNSAFE_OUTPUT');
const repoHead=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const dirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim()!=='';
if(dirty)throw Error('MATCHED64_EVIDENCE_REQUIRES_CLEAN_COMMITTED_SOURCE');
const sha=createHash('sha256');
for(const path of requiredFiles){sha.update(path+'\n');sha.update(await readFile(join(root,path)));}
const sourceSha256=sha.digest('hex');
const started=performance.now();
let server,browser,episodes=0,trainingTicks=0,heldoutTicks=0;
const browserErrors=[];
const folder=await mkdtemp(join(tmpdir(),'bsb529-matched64-'));
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,
   'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:folder,emptyOutDir:true,rollupOptions:{
   input:{qa:resolve(root,'tools/lab/spike/linear27.html')}}}});
 server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(folder,decodeURIComponent(url.pathname).slice(1));
  if(!file.startsWith(folder+sep)){res.writeHead(403).end();return;}
  try{
   if(!(await stat(file)).isFile())throw Error('Not Found');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const url=`http://127.0.0.1:${server.address().port}/tools/lab/spike/linear27.html`;
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'});
 page.on('pageerror',e=>browserErrors.push(e.stack||e.message));
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&
  typeof window.__labBaseline==='function',null,{timeout:45000});
 const run=async(seed,weights,phase)=>{
  const result=await page.evaluate(({seed,weights,ticks})=>weights===null?
   window.__labBaseline(seed,ticks):window.__labPhase0(seed,weights,ticks),
  {seed,weights,ticks:1200});
  if(result.seed!==seed||!Number.isSafeInteger(result.tick)||
   result.tick<1||result.tick>1200||typeof result.crashed!=='boolean'||
   !Number.isFinite(result.score)||!Number.isFinite(result.distance)||
   result.distance<0||result.recorderFailures!==0||
   !Array.isArray(result.checkpoints))
   throw Error('MATCHED64_INVALID_REAL_RUNSCENE_EPISODE: '+phase);
  episodes++;
  if(phase==='training')trainingTicks+=result.tick;
  else heldoutTicks+=result.tick;
  return {seed,tick:result.tick,distance:result.distance,
   score:result.score,crashed:result.crashed,fitness:fitness(result),
   witness:result.checkpoints.at(-1)?.combined??null};
 };
 const records=[];
 for(let start=0;start<starts;start++){
  const startedTraining=performance.now();let champion=null,trainTicks=0;
  const gens=[];
  for(let gen=0;gen<2;gen++){
   const models=population(start,gen,champion),candidates=[];
   for(let c=0;c<8;c++){
    const runs=[];
    for(const seed of trainingSeeds[gen])runs.push(await run(seed,models[c],'training'));
    trainTicks+=runs.reduce((s,r)=>s+r.tick,0);
    candidates.push({index:c,weights:models[c],runs});
   }
   const chosen=selectWinner(models,candidates.map(x=>x.runs));
   champion=checkedWeights([...chosen.weights]);
   gens.push({generation:gen,seeds:trainingSeeds[gen],selectedIndex:chosen.index,
    selectedFitness:chosen.fitness,candidates});
  }
  records.push({index:start,trainingElapsedMs:performance.now()-startedTraining,
   trainingActualTicks:trainTicks,frozenChampion:[...champion],generations:gens});
  console.error('MATCHED64_TRAINED',JSON.stringify({
   start:start+1,total:starts,selectedFitness:gens.at(-1).selectedFitness}));
 }
 const freezeWallMs=performance.now()-started;
 const baseline=[];
 for(const seed of blindSeeds)baseline.push(await run(seed,null,'heldout'));
 for(const record of records){
  const observed=[];
  for(const seed of blindSeeds)observed.push(await run(seed,record.frozenChampion,'heldout'));
  record.blind=observed;
  record.blindVerdict=blindVerdict(baseline,observed);
  console.error('MATCHED64_BLIND',JSON.stringify({
   start:record.index+1,success:record.blindVerdict.success,
   gain:record.blindVerdict.meanGainM}));
 }
 const summary=starts===30?summarize(records):{
  starts,successCount:records.filter(x=>x.blindVerdict.success).length,
  acceptanceMet:false,reason:'Partial smoke cannot establish 30-start reliability'};
 const report={kind:'DEVELOPER_ONLY_MATCHED64_REAL_MATTER_RELIABILITY',
  sourceCommit:repoHead,sourceDirty:dirty,sourceSha256,sourceFiles:requiredFiles,
  model:'27-weight actual RunScene / Phaser Matter',simRevision:SIM_REVISION,
  qaRuleDateUTC:PLAN.dailyRuleUtcDate,plan:PLAN,trainingSeeds,blindSeeds,
  allChampionsFrozenBeforeBlind:true,freezeWallMs,starts:records,
  blindNeutralBaseline:baseline,summary,
  episodes,trainingTicks,heldoutTicks,wallMs:performance.now()-started,
  safety:{noPlayerRewards:true,noPlayerTraces:true,noModelAbi:true,
   noAIOrTASDemonstrationTraining:true,noTwoMinuteLearningClaim:true,
   noLowEndChromebookEvidence:true},browserErrors};
 if(browserErrors.length)throw Error('MATCHED64_BROWSER_ERRORS '+browserErrors.join('|'));
 const expected=starts*64+4+starts*4;
 if(episodes!==expected)throw Error('MATCHED64_EPISODE_MISMATCH');
 if(out)await writeFile(resolve(out),JSON.stringify(report,null,2)+'\n');
 console.log('MATCHED64_REAL_RUNSCENE_PASS',JSON.stringify({
  sourceCommit:repoHead,sourceSha256,episodes,trainingTicks,summary,
  wallMs:report.wallMs,output:out,learningGateMet:summary.acceptanceMet}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(done=>server.close(done));
 await rm(folder,{recursive:true,force:true});
}
