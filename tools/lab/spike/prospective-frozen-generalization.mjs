#!/usr/bin/env node
/** #454: preregistered developer-only forward test of a FROZEN champion.
 * Exactly 40 never-evaluated courses (3 fixed arms), real RunScene/Matter.
 * No training, switching, rewards, uploads, or trial deletion permitted.
 * The plan commit was pushed BEFORE seeing course outcomes.
 */
import {spawn,execFileSync} from 'node:child_process';
import {createServer as netServer} from 'node:net';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {checkedWeights} from './linear27-controller.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const PRECOMMIT='dcd5eaa18bf7cf3a336ca3a789faf44d9152217b';
const PLAN_SHA256='a4ea29485c43b63e2a8f34aa363a220d6076a6f6bf8645ace65d1d8d503b9567';
const PLAN='tools/lab/spike/evidence/phase0-prospective-v1-plan.json';
const OUTPUT='tools/lab/spike/evidence/phase0-prospective-v1-results.json';
const PLAN_SEED_RE=/^phase0-prospective-blind-20261129-v1-course-\d{3}$/;
const sha=b=>createHash('sha256').update(b).digest('hex');
const mean=a=>a.reduce((n,x)=>n+x,0)/a.length;
const median=a=>{const v=[...a].sort((x,y)=>x-y);return (v[(v.length-1)>>1]+v[v.length>>1])/2;};
const logical=(cond,msg)=>{if(!cond)throw Error(msg);};
const port=()=>new Promise((yes,no)=>{const s=netServer();s.once('error',no);
 s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>yes(p));});});
const requireArgs=()=>{
 if(process.argv.length===2)return {mode:'create',path:OUTPUT};
 if(process.argv.length===4&&process.argv[2]==='--out')return {mode:'create',path:process.argv[3]};
 if(process.argv.length===4&&process.argv[2]==='--verify-receipt')return {mode:'verify',path:process.argv[3]};
 throw Error('Usage: node prospective-frozen-generalization.mjs [--out report.json | --verify-receipt report.json]');
};
const checkInput=async(mode)=>{
 const planBytes=await readFile(join(root,PLAN));
 assert.equal(sha(planBytes),PLAN_SHA256,'The plan differs from the pre-experiment pushed commit');
 // A squash-merged main branch does not retain original PR commits in its
 // ancestry. Verify prereg commit content when locally reachable; the frozen
 // content digest is mandatory even after squash merges.
 let committed=null;
 try{committed=execFileSync('git',['show',PRECOMMIT+':'+PLAN],
  {cwd:root,stdio:['ignore','pipe','ignore']});}catch{}
 if(committed)assert.equal(sha(planBytes),sha(committed),
  'The course plan changed after blind preregistration');
 const plan=JSON.parse(planBytes);
 const archiveBytes=await readFile(join(root,plan.archivedEvidencePath));
 assert.equal(sha(archiveBytes),plan.archivedEvidenceSha256,'Frozen champion archive changed');
 const archive=JSON.parse(archiveBytes);
 let source=createHash('sha256');
 for(const filename of archive.sourceFiles){source.update(filename+'\n');source.update(await readFile(join(root,filename)));}
 const sourceSha256=source.digest('hex');
 assert.equal(sourceSha256,plan.originalPhysicsSourceSha256,'The actual physics/policy source changed');
 assert.equal(archive.simRevision,plan.simRevision,'Plan and archived evidence disagree on SIM revision');
 // A fresh evaluation measures the LIVE physics, so it is only meaningful when
 // the live revision is the one the plan froze. Receipt verification (mode
 // 'verify') audits historical evidence and checks the plan's recorded revision.
 if(mode==='create')assert.equal(SIM_REVISION,plan.simRevision,
  'Refusing a fresh evaluation: live SIM_REVISION '+SIM_REVISION+' != preregistered plan SIM_REVISION '+
  plan.simRevision+' (it would measure different physics)');
 assert.equal(archive.qaRuleDateUTC,plan.ruleUtcDate);
 assert.equal(plan.selectionAllowed,false);
 assert.equal(plan.courseCount,40);
 assert.equal(plan.maxTicksPerEpisode,1200);
 const seeds=Array.from({length:plan.courseCount},(_,i)=>plan.courseSeedPrefix+String(i+1).padStart(3,'0'));
 assert.equal(new Set(seeds).size,seeds.length);
 for(const seed of seeds){
  assert(PLAN_SEED_RE.test(seed));
  assert(!archive.trainingSeeds.includes(seed)&&!archive.holdoutSeeds.includes(seed),
   'Prospective seed already used in archived training/holdout');
 }
 const gen1=checkedWeights(archive.history[0].candidates[archive.history[0].winnerIndex].weights);
 const final=checkedWeights(archive.frozenChampion);
 assert.notDeepEqual(gen1,final);
 assert.deepEqual(plan.models,['frozen-gen2-champion','frozen-actual-gen1-selected','scripted-stock-qa-baseline']);
 const comparators=plan.comparisons;
 assert.deepEqual(comparators.map(c=>c.baseline),[plan.models[1],plan.models[2]]);
 return {plan,planSha256:sha(planBytes),archive,sourceSha256,seeds,gen1,final};
};
function witness(r,seed){
 logical(r&&r.seed===seed,'Wrong real-physics seed');
 logical(r.policy==='phase0-spike'||r.policy==='neutral','Wrong physics policy source');
 logical(Number.isSafeInteger(r.tick)&&r.tick>0&&r.tick<=1200,'Invalid tick evidence');
 logical(typeof r.crashed==='boolean'&&Number.isFinite(r.distance)&&r.distance>=0&&
  Number.isFinite(r.score)&&r.recorderFailures===0,'Invalid terminal physics evidence');
 logical(Array.isArray(r.checkpoints),'Missing native causal checkpoints');
 // Some genuine early-crash/practice episodes never start a GhostRecorder;
 // preserve that ABSENCE explicitly rather than synthesizing an empty tape.
 logical(r.recorderFingerprints==null||Array.isArray(r.recorderFingerprints),
  'Invalid native recorder witness shape');
 return {tick:r.tick,crashed:r.crashed,distance:r.distance,score:r.score,
  recorderFailures:r.recorderFailures,
  fingerprints:r.checkpoints.map(p=>({tick:p.tick,combined:p.combined,subsystems:p.subsystems})),
  recorderAvailable:Array.isArray(r.recorderFingerprints),
  recorderFingerprints:r.recorderFingerprints??null};
}
function compare(row,field,requirement){
 const deltas=row.map(r=>r.champion.distance-r[field].distance);
 const improved=deltas.filter(d=>d>0).length,regressed=deltas.filter(d=>d<0).length;
 const avg=mean(deltas);
 return {baseline:requirement.baseline,meanGainM:avg,medianGainM:median(deltas),
  improved,regressed,unchanged:deltas.length-improved-regressed,
  minGainM:Math.min(...deltas),maxGainM:Math.max(...deltas),
  thresholdM:requirement.minMeanDistanceGainM,
  requiredImproved:requirement.minImprovedCourses,
  preregisteredThresholdMet:avg>=requirement.minMeanDistanceGainM&&
   improved>=requirement.minImprovedCourses,
  perCourseGainM:deltas};
}

// Offline audit of the archived receipt against the frozen plan/archive; never
// touches live physics. Arithmetic is covered by test-prospective-receipt.mjs.
async function verifyHistoricalReceipt(info,path){
 const r=JSON.parse(await readFile(resolve(root,path),'utf8'));
 assert.equal(r.kind,'QA-ONLY-PROSPECTIVE-40-COURSE-FROZEN-REAL-MATTER-EVALUATION','Wrong receipt kind');
 assert.equal(r.planSha256,info.planSha256,'Receipt was not produced from the frozen plan');
 assert.equal(r.preregisteredPlanCommit,PRECOMMIT,'Receipt preregistration commit mismatch');
 assert.equal(r.previousTrainingArchiveSha256,info.plan.archivedEvidenceSha256,'Receipt archive digest mismatch');
 assert.equal(r.originalTrainerPhysicsSha256,info.sourceSha256,'Receipt trainer source digest mismatch');
 assert.equal(r.ruleUtcDate,info.plan.ruleUtcDate);
 assert.equal(r.simRevision,info.plan.simRevision,'Receipt SIM revision differs from the plan');
 assert.equal(r.trainingAllowed,false);assert.equal(r.modelSelectionAllowed,false);
 assert.deepEqual(r.modelWeights,{gen1:info.gen1,champion:info.final},'Receipt weights differ from frozen archive');
 assert.equal(r.episodes,info.plan.courseCount*3);
 assert.deepEqual(r.results.map(x=>x.seed),info.seeds,'Receipt course seeds differ from the plan');
 assert.deepEqual(r.pageErrors,[]);
 console.log('HISTORICAL_SIM9_EVIDENCE',JSON.stringify({receipt:path,
  receiptSimRevision:r.simRevision,planSimRevision:info.plan.simRevision,liveSimRevision:SIM_REVISION,
  liveCodeEquivalenceChecked:false,liveReplayRun:false,
  note:'Phase 0 receipt verified as historical SIM'+info.plan.simRevision+' evidence; live SIM_REVISION '+
   SIM_REVISION+' physics was NOT re-measured. Re-baseline under the live revision is a separate decision.'}));
}

async function main(){
 const args=requireArgs(),info=await checkInput(args.mode);
 if(args.mode==='verify'&&SIM_REVISION!==info.plan.simRevision){
  await verifyHistoricalReceipt(info,args.path);
  console.log('PASS_PROSPECTIVE_RECEIPT_HISTORICAL_ONLY');
  return;
 }
 const started=Date.now(),p=await port();
 const bin=join(root,'node_modules/.bin/vite');
 const server=spawn(bin,['--host','127.0.0.1','--port',String(p),'--strictPort'],
  {cwd:root,stdio:['ignore','pipe','pipe'],env:{...process.env,BROWSER:'none'}});
 let browser,logs='';server.stderr.on('data',x=>{logs=(logs+x.toString()).slice(-3500);});
 const errors=[];
 try{
  const site=`http://127.0.0.1:${p}/tools/lab/spike/linear27.html`;
  let live=false;
  for(let i=0;i<300;i++){
   try{if((await fetch(site)).ok){live=true;break;}}catch{}
   if(server.exitCode!==null)break;
   await new Promise(ok=>setTimeout(ok,100));
  }
  logical(live,'Vite failed to boot: '+logs);
  browser=await chromium.launch({headless:true,
   executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
   args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({serviceWorkers:'block'});
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  await page.goto(site,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&typeof window.__labBaseline==='function',
   {timeout:45000});
  const outcomes=[];
  for(let i=0;i<info.seeds.length;i++){
   const seed=info.seeds[i],row={seed};
   // Rotate execution order to avoid a systematic wall-clock/sequence bias;
   // each model remains frozen and sees EXACTLY the same course seed.
   const order=[...info.plan.models.slice(i%3),...info.plan.models.slice(0,i%3)];
   for(const name of order){
    const r=await page.evaluate(({seed,name,weights,ticks})=>name==='scripted-stock-qa-baseline'?
     window.__labBaseline(seed,ticks):window.__labPhase0(seed,weights,ticks),{
      seed,name,weights:name==='frozen-gen2-champion'?info.final:
       name==='frozen-actual-gen1-selected'?info.gen1:null,ticks:info.plan.maxTicksPerEpisode});
    const key=name==='frozen-gen2-champion'?'champion':
     name==='frozen-actual-gen1-selected'?'gen1':'stock';
    row[key]=witness(r,seed);
   }
   outcomes.push(row);
   if((i+1)%5===0)console.error('BLIND_FROZEN_RUN',i+1,'/',info.seeds.length,
    'no retraining; elapsedMs',Date.now()-started);
  }
  logical(errors.length===0,'Browser errors: '+errors.join('; '));
  const comparisons=[compare(outcomes,'gen1',info.plan.comparisons[0]),
   compare(outcomes,'stock',info.plan.comparisons[1])];
  const summary=Object.fromEntries(['champion','gen1','stock'].map(k=>[k,{
   meanDistanceM:mean(outcomes.map(r=>r[k].distance)),
   medianDistanceM:median(outcomes.map(r=>r[k].distance)),
   crashes:outcomes.filter(r=>r[k].crashed).length,
   meanTicks:mean(outcomes.map(r=>r[k].tick)),
  }]));
  const report={kind:'QA-ONLY-PROSPECTIVE-40-COURSE-FROZEN-REAL-MATTER-EVALUATION',
   preregisteredPlanCommit:PRECOMMIT,planSha256:info.planSha256,
   previousTrainingArchiveSha256:info.plan.archivedEvidenceSha256,
   sourceCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
   originalTrainerPhysicsSha256:info.sourceSha256,
   ruleUtcDate:info.plan.ruleUtcDate,simRevision:SIM_REVISION,
   modelWeights:{gen1:info.gen1,champion:info.final},
   trainingAllowed:false,modelSelectionAllowed:false,
   realPhysics:'actual RunScene/Phaser Matter 0.20 via scoped QA adapter',
   results:outcomes,comparisons,summary,
   preregisteredPassOnBoth:comparisons.every(c=>c.preregisteredThresholdMet),
   episodes:outcomes.length*3,wallMs:Date.now()-started,
   limitations:'One frozen training initialization; distinct deterministic course strings are not cryptographically hidden; 10 seconds simulated per course; not 30 independent population starts, 2-minute interactive player learning, physical Chromebook, legal permission or verified gameplay.',
   pageErrors:errors};
  if(args.mode==='verify'){
   const existing=JSON.parse(await readFile(resolve(root,args.path),'utf8'));
   // Only wall time and actual runner commit are allowed to vary. Everything
   // causal, including all per-tick fingerprints and summary, must match.
   for(const key of ['preregisteredPlanCommit','planSha256','previousTrainingArchiveSha256',
    'originalTrainerPhysicsSha256','ruleUtcDate','simRevision','modelWeights',
    'trainingAllowed','modelSelectionAllowed','realPhysics','results',
    'comparisons','summary','preregisteredPassOnBoth','episodes','limitations','pageErrors'])
    assert.deepEqual(report[key],existing[key],'Independent Chromium replay mismatch at '+key);
   console.log('PASS_PROSPECTIVE_REPLAY_REPRODUCED',JSON.stringify({
    episodes:report.episodes,preregisteredPassOnBoth:report.preregisteredPassOnBoth,
    comparisons:report.comparisons.map(({baseline,meanGainM,improved,regressed,preregisteredThresholdMet})=>
     ({baseline,meanGainM,improved,regressed,preregisteredThresholdMet})),wallMs:report.wallMs}));
  }else{
   await writeFile(resolve(root,args.path),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
   console.log('PHASE0_PROSPECTIVE_40COURSE_EVIDENCE',JSON.stringify({
    preregisteredPlanCommit:PRECOMMIT,sourceSha256:info.sourceSha256,
    episodes:report.episodes,summary,comparisons:report.comparisons.map(c=>({
     baseline:c.baseline,meanGainM:c.meanGainM,improved:c.improved,regressed:c.regressed,
     preregisteredThresholdMet:c.preregisteredThresholdMet})),
    preregisteredPassOnBoth:report.preregisteredPassOnBoth,
    wallMs:report.wallMs,reportFile:args.path}));
  }
 }finally{
  await browser?.close().catch(()=>{});
  server.kill('SIGTERM');
 }
}
main().catch(e=>{console.error('PROSPECTIVE_EVALUATION_FAILED',e.stack||e);process.exitCode=1;});
