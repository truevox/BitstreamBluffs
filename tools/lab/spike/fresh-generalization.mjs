#!/usr/bin/env node
/** #454 Phase 0 heldout confirmation: FROZEN #516 champion, brand-new preregistered courses.
 * No training, selection, architecture tuning, player run credit, or abi authority.
 * Two durations on SAME 30 new seeds. A disappointing result stays a PASSING experiment.
 */
import {spawn,execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import prereg from './evidence/phase0-fresh-generalization-prereg-20261129.json' with {type:'json'};
import previous from '../../../docs/lab/evidence/phase0-linear27-sim9-20261129.json' with {type:'json'};
import {checkedWeights,makePrng} from './linear27-controller.mjs';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const median=xs=>{const a=[...xs].sort((x,y)=>x-y);return (a[(a.length-1)>>1]+a[a.length>>1])/2;};
export function preregisteredSeeds(){
 if(prereg.kind!=='phase0-frozen-champion-fresh-course-prereg-v1'||
  previous.simRevision!==SIM_REVISION||previous.simRevision!==prereg.simRevision||
  previous.sourceCommit!==prereg.frozenOriginalSourceCommit||
  previous.qaRuleDateUTC!==prereg.utcDailyRule||
  previous.options.ticks!==prereg.horizonsTicks[0]||
  prereg.horizonsTicks.length!==2||prereg.horizonsTicks[0]!==1200||prereg.horizonsTicks[1]!==2400||
  prereg.seedCount!==30||!(/^[0-9a-f]{32}$/.test(prereg.randomSalt))||
  prereg.closure!=='run-results-may-not-change-seeds-algorithm-or-milestone')
  throw Error('Preregistered frozen source/seed contract mismatch');
 const seeds=Array.from({length:prereg.seedCount},(_,i)=>{
  const digest=createHash('sha256').update(`${prereg.randomSalt}|fresh-course|${i+1}`).digest('hex');
  return 'phase0-blind-20261129-'+digest.slice(0,20);
 });
 const contaminated=new Set([...previous.trainingSeeds,...previous.holdoutSeeds]);
 if(new Set(seeds).size!==30||seeds.some(s=>contaminated.has(s)))
  throw Error('Not truly disjoint from original training and heldout seed labels');
 return Object.freeze(seeds);
}
const seedList=preregisteredSeeds();
const frozen=checkedWeights(previous.frozenChampion);
export function summary(pairs){
 if(pairs.length!==30||pairs.some((p,i)=>p.seed!==seedList[i]||
  !Number.isFinite(p.base?.distance)||!Number.isFinite(p.champion?.distance)||
  !Number.isFinite(p.base?.score)||!Number.isFinite(p.champion?.score)||
  typeof p.base?.crashed!=='boolean'||typeof p.champion?.crashed!=='boolean'))
  throw Error('Missing or invalid fresh-course physical evidence');
 const ds=pairs.map(p=>p.champion.distance-p.base.distance);
 const rng=makePrng('phase0-fresh-bootstrap-20261129');
 const samples=[];
 for(let b=0;b<10000;b++){
  let sum=0;for(let j=0;j<ds.length;j++)sum+=ds[Math.floor(rng()*ds.length)];
  samples.push(sum/ds.length);
 }
 samples.sort((a,b)=>a-b);
 const baselineMean=mean(pairs.map(p=>p.base.distance));
 const improvement=mean(ds),threshold=Math.max(5,baselineMean*0.01);
 const wins=ds.filter(d=>d>0).length;
 return {meanBaselineM:baselineMean,meanChampionM:mean(pairs.map(p=>p.champion.distance)),
  meanGainM:improvement,medianGainM:median(ds),wins,losses:ds.filter(d=>d<0).length,
  ties:ds.filter(d=>d===0).length,
  baseCrashes:pairs.filter(p=>p.base.crashed).length,
  championCrashes:pairs.filter(p=>p.champion.crashed).length,
  pairedBootstrap95M:[samples[250],samples[9749]],
  predeclaredThresholdM:threshold,
  verdict:improvement>=threshold&&wins>=18&&
   pairs.filter(p=>p.champion.crashed).length<=pairs.filter(p=>p.base.crashed).length?
    'predeclared-gain-reproduced':'predeclared-gain-not-reproduced',
  seedCount:ds.length,perSeedGainsM:ds};
}
const freePort=()=>new Promise((res,rej)=>{const s=createServer();s.once('error',rej);
 s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
async function main(){
 const outfile=process.argv[2];
 if(process.argv.length!==3||!outfile||outfile.startsWith('--'))
  throw Error('Usage: node tools/lab/spike/fresh-generalization.mjs /tmp/fresh.json');
 const priorHash=createHash('sha256').update(await readFile(join(root,'docs/lab/evidence/phase0-linear27-sim9-20261129.json'))).digest('hex');
 const preregHash=createHash('sha256').update(await readFile(join(root,'tools/lab/spike/evidence/phase0-fresh-generalization-prereg-20261129.json'))).digest('hex');
 if(priorHash!==prereg.originalEvidenceSha256)throw Error('Frozen original evidence bytes changed');
 const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const dirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim();
 if(dirty)throw Error('Experiments must use COMMITTED clean source, not changed implementation');
 const port=await freePort();
 const server=spawn(join(root,'node_modules/.bin/vite'),['--host','127.0.0.1','--port',String(port),'--strictPort'],
  {cwd:root,stdio:['ignore','pipe','pipe'],env:{...process.env,BROWSER:'none'}});
 let browser=null,serverError='',steps=0;
 server.stderr.on('data',b=>{serverError=(serverError+b).slice(-2000);});
 try{
  const url=`http://127.0.0.1:${port}/tools/lab/spike/linear27.html`;
  let online=false;for(let i=0;i<300;i++){
   try{if((await fetch(url)).ok){online=true;break;}}catch{}
   if(server.exitCode!==null)break;
   await new Promise(res=>setTimeout(res,100));
  }
  if(!online)throw Error('Vite failed: '+serverError);
  browser=await chromium.launch({headless:true,
   executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
   args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({serviceWorkers:'block'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&typeof window.__labBaseline==='function',null,{timeout:50000});
  const byHorizon=[];
  for(const horizon of prereg.horizonsTicks){
   const pairs=[];
   for(let i=0;i<seedList.length;i++){
    const seed=seedList[i];
    // Alternate evaluated order; frozen policy is never updated and sees
    // no seed metadata except course identity used by actual terrain.
    const evaluate=async(kind)=>page.evaluate(({kind,seed,horizon,weights})=>
     kind==='stock'?window.__labBaseline(seed,horizon):window.__labPhase0(seed,weights,horizon),
     {kind,seed,horizon,weights:frozen});
    const first=i%2===0?'stock':'champion',second=first==='stock'?'champion':'stock';
    const one=await evaluate(first),two=await evaluate(second);
    const base=first==='stock'?one:two,ch=first==='champion'?one:two;
    for(const r of [base,ch]){
     if(r.seed!==seed||r.tick<0||r.tick>horizon||r.recorderFailures!==0||
      !Number.isFinite(r.distance)||!Number.isFinite(r.score))
      throw Error('Invalid real RunScene/Matter result for '+seed);
    }
    const compact=r=>({tick:r.tick,crashed:r.crashed,distance:r.distance,
     score:r.score,witness:r.checkpoints.at(-1)?.combined??null});
    pairs.push({seed,base:compact(base),champion:compact(ch)});
    steps+=2;
    if(i%5===4)console.error(`FRESH_REAL_MATTER_PROGRESS horizon=${horizon} courses=${i+1}/30 episodes=${steps}`);
   }
   byHorizon.push({ticks:horizon,summary:summary(pairs),pairs});
  }
  if(errors.length)throw Error('Chromium errors: '+errors.join('; '));
  const result={kind:'phase0-real-matter-confirmation-frozen-original-champion',sourceCommit:commit,
   sourceClean:true,originalEvidenceSha256:priorHash,originalEvidenceSourceCommit:previous.sourceCommit,
   frozenWeights:[...frozen],preregSha256:preregHash,randomSalt:prereg.randomSalt,
   utcDailyRule:prereg.utcDailyRule,simRevision:SIM_REVISION,
   trainingEpisodes:0,reoptimizedOnFreshSeeds:false,heldoutSeedLabels:seedList,
   horizons:byHorizon,episodes:steps,chromeErrors:errors,
   caveat:'Fresh seeds generated BEFORE any evaluation and committed; same 30 seeds evaluated at 1200 and 2400 ticks; no hardware/player test or two-minute observable training; 95% bootstrap interval is descriptive, not a preregistered significance gate.'};
  await writeFile(resolve(outfile),JSON.stringify(result,null,2)+'\n');
  console.log('PHASE0_FRESH_FROZEN_GENERALIZATION',JSON.stringify({
   sourceCommit:commit,preregSha256:preregHash,episodes:steps,
   horizons:byHorizon.map(x=>({ticks:x.ticks,...x.summary})),out:outfile}));
 }finally{await browser?.close().catch(()=>{});server.kill('SIGTERM');}
}
if(process.argv[1]===fileURLToPath(import.meta.url))
 main().catch(e=>{console.error('PHASE0_FRESH_GENERALIZATION_FAILURE',e.stack||e);process.exitCode=1;});
