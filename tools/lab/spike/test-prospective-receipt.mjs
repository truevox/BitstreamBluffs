import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {checkedWeights} from './linear27-controller.mjs';
const base=new URL('./evidence/',import.meta.url);
const planBytes=await readFile(new URL('phase0-prospective-v1-plan.json',base));
const plan=JSON.parse(planBytes);
const archiveBytes=await readFile(new URL('../../../docs/lab/evidence/phase0-linear27-sim9-20261129.json',import.meta.url));
const archive=JSON.parse(archiveBytes);
const receipt=JSON.parse(await readFile(new URL('phase0-prospective-v1-results.json',base)));
const mean=a=>a.reduce((n,v)=>n+v,0)/a.length;
const median=a=>{const b=[...a].sort((a,b)=>a-b);return (b[(b.length-1)>>1]+b[b.length>>1])/2;};
const seeds=Array.from({length:40},(_,i)=>plan.courseSeedPrefix+String(i+1).padStart(3,'0'));

export function validateProspectiveReceipt(r){
 assert.equal(r.kind,'QA-ONLY-PROSPECTIVE-40-COURSE-FROZEN-REAL-MATTER-EVALUATION');
 assert.equal(r.preregisteredPlanCommit,'dcd5eaa18bf7cf3a336ca3a789faf44d9152217b');
 assert.equal(r.planSha256,createHash('sha256').update(planBytes).digest('hex'));
 assert.equal(r.previousTrainingArchiveSha256,plan.archivedEvidenceSha256);
 assert.equal(r.originalTrainerPhysicsSha256,archive.sourceSha256);
 assert.equal(r.ruleUtcDate,plan.ruleUtcDate);
 assert.equal(r.simRevision,archive.simRevision);
 assert.equal(r.trainingAllowed,false);
 assert.equal(r.modelSelectionAllowed,false);
 assert.deepEqual(r.modelWeights.champion,checkedWeights(archive.frozenChampion));
 assert.deepEqual(r.modelWeights.gen1,
  checkedWeights(archive.history[0].candidates[archive.history[0].winnerIndex].weights));
 assert.equal(r.episodes,120);
 assert.equal(r.results.length,40);
 assert.deepEqual(r.pageErrors,[]);
 assert.equal(r.comparisons.length,2);
 assert.equal(new Set(r.results.map(x=>x.seed)).size,40);
 for(let i=0;i<r.results.length;i++){
  const row=r.results[i];
  assert.equal(row.seed,seeds[i]);
  assert(![...archive.trainingSeeds,...archive.holdoutSeeds].includes(row.seed));
  for(const key of ['champion','gen1','stock']){
   const run=row[key];
   assert(run&&Number.isFinite(run.distance)&&run.distance>=0&&Number.isFinite(run.score));
   assert(Number.isSafeInteger(run.tick)&&run.tick>0&&run.tick<=1200);
   assert.equal(typeof run.crashed,'boolean');
   assert.equal(run.recorderFailures,0);
   assert(Array.isArray(run.fingerprints));
   assert.equal(run.recorderAvailable,Array.isArray(run.recorderFingerprints));
   if(!run.recorderAvailable)assert.equal(run.recorderFingerprints,null);
   for(const f of run.fingerprints){
    assert(f.tick>0&&f.tick%120===0&&typeof f.combined==='string');
    assert(f.subsystems&&typeof f.subsystems==='object');
   }
  }
 }
 for(let i=0;i<2;i++){
  const c=r.comparisons[i],prereg=plan.comparisons[i],
   key=i===0?'gen1':'stock',ds=r.results.map(row=>row.champion.distance-row[key].distance);
  assert.equal(c.baseline,prereg.baseline);
  assert.equal(c.thresholdM,prereg.minMeanDistanceGainM);
  assert.equal(c.requiredImproved,prereg.minImprovedCourses);
  assert.equal(c.meanGainM,mean(ds));
  assert.equal(c.medianGainM,median(ds));
  assert.equal(c.improved,ds.filter(d=>d>0).length);
  assert.equal(c.regressed,ds.filter(d=>d<0).length);
  assert.equal(c.unchanged,ds.filter(d=>d===0).length);
  assert.equal(c.minGainM,Math.min(...ds));
  assert.equal(c.maxGainM,Math.max(...ds));
  assert.deepEqual(c.perCourseGainM,ds);
  assert.equal(c.preregisteredThresholdMet,
   c.meanGainM>=prereg.minMeanDistanceGainM&&c.improved>=prereg.minImprovedCourses);
 }
 assert.equal(r.preregisteredPassOnBoth,r.comparisons.every(c=>c.preregisteredThresholdMet));
 for(const k of ['champion','gen1','stock']){
  const rows=r.results.map(x=>x[k]);
  assert.equal(r.summary[k].meanDistanceM,mean(rows.map(x=>x.distance)));
  assert.equal(r.summary[k].medianDistanceM,median(rows.map(x=>x.distance)));
  assert.equal(r.summary[k].crashes,rows.filter(x=>x.crashed).length);
  assert.equal(r.summary[k].meanTicks,mean(rows.map(x=>x.tick)));
 }
 return true;
}

test('all 120 recorded native Matter outcomes are authentic-shaped, source-pinned and paired',()=>{
 assert.equal(validateProspectiveReceipt(receipt),true);
});
test('tampering with a single course score or frozen policy weight fails audit',()=>{
 const bad=structuredClone(receipt);
 bad.results[0].champion.distance+=1;
 assert.throws(()=>validateProspectiveReceipt(bad));
 const badBrain=structuredClone(receipt);
 badBrain.modelWeights.champion[0]+=.1;
 assert.throws(()=>validateProspectiveReceipt(badBrain));
});
test('tampering with advertised mean, winning courses or thresholds fails audit',()=>{
 const bad=structuredClone(receipt);
 bad.comparisons[0].meanGainM+=.1;
 assert.throws(()=>validateProspectiveReceipt(bad));
 const bad2=structuredClone(receipt);
 bad2.comparisons[1].requiredImproved=12;
 assert.throws(()=>validateProspectiveReceipt(bad2));
});
