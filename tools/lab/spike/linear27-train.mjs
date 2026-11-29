#!/usr/bin/env node
/** #454 Phase 0 only: real RunScene/Matter linear-policy evolutionary bake-off.
 * Search uses common named course seeds; only a FROZEN winner touches holdout.
 * Failure to improve is a valid honest result. No game progress or brain ABI.
 *
 * node tools/lab/spike/linear27-train.mjs --generations 3 --population 5 --train 3 --holdout 8 --ticks 1200 --out /tmp/bsb-spike.json
 */
import {spawn,execFileSync} from 'node:child_process';
import {createServer as netServer} from 'node:net';
import {writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {BASELINE,STARTERS,checkedWeights,mutate,makePrng,fitness,chooseChampion} from './linear27-controller.mjs';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
function options(argv){
 const known=new Set(['generations','population','train','holdout','ticks','out','seed','diversify-init']);
 const opts={generations:3,population:5,train:3,holdout:8,ticks:1200,
  seed:'phase0-learning-search-v1',out:null,diversifyInit:false};
 for(let i=0;i<argv.length;i+=2){
  const key=argv[i]?.slice(2);
  if(!argv[i]?.startsWith('--')||!known.has(key)||!argv[i+1])throw Error('Invalid Phase 0 argument');
  if(key==='diversify-init'){
   if(!['true','false'].includes(argv[i+1]))throw Error('Bad diversify-init flag');
   opts.diversifyInit=argv[i+1]==='true';
  }else opts[key]=argv[i+1];
 }
 for(const k of ['generations','population','train','holdout','ticks']){
  opts[k]=Number(opts[k]);if(!Number.isSafeInteger(opts[k]))throw Error('Bad '+k);
 }
 if(opts.generations<1||opts.generations>12||opts.population<3||opts.population>24||
  opts.train<2||opts.train>30||opts.holdout<2||opts.holdout>30||
  opts.ticks<120||opts.ticks>12000||!String(opts.seed).trim()||opts.seed.length>90)
  throw Error('Unbounded Phase 0 work requested');
 if(opts.out!==null&&(!String(opts.out).trim()||opts.out.startsWith('--')))throw Error('Bad report path');
 return opts;
}
function port(){return new Promise((yes,no)=>{
 const server=netServer().listen(0,'127.0.0.1',()=>{
  const n=server.address().port;server.close(()=>yes(n));});server.on('error',no);
});}
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const seeds=(prefix,count)=>Array.from({length:count},(_,i)=>prefix+'-'+String(i+1).padStart(2,'0'));
async function main(){
 const opts=options(process.argv.slice(2));
 const started=Date.now(),p=await port();
 const server=spawn(join(root,'node_modules/.bin/vite'),['--host','127.0.0.1','--port',String(p),'--strictPort'],
  {cwd:root,stdio:['ignore','pipe','pipe'],env:{...process.env,BROWSER:'none'}});
 let logs='';server.stderr.on('data',b=>{logs=(logs+b.toString()).slice(-3000);});
 let browser=null;const errors=[];
 const trainingSeeds=seeds(opts.seed+'-train',opts.train),holdoutSeeds=seeds(opts.seed+'-heldout',opts.holdout);
 if(trainingSeeds.some(x=>holdoutSeeds.includes(x)))throw Error('Training/holdout contamination');
 try{
  const site='http://127.0.0.1:'+p+'/tools/lab/spike/linear27.html';
  let online=false;
  for(let i=0;i<300;i++){
   try{if((await fetch(site)).ok){online=true;break;}}catch{}
   if(server.exitCode!==null)break;
   await new Promise(ok=>setTimeout(ok,100));
  }
  if(!online)throw Error('Local Vite did not start: '+logs);
  browser=await chromium.launch({headless:true,
   executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
   args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({serviceWorkers:'block'});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(site,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&typeof window.__labBaseline==='function',
   null,{timeout:45000});
  let episodes=0;
  const evaluate=async(kind,weights,courseSeeds)=>{
   const runs=[];
   for(const seed of courseSeeds){
    const r=await page.evaluate(({kind,seed,weights,ticks})=>{
     return kind==='stock'?window.__labBaseline(seed,ticks):window.__labPhase0(seed,weights,ticks);
    },{kind,seed,weights,ticks:opts.ticks});
    if(r.seed!==seed||r.tick>opts.ticks||r.tick<0||r.recorderFailures!==0||
      !Number.isFinite(r.distance)||!Number.isFinite(r.score))throw Error('Invalid real-physics trial '+seed);
    episodes++;
    runs.push({seed,tick:r.tick,crashed:r.crashed,distance:r.distance,
     score:r.score,fitness:fitness(r),witness:r.checkpoints.at(-1)?.combined??null});
   }
   return {runs,meanFitness:mean(runs.map(r=>r.fitness)),meanDistance:mean(runs.map(r=>r.distance))};
  };
  // The baseline is independently scripted, not a trained candidate.
  const baselineTrain=await evaluate('stock',null,trainingSeeds);
  let champion=checkedWeights(BASELINE),previousBest=null;
  const history=[];
  for(let generation=0;generation<opts.generations;generation++){
   const rng=makePrng(opts.seed+'|generation|'+generation);
   const models=generation===0?STARTERS.slice(0,opts.population).map((w,i)=>
    opts.diversifyInit&&i>0?mutate(w,rng,.7):checkedWeights([...w])):
    [checkedWeights(BASELINE),champion];
   while(models.length<opts.population){
    const parent=generation===0?STARTERS[Math.floor(rng()*STARTERS.length)]:champion;
    models.push(mutate(parent,rng,3/(1+generation*0.30)));
   }
   const assessments=[];
   for(let i=0;i<models.length;i++){
    const result=await evaluate('linear',models[i],trainingSeeds);
    assessments.push(result);
    console.error('REAL_PHYSICS',generation,i,'fitness',result.meanFitness.toFixed(3),
     'distance',result.meanDistance.toFixed(3));
   }
   const picked=chooseChampion(models,assessments.map(x=>x.runs.map(r=>r.fitness)));
   const selected=assessments[picked.i];
   champion=picked.w;
   previousBest=selected.meanFitness;
   history.push({generation,candidates:models.map((w,i)=>({weights:w,...assessments[i]})),
    winnerIndex:picked.i,championTrainingMean:selected.meanFitness});
  }
  // TRAINING IS CLOSED. Only now evaluate the single frozen winner on holdouts.
  const frozen=checkedWeights([...champion]);
  const heldoutBaseline=await evaluate('stock',null,holdoutSeeds);
  const heldoutChampion=await evaluate('linear',frozen,holdoutSeeds);
  const deltas=heldoutChampion.runs.map((r,i)=>r.distance-heldoutBaseline.runs[i].distance);
  const gain=mean(deltas),threshold=Math.max(5,heldoutBaseline.meanDistance*0.01);
  const improved=deltas.filter(x=>x>0).length,regressed=deltas.filter(x=>x<0).length;
  const verdict=gain>=threshold&&improved>=Math.ceil(deltas.length*0.6)?'heldout-gain-observed':
   gain<0?'heldout-regression':'no-convincing-heldout-gain';
  const sourceFiles=[
   'tools/lab/qa-real-physics-runner.mjs','tools/lab/spike/linear27-controller.mjs',
   'tools/lab/spike/linear27-client.mjs','tools/lab/spike/linear27-train.mjs',
  ];
  const hash=createHash('sha256');
  for(const filename of sourceFiles){hash.update(filename+'\n');hash.update(await readFile(join(root,filename)));}
  const sourceSha256=hash.digest('hex');
  const sourceDirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim()!=='';
  const report={kind:'DEVELOPER-ONLY-disposable-RunScene-linear-policy-evolution',
   simRevision:SIM_REVISION,sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
   sourceSha256,sourceFiles,sourceDirty,
   options:opts,trainingSeeds,holdoutSeeds,qaRuleDateUTC:'2026-11-29',
   reference:'real RunScene+Phaser Matter; no synthetic physics',
   baselineTraining:baselineTrain,history,
   frozenChampion:frozen,championTrainingFitness:previousBest,
   heldoutBaseline,heldoutChampion,
   evaluation:{verdict,meanDistanceGainM:gain,requiredThresholdM:threshold,
    improved,regressed,unchanged:deltas.length-improved-regressed,perSeedGainsM:deltas},
   episodes,wallMs:Date.now()-started,safety:{trainingOnlySelection:true,heldoutUntouchedUntilFreeze:true,
    noDemonstrationDistillation:true,noPlayerRewards:true,noPublicAI:true,
    claimOfTwoMinutePlayerLearning:false,chromebookMeasured:false},errors};
  if(errors.length)throw Error('Browser page errors: '+errors.join('; '));
  if(opts.out)await writeFile(resolve(opts.out),JSON.stringify(report,null,2)+'\n');
  console.log('PHASE0_REAL_MATTER_LEARNING_SPIKE',JSON.stringify({
   simRevision:SIM_REVISION,sourceCommit:report.sourceCommit,sourceSha256,sourceDirty,episodes,
   trainingWinnerMean:previousBest,baselineTrainingMean:baselineTrain.meanFitness,
   heldoutChampionMean:heldoutChampion.meanDistance,
   heldoutBaselineMean:heldoutBaseline.meanDistance,evaluation:report.evaluation,
   wallMs:report.wallMs,reportFile:opts.out}));
 }finally{
  await browser?.close().catch(()=>{});
  server.kill('SIGTERM');
 }
}
main().catch(e=>{console.error('PHASE0_SPIKE_FAILED',e.stack||e);process.exitCode=1;});
