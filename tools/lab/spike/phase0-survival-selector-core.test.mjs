import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {freezeComparison,selectSurvivalChampion,survivalBlindSeeds,
 survivalVerdict,summarizeSurvival,SURVIVAL_PLAN} from './phase0-survival-selector-core.mjs';
import {trainingSeeds,blindSeeds} from './phase0-matched64-core.mjs';
const file=readFileSync('docs/lab/evidence/phase0-matched64-20261129.json.gz');
const original=JSON.parse(gunzipSync(file).toString('utf8'));
const clone=o=>JSON.parse(JSON.stringify(o));
const makeRun=(seed,distance,crashed=false)=>({seed,distance,tick:1200,crashed});

test('original study source bytes are pinned and unused blind seeds differ from every training/old blind course',()=>{
 assert.equal(createHash('sha256').update(gunzipSync(file)).digest('hex'),
  SURVIVAL_PLAN.originalUncompressedSha256);
 assert.equal(original.starts.length,30);
 assert.equal(original.summary.successCount,8);
 assert.equal(original.sourceCommit,'e942c051d393807da13f7a79ef041f27972e67fd');
 const prior=new Set([...trainingSeeds.flat(),...blindSeeds]);
 assert.equal(survivalBlindSeeds.length,4);
 assert.equal(new Set(survivalBlindSeeds).size,4);
 for(const s of survivalBlindSeeds){
  assert(!prior.has(s));assert(s.startsWith('phase0-p0-24-survival-unseen-'));
 }
});
test('the intervention changes only final-generation selection, not any candidate genome or prior holdout',()=>{
 const before=JSON.stringify(original);
 const result=freezeComparison(original);
 assert.equal(JSON.stringify(original),before);
 assert.equal(result.length,30);
 assert.equal(result.filter(s=>s.changed).length,10);
 for(let i=0;i<30;i++){
  const r=original.starts[i],pick=result[i],chosen=selectSurvivalChampion(r.generations[1]);
  assert.equal(pick.alternativeIndex,chosen.index);
  assert.deepEqual(pick.alternativeWeights,r.generations[1].candidates[chosen.index].weights);
  assert.deepEqual(pick.originalWeights,r.frozenChampion);
  assert(pick.alternativeTrainingCrashes<=pick.originalTrainingCrashes);
 }
});
test('every same-seed measured comparator uses SAME four seeds, crash rule and distance threshold',()=>{
 const base=survivalBlindSeeds.map(x=>makeRun(x,150,false));
 const win=survivalBlindSeeds.map((x,i)=>makeRun(x,i===3?150:166,false));
 const verdict=survivalVerdict(base,win);
 assert.equal(verdict.positive,3);assert.equal(verdict.meanGainM,12);
 assert.equal(verdict.success,true);
 assert.equal(survivalVerdict(base,win.map((r,i)=>i===0?{...r,crashed:true}:r)).success,false);
 assert.equal(survivalVerdict(base,win.map((r,i)=>i===0?{...r,distance:149}:r)).success,false);
 assert.throws(()=>survivalVerdict(base,win.slice(0,3)),/missing-heldout-courses/);
 assert.throws(()=>survivalVerdict(base,[{...win[0],seed:blindSeeds[0]},...win.slice(1)]),/misaligned/);
});
test('tampered original candidate fitness, malformed final gen or duplicate starts fail closed',()=>{
 const dirty=clone(original);dirty.starts[1].generations[1].candidates[0].runs[0].fitness+=99;
 assert.throws(()=>freezeComparison(dirty),/unverified-training-fitness/);
 const bad=clone(original);bad.starts[0].generations[1].candidates.pop();
 assert.throws(()=>freezeComparison(bad),/not-original-final-eight/);
 const dup=clone(original);dup.starts[2].index=1;
 assert.throws(()=>freezeComparison(dup),/missing-or-duplicate-start/);
});
test('a changed pre-existing blind verdict cannot drive selection: only training grids are read',()=>{
 const corrupted=clone(original);
 for(const start of corrupted.starts){
  start.blind='THIS IS NOT INPUT';start.blindVerdict={success:true,meanGainM:1e20};
 }
 assert.deepEqual(freezeComparison(corrupted),freezeComparison(original));
});
test('aggregate requires 30 complete paired independent verdicts before any acceptance claim',()=>{
 const x={success:true,meanGainM:20,policyCrashes:0,additionalCrashes:0};
 const y={success:false,meanGainM:-20,policyCrashes:1,additionalCrashes:1};
 const rows=Array.from({length:30},(_,i)=>({start:i,changed:i<10,originalVerdict:x,
  alternativeVerdict:i<10?y:x}));
 const sum=summarizeSurvival(rows);
 assert.equal(sum.original.successCount,30);
 assert.equal(sum.alternative.successCount,20);
 assert.equal(sum.broken,10);assert.equal(sum.rescued,0);
 assert.equal(sum.alternative.targetMet,false);
 assert.throws(()=>summarizeSurvival(rows.slice(0,29)),/thirty-comparisons-required/);
});
