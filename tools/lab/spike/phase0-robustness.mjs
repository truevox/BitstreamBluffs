#!/usr/bin/env node
/** P0 #454 preregistered 30-optimizer-start REAL RunScene/Matter robustness
 * study. This is Phase-0-only developer research, not player brain training.
 * No holdout course is evaluated until ALL training champions are frozen.
 * Study target is >=90% independent starts clearing a 10m/75%/crash bar.
 */
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {checkedWeights,fitness} from './linear27-controller.mjs';
import {ROBUSTNESS_STUDY,ROBUSTNESS_RULE_UTC,DEFAULT_STUDY,FIRST_MILESTONE,
 validatedStudy,preregisteredSeeds,studyPopulation,selectTrainedWinner,
 independentStartVerdict,percentile} from './phase0-robustness-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
function parseCli(argv){
 const allowed=new Set(['starts','generations','population','train','holdout','ticks','out']);
 const o={};
 for(let i=0;i<argv.length;i+=2){
  const name=argv[i]?.slice(2),value=argv[i+1];
  if(!argv[i]?.startsWith('--')||!allowed.has(name)||!value||value.startsWith('--')||
   Object.hasOwn(o,name))throw TypeError('Invalid Phase 0 research CLI');
  o[name]=name==='out'?value:Number(value);
 }
 const out=o.out;delete o.out;
 if(out!==undefined&&(!out.trim()||out.length>1024))throw TypeError('Invalid evidence output');
 return {config:validatedStudy(o),out};
}
const {config,out}=parseCli(process.argv.slice(2));
const courses=preregisteredSeeds(config);
const sourceFiles=['tools/lab/spike/phase0-robustness-core.mjs',
 'tools/lab/spike/phase0-robustness.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-client.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs'];
const hash=createHash('sha256');
for(const filename of sourceFiles){hash.update(filename+'\n');hash.update(await readFile(join(root,filename)));}
const sourceSha256=hash.digest('hex');
const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const sourceDirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim()!=='';
if(sourceDirty)throw Error('Real-physics reliability evidence requires clean source commit');
const port=await new Promise((ok,fail)=>{
 const s=createServer();s.on('error',fail);s.listen(0,'127.0.0.1',()=>{
  const p=s.address().port;s.close(()=>ok(p));});
});
let server,browser;
const started=performance.now();
try{
 server=spawn(join(root,'node_modules/.bin/vite'),['--host','127.0.0.1','--port',String(port),'--strictPort'],
  {cwd:root,stdio:['ignore','pipe','pipe'],env:{...process.env,BROWSER:'none'}});
 const site=`http://127.0.0.1:${port}/tools/lab/spike/linear27.html`;
 let online=false;
 for(let i=0;i<250;i++){
  try{if((await fetch(site)).ok){online=true;break;}}catch{}
  if(server.exitCode!==null)break;
  await new Promise(r=>setTimeout(r,100));
 }
 if(!online)throw Error('Phase0 local Vite server failed');
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(site,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&typeof window.__labBaseline==='function',
  null,{timeout:30000});
 let episodes=0;
 async function run(seed,weights,stage){
  const r=await page.evaluate(({seed,weights,ticks})=>weights===null?
   window.__labBaseline(seed,ticks):window.__labPhase0(seed,weights,ticks),
   {seed,weights,ticks:config.ticks});
  if(r.seed!==seed||r.policy===undefined||r.recorderFailures!==0||
   !Number.isSafeInteger(r.tick)||r.tick<1||r.tick>config.ticks||
   !Number.isFinite(r.distance)||r.distance<0||!Number.isFinite(r.score)||
   typeof r.crashed!=='boolean'||!Array.isArray(r.checkpoints))
   throw Error('Invalid actual RunScene/Matter '+stage+' episode');
  episodes++;
  return {seed,tick:r.tick,crashed:r.crashed,distance:r.distance,
   score:r.score,fitness:fitness(r),witness:r.checkpoints.at(-1)?.combined??null};
 }
 const starts=[];
 // TRAINING ONLY: independently sample initial genomes and offspring. No
 // blind course is even queried until ALL champions in starts[] are frozen.
 for(let start=0;start<config.starts;start++){
  const wall0=performance.now();let champion=null;
  const gens=[];
  for(let gen=0;gen<config.generations;gen++){
   const genomes=studyPopulation({start,generation:gen,previousChampion:champion,
    population:config.population});
   const candidates=[];
   for(let index=0;index<genomes.length;index++){
    const outcomes=[];
    for(const seed of courses.training[gen])outcomes.push(await run(seed,genomes[index],
     `train/${start}/${gen}/${index}`));
    candidates.push({index,weights:genomes[index],outcomes});
   }
   const chosen=selectTrainedWinner([...genomes],candidates.map(c=>c.outcomes.map(r=>r.fitness)));
   champion=checkedWeights([...chosen.w]);
   gens.push({gen,winnerIndex:chosen.i,winningFitness:chosen.fit,candidates});
  }
  starts.push({start,trainingElapsedMs:performance.now()-wall0,
   champion:[...champion],generations:gens});
  console.error('REAL_MATTER_ROBUSTNESS_TRAINED',JSON.stringify({start:start+1,
   total:config.starts,selectedFitness:gens.at(-1).winningFitness,
   elapsedMs:Math.round(starts.at(-1).trainingElapsedMs)}));
 }
 const frozenAt=performance.now();
 const baseline=[];
 for(const seed of courses.holdout)baseline.push(await run(seed,null,'heldout-baseline'));
 // EVALUATION ONLY: the holdout is not referenced inside studyPopulation,
 // selectTrainedWinner, or the search loop. Never retry or optimize on it.
 for(const entry of starts){
  const heldout=[];
  for(const seed of courses.holdout)heldout.push(await run(seed,entry.champion,'heldout-evolved'));
  entry.heldout=heldout;
  entry.blindVerdict=independentStartVerdict(baseline,heldout);
 }
 const successes=starts.filter(x=>x.blindVerdict.success).length;
 const fraction=successes/starts.length;
 const wallMs=performance.now()-started;
 const times=starts.map(x=>x.trainingElapsedMs);
 const receipt={kind:'DEVELOPER-ONLY-PHASE0-30-INDEPENDENT-STARTS',study:ROBUSTNESS_STUDY,
  sourceCommit,sourceDirty,sourceSha256,sourceFiles,simRevision:SIM_REVISION,
  qaRuleDateUTC:ROBUSTNESS_RULE_UTC,config,seedRegistration:courses,
  preregisteredAcceptance:FIRST_MILESTONE,
  fullyFrozenBeforeHoldout:true,trainingFinishOffsetMs:frozenAt-started,
  trainingStarts:starts,heldoutNeutralBaseline:baseline,
  summary:{successes,failed:starts.length-successes,successFraction:fraction,
   criterionPass:fraction>=FIRST_MILESTONE.requiredStartSuccessFraction,
   medianTrainingWallMs:percentile(times,.5),p90TrainingWallMs:percentile(times,.90),
   minHeldoutGainM:Math.min(...starts.map(x=>x.blindVerdict.meanGainM)),
   maxHeldoutGainM:Math.max(...starts.map(x=>x.blindVerdict.meanGainM))},
  actualMatterEpisodes:episodes,wallMs,errors,
  qualifications:['Ten simulated seconds per course, not two minutes of learning',
   'This measures Chromium on the test workstation, not a physical Chromebook',
   'These previously unused holdout seeds become disclosed by this receipt',
   'No statistical claim beyond 30 tested independent initializations',
   'No rewards, player data, public AI or AI-to-AI demonstration training']};
 // Compute median over all signed gains; leave an explicitly signed result.
 receipt.summary.medianHeldoutGainM=percentile(starts.map(x=>x.blindVerdict.meanGainM)
  .map(x=>x+100000),.5)-100000;
 if(errors.length)throw Error('Chromium page failures: '+errors.join(';'));
 if(out)await writeFile(resolve(out),JSON.stringify(receipt,null,2)+'\n','utf8');
 console.log('PHASE0_REAL_MATTER_30_STARTS',JSON.stringify({sourceCommit,sourceSha256,
  config,episodes,summary:receipt.summary,wallMs,out,sourceDirty}));
}finally{await browser?.close();server?.kill('SIGTERM');}
