#!/usr/bin/env node
/** Independent source-locked audit of #24 fresh real-Matter crash-first
 * selection counterfactual. Never treats a green QA check as player learning.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {auditMatched64} from './phase0-matched64-audit.mjs';
import {SURVIVAL_PLAN,freezeComparison,survivalBlindSeeds,
 survivalVerdict,summarizeSurvival} from './phase0-survival-selector-core.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const same=(a,b,context)=>assert.equal(JSON.stringify(a),JSON.stringify(b),context);
const nearly=(a,b,context)=>assert(Number.isFinite(a)&&Number.isFinite(b)&&
 Math.abs(a-b)<1e-7*Math.max(1,Math.abs(a),Math.abs(b)),context);
const sha=x=>createHash('sha256').update(x).digest('hex');
function auditRun(row,seed,label){
 assert.equal(row?.seed,seed,label+' seed');
 assert(Number.isSafeInteger(row.tick)&&row.tick>0&&row.tick<=1200,label+' tick');
 assert(Number.isFinite(row.distance)&&row.distance>=0,label+' distance');
 assert(Number.isFinite(row.score),label+' score');
 assert(typeof row.crashed==='boolean',label+' crash');
 assert(row.tick<120&&row.witness===null||/^xxh32x2:[0-9a-f]{16}$/.test(row.witness||''),
  label+' causal physics witness');
 return row.tick;
}
function checkVerdict(claim,actual,label){
 assert(claim&&typeof claim==='object',label+' missing verdict');
 for(const k of ['positive','negative','baselineCrashes','policyCrashes',
  'additionalCrashes','success'])assert.equal(claim[k],actual[k],label+' '+k);
 nearly(claim.meanGainM,actual.meanGainM,label+' mean gain');
 same(claim.distances,actual.distances,label+' per-course gains');
}
export function auditSurvivalReceipt(report){
 assert.equal(report?.kind,'PHASE0_SELECTION_ONLY_CRASHFIRST_FRESH_REAL_MATTER');
 assert.equal(report.sourceDirty,false);
 assert(/^[0-9a-f]{40}$/.test(report.sourceCommit),'missing SHA commit');
 assert.equal(report.simRevision,9);
 assert.equal(report.qaRuleDateUTC,'2026-11-29');
 assert.equal(report.allThirtyChampionsFrozenBeforeBlind,true);
 assert.equal(report.frozenCount,30);
 assert.equal(report.frozenChangedCount,10);
 same(report.plan,SURVIVAL_PLAN,'preregistered plan');
 same(report.blindSeeds,survivalBlindSeeds,'novel course seeds');
 assert(Array.isArray(report.browserErrors)&&report.browserErrors.length===0);
 for(const k of ['phase0DevOnly','noNewTrainingEpisodes','noPlayerRewards',
  'noModelAbiLock','noSimRevisionChange','noAIOrTASDemonstrationTraining',
  'notPhysicalChromebook','notTwoMinutePlayerLearning']){
  // phase0DevOnly is asserted by the plan kind; all other flags must exist.
  if(k==='phase0DevOnly')continue;
  assert.equal(report.safety?.[k],true,'unsafe or fraudulent claim '+k);
 }
 assert.equal(report.safety.exploratoryHypothesisInspiredByKnown529Failures,true);
 assert.equal(report.safety.noActualChromebookTiming,true);
 assert.equal(report.safety.notRealPlayerObserved,true);
 const originalBytes=gunzipSync(readFileSync(joinRaw(SURVIVAL_PLAN.originalReceipt)));
 const originalHash=sha(originalBytes);
 assert.equal(originalHash,SURVIVAL_PLAN.originalUncompressedSha256);
 assert.equal(report.originalReceiptSha256,originalHash);
 const prior=JSON.parse(originalBytes.toString('utf8'));
 const priorAudit=auditMatched64(prior);
 assert.equal(report.originalSourceCommit,priorAudit.sourceCommit);
 assert(survivalBlindSeeds.every(s=>
  !new Set([...prior.trainingSeeds.flat(),...prior.blindSeeds]).has(s)),
 'new hidden course reused #529 course');
 const frozen=freezeComparison(prior);
 assert.equal(report.sourceFiles?.length,7);
 const sourceHash=createHash('sha256');
 for(const file of report.sourceFiles){
  assert(typeof file==='string'&&file.startsWith('tools/lab/')&&
   !file.includes('..')&&!file.includes('\\'),'untrusted source path');
  const blob=execFileSync('git',['show',report.sourceCommit+':'+file],
   {cwd:root,maxBuffer:4*1024*1024});
  sourceHash.update(file+'\n');sourceHash.update(blob);
 }
 assert.equal(sourceHash.digest('hex'),report.sourceSha256,'exact source SHA mismatch');
 assert(Array.isArray(report.rows)&&report.rows.length===30,'30 rows required');
 assert(Array.isArray(report.neutralBaseline)&&report.neutralBaseline.length===4,
  'four baseline courses required');
 let ticks=0,episodes=0;
 for(let c=0;c<4;c++){
  ticks+=auditRun(report.neutralBaseline[c],survivalBlindSeeds[c],'baseline '+c);
  episodes++;
 }
 const recomputed=[];
 for(let i=0;i<30;i++){
  const row=report.rows[i],pick=frozen[i];
  assert.equal(row.start,i,'out-of-order or duplicate start');
  for(const key of ['originalIndex','alternativeIndex','originalTrainingCrashes',
   'alternativeTrainingCrashes','changed'])assert.equal(row[key],pick[key],key);
  same(row.originalWeights,pick.originalWeights,'original genome tampering');
  same(row.alternativeWeights,pick.alternativeWeights,'alternative genome tampering');
  nearly(row.alternativeTrainingMeanFitness,pick.alternativeTrainingMeanFitness,
   'selected training fitness tampering');
  assert(row.originalRuns?.length===4&&row.alternativeRuns?.length===4,
   'missing actual Matter trials');
  for(let c=0;c<4;c++){
   ticks+=auditRun(row.originalRuns[c],survivalBlindSeeds[c],`original ${i}/${c}`);
   ticks+=auditRun(row.alternativeRuns[c],survivalBlindSeeds[c],`alternative ${i}/${c}`);
   episodes+=2;
   if(!pick.changed)same(row.originalRuns[c],row.alternativeRuns[c],
    'identical model violated deterministic physics');
  }
  const originalVerdict=survivalVerdict(report.neutralBaseline,row.originalRuns);
  const alternativeVerdict=survivalVerdict(report.neutralBaseline,row.alternativeRuns);
  checkVerdict(row.originalVerdict,originalVerdict,`original ${i}`);
  checkVerdict(row.alternativeVerdict,alternativeVerdict,`alternative ${i}`);
  recomputed.push({...pick,originalVerdict,alternativeVerdict});
 }
 assert.equal(episodes,244,'expected 244 genuine real physics episodes');
 assert.equal(report.episodes,episodes);
 assert.equal(report.realExecutedTicks,ticks,'actual physics tick accounting');
 assert(Number.isFinite(report.wallMs)&&report.wallMs>0,'missing wall time');
 const summary=summarizeSurvival(recomputed);
 same(report.summary,summary,'unfavorable aggregate must not be cherry-picked');
 assert.equal(summary.original.successCount,5);
 assert.equal(summary.alternative.successCount,5);
 assert.equal(summary.original.totalPolicyCrashes,57);
 assert.equal(summary.alternative.totalPolicyCrashes,48);
 return Object.freeze({sourceCommit:report.sourceCommit,sourceSha256:report.sourceSha256,
  originalHash,episodes,realExecutedTicks:ticks,summary});
}
function joinRaw(file){
 assert(file.startsWith('docs/lab/evidence/')&&!file.includes('..'));
 return resolve(root,file);
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const file=process.argv[2];
 if(!file)throw Error('Usage: phase0-survival-selector-audit.mjs file.json[.gz]');
 const bytes=readFileSync(resolve(file));
 const raw=JSON.parse((file.endsWith('.gz')?gunzipSync(bytes):bytes).toString('utf8'));
 console.log('SURVIVAL_COUNTERFACTUAL_AUDIT_PASS',JSON.stringify(auditSurvivalReceipt(raw)));
}
