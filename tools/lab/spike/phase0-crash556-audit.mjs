#!/usr/bin/env node
/** Independent #556 source-locked fatal cause/telemetry ledger auditor. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {PLAN,CAUSES,summarize,classifyCause} from './phase0-crash556-core.mjs';
import {weightsAt} from './phase0-horizon554-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const FIRST_PLAN_COMMIT='07f7a28578323d095979593f922a2c4eb00468d7';
const sourceFiles=['tools/lab/spike/phase0-crash556-plan.json',
 'tools/lab/spike/phase0-crash556-client.mjs',
 'tools/lab/spike/phase0-crash556-core.mjs',
 'tools/lab/spike/phase0-crash556-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/phase0-horizon554-core.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-policy.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/entities/Hazard.js',
 'src/systems/replay/ruleset.js'];
const original=(file,sha)=>{
 const bytes=readFileSync(resolve(root,file));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),sha,'Original evidence tampered');
 return JSON.parse(gunzipSync(bytes));
};
export function auditCrash556(report,{verifyGit=true}={}){
 assert.equal(report.kind,PLAN.kind);
 assert.deepEqual(report.plan,PLAN);
 assert.equal(report.simRevision,9);
 assert.equal(report.sourceClean,true);
 assert.equal(report.noTraining,true);
 assert.equal(report.alreadyExposedCourses,true);
 assert.equal(report.noGameChanges,true);
 assert.equal(report.episodes,360);
 assert.deepEqual(report.browserErrors,[]);
 assert.match(report.source,/^[0-9a-f]{40}$/);
 assert.match(report.sourceSha256,/^[0-9a-f]{64}$/);
 assert.deepEqual(report.sourceFiles,sourceFiles);
 assert.equal(report.original554Sha256,PLAN.original554ReceiptSha256);
 assert.equal(report.original543Sha256,PLAN.original543ReceiptSha256);
 if(verifyGit){
  const firstPlan=execFileSync('git',['show',FIRST_PLAN_COMMIT+
   ':tools/lab/spike/phase0-crash556-plan.json'],{cwd:root});
  assert.deepEqual(JSON.parse(firstPlan),PLAN,'Original precommitted plan mutated');
  const digest=createHash('sha256');
  for(const f of sourceFiles){
   assert(/^(tools\/lab\/|src\/)/.test(f)&&!f.includes('..'));
   digest.update(f+'\n');
   digest.update(execFileSync('git',['show',report.source+':'+f],
    {cwd:root,maxBuffer:8*1024*1024}));
  }
  assert.equal(digest.digest('hex'),report.sourceSha256,
   'Run receipt source not original committed physics and observer');
 }
 const parent=original(PLAN.original554Receipt,PLAN.original554ReceiptSha256);
 const trained=original(PLAN.original543Receipt,PLAN.original543ReceiptSha256);
 assert.equal(parent.source,PLAN.original554FrozenSource);
 assert.equal(trained.source,PLAN.original543TrainSource);
 assert.equal(parent.episodes,720);
 assert.equal(parent.starts.length,30);
 assert.equal(trained.starts.length,30);
 assert.equal(report.results.length,360);
 let actualTicks=0;
 const labelSet=new Set();
 for(let i=0;i<30;i++)for(let j=0;j<4;j++)for(const arm of PLAN.arms){
  const idx=i*12+j*3+PLAN.arms.indexOf(arm);
  const row=report.results[idx];
  assert.equal(row.start,i);assert.equal(row.course,j);assert.equal(row.arm,arm);
  const previous=parent.starts[i].horizons['7200'][arm].runs[j];
  if(arm!=='reference')assert.deepEqual(weightsAt(trained,i,arm),parent.frozen[i][arm],
   'Frozen brain mismatch between the original two studies');
  const got=row.physics;
  assert.equal(got.seed,previous.seed);
  assert.equal(got.tick,previous.tick);
  assert.equal(got.crashed,previous.crashed);
  assert.equal(got.distance,previous.distance);
  assert.equal(got.score,previous.score);
  assert.equal(got.witness,previous.witness);
  assert.equal(got.recorderFailures,0);
  actualTicks+=got.tick;
  labelSet.add(got.seed);
  const cause=classifyCause(row.crash?.cause);
  assert(CAUSES.includes(cause));
  assert.equal(cause==='survived',!got.crashed,'Reported crash cause inconsistent with real physics');
  if(cause==='hazard'){
   assert.equal(typeof row.crash.hazardId,'string');
   if(row.crash.target!==null){
    const t=row.crash.target;
    assert.equal(t.hazardId,row.crash.hazardId);
    assert(t.placement==='air'||t.placement==='ground');
    if(t.firstSeen!==null){
     assert.equal(t.firstSeen.id,t.id);
     assert(t.firstSeen.firstAheadTick>=1&&t.firstSeen.firstAheadTick<=got.tick);
     if(t.firstSeen.firstGroundFeatureTick!==null)
      assert(t.firstSeen.firstGroundFeatureTick>=t.firstSeen.firstAheadTick&&
       t.firstSeen.firstGroundFeatureTick<=got.tick);
    }
   }
  }else{
   assert.equal(row.crash.target,null,'Never infer a fatal-hazard target from BSOD/terrain/death vicinity');
  }
  const d=row.diagnostic;
  assert(d.samplesSeen>=1&&d.samplesSeen<=360);
  assert(d.lastInputTick>0&&d.lastInputTick<=got.tick);
  assert(d.lastHopAgeTicks===null||d.lastHopAgeTicks>=0);
  for(const key of ['preCrash1s','preCrash3s']){
   const z=d[key];
   assert(z.samples>=0&&z.samples<=360);
   assert(z.hops>=0&&z.hops<=z.samples);
   assert(z.groundedHops<=z.hops);
   assert(z.groundedTicks<=z.samples);
   assert(z.airAheadTicks<=z.samples);
   assert(z.groundFeatureTicks<=z.samples);
  }
  assert(d.preCrash1s.samples<=d.preCrash3s.samples);
 }
 assert.equal(labelSet.size,120,'120 reused former blind course labels, not new independent testing');
 assert.equal(report.actualTicks,actualTicks);
 assert.deepEqual(report.summary,summarize(report.results),
  'Source-independent recomputation of crash cause counts differs');
 return {source:report.source,sourceSha256:report.sourceSha256,
  episodes:report.episodes,originalCourses:labelSet.size,actualTicks,
  summary:report.summary};
}
if(process.argv[1]?.endsWith('/phase0-crash556-audit.mjs')){
 const path=process.argv[2];if(!path)throw Error('CRASH556_MISSING_RECEIPT');
 const bytes=readFileSync(resolve(path));
 const report=JSON.parse(path.endsWith('.gz')?gunzipSync(bytes):bytes.toString());
 console.log('CRASH556_INDEPENDENT_ORIGINAL_SOURCE_AUDIT_PASS',
  JSON.stringify(auditCrash556(report)));
}
