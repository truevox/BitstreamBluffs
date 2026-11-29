import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {checkedWeights} from './linear27-controller.mjs';
const plan=JSON.parse(await readFile(new URL('./evidence/phase0-prospective-v1-plan.json',import.meta.url)));
const archive=await readFile(new URL('../../../docs/lab/evidence/phase0-linear27-sim9-20261129.json',import.meta.url));
const frozen=JSON.parse(archive);
const plannedSeeds=Array.from({length:plan.courseCount},(_,i)=>plan.courseSeedPrefix+String(i+1).padStart(3,'0'));

test('predeclared new courses have zero overlap with already inspected training or holdout',()=>{
 assert.equal(plan.courseCount,40);
 assert.equal(plannedSeeds.length,new Set(plannedSeeds).size);
 assert.equal(plannedSeeds.filter(s=>[...frozen.trainingSeeds,...frozen.holdoutSeeds].includes(s)).length,0);
 assert.deepEqual(plan.models,['frozen-gen2-champion','frozen-actual-gen1-selected','scripted-stock-qa-baseline']);
 assert.equal(plan.ruleUtcDateUTC,undefined);
 assert.equal(plan.ruleUtcDate,frozen.qaRuleDateUTC);
 assert.equal(plan.simRevision,frozen.simRevision);
 assert.equal(plan.maxTicksPerEpisode,1200);
 assert.equal(plan.selectionAllowed,false);
});
test('frozen archived weights are identity-pinned before any new course is simulated',async()=>{
 assert.equal(createHash('sha256').update(archive).digest('hex'),plan.archivedEvidenceSha256);
 assert.equal(frozen.sourceSha256,plan.originalPhysicsSourceSha256);
 assert.equal(frozen.sourceDirty,false);
 assert.equal(checkedWeights(frozen.frozenChampion).length,27);
 const gen1=frozen.history[0].candidates[frozen.history[0].winnerIndex].weights;
 assert.equal(checkedWeights(gen1).length,27);
 assert.notDeepEqual(gen1,frozen.frozenChampion);
});
test('success threshold is recorded up front; QA cannot pick seeds after seeing results',()=>{
 assert.deepEqual(plan.comparisons,[
  {baseline:'frozen-actual-gen1-selected',minMeanDistanceGainM:5,minImprovedCourses:24},
  {baseline:'scripted-stock-qa-baseline',minMeanDistanceGainM:5,minImprovedCourses:24}]);
});
