#!/usr/bin/env node
/** #554 independent, source-bound audit: 720 genuine 20/60sec physical episodes.
 * This module NEVER runs physics; separate causal replay is required.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {PLAN,courseSeed,weightsAt,verdict,summarize} from './phase0-horizon554-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const FIRST_PLAN_COMMIT='ca03cbd41e78c41b7f4a368aeb225dedf76063ec';
const sourceFiles=['tools/lab/spike/phase0-horizon554-plan.json',
 'tools/lab/spike/phase0-horizon554-core.mjs',
 'tools/lab/spike/phase0-horizon554-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-client.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/systems/replay/ruleset.js'];
const same=(a,b,description)=>assert.deepEqual(a,b,description);
function validateRun(r,seed,ticks){
 assert.equal(r.seed,seed,'fresh heldout seed changed');
 assert(Number.isSafeInteger(r.tick)&&r.tick>=1&&r.tick<=ticks,'invalid actual sim ticks');
 assert(Number.isFinite(r.distance)&&r.distance>=0,'invalid physical distance');
 assert(Number.isFinite(r.score),'invalid real game score');
 assert.equal(typeof r.crashed,'boolean');
 assert(r.tick>=120?/^xxh32x2:[a-f0-9]{16}$/.test(r.witness):r.witness===null,
  'missing invalid physical final causal witness');
 assert(r.tick>=2400?/^xxh32x2:[a-f0-9]{16}$/.test(r.witness2400):r.witness2400===null,
  'missing invalid 2400 checkpoint');
 if(ticks===2400&&r.tick===2400)assert.equal(r.witness,r.witness2400,
  '2400 checkpoint must equal horizon-last fingerprint');
 return r.tick;
}
export function auditHorizon554(report,{verifyGit=true}={}){
 assert.equal(report.kind,'PHASE0_554_FROZEN_MULTISTART_20S_60S_REAL_MATTER');
 same(report.plan,PLAN,'preregistered plan changed');
 same(report.sourceFiles,sourceFiles,'hashed source file set changed');
 assert.match(report.source,/^[a-f0-9]{40}$/);
 assert.match(report.sourceSha256,/^[a-f0-9]{64}$/);
 assert.equal(report.sourceClean,true);assert.equal(report.simRevision,PLAN.simRevision);
 assert.equal(report.noNewTraining,true);assert.equal(report.neverReoptimized,true);
 assert.equal(report.allFrozenBeforeFreshEvaluation,true);
 assert.equal(report.episodes,720);same(report.browserErrors,[],'JS browser errors');
 for(const k of ['noPlayerRewards','noDemonstrationTraining','noModelAbi',
  'noGameplayChanges','noTwoMinutePlayerProof'])assert.equal(report.safety?.[k],true,k);
 const archivedBytes=readFileSync(resolve(root,PLAN.originalArchivedReceipt));
 const archivedSha=createHash('sha256').update(archivedBytes).digest('hex');
 assert.equal(archivedSha,PLAN.originalArchivedReceiptSha256,'frozen past source mutated');
 assert.equal(report.archivedTrainedReceiptSha256,archivedSha,'archived parent digest mismatch');
 const archive=JSON.parse(gunzipSync(archivedBytes));
 assert.equal(archive.source,PLAN.originalTrainSource);
 assert.equal(archive.sourceClean,true);
 assert.equal(archive.allSixtyChampionsFrozenBeforeBlind,true);
 assert.equal(archive.starts.length,30);
 if(verifyGit){
  // Independent locked preregistration must match the earliest first plan commit.
  const earliest=execFileSync('git',['show',FIRST_PLAN_COMMIT+
   ':tools/lab/spike/phase0-horizon554-plan.json'],{cwd:root,maxBuffer:1024*1024});
  same(JSON.parse(earliest.toString('utf8')),PLAN,'original source-locked prereg plan changed');
  const sourceHash=createHash('sha256');
  for(const path of sourceFiles){
   assert(!path.includes('..')&&(/^(tools\/lab\/|src\/)/).test(path));
   sourceHash.update(path+'\n');
   sourceHash.update(execFileSync('git',['show',report.source+':'+path],
    {cwd:root,maxBuffer:8*1024*1024}));
  }
  assert.equal(sourceHash.digest('hex'),report.sourceSha256,
   'reported source differs from COMMITTED original physics and experiment source');
 }
 assert.equal(report.frozen.length,30);
 assert.equal(report.starts.length,30);
 const allSeeds=new Set();
 let episodes=0,totalTicks=0;
 const consistency={prefixChecked:0,reachedLongAfterShort:0,shortHorizonCrashStable:0};
 for(let i=0;i<30;i++){
  const f=report.frozen[i],start=report.starts[i];
  assert.equal(start.index,i);assert.equal(f.index,i);
  for(const arm of ['stock','risk'])same(f[arm],weightsAt(archive,i,arm),
   'saved frozen 27-weight genome changed');
  const expectedSeeds=Array.from({length:4},(_,j)=>courseSeed(i,j));
  for(const s of expectedSeeds){assert(!allSeeds.has(s),'fresh course reused between starts');allSeeds.add(s);}
  for(const ticks of PLAN.horizonTicks){
   const horizon=start.horizons[String(ticks)];
   const baseline=horizon?.reference?.runs;
   assert.equal(baseline?.length,4);
   for(const arm of PLAN.arms){
    const runs=horizon[arm]?.runs;
    assert.equal(runs?.length,4);
    for(let j=0;j<4;j++){
     totalTicks+=validateRun(runs[j],expectedSeeds[j],ticks);episodes++;
    }
    if(arm!=='reference')same(horizon[arm].verdict,verdict(baseline,runs),
     'wrong per-start frozen learner diagnostic verdict');
   }
  }
  const short=start.horizons['2400'],long=start.horizons['7200'];
  for(const arm of PLAN.arms)for(let j=0;j<4;j++){
   const a=short[arm].runs[j],b=long[arm].runs[j];
   if(a.crashed){same(a,b,'early death incompatible with 60sec replay');
    consistency.shortHorizonCrashStable++;
   }else{
    assert.equal(a.tick,2400);assert(b.tick>=2400);
    assert.equal(a.witness,b.witness2400,'long-run causal state diverges at tick 2400');
    consistency.reachedLongAfterShort++;
   }
   consistency.prefixChecked++;
  }
 }
 assert.equal(allSeeds.size,120);
 assert.equal(episodes,720);assert.equal(report.episodes,720);
 assert.equal(totalTicks,report.totalTicks);
 same(report.consistency,consistency,'false prefix continuity assertion');
 same(report.summary,summarize(report.starts),'frozen 30-start combined gate misreported');
 return {source:report.source,sourceSha256:report.sourceSha256,
  frozenArchive:archivedSha,episodes,totalTicks,consistency,summary:report.summary};
}
if(process.argv[1]?.endsWith('/phase0-horizon554-audit.mjs')){
 const path=process.argv[2];if(!path)throw Error('HORIZON554_NEEDS_EVIDENCE_PATH');
 const bytes=readFileSync(resolve(path));
 const report=JSON.parse(path.endsWith('.gz')?gunzipSync(bytes):bytes.toString());
 console.log('HORIZON554_INDEPENDENT_RECEIPT_AUDIT_PASS',JSON.stringify(auditHorizon554(report)));
}
