#!/usr/bin/env node
/** Independent original source / immutable train-only receipt validator. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {PLAN} from './phase0-action563-controller.mjs';
import {weightsAt} from './phase0-horizon554-core.mjs';
const ROOT=resolve(import.meta.dirname,'../../..');
const FIRST_PLAN='9aa07a9bfe8cb7a347fa8e1b6400d389226d2be3';
const SOURCE_FILES=['tools/lab/spike/phase0-action563-plan.json',
 'tools/lab/spike/phase0-action563-controller.mjs',
 'tools/lab/spike/phase0-action563-client.mjs',
 'tools/lab/spike/phase0-action563-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/entities/Sled.js',
 'src/systems/replay/ruleset.js'];
function loadOriginal(){
 const bytes=readFileSync(resolve(ROOT,PLAN.original543Receipt));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),PLAN.original543Sha256,
  'Original 4,440 physics episode evidence was modified');
 const archive=JSON.parse(gunzipSync(bytes));
 assert.equal(archive.source,PLAN.originalSource);
 assert.equal(archive.sourceClean,true);
 assert.equal(archive.allSixtyChampionsFrozenBeforeBlind,true);
 return archive;
}
export function auditAction563(receipt,{verifyGit=true}={}){
 assert.equal(receipt.kind,PLAN.kind);
 assert.deepEqual(receipt.plan,PLAN,'original prereg plan differs');
 assert.equal(receipt.sourceClean,true);assert.equal(receipt.trainingOnly,true);
 assert.equal(receipt.noFreshBlind,true);assert.equal(receipt.episodeCount,56);
 assert.deepEqual(receipt.browserErrors,[]);
 assert.match(receipt.source,/^[a-f0-9]{40}$/);
 assert.deepEqual(receipt.sourceFiles,SOURCE_FILES);
 assert.equal(receipt.archivedSha,PLAN.original543Sha256);
 const archive=loadOriginal();
 if(verifyGit){
  assert.deepEqual(JSON.parse(execFileSync('git',['show',FIRST_PLAN+
   ':tools/lab/spike/phase0-action563-plan.json'],{cwd:ROOT})),PLAN,
    'Preregistration changed after original prereg SHA');
  const sourceHash=createHash('sha256');
  for(const file of SOURCE_FILES){
   assert(!file.includes('..'));
   sourceHash.update(file+'\n');
   sourceHash.update(execFileSync('git',['show',receipt.source+':'+file],
    {cwd:ROOT,maxBuffer:9*1024*1024}));
  }
  assert.equal(sourceHash.digest('hex'),receipt.sourceSha256,
   'Reporter source does not match actual committed physics and ablation');
 }
 assert.equal(receipt.results?.length,56);
 let totalTicks=0,index=0;
 for(const start of PLAN.pilotStarts){
  const train=archive.starts[start].arms.stock.generations[0].seeds;
  assert.equal(train.length,4);
  for(let c=0;c<PLAN.pilotCoursesPerStart;c++)for(const arm of PLAN.arms){
   const r=receipt.results[index++];
   assert.equal(r.start,start);assert.equal(r.course,c);assert.equal(r.arm,arm);
   assert.equal(r.seed,train[c]);
   assert(r.seed.startsWith('phase0-543-train-'),'New BLIND contamination!');
   assert(r.tick>0&&r.tick<=PLAN.pilotTicks&&Number.isInteger(r.tick));
   assert(Number.isFinite(r.distance)&&r.distance>=0);
   assert(Number.isFinite(r.score));
   assert.equal(typeof r.crashed,'boolean');
   assert.equal(r.crashed,r.cause!=='survived');
   assert.equal(r.recorderFailures,0);
   assert(r.witness===null||/^xxh32x2:[0-9a-f]{16}$/.test(r.witness));
   assert(r.witness2400===null||/^xxh32x2:[0-9a-f]{16}$/.test(r.witness2400));
   assert.equal(r.tick>=2400,r.witness2400!==null);
   if(r.tick===2400)assert.equal(r.witness,r.witness2400);
   assert(Array.isArray(r.events));
   assert(r.counts.forcedHop>=0&&r.counts.stabilizerTilt>=0);
   for(const name of ['originalHop','forcedHop','stabilizerTilt',
    'unsafeCooldown','hazardWarningTicks','hazardWindowTicks']){
    assert(Number.isSafeInteger(r.counts[name])&&r.counts[name]>=0);
    assert(r.counts[name]<=r.tick);
   }
   assert.equal(r.events.filter(e=>e.type==='forced-hop').length,r.counts.forcedHop,
    'Reported forced hop event count disagrees with actual recorded pad actions');
   if(arm==='stock'||arm==='risk'){
    assert.equal(r.counts.forcedHop,0);assert.equal(r.counts.stabilizerTilt,0);
   }
   for(const e of r.events){
    assert(Number.isInteger(e.tick)&&e.tick>0&&e.tick<=r.tick);
    if(e.type==='forced-hop'){
     assert(typeof e.id==='string'&&e.id.length>0);
     assert(e.etaMs>=PLAN.gate.etaMinMs-1&&e.etaMs<=PLAN.gate.etaMaxMs+1);
    }else assert.equal(e.type,'landing-tilt');
   }
   totalTicks+=r.tick;
  }
 }
 assert.equal(totalTicks,receipt.executedTicks);
 assert.equal(weightsAt(archive,0,'stock').length,27);
 return {episodes:56,totalTicks,source:receipt.source,sourceSha256:receipt.sourceSha256,
  confirmation:'Only original #543 training seeds; no newly opened blind. No model trained.'};
}
if(process.argv[1]?.endsWith('/phase0-action563-audit.mjs')){
 const p=process.argv[2];if(!p)throw Error('ACTION563_MISSING_EVIDENCE');
 const b=readFileSync(resolve(p));
 const receipt=JSON.parse(p.endsWith('.gz')?gunzipSync(b):b.toString());
 console.log('ACTION563_INDEPENDENT_TRAIN_ONLY_AUDIT_PASS',JSON.stringify(auditAction563(receipt)));
}
