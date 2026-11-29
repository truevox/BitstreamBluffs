import test from 'node:test';
import assert from 'node:assert/strict';
import {bakeoffPlan,rngFor,validateBakeoffPolicy,candidatePool,
 createBakeoffController,nextState,runAlgorithmBakeoff,BAKEOFF_ALGORITHMS} from './bakeoff-core.mjs';
const plan=()=>bakeoffPlan({runSeed:'bake-unit-seed',
 trainingSeeds:['train-u001','train-u002','train-u003','train-u004'],
 heldoutSeeds:['hidden-u005','hidden-u006','hidden-u007','hidden-u008'],
 generations:2,population:4,coursesPerGeneration:2,ticks:600,hz:30});
const scene=()=>({sled:{x:100,y:-14,vx:350,grounded:true,groundAngleDeg:0},
 terrain:{heightAt:()=>0},hazards:new Map([[0,[{
 hid:'h1',cx:170,hit:false,destroyed:false,def:{placement:'ground'}}]]])});
test('plan refuses seed overlap, too many rollout episodes and wrong cadence',()=>{
 assert.equal(plan().trainingSeeds.length,4);
 assert.throws(()=>bakeoffPlan({...plan(),heldoutSeeds:['hidden-u005','train-u002','hidden-u007','hidden-u008']}));
 assert.throws(()=>bakeoffPlan({...plan(),population:12}));
 assert.throws(()=>bakeoffPlan({...plan(),ticks:40000}));
 assert.throws(()=>bakeoffPlan({...plan(),hz:31}));
});
test('four optimizers generate bounded deterministic pools, with different topology sizes',()=>{
 for(const name of BAKEOFF_ALGORITHMS){
  const state={name,best:null,mean:Array(6).fill(0),sigma:Array(6).fill(.8)};
  const opts={runSeed:'fixture',generation:0,population:5};
  const a=candidatePool(name,state,opts),b=candidatePool(name,state,opts);
  assert.deepEqual(a,b);assert.equal(a.length,5);
  assert.equal(a[0].weights.length,name==='elitist-mlp'?33:6);
  for(const p of a)assert.strictEqual(validateBakeoffPolicy(p),p);
 }
 const random=rngFor('fixture');assert.equal(random(),rngFor('fixture')());
 assert.throws(()=>validateBakeoffPolicy({family:'mlp',weights:[Infinity]}));
});
test('MLP emits real one-shot hop edges with no persistent held button',()=>{
 const p={family:'mlp',weights:Array(33).fill(0)};
 p.weights[32]=3;
 const controller=createBakeoffController(p),s=scene();
 assert.equal(controller(s,1).pressed.hop,true);
 for(let i=2;i<50;i++)assert.equal(controller(s,i).pressed.hop,false);
 assert.deepEqual(controller.stats(),{decisions:13,hops:1});
});
test('one real-physics protocol runs all four families on identical training seeds, then heldout',async()=>{
 const calls=[];const p=plan();
 const mock=async({seed,policy,ticks})=>{
  calls.push({seed,policy});
  return {seed,tick:ticks,distance:150+(policy?.weights?.[0]||0),
   crashed:false,hops:policy?1:0};
 };
 const out=await runAlgorithmBakeoff(p,mock);
 assert.equal(out.training.length,8);
 for(const round of out.training){
  assert.equal(round.candidates.length,4);
  for(const candidate of round.candidates){
   assert.equal(candidate.rows.length,2);
   assert.equal(candidate.meanDistanceM,
    Math.round(candidate.rows.reduce((sum,r)=>sum+r.distanceM,0)/2*1000)/1000);
  }
 }
 assert.equal(out.heldout.length,4);
 assert.equal(calls.length,88);
 assert(calls.slice(0,64).every(x=>p.trainingSeeds.includes(x.seed)));
 assert(calls.slice(64).every(x=>p.heldoutSeeds.includes(x.seed)));
 for(const row of out.trainingCost){
  assert.equal(row.episodes,16);
  assert.equal(row.actualTicks,9600);
  assert.equal(row.maxScheduledTicks,9600);
 }
 assert.equal(out.fairness.equalScheduledTickCaps,true);
 assert.equal(out.phase0GateMet,false);
 assert.equal(out.progressionGranted,false);
 assert.equal(out.modelAbiLocked,false);
 assert.equal(out.noClaimOf30SeedReliability,true);
});
test('failing or forged real physics outcomes stop the whole comparison',async()=>{
 await assert.rejects(()=>runAlgorithmBakeoff(plan(),async({seed,ticks})=>({
  seed,tick:ticks+1,distance:100,crashed:false,hops:0})),
 /BAKEOFF_INVALID_REAL_PHYSICS_RESULT/);
 await assert.rejects(()=>runAlgorithmBakeoff(plan(),async({ticks})=>({
  seed:'different',tick:ticks,distance:100,crashed:false,hops:0})),
 /BAKEOFF_INVALID_REAL_PHYSICS_RESULT/);
});
