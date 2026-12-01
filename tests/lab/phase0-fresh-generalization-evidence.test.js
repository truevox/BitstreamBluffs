/** #454 fresh 30-seed confirmation. Recomputes raw archived outcomes
 * independently of the report's summary; never asserts a positive result
 * at the earlier 10s horizon where the preregistered crash rule FAILED.
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {makePrng} from '../../tools/lab/spike/linear27-controller.mjs';
import original from '../../docs/lab/evidence/phase0-linear27-sim9-20261129.json';
import prereg from '../../tools/lab/spike/evidence/phase0-fresh-generalization-prereg-20261129.json';
import report from '../../tools/lab/spike/evidence/phase0-fresh-generalization-result-20261129.json';
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const almost=(a,b)=>expect(Math.abs(a-b)).toBeLessThan(1e-8);
const mean=xs=>xs.reduce((s,v)=>s+v,0)/xs.length;
const seeds=Array.from({length:prereg.seedCount},(_,i)=>{
 const digest=createHash('sha256').update(`${prereg.randomSalt}|fresh-course|${i+1}`).digest('hex');
 return 'phase0-blind-20261129-'+digest.slice(0,20);
});
function recompute(pairs){
 const diffs=pairs.map(p=>p.champion.distance-p.base.distance),
  rng=makePrng('phase0-fresh-bootstrap-20261129');
 const boot=[];
 for(let b=0;b<10000;b++){
  let sum=0;for(let j=0;j<30;j++)sum+=diffs[Math.floor(rng()*30)];
  boot.push(sum/30);
 }
 boot.sort((a,b)=>a-b);
 const baseline=mean(pairs.map(p=>p.base.distance));
 const wins=diffs.filter(d=>d>0).length,
  crashesBase=pairs.filter(p=>p.base.crashed).length,
  crashesChampion=pairs.filter(p=>p.champion.crashed).length;
 const gain=mean(diffs),threshold=Math.max(5,baseline*0.01);
 return {meanBaselineM:baseline,meanChampionM:mean(pairs.map(p=>p.champion.distance)),
  meanGainM:gain,wins,losses:diffs.filter(d=>d<0).length,
  ties:diffs.filter(d=>d===0).length,
  baseCrashes:crashesBase,championCrashes:crashesChampion,
  pairedBootstrap95M:[boot[250],boot[9749]],predeclaredThresholdM:threshold,
  verdict:gain>=threshold&&wins>=18&&crashesChampion<=crashesBase?
   'predeclared-gain-reproduced':'predeclared-gain-not-reproduced',
  seedCount:30,perSeedGainsM:diffs};
}
describe('#454 preregistered genuinely fresh Matter holdout, frozen #516 weights',()=>{
 test('signed-to-source preregistration and immutable original champion',()=>{
  expect(prereg.seedCount).toBe(30);
  expect(prereg.horizonsTicks).toEqual([1200,2400]);
  expect(prereg.positiveGate).toMatch(/no more champion crashes than baseline/);
  expect(report.sourceCommit).toBe('370611b517b1e6214691effbb373ed4e2912fe3e');
  expect(report.sourceClean).toBe(true);
  expect(report.preregSha256).toBe(hash('tools/lab/spike/evidence/phase0-fresh-generalization-prereg-20261129.json'));
  expect(prereg.originalEvidenceSha256).toBe(hash('docs/lab/evidence/phase0-linear27-sim9-20261129.json'));
  expect(report.originalEvidenceSha256).toBe(prereg.originalEvidenceSha256);
  expect(report.originalEvidenceSourceCommit).toBe(original.sourceCommit);
  expect(report.frozenWeights).toEqual(original.frozenChampion);
  expect(report.randomSalt).toBe(prereg.randomSalt);
  expect(report.utcDailyRule).toBe(prereg.utcDailyRule);
  expect(report.heldoutSeedLabels).toEqual(seeds);
  expect(report.heldoutSeedLabels).toHaveLength(30);
  const before=new Set([...original.trainingSeeds,...original.holdoutSeeds]);
  expect(seeds.every(x=>!before.has(x))).toBe(true);
  expect(new Set(seeds).size).toBe(30);
  expect(report.trainingEpisodes).toBe(0);
  expect(report.reoptimizedOnFreshSeeds).toBe(false);
  expect(report.episodes).toBe(120);
  expect(report.chromeErrors).toEqual([]);
 });
 for(const [index,ticks,verdict] of [[0,1200,'predeclared-gain-not-reproduced'],
  [1,2400,'predeclared-gain-reproduced']]){
  test(`horizon ${ticks}: independently recompute paired evidence and candid failure/success`,()=>{
   const run=report.horizons[index];
   expect(run.ticks).toBe(ticks);
   expect(run.pairs).toHaveLength(30);
   expect(run.pairs.map(x=>x.seed)).toEqual(seeds);
   for(const pair of run.pairs){
    for(const q of [pair.base,pair.champion]){
     expect(q.tick).toBeGreaterThan(0);
     expect(q.tick).toBeLessThanOrEqual(ticks);
     expect(Number.isFinite(q.distance)).toBe(true);
     expect(Number.isFinite(q.score)).toBe(true);
     expect(q.distance).toBeGreaterThanOrEqual(0);
     expect(q.score).toBeGreaterThanOrEqual(0);
     expect(typeof q.crashed).toBe('boolean');
     expect(q.witness).toMatch(/^xxh32x2:[0-9a-f]{16}$/);
    }
   }
   const a=run.pairs.map(p=>p.base.distance),b=run.pairs.map(p=>p.champion.distance);
   const diffs=b.map((v,i)=>v-a[i]);
   almost(mean(a),run.summary.meanBaselineM);
   almost(mean(b),run.summary.meanChampionM);
   almost(mean(diffs),run.summary.meanGainM);
   expect(diffs).toEqual(run.summary.perSeedGainsM);
   expect(diffs.filter(x=>x>0).length).toBe(run.summary.wins);
   expect(diffs.filter(x=>x<0).length).toBe(run.summary.losses);
   expect(run.pairs.filter(p=>p.base.crashed).length).toBe(run.summary.baseCrashes);
   expect(run.pairs.filter(p=>p.champion.crashed).length).toBe(run.summary.championCrashes);
   const q=recompute(run.pairs);
   const sorted=[...diffs].sort((a,b)=>a-b);
   const med=(sorted[14]+sorted[15])/2;
   almost(med,run.summary.medianGainM);
   expect(q).toEqual(Object.fromEntries(Object.entries(run.summary).filter(([key])=>key!=="medianGainM")));
   expect(q.verdict).toBe(verdict);
   expect(q.seedCount).toBe(30);
   expect(q.predeclaredThresholdM).toBe(Math.max(5,mean(a)*0.01));
  });
 }
 test('20s extension preserves already-terminal 10s crash state',()=>{
  const shorter=report.horizons[0].pairs,longer=report.horizons[1].pairs;
  for(let i=0;i<30;i++)for(const actor of ['base','champion']){
   const a=shorter[i][actor],b=longer[i][actor];
   if(a.crashed)expect(b).toEqual(a);
   else expect(b.tick).toBeGreaterThanOrEqual(a.tick);
  }
 });
 test('honest 10s inconclusive interval vs stronger 20s survival',()=>{
  const a=report.horizons[0].summary,b=report.horizons[1].summary;
  expect(a.pairedBootstrap95M[0]).toBeLessThan(0);
  expect(a.pairedBootstrap95M[1]).toBeGreaterThan(0);
  expect(a.championCrashes).toBeGreaterThan(a.baseCrashes);
  expect(b.pairedBootstrap95M[0]).toBeGreaterThan(0);
  expect(b.championCrashes).toBeLessThan(b.baseCrashes);
  expect(b.wins).toBe(25);
 });
});
