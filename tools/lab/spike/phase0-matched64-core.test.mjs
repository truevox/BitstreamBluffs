import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN,trainingSeeds,blindSeeds,population,selectWinner,blindVerdict,summarize}
 from './phase0-matched64-core.mjs';
const sample=(seed,dist,crash=false)=>({seed,distance:dist,crashed:crash});
test('preregistered #516 2x8x4 budget, 30 starts and one immutable blind cohort',()=>{
 assert.equal(PLAN.training.starts,30);
 assert.equal(PLAN.training.maximumScheduledTrainingEpisodesPerStart,64);
 assert.equal(PLAN.expectedRealEpisodes,2044);
 assert.equal(new Set([...trainingSeeds.flat(),...blindSeeds]).size,12);
 assert.equal(trainingSeeds[0].length,4);
 assert.equal(trainingSeeds[1].length,4);
 assert(trainingSeeds.flat().every(s=>!blindSeeds.includes(s)));
});
test('population initialization varies; Gen2 keeps baseline+incumbent exactly',()=>{
 const a=population(0,0),b=population(1,0);
 assert.equal(a.length,8);assert.equal(b.length,8);
 assert.deepEqual(a[0],b[0]);
 assert.notDeepEqual(a.slice(1),b.slice(1));
 assert.deepEqual(a,population(0,0));
 const c=population(0,1,a[4]);
 assert.equal(c.length,8);
 assert.deepEqual(c[0],a[0]);
 assert.deepEqual(c[1],a[4]);
 assert.notDeepEqual(c.slice(2),population(1,1,a[4]).slice(2));
 assert.throws(()=>population(30,0));
});
test('winner selection uses only four per-candidate TRAINING fitnesses',()=>{
 const models=population(2,0);
 const outcomes=models.map((_,i)=>Array.from({length:4},(_,j)=>
  sample(trainingSeeds[0][j],i===5?1000:100)));
 const selected=selectWinner(models,outcomes);
 assert.equal(selected.index,5);
 assert.deepEqual(selected.weights,models[5]);
 assert.throws(()=>selectWinner(models,outcomes.slice(0,7)));
});
test('blind gate: ten meters, three paired wins, no extra crashes',()=>{
 const baseline=blindSeeds.map((s,i)=>sample(s,100,i===0));
 const clear=blindSeeds.map((s,i)=>sample(s,115,i===0));
 assert.equal(blindVerdict(baseline,clear).success,true);
 const worse=blindSeeds.map((s,i)=>sample(s,115,i===0||i===1));
 assert.equal(blindVerdict(baseline,worse).success,false);
 const weak=blindSeeds.map((s,i)=>sample(s,i===0?130:99,i===0));
 assert.equal(blindVerdict(baseline,weak).success,false);
 assert.throws(()=>blindVerdict(baseline,clear.slice(0,3)));
});
test('aggregate success threshold is exactly 27 of 30',()=>{
 const yes={blindVerdict:{success:true,meanGainM:12}};
 const no={blindVerdict:{success:false,meanGainM:-12}};
 const result=summarize([...Array(26).fill(yes),...Array(4).fill(no)]);
 assert.equal(result.acceptanceMet,false);
 assert.equal(result.successCount,26);
 assert.equal(summarize([...Array(27).fill(yes),...Array(3).fill(no)]).acceptanceMet,true);
});
