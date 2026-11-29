/** #454 Phase 0: source-bound, read-only multi-population real-Matter report audit.
 * This file never executes a policy, trains or grants scores. Keep ALL runs,
 * including failures; selective omissions invalidate the suite.
 */
import {createHash} from 'node:crypto';
import {fitness,chooseChampion,checkedWeights,STARTERS} from './linear27-controller.mjs';

export const REPORT_KIND='DEVELOPER-ONLY-linear27-independent-population-repeatability';
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(a),Math.abs(b));
const average=v=>v.reduce((a,b)=>a+b,0)/v.length;
const ordinal=(values,q)=>[...values].sort((a,b)=>a-b)[Math.ceil(q*values.length)-1];
const assert=(ok,message)=>{if(!ok)throw Error('PHASE0_REPEATABILITY_INVALID '+message);};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const populationSeed=(root,index)=>`${root}-population-${String(index+1).padStart(3,'0')}`;

/** Validate an individual raw report independently of its declared verdict. */
export function auditPopulation(raw,{root,index,options,expectedCommit=null}={}){
 assert(raw?.kind==='DEVELOPER-ONLY-disposable-RunScene-linear-policy-evolution','not-a-real-runscene-report');
 const p=raw.options;
 assert(p&&p.seed===populationSeed(root,index),'wrong-population-seed');
 assert(p.diversifyInit===true,'nonindependent-initial-population');
 for(const name of ['generations','population','train','holdout','ticks'])
  assert(p[name]===options[name],'unequal-work-budget:'+name);
 assert(raw.sourceDirty===false,'source-dirty-or-unverified');
 assert(/^[0-9a-f]{40}$/.test(raw.sourceCommit),'source-commit-missing');
 if(expectedCommit!==null)assert(raw.sourceCommit===expectedCommit,'source-head-mismatch');
 assert(/^[0-9a-f]{64}$/.test(raw.sourceSha256),'source-digest-missing');
 assert(Number.isSafeInteger(raw.simRevision)&&raw.simRevision>0,'sim-revision-missing');
 assert(raw.qaRuleDateUTC==='2026-11-29','unpinned-daily-rule');
 assert(Array.isArray(raw.errors)&&raw.errors.length===0,'browser-error');
 assert(raw.safety?.trainingOnlySelection===true&&raw.safety?.heldoutUntouchedUntilFreeze===true&&
  raw.safety?.noPlayerRewards===true&&raw.safety?.noPublicAI===true&&
  raw.safety?.noDemonstrationDistillation===true&&raw.safety?.chromebookMeasured===false&&
  raw.safety?.claimOfTwoMinutePlayerLearning===false,
  'falsely-claimed-player-or-safety-evidence');
 assert(Array.isArray(raw.trainingSeeds)&&raw.trainingSeeds.length===p.train,'missing-training-seeds');
 assert(Array.isArray(raw.holdoutSeeds)&&raw.holdoutSeeds.length===p.holdout,'missing-holdout-seeds');
 assert(raw.trainingSeeds.every((v,i)=>v===p.seed+'-train-'+String(i+1).padStart(2,'0')),
  'wrong-training-seed');
 assert(raw.holdoutSeeds.every((v,i)=>v===p.seed+'-heldout-'+String(i+1).padStart(2,'0')),
  'wrong-hidden-seed');
 assert(new Set([...raw.trainingSeeds,...raw.holdoutSeeds]).size===p.train+p.holdout,
  'within-population-seed-leak');
 assert(raw.episodes===p.train+p.generations*p.population*p.train+2*p.holdout,
  'episode-budget-mismatch');
 assert(Number.isFinite(raw.wallMs)&&raw.wallMs>=0,'missing-wall-measurement');
 const auditGroup=(group,seeds)=>{
  assert(Array.isArray(group?.runs)&&group.runs.length===seeds.length,'episode-list-size');
  for(let i=0;i<seeds.length;i++){
   const r=group.runs[i];
   assert(r.seed===seeds[i],'course-order-or-membership-mismatch');
   assert(Number.isSafeInteger(r.tick)&&r.tick>=0&&r.tick<=p.ticks,'invalid-tick');
   assert(Number.isFinite(r.distance)&&r.distance>=0&&Number.isFinite(r.score)&&
    typeof r.crashed==='boolean'&&/^xxh32x2:[0-9a-f]+$/.test(r.witness||''),'invalid-real-physics-witness');
   assert(near(r.fitness,fitness(r)),'recomputed-fitness-mismatch');
  }
  assert(near(group.meanFitness,average(group.runs.map(r=>r.fitness))),
   'mean-fitness-mismatch');
  assert(near(group.meanDistance,average(group.runs.map(r=>r.distance))),
   'mean-distance-mismatch');
 };
 auditGroup(raw.baselineTraining,raw.trainingSeeds);
 assert(raw.history?.length===p.generations,'generation-count-mismatch');
 for(const [generationIndex,generation] of raw.history.entries()){
  assert(generation.generation===generationIndex,'generation-sequence-mismatch');
  assert(generation.candidates?.length===p.population,'candidate-count-mismatch');
  for(const candidate of generation.candidates){
   checkedWeights(candidate.weights);
   auditGroup(candidate,raw.trainingSeeds);
  }
  const chosen=chooseChampion(generation.candidates.map(c=>c.weights),
   generation.candidates.map(c=>c.runs.map(r=>r.fitness)));
  assert(generation.winnerIndex===chosen.i&&near(generation.championTrainingMean,chosen.fit),
   'champion-selected-from-hidden-course-or-reported-wrong');
 }
 // Require evidence the flag actually changed initial contenders while
 // preserving the deterministic baseline anchor. This detects accidentally
 // running the historical identical STARTERS with a cosmetic "diverse" flag.
 assert(raw.history[0].candidates[0]&&
  JSON.stringify(raw.history[0].candidates[0].weights)===JSON.stringify(STARTERS[0]),
  'baseline-anchor-not-stable');
 assert(raw.history[0].candidates.slice(1,STARTERS.length).some((candidate,i)=>
  JSON.stringify(candidate.weights)!==JSON.stringify(STARTERS[i+1])),
  'no-seeded-init-mutation');
 const final=raw.history.at(-1);
 assert(JSON.stringify(checkedWeights(raw.frozenChampion))===
  JSON.stringify(final.candidates[final.winnerIndex].weights),
  'post-holdout-champion-rotation');
 assert(near(raw.championTrainingFitness,final.championTrainingMean),'winner-training-fitness-mismatch');
 auditGroup(raw.heldoutBaseline,raw.holdoutSeeds);
 auditGroup(raw.heldoutChampion,raw.holdoutSeeds);
 const gains=raw.heldoutChampion.runs.map((r,i)=>r.distance-raw.heldoutBaseline.runs[i].distance);
 assert(gains.length===raw.evaluation.perSeedGainsM?.length&&
  gains.every((v,i)=>near(v,raw.evaluation.perSeedGainsM[i])),'heldout-gains-mismatch');
 const improved=gains.filter(x=>x>0).length,regressed=gains.filter(x=>x<0).length;
 const required=Math.max(5,raw.heldoutBaseline.meanDistance*.01),meanGain=average(gains);
 const verdict=meanGain>=required&&improved>=Math.ceil(gains.length*.6)?'heldout-gain-observed':
  meanGain<0?'heldout-regression':'no-convincing-heldout-gain';
 assert(raw.evaluation.verdict===verdict&&near(raw.evaluation.meanDistanceGainM,meanGain)&&
  near(raw.evaluation.requiredThresholdM,required)&&raw.evaluation.improved===improved&&
  raw.evaluation.regressed===regressed&&raw.evaluation.unchanged===gains.length-improved-regressed,
  'unsupported-heldout-verdict');
 return Object.freeze({populationIndex:index+1,populationSeed:p.seed,sourceCommit:raw.sourceCommit,
  sourceSha256:raw.sourceSha256,simRevision:raw.simRevision,qaRuleDateUTC:raw.qaRuleDateUTC,
  trainingSeeds:[...raw.trainingSeeds],holdoutSeeds:[...raw.holdoutSeeds],
  winnerSha256:sha(JSON.stringify(raw.frozenChampion)),episodes:raw.episodes,wallMs:raw.wallMs,
  verdict,meanGainM:meanGain,requiredGainM:required,improved,regressed,
  holdoutCourses:p.holdout,heldoutCrashCount:raw.heldoutChampion.runs.filter(x=>x.crashed).length,
  baselineCrashCount:raw.heldoutBaseline.runs.filter(x=>x.crashed).length,
  measuredChampionDistanceM:raw.heldoutChampion.meanDistance,
  measuredBaselineDistanceM:raw.heldoutBaseline.meanDistance});
}

/** Refuse a suite with missing populations or overlapping train/test seeds. */
export function auditRepeatability(raw,{root,options,expectedCommit=null}={}){
 assert(Array.isArray(raw)&&raw.length===options?.runs&&raw.length>=2&&raw.length<=30,
  'missing-or-extra-populations');
 const entries=raw.map((r,i)=>auditPopulation(r,{root,index:i,options,expectedCommit}));
 const seen=new Set();
 for(const e of entries)for(const seed of [...e.trainingSeeds,...e.holdoutSeeds]){
  assert(!seen.has(seed),'cross-population-course-reuse:'+seed);seen.add(seed);
 }
 assert(entries.every(e=>e.sourceCommit===entries[0].sourceCommit&&
  e.sourceSha256===entries[0].sourceSha256&&e.simRevision===entries[0].simRevision),
  'mixed-source-or-physics');
 // First generation's baseline anchor is the SAME reference, but at least
 // one actual competitor must have a distinct seeded initialization in every
 // population. Otherwise running the same fixed STARTERS repeatedly would
 // be falsely advertised as independent training-population evidence.
 const seenInitial=new Set();
 for(const original of raw){
  const competitors=original.history[0].candidates.slice(1).map(c=>c.weights);
  const digest=sha(JSON.stringify(competitors));
  assert(!seenInitial.has(digest),'repeated-initial-population-not-independent');
  seenInitial.add(digest);
 }
 const n=entries.length,positive=entries.filter(e=>e.verdict==='heldout-gain-observed').length;
 // These are OBSERVED outcomes only, NOT an extrapolated 90% success claim.
 const gains=entries.map(x=>x.meanGainM);
 const report={kind:REPORT_KIND,sourceCommit:entries[0].sourceCommit,
  sourceSha256:entries[0].sourceSha256,simRevision:entries[0].simRevision,
  qaRuleDateUTC:entries[0].qaRuleDateUTC,
  inputs:{root,populations:n,generations:options.generations,populationSize:options.population,
   trainingCourses:options.train,heldoutCourses:options.holdout,ticks:options.ticks},
  episodes:entries.reduce((a,e)=>a+e.episodes,0),
  observed:{positivePopulations:positive,negativeOrInconclusivePopulations:n-positive,
   observedPositiveFraction:positive/n,meanGainM:average(gains),
   medianGainM:ordinal(gains,.5),p10GainM:ordinal(gains,.1),p90GainM:ordinal(gains,.9),
   totalWallMs:entries.reduce((a,e)=>a+e.wallMs,0),
   meanPopulationWallMs:average(entries.map(e=>e.wallMs)),
   p90PopulationWallMs:ordinal(entries.map(e=>e.wallMs),.9)},
  populations:entries,
  safety:{phase0DevOnly:true,nonProduction:true,noBrainAbiLocked:true,
   noPlayerRewards:true,noTrainingDemonstrationDistillation:true,
   noTwoMinutePlayerMilestoneClaim:true,noChromebookMeasurement:true,
   completionTarget30PopulationSeeds:n>=30,
   meetsProvisionalPopulationRate90pct:n>=30&&positive/n>=.9,
   minimumUnfamiliarPlaytesters20Measured:false}};
 return report;
}
