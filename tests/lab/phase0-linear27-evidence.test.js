/** Source-bound, recomputable integrity of the historical *local* 30-course
 * linear27 QA result. The future CI smoke must still actually run real Matter.
 * An honest negative result in a new run does not invalidate this receipt.
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
import {fitness,chooseChampion} from '../../tools/lab/spike/linear27-controller.mjs';
const report=JSON.parse(readFileSync('docs/lab/evidence/phase0-linear27-sim9-20261129.json','utf8'));
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const seedsOf=group=>group.runs.map(r=>r.seed);
const close=(actual,expected)=>expect(actual).toBeCloseTo(expected,10);
test('evidence source SHA/identity, clean source and exact fixed Daily rule',()=>{
 expect(report.kind).toBe('DEVELOPER-ONLY-disposable-RunScene-linear-policy-evolution');
 expect(report.simRevision).toBe(SIM_REVISION);
 expect(report.sourceCommit).toBe('47b187fee0dc7712e7c6bc93a4dea794a5064134');
 expect(report.qaRuleDateUTC).toBe('2026-11-29');
 expect(report.sourceDirty).toBe(false);
 const sha=createHash('sha256');
 for(const f of report.sourceFiles){
  expect(f).not.toContain('..');
  // Historical evidence binds to the SOURCE AT ITS RECORDED COMMIT,
  // not a moving latest working tree. New experiments may extend the CLI
  // without rewriting or invalidating the immutable 2026-11-29 receipt.
  sha.update(f+'\n');
  sha.update(execFileSync('git',['show',report.sourceCommit+':'+f],
   {encoding:null,maxBuffer:5*1024*1024}));
 }
 expect(sha.digest('hex')).toBe(report.sourceSha256);
 expect(report.errors).toEqual([]);
 expect(report.safety).toMatchObject({trainingOnlySelection:true,
  heldoutUntouchedUntilFreeze:true,noDemonstrationDistillation:true,
  noPlayerRewards:true,noPublicAI:true,chromebookMeasured:false});
});
test('all training and hidden-course measurements and selection are recomputable',()=>{
 const p=report.options;
 expect(p).toMatchObject({generations:2,population:8,train:4,holdout:30,ticks:1200});
 expect(report.trainingSeeds).toHaveLength(p.train);
 expect(report.holdoutSeeds).toHaveLength(p.holdout);
 expect(new Set([...report.trainingSeeds,...report.holdoutSeeds]).size)
  .toBe(p.train+p.holdout);
 expect(report.history).toHaveLength(p.generations);
 expect(report.episodes).toBe(p.train+p.generations*p.population*p.train+2*p.holdout);
 const verify=group=>{
  expect(group.runs).toHaveLength(group.runs.length);
  expect(group.runs.length).toBeGreaterThan(0);
  close(group.meanDistance,mean(group.runs.map(r=>r.distance)));
  close(group.meanFitness,mean(group.runs.map(r=>r.fitness)));
  for(const r of group.runs){
   expect(r.tick).toBeGreaterThan(0);expect(r.tick).toBeLessThanOrEqual(p.ticks);
   expect(Number.isFinite(r.distance)&&r.distance>=0).toBe(true);
   expect(Number.isFinite(r.score)).toBe(true);
   expect(r.witness).toMatch(/^xxh32x2:[a-f0-9]+$/);
   close(r.fitness,fitness({distance:r.distance,crashed:r.crashed}));
  }
 };
 verify(report.baselineTraining);
 expect(seedsOf(report.baselineTraining)).toEqual(report.trainingSeeds);
 for(const generation of report.history){
  expect(generation.candidates).toHaveLength(p.population);
  for(const trial of generation.candidates){
   verify(trial);
   expect(seedsOf(trial)).toEqual(report.trainingSeeds);
  }
  const choice=chooseChampion(generation.candidates.map(c=>c.weights),
   generation.candidates.map(c=>c.runs.map(r=>r.fitness)));
  expect(generation.winnerIndex).toBe(choice.i);
  close(generation.championTrainingMean,choice.fit);
 }
 expect(report.frozenChampion).toEqual(report.history.at(-1).candidates[
  report.history.at(-1).winnerIndex].weights);
 close(report.championTrainingFitness,report.history.at(-1).championTrainingMean);
 verify(report.heldoutBaseline);verify(report.heldoutChampion);
 for(const g of [report.heldoutBaseline,report.heldoutChampion])
  expect(seedsOf(g)).toEqual(report.holdoutSeeds);
});
test('untouched heldout score and honest provisional verdict are recalculated',()=>{
 const b=report.heldoutBaseline.runs,c=report.heldoutChampion.runs;
 const d=c.map((r,i)=>r.distance-b[i].distance);
 expect(d).toEqual(report.evaluation.perSeedGainsM);
 close(report.evaluation.meanDistanceGainM,mean(d));
 close(report.evaluation.requiredThresholdM,Math.max(5,report.heldoutBaseline.meanDistance*.01));
 expect(report.evaluation.improved).toBe(d.filter(x=>x>0).length);
 expect(report.evaluation.regressed).toBe(d.filter(x=>x<0).length);
 expect(report.evaluation.unchanged).toBe(d.filter(x=>x===0).length);
 expect(report.evaluation.verdict).toBe('heldout-gain-observed');
 expect(report.evaluation.improved).toBe(29);
 expect(report.evaluation.meanDistanceGainM).toBeGreaterThan(report.evaluation.requiredThresholdM);
});
