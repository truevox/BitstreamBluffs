/** Immutable #454 source-bound 90-real-episode negative-inclusive pilot.
 * This is NOT a production milestone; it pins the observation and its source.
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {auditRepeatability} from '../../tools/lab/spike/repeatability-audit.mjs';
const base='docs/lab/evidence/phase0-independent-populations-20261129/';
const report=JSON.parse(readFileSync(base+'repeatability-summary.json','utf8'));
const raws=report.artifacts.map(item=>JSON.parse(readFileSync(base+item.file,'utf8')));
const hash=v=>createHash('sha256').update(v).digest('hex');
test('three ORIGINAL unaltered receipts with exact bytes and source SHA, not fabricated observations',()=>{
 expect(report.sourceCommit).toBe('e3218734ad5e0d74a620379842ebed4cb1560e44');
 expect(report.sourceFiles).toEqual([
  'tools/lab/qa-real-physics-runner.mjs','tools/lab/spike/linear27-controller.mjs',
  'tools/lab/spike/linear27-client.mjs','tools/lab/spike/linear27-train.mjs']);
 const source=createHash('sha256');
 for(const name of report.sourceFiles){
  source.update(name+'\n');
  source.update(execFileSync('git',['show',report.sourceCommit+':'+name],
   {encoding:null,maxBuffer:5*1024*1024}));
 }
 expect(source.digest('hex')).toBe(report.sourceSha256);
 expect(report.artifacts).toHaveLength(3);
 for(let i=0;i<report.artifacts.length;i++){
  const item=report.artifacts[i];
  expect(item.populationIndex).toBe(i+1);
  expect(item.file).toBe(`population-${String(i+1).padStart(3,'0')}.json`);
  const bytes=readFileSync(base+item.file);
  expect(hash(bytes)).toBe(item.sha256);
  expect(raws[i].sourceCommit).toBe(report.sourceCommit);
  expect(raws[i].sourceSha256).toBe(report.sourceSha256);
  expect(raws[i].sourceDirty).toBe(false);
  expect(raws[i].errors).toEqual([]);
 }
});
test('recompute ALL 90 real-physics episodes and the unfavorable aggregate without cherry picking',()=>{
 const o=report.inputs;
 const recomputed=auditRepeatability(raws,{root:o.root,expectedCommit:report.sourceCommit,
  options:{runs:o.populations,generations:o.generations,population:o.populationSize,
   train:o.trainingCourses,holdout:o.heldoutCourses,ticks:o.ticks}});
 expect(report.episodes).toBe(90);
 expect(recomputed.episodes).toBe(90);
 expect(report.observed).toEqual(recomputed.observed);
 expect(report.populations).toEqual(recomputed.populations);
 expect(report.observed.positivePopulations).toBe(1);
 expect(report.observed.negativeOrInconclusivePopulations).toBe(2);
 expect(report.observed.meanGainM).toBeCloseTo(-7.6395824604,7);
 expect(report.populations.map(x=>x.verdict)).toEqual([
  'no-convincing-heldout-gain','heldout-gain-observed','heldout-regression']);
 expect(report.safety).toMatchObject({phase0DevOnly:true,noBrainAbiLocked:true,
  noPlayerRewards:true,noTwoMinutePlayerMilestoneClaim:true,
  noChromebookMeasurement:true,completionTarget30PopulationSeeds:false,
  meetsProvisionalPopulationRate90pct:false});
});
