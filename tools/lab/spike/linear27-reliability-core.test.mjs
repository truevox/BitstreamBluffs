import test from 'node:test';
import assert from 'node:assert/strict';
import {reliabilityPlan,populationCourseIds,initialPopulation,runReliabilityStudy} from './linear27-reliability-core.mjs';
const small={runSeed:'fresh-unit-only-20261129',populations:2,generations:2,
 populationSize:4,trainingCourses:2,heldoutCourses:4,ticks:600};
const witness='xxh32x2:1234abcd1234abcd';
const fake=async({seed,weights,ticks})=>({seed,tick:ticks,distance:100+
 (weights?weights[0]:0),score:100,crashed:false,recorderFailures:0,witness});
test('preregistration produces wholly distinct training and heldout courses',()=>{
 const plan=reliabilityPlan(small);
 const all=[];
 for(let p=0;p<plan.populations;p++){
  const ids=populationCourseIds(plan,p);
  all.push(...ids.train.flat(),...ids.heldout);
  assert.equal(ids.train.flat().length,4);
  assert.equal(ids.heldout.length,4);
 }
 assert.equal(new Set(all).size,all.length);
 assert.throws(()=>reliabilityPlan({...small,populations:31}));
 assert.throws(()=>reliabilityPlan({...small,heldoutCourses:0}));
 assert.throws(()=>reliabilityPlan({...small,ticks:36000}));
});
test('real population initializations differ despite shared baseline anchor',()=>{
 const plan=reliabilityPlan(small);
 const a=initialPopulation(plan,0),b=initialPopulation(plan,1);
 assert.deepEqual(a,initialPopulation(plan,0));
 assert.notDeepEqual(a.slice(1),b.slice(1));
 assert.deepEqual(a[0],b[0]);
 assert.equal(a.length,4);assert(a.every(x=>x.length===27&&x.every(Number.isFinite)));
});
test('selection sees training only, champion frozen before heldout, cost honest',async()=>{
 const phases=[],progress=[];
 const report=await runReliabilityStudy(small,async({seed,weights,ticks,kind})=>{
  phases.push({seed,kind});return fake({seed,weights,ticks});
 },{onPopulation:r=>progress.push(r)});
 assert.equal(report.cost.trainingEpisodes,32);
 assert.equal(report.cost.heldoutEpisodes,24);
 assert.equal(phases.length,56);
 assert.equal(progress.length,2);
 assert.equal(report.summary.testedPopulations,2);
 assert.equal(report.summary.initializationsUnique,true);
 for(const p of report.populations){
  assert.equal(p.trainingHistory.length,2);
  assert.equal(p.heldout.baseline.length,4);
  assert.equal(p.heldout.first.length,4);
  assert.equal(p.heldout.learned.length,4);
  assert.equal(p.heldout.deltas.length,4);
  assert.equal(p.frozenFirstGeneration.length,27);
  assert.equal(p.frozenChampion.length,27);
 }
 const firstHoldout=phases.findIndex(p=>p.kind==='heldout');
 assert.equal(firstHoldout,16);
 assert(phases.slice(0,firstHoldout).every(p=>p.kind==='training'));
 assert.equal(report.guarantees.phase0OwnerAcceptanceProven,false);
 assert.equal(report.guarantees.noPlayerRewards,true);
 assert.equal(report.cost.maxScheduledTrainingTicks,32*600);
});
test('reject missing actual causal witness, forged seed, corrupted or overbudget report',async()=>{
 for(const fakeRun of [
  async({seed,ticks})=>({seed,tick:ticks+1,distance:100,score:0,crashed:false,
   recorderFailures:0,witness}),
  async({ticks})=>({seed:'forged',tick:ticks,distance:100,score:0,crashed:false,
   recorderFailures:0,witness}),
  async({seed,ticks})=>({seed,tick:ticks,distance:100,score:0,crashed:false,
   recorderFailures:0,witness:null}),
 ])await assert.rejects(()=>runReliabilityStudy(small,fakeRun),
  /PHASE0_INVALID_REAL_MATTER_WITNESS/);
});
test('actual thirty-population plan has strict finite 1620-episode budget',()=>{
 const p=reliabilityPlan({runSeed:'fresh-full-20261129'});
 assert.equal(p.totalScheduledEpisodes,1620);
 assert.equal(p.maxScheduledPhysicsTicks,1944000);
});
