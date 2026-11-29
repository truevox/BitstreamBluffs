#!/usr/bin/env node
/** Independent, fail-closed audit of precommitted P0 #529 real-Matter receipt.
 * No physics reruns here; Chromium CI separately checks genuine runtime.
 */
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {fitness} from './linear27-controller.mjs';
import {PLAN,trainingSeeds,blindSeeds,population,selectWinner,blindVerdict,summarize}
 from './phase0-matched64-core.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
function similar(a,b,message){assert(Math.abs(a-b)<1e-7,message+': '+a+' vs '+b);}
// Jest ESM VM objects use another realm; compare canonical serialized values.
function same(a,b,message){assert.equal(JSON.stringify(a),JSON.stringify(b),message);}
function auditRun(r,seed,stage){
 assert.equal(r.seed,seed,stage+' seed mismatch');
 assert(Number.isSafeInteger(r.tick)&&r.tick>=1&&r.tick<=1200,stage+' tick');
 assert(typeof r.crashed==='boolean'&&Number.isFinite(r.distance)&&
  r.distance>=0&&Number.isFinite(r.score),stage+' RunScene output');
 similar(r.fitness,fitness(r),stage+' fitness');
 assert(r.witness===null&&r.tick<120||
  /^xxh32x2:[0-9a-f]{16}$/.test(r.witness),stage+' witness');
 return r.tick;
}
export function auditMatched64(r){
 assert.equal(r.kind,'DEVELOPER_ONLY_MATCHED64_REAL_MATTER_RELIABILITY');
 assert.equal(r.sourceDirty,false);assert.equal(r.simRevision,9);
 assert.equal(r.sourceCommit,'e942c051d393807da13f7a79ef041f27972e67fd');
 same(r.plan,PLAN);
 same(r.trainingSeeds,trainingSeeds);
 same(r.blindSeeds,blindSeeds);
 assert.equal(r.allChampionsFrozenBeforeBlind,true);
 assert.equal(r.browserErrors.length,0);
 assert.equal(r.safety.noPlayerRewards,true);
 assert.equal(r.safety.noModelAbi,true);
 assert.equal(r.safety.noAIOrTASDemonstrationTraining,true);
 assert.equal(r.starts.length,30);
 const digest=createHash('sha256');
 for(const file of r.sourceFiles){
  assert(!file.startsWith('/')&&!file.includes('..'),'Untrusted evidence path');
  const committed=execFileSync('git',['show',r.sourceCommit+':'+file],
   {cwd:root,maxBuffer:4*1024*1024});
  // Evidence is checked against its immutable commit, not today's main.
  // Otherwise ordinary later game updates would invalidate archival tests.
  digest.update(file+'\n');digest.update(committed);
 }
 assert.equal(digest.digest('hex'),r.sourceSha256,'Source digest mismatch');
 const seeds=[...trainingSeeds.flat(),...blindSeeds];
 assert.equal(new Set(seeds).size,12);
 let episodes=0,trainTicks=0,heldTicks=0,firstSeen=false;
 const allSignatures=[];
 for(const row of r.starts){
  const start=row.index;
  assert(Number.isInteger(start)&&start>=0&&start<30);
  assert(!allSignatures.includes(start),'Duplicate start');
  allSignatures.push(start);
  assert.equal(row.generations.length,2);
  let previous=null,actualTicks=0;
  for(let gen=0;gen<2;gen++){
   const g=row.generations[gen],expected=population(start,gen,previous);
   assert.equal(g.generation,gen);
   same(g.seeds,trainingSeeds[gen]);
   assert.equal(g.candidates.length,8);
   const outcomes=[];
   for(let i=0;i<8;i++){
    const c=g.candidates[i];
    assert.equal(c.index,i);
    same(c.weights,expected[i]);
    assert.equal(c.runs.length,4);
    for(let k=0;k<4;k++){
     const r=c.runs[k];
     const tick=auditRun(r,trainingSeeds[gen][k],'training');
     actualTicks+=tick;trainTicks+=tick;episodes++;
    }
    outcomes.push(c.runs);
   }
   const chosen=selectWinner(expected,outcomes);
   assert.equal(g.selectedIndex,chosen.index);
   similar(g.selectedFitness,chosen.fitness,'winner training fitness');
   previous=[...chosen.weights];
  }
  same(row.frozenChampion,previous);
  assert.equal(row.trainingActualTicks,actualTicks);
  assert.equal(row.blind.length,4);
 }
 same(allSignatures,Array.from({length:30},(_,i)=>i));
 assert.equal(r.blindNeutralBaseline.length,4);
 for(let k=0;k<4;k++){
  heldTicks+=auditRun(r.blindNeutralBaseline[k],blindSeeds[k],'neutral holdout');
  episodes++;
 }
 for(const row of r.starts){
  for(let k=0;k<4;k++){
   heldTicks+=auditRun(row.blind[k],blindSeeds[k],'champion holdout');
   episodes++;
  }
  const verdict=blindVerdict(r.blindNeutralBaseline,row.blind);
  for(const field of ['meanGainM','positive','negative','additionalCrashes','success'])
   assert.equal(row.blindVerdict[field],verdict[field],field+' mismatch');
  same(row.blindVerdict.deltas,verdict.deltas);
 }
 assert.equal(episodes,2044);
 assert.equal(r.episodes,episodes);
 assert.equal(r.trainingTicks,trainTicks);
 assert.equal(r.heldoutTicks,heldTicks);
 assert(trainTicks<=PLAN.maximumScheduledTrainingPhysicsTicks);
 const summary=summarize(r.starts);
 for(const [k,v] of Object.entries(summary))similar(r.summary[k],v,'summary '+k);
 assert(Number.isFinite(r.freezeWallMs)&&r.freezeWallMs>0&&
  r.freezeWallMs<r.wallMs,'Invalid freeze-before-holdout time');
 return {sourceCommit:r.sourceCommit,episodes,trainingTicks:trainTicks,heldoutTicks:heldTicks,summary};
}
if(import.meta.url===new URL('file://'+process.argv[1]).href){
 const file=process.argv[2];
 if(!file)throw Error('Usage: node phase0-matched64-audit.mjs <report.json.gz>');
 const bytes=readFileSync(resolve(file));
 const data=JSON.parse((file.endsWith('.gz')?gunzipSync(bytes):bytes).toString('utf8'));
 console.log('MATCHED64_AUDIT_PASS',JSON.stringify(auditMatched64(data)));
}
