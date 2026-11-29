/** Developer-only synthetic clones used to check refusal boundaries. These
 * are NOT independent real-physics experimental evidence; real-physics gate
 * is tools/lab/spike/linear27-repeatability.mjs and GitHub CI. */
import {readFileSync} from 'node:fs';
import {auditPopulation,auditRepeatability,populationSeed}
 from '../../tools/lab/spike/repeatability-audit.mjs';
const historical=JSON.parse(readFileSync('docs/lab/evidence/phase0-linear27-sim9-20261129.json','utf8'));
const root='audit-synthetic-test-v1';
const options={runs:2,generations:2,population:8,train:4,holdout:30,ticks:1200};
function makeFixture(i){
 const p=JSON.parse(JSON.stringify(historical)),prev=p.options.seed,next=populationSeed(root,i);
 p.options.seed=next;p.options.diversifyInit=true;
 const swap=v=>v.replace(prev,next);
 p.trainingSeeds=p.trainingSeeds.map(swap);p.holdoutSeeds=p.holdoutSeeds.map(swap);
 for(const g of [p.baselineTraining,p.heldoutBaseline,p.heldoutChampion,
  ...p.history.flatMap(x=>x.candidates)])for(const e of g.runs)e.seed=swap(e.seed);
 // The fixture is explicitly synthetic. Difference is a changed *nonwinning*
 // test-vector component; no claim this was trained or observed in Matter.
 p.history[0].candidates[1].weights[0]+=.01*(i+1);
 return p;
}
const make=()=>[makeFixture(0),makeFixture(1)];
const scan=raw=>auditRepeatability(raw,{root,options,expectedCommit:historical.sourceCommit});
const fail=(mutate,reason)=>{
 const inputs=make();
 mutate(inputs);
 expect(()=>scan(inputs)).toThrow(reason);
};
test('synthetic pair verifies candidate-score arithmetic and reports 30-seed condition FALSE',()=>{
 const report=scan(make());
 expect(report.kind).toContain('independent-population-repeatability');
 expect(report.inputs.populations).toBe(2);
 expect(report.episodes).toBe(256);
 expect(report.observed.positivePopulations).toBe(2);
 expect(report.safety.completionTarget30PopulationSeeds).toBe(false);
 expect(report.safety.meetsProvisionalPopulationRate90pct).toBe(false);
 expect(report.safety.noTwoMinutePlayerMilestoneClaim).toBe(true);
});
test('populations cannot be cherry-picked or silently omitted from reported count',()=>{
 fail(a=>a.pop(),'missing-or-extra-populations');
 fail(a=>a.push(makeFixture(2)),'missing-or-extra-populations');
});
test('population seeds and heldout courses must be disjoint within and across all runs',()=>{
 fail(a=>{a[1].options.seed=a[0].options.seed;},'wrong-population-seed');
 fail(a=>{a[1].holdoutSeeds[0]=a[1].trainingSeeds[0];},'wrong-hidden-seed');
 fail(a=>{a[0].history[0].candidates[1].runs[0].seed='tampered';},'course-order-or-membership-mismatch');
});
test('same initial population twice is NOT independent evidence',()=>{
 fail(a=>{a[1].history[0].candidates[1].weights=a[0].history[0].candidates[1].weights;},
  'repeated-initial-population-not-independent');
 fail(a=>{a[0].options.diversifyInit=false;},'nonindependent-initial-population');
 fail(a=>{a[0].history[0].candidates[1].weights=historical.history[0].candidates[1].weights;},
  'no-seeded-init-mutation');
 const three=[makeFixture(0),makeFixture(1),makeFixture(2)];
 three[2].history[0].candidates[1].weights=three[1].history[0].candidates[1].weights;
 expect(()=>auditRepeatability(three,{root,options:{...options,runs:3},
  expectedCommit:historical.sourceCommit})).toThrow('repeated-initial-population-not-independent');
});
test('source identity, SIM revision, dirty source and browser errors refuse',()=>{
 fail(a=>{a[0].sourceDirty=true;},'source-dirty-or-unverified');
 fail(a=>{a[1].sourceCommit='f'.repeat(40);},'source-head-mismatch');
 fail(a=>{a[1].simRevision++;},'mixed-source-or-physics');
 fail(a=>{a[1].errors.push('uncaught browser script exception');},'browser-error');
 fail(a=>{a[0].qaRuleDateUTC='2026-11-30';},'unpinned-daily-rule');
 fail(a=>{a[0].safety.claimOfTwoMinutePlayerLearning=true;},'falsely-claimed-player-or-safety-evidence');
});
test('no unearned winner selection, altered frozen weights or fabricated heldout gain',()=>{
 fail(a=>{a[0].history[1].winnerIndex=0;},'champion-selected-from-hidden-course-or-reported-wrong');
 fail(a=>{a[1].history[0].generation=4;},'generation-sequence-mismatch');
 fail(a=>{a[0].frozenChampion[0]+=.1;},'post-holdout-champion-rotation');
 fail(a=>{a[0].heldoutChampion.runs[0].distance+=100;},'recomputed-fitness-mismatch');
 fail(a=>{a[1].evaluation.meanDistanceGainM+=10;},'unsupported-heldout-verdict');
});
test('every population must pay identical real episode budgets and preserve witnesses',()=>{
 fail(a=>{a[1].options.holdout=29;},'unequal-work-budget:holdout');
 fail(a=>{a[0].episodes--;},'episode-budget-mismatch');
 fail(a=>{a[0].heldoutChampion.runs[0].witness=null;},'invalid-real-physics-witness');
 fail(a=>{a[1].history[0].candidates[2].runs[1].fitness=Infinity;},'recomputed-fitness-mismatch');
});
test('a single raw receipt still requires its own exact source and seed-bound audit',()=>{
 expect(auditPopulation(makeFixture(0),{root,index:0,options,
  expectedCommit:historical.sourceCommit}).populationIndex).toBe(1);
 expect(()=>auditPopulation(makeFixture(1),{root,index:0,options})).toThrow('wrong-population-seed');
});
