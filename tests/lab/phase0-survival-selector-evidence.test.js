/** #24: archived 244 REAL RunScene/Matter selection-only counterfactual.
 * Source and unfavorable results are tested independently from the runner.
 * No evidence of production model ABI, first-time play or physical Chromebook.
 */
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {auditSurvivalReceipt} from '../../tools/lab/spike/phase0-survival-selector-audit.mjs';
import {survivalBlindSeeds} from '../../tools/lab/spike/phase0-survival-selector-core.mjs';
const file='docs/lab/evidence/phase0-survival-selector-20261129.json.gz';
const archive=readFileSync(file),raw=gunzipSync(archive),report=JSON.parse(raw.toString('utf8'));
const digest=x=>createHash('sha256').update(x).digest('hex');
const clone=()=>JSON.parse(JSON.stringify(report));

test('raw physics receipt SHA, source HEAD, plan and complete real physics count are source locked',()=>{
 expect(digest(archive)).toBe('dfa7c97c8111a89b2bc1d1b303930ac28408ebb91443a70e7dce157c30a994f1');
 expect(digest(raw)).toBe('f8725ce33b2c8d0d7bbfcdeb879cf20f2d111ad3f1b9d9ee423cf82ba616e031');
 expect(report.sourceCommit).toBe('37d1b786ccbc44012a6de6d8c806f5f119e55ffc');
 expect(report.sourceSha256).toBe('cbbb03632031f6b707eff29879e8221ef05584f8cdefad24cc59fc88bc0cb257');
 expect(report.episodes).toBe(244);
 expect(report.realExecutedTicks).toBe(255094);
 expect(report.simRevision).toBe(9);
 expect(report.browserErrors).toEqual([]);
 expect(report.safety.noNewTrainingEpisodes).toBe(true);
 expect(report.safety.notTwoMinutePlayerLearning).toBe(true);
 const a=auditSurvivalReceipt(report);
 expect(a.summary.changedSelectionCount).toBe(10);
 expect(a.summary.unchangedSelectionCount).toBe(20);
});
test('negative-inclusive 30-start result is 5/30 both; 9 fewer crashes but worse mean distance',()=>{
 const summary=auditSurvivalReceipt(report).summary;
 expect(summary.original.successCount).toBe(5);
 expect(summary.alternative.successCount).toBe(5);
 expect(summary.original.totalPolicyCrashes).toBe(57);
 expect(summary.alternative.totalPolicyCrashes).toBe(48);
 expect(summary.rescued).toBe(2);
 expect(summary.broken).toBe(2);
 expect(summary.alternative.meanGainM).toBeCloseTo(26.184297418531777,7);
 expect(summary.original.meanGainM).toBeCloseTo(45.52608819296083,7);
 expect(summary.alternative.targetMet).toBe(false);
 expect(summary.original.targetMet).toBe(false);
 expect(report.rows).toHaveLength(30);
 for(let i=0;i<30;i++)expect(report.rows[i].start).toBe(i);
});
test('fresh validation courses are exactly preregistered, all witnesses are actual causal hashes',()=>{
 expect(report.blindSeeds).toEqual(survivalBlindSeeds);
 const courses=new Set(report.blindSeeds);
 expect(courses.size).toBe(4);
 for(const r of [...report.neutralBaseline,...report.rows.flatMap(s=>[
  ...s.originalRuns,...s.alternativeRuns])]){
  expect(courses.has(r.seed)).toBe(true);
  expect(r.tick).toBeGreaterThan(0);
  expect(r.tick).toBeLessThanOrEqual(1200);
  expect(r.witness).toMatch(/^xxh32x2:[0-9a-f]{16}$/);
 }
});
test('forged original trained genomes and selected indices invalidate archived observations',()=>{
 const tamper=clone();tamper.rows[14].alternativeWeights[3]+=.1;
 expect(()=>auditSurvivalReceipt(tamper)).toThrow('alternative genome tampering');
 const changed=clone();changed.rows[14].alternativeIndex=4;
 expect(()=>auditSurvivalReceipt(changed)).toThrow('alternativeIndex');
});
test('forged fresh course values, physics witness, fake crash and optimistic verdicts refuse',()=>{
 const v=clone();v.rows[13].alternativeRuns[1].distance+=100;
 expect(()=>auditSurvivalReceipt(v)).toThrow(/mean gain|per-course gains/);
 const w=clone();w.rows[13].alternativeRuns[0].witness='made-up';
 expect(()=>auditSurvivalReceipt(w)).toThrow('causal physics witness');
 const c=clone();c.rows[13].alternativeRuns[1].crashed=!c.rows[13].alternativeRuns[1].crashed;
 expect(()=>auditSurvivalReceipt(c)).toThrow(/policyCrashes|additionalCrashes/);
 const fake=clone();fake.rows[13].alternativeVerdict.success=!fake.rows[13].alternativeVerdict.success;
 expect(()=>auditSurvivalReceipt(fake)).toThrow('success');
});
test('missing or duplicated populations, mixed source commits and fake success rate fail closed',()=>{
 const missing=clone();missing.rows.pop();
 expect(()=>auditSurvivalReceipt(missing)).toThrow('30 rows required');
 const dup=clone();dup.rows[1].start=0;
 expect(()=>auditSurvivalReceipt(dup)).toThrow('out-of-order or duplicate start');
 const source=clone();source.sourceSha256='f'.repeat(64);
 expect(()=>auditSurvivalReceipt(source)).toThrow('exact source SHA mismatch');
 const fake=clone();fake.summary.alternative.successCount=27;
 expect(()=>auditSurvivalReceipt(fake)).toThrow('unfavorable aggregate');
});
test('this is a developer experiment, never ranked, rewarded, deployed or player-observed',()=>{
 const flags=report.safety;
 expect(flags).toMatchObject({phase0DevOnly:true,noNewTrainingEpisodes:true,
  noPlayerRewards:true,noModelAbiLock:true,noSimRevisionChange:true,
  noAIOrTASDemonstrationTraining:true,notPhysicalChromebook:true,
  notTwoMinutePlayerLearning:true,notRealPlayerObserved:true,
  noActualChromebookTiming:true,
  exploratoryHypothesisInspiredByKnown529Failures:true});
 expect(report.plan.validation.populationTarget).toBe(27);
});
