#!/usr/bin/env node
/** #24: preregistered SELECTION-ONLY survival counterfactual; genuine
 * RunScene/Phaser/Matter on fresh courses, no extra training whatsoever.
 * All 30 original and crash-first champions freeze before ANY new holdout.
 * Never import player data, rank, award, or commit any in-game model ABI.
 *
 * node tools/lab/spike/phase0-survival-selector-run.mjs \
 * --starts 30 --out /tmp/bsb24-survival-selector-20261129.json
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {join,resolve,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {auditMatched64} from './phase0-matched64-audit.mjs';
import {freezeComparison,survivalBlindSeeds,survivalVerdict,summarizeSurvival,SURVIVAL_PLAN}
 from './phase0-survival-selector-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const REQUIRED_SOURCE=[
 'tools/lab/spike/phase0-survival-selector-plan.json',
 'tools/lab/spike/phase0-survival-selector-core.mjs',
 'tools/lab/spike/phase0-survival-selector-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-client.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
];
let out=null,starts=30;
const args=process.argv.slice(2);
if(args.length%2)throw Error('BAD_CLI');
for(let i=0;i<args.length;i+=2){
 const [flag,value]=[args[i],args[i+1]];
 if(typeof value!=='string'||value.startsWith('--'))throw Error('BAD_CLI');
 if(flag==='--starts')starts=Number(value);
 else if(flag==='--out'&&out===null)out=value;
 else throw Error('UNSUPPORTED_CLI');
}
if(!Number.isSafeInteger(starts)||starts<1||starts>30||!out||
 !resolve(out).startsWith('/tmp/')||out.length>900||!out.endsWith('.json'))
 throw Error('UNBOUNDED_OR_UNSAFE_OUTPUT');
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const dirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim();
if(dirty)throw Error('SOURCE_MUST_BE_CLEAN_AND_COMMITTED_BEFORE_HOLDOUT');
const originalBytes=gunzipSync(await readFile(join(root,SURVIVAL_PLAN.originalReceipt)));
const originalHash=createHash('sha256').update(originalBytes).digest('hex');
assert.equal(originalHash,SURVIVAL_PLAN.originalUncompressedSha256);
const original=JSON.parse(originalBytes.toString('utf8'));
// Original #529 is independently audited against its immutable original
// source/plan BEFORE any candidate or fresh blind seed becomes observable.
const originalProof=auditMatched64(original);
const frozen=freezeComparison(original);
const sourceHash=createHash('sha256');
for(const f of REQUIRED_SOURCE){sourceHash.update(f+'\n');sourceHash.update(await readFile(join(root,f)));}
const sourceSha256=sourceHash.digest('hex');
const preflight=Object.freeze({head,originalHash,sourceSha256,
 originalSourceCommit:originalProof.sourceCommit,
 frozenStarts:frozen.length,
 changedSelectionCount:frozen.filter(x=>x.changed).length});
assert.equal(frozen.length,30);
const oldCourseSet=new Set([...original.trainingSeeds.flat(),...original.blindSeeds]);
assert(survivalBlindSeeds.every(s=>!oldCourseSet.has(s)));
const started=performance.now();
const folder=await mkdtemp(join(tmpdir(),'bsb24-survival-selector-'));
let server,browser,episodes=0,ticksTotal=0;
const browserErrors=[];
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
   if(!(await stat(file)).isFile())throw Error('missing');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'});
 page.on('pageerror',e=>browserErrors.push(e.stack||e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/linear27.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&
  typeof window.__labBaseline==='function',null,{timeout:45000});
 const run=async(seed,weights,kind)=>{
  const r=await page.evaluate(({seed,weights})=>weights===null?
   window.__labBaseline(seed,1200):window.__labPhase0(seed,weights,1200),
  {seed,weights});
  if(r.seed!==seed||!Number.isSafeInteger(r.tick)||r.tick<1||r.tick>1200||
   typeof r.crashed!=='boolean'||!Number.isFinite(r.distance)||r.distance<0||
   !Number.isFinite(r.score)||r.recorderFailures!==0||
   !Array.isArray(r.checkpoints)||
   !(/^xxh32x2:[0-9a-f]{16}$/.test(r.checkpoints.at(-1)?.combined||'')||r.tick<120))
   throw Error('NOT_REAL_CAUSAL_RUNSCENE_RECEIPT '+kind);
  episodes++;ticksTotal+=r.tick;
  return {seed,tick:r.tick,distance:r.distance,score:r.score,
   crashed:r.crashed,witness:r.checkpoints.at(-1)?.combined??null};
 };
 const baseline=[];
 // No original exposed blind results are used; all 30 stored choices were
 // frozen and source audited before even executing this first unseen course.
 for(const seed of survivalBlindSeeds)baseline.push(await run(seed,null,'neutral'));
 const rows=[];
 for(const picked of frozen.slice(0,starts)){
  const prior=[],alternative=[];
  for(const seed of survivalBlindSeeds)prior.push(await run(seed,picked.originalWeights,'original'));
  for(const seed of survivalBlindSeeds)alternative.push(await run(seed,picked.alternativeWeights,'survival'));
  if(!picked.changed){
   // Same genome / seed / physics MUST produce equal causal outcomes.
   assert.deepEqual(prior,alternative,'DETERMINISM_VIOLATION_UNCHANGED_CHAMPION');
  }
  const originalVerdict=survivalVerdict(baseline,prior);
  const alternativeVerdict=survivalVerdict(baseline,alternative);
  rows.push({...picked,originalRuns:prior,alternativeRuns:alternative,
   originalVerdict,alternativeVerdict});
  console.error('SURVIVAL_FRESH_BLIND',JSON.stringify({
   start:picked.start+1,changed:picked.changed,
   originalGain:originalVerdict.meanGainM,
   alternateGain:alternativeVerdict.meanGainM,
   originalCrashes:originalVerdict.policyCrashes,
   alternativeCrashes:alternativeVerdict.policyCrashes,
   originalPass:originalVerdict.success,alternativePass:alternativeVerdict.success}));
 }
 if(browserErrors.length)throw Error('BROWSER_JS_ERRORS '+browserErrors.join('|'));
 const expected=4+starts*8;
 assert.equal(episodes,expected);
 const nowHead=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const nowDirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim();
 assert.equal(nowHead,head);assert.equal(nowDirty,'','SOURCE_CHANGED_DURING_BLIND');
 const summary=starts===30?summarizeSurvival(rows):{
  partial:true,starts,acceptanceMet:false,
  warning:'Partial CI smoke is not a reliable learner outcome'};
 const report={kind:'PHASE0_SELECTION_ONLY_CRASHFIRST_FRESH_REAL_MATTER',
  sourceCommit:head,sourceDirty:false,sourceSha256,sourceFiles:REQUIRED_SOURCE,
  originalReceiptSha256:originalHash,originalSourceCommit:originalProof.sourceCommit,
  simRevision:SIM_REVISION,qaRuleDateUTC:'2026-11-29',plan:SURVIVAL_PLAN,
  blindSeeds:survivalBlindSeeds,allThirtyChampionsFrozenBeforeBlind:true,
  frozenCount:preflight.frozenStarts,
  frozenChangedCount:preflight.changedSelectionCount,
  neutralBaseline:baseline,rows,summary,
  episodes,realExecutedTicks:ticksTotal,wallMs:performance.now()-started,
  safety:{...SURVIVAL_PLAN.safety,
   exploratoryHypothesisInspiredByKnown529Failures:true,
   noNewTrainingEpisodes:true,
   notRealPlayerObserved:true,
   noActualChromebookTiming:true,
   newHoldoutsNotSelectedFromEvaluations:true},
  browserErrors};
 await writeFile(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log('SURVIVAL_COUNTERFACTUAL_MEASURED',JSON.stringify({
  sourceCommit:head,sourceSha256,episodes,realExecutedTicks:ticksTotal,
  summary,output:out}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(folder,{recursive:true,force:true});
}
