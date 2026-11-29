/** Immutable source-locked receipt for P0 #454. This is evidence QA,
 * NEVER a claim that the Phase-0 product/learning acceptance gate passed.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
const path='docs/lab/evidence/phase0-populations-sim9-20261129.json.gz';
const result=JSON.parse(zlib.gunzipSync(fs.readFileSync(path)).toString('utf8'));
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const close=(a,b)=>expect(Math.abs(a-b)).toBeLessThan(1e-7);
test('evidence is clean-source, actual SIM9, strictly training-only',()=>{
 expect(result.sourceHead).toBe('027a0103422a259b8b698b99f2d6bbf9d7545539');
 expect(result.sourceDirty).toBe(false);
 expect(result.simRevision).toBe(9);
 expect(result.ruleDateUTC).toBe('2026-11-29');
 expect(result.plan.populations).toBe(30);
 expect(result.guarantees.noPlayerRewards).toBe(true);
 expect(result.guarantees.phase0OwnerAcceptanceProven).toBe(false);
 expect(result.errors).toEqual([]);
 const sha=crypto.createHash('sha256');
 for(const p of result.sourceFiles){sha.update(p+'\n');sha.update(fs.readFileSync(p));}
 expect(sha.digest('hex')).toBe(result.sourceSha256);
});
test('all 360 train and heldout courses are distinct; initializations not relabeled',()=>{
 const seeds=result.populations.flatMap(p=>[...p.trainingSeeds.flat(),...p.heldoutSeeds]);
 expect(seeds).toHaveLength(360);
 expect(new Set(seeds).size).toBe(360);
 const signatures=result.populations.map(p=>JSON.stringify(p.firstGeneration.slice(1)));
 expect(new Set(signatures).size).toBe(30);
});
test('all 1620 real episodes and their actual executed ticks reconcile',()=>{
 let training=0,hold=0,trainTicks=0,heldTicks=0;
 for(const p of result.populations){
  expect(p.trainingHistory).toHaveLength(2);
  for(const g of p.trainingHistory){
   expect(g.candidates).toHaveLength(6);
   expect(g.courseSeeds).toHaveLength(3);
   const fitness=g.candidates.map(c=>c.meanFitness);
   expect(g.selectedFitness).toBe(Math.max(...fitness));
   expect(g.candidates[g.selectedIndex].meanFitness).toBe(g.selectedFitness);
   for(const c of g.candidates){
    expect(c.runs).toHaveLength(3);
    for(const r of c.runs){training++;trainTicks+=r.tick;}
   }
  }
  for(const lane of ['baseline','first','learned']){
   expect(p.heldout[lane]).toHaveLength(6);
   for(const r of p.heldout[lane]){hold++;heldTicks+=r.tick;}
  }
  expect(p.frozenFirstGeneration).toEqual(
   p.trainingHistory[0].candidates[p.trainingHistory[0].selectedIndex].weights);
  expect(p.frozenChampion).toEqual(
   p.trainingHistory[1].candidates[p.trainingHistory[1].selectedIndex].weights);
 }
 expect(training).toBe(1080);expect(hold).toBe(540);
 expect(trainTicks).toBe(result.cost.actualTrainingTicks);
 expect(heldTicks).toBe(result.cost.actualHeldoutTicks);
 expect(trainTicks).toBe(1197565);
 expect(result.plan.maxScheduledPhysicsTicks).toBe(1944000);
});
test('heldout evaluation measures training against Gen1, not a scripted win',()=>{
 let count=0,positive=0;const gains=[];
 for(const p of result.populations){
  const r=p.heldout;
  const deltas=r.learned.map((x,i)=>x.distance-r.first[i].distance);
  const scripted=r.learned.map((x,i)=>x.distance-r.baseline[i].distance);
  expect(deltas).toEqual(r.deltas);
  close(avg(deltas),r.meanDeltaM);
  close(avg(scripted),r.meanDeltaFromBaselineM);
  const signal=avg(deltas)>=Math.max(5,r.firstM*.01)&&
   avg(scripted)>0&&deltas.filter(d=>d>0).length>=4;
  expect(r.provisionalSignal).toBe(signal);
  if(signal)count++;
  if(r.meanDeltaM>0)positive++;
  gains.push(r.meanDeltaM);
 }
 expect(count).toBe(7);
 expect(positive).toBe(13);
 expect(result.summary.successCount).toBe(7);
 expect(result.summary.provisionalSignalRate).toBeCloseTo(7/30,10);
 close(avg(gains),result.summary.meanGainM);
 expect(result.summary.medianGainM).toBe(0);
 expect(result.summary.provisionalSignalRate).toBeLessThan(0.9);
});
