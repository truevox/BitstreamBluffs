/** #24 exploratory, preregistered after #529 outcomes were known.
 * Isolate only final-generation champion selection. Never use the already
 * public #529 BLIND results to choose a policy or any new heldout result.
 */
import {createHash} from 'node:crypto';
import {checkedWeights,fitness} from './linear27-controller.mjs';
import plan from './phase0-survival-selector-plan.json' with {type:'json'};
export const SURVIVAL_PLAN=Object.freeze(plan);
const v=plan.validation;
if(plan.kind!=='PHASE0_P0_24_PREREGISTERED_SELECTION_ONLY_COUNTERFACTUAL'||
 v.starts!==30||v.newBlindCourses!==4||v.ticksPerEpisode!==1200||
 v.expectedRealEpisodes!==244||v.populationTarget!==27||
 v.meanDistanceGainM!==10||v.minimumPositiveCourses!==3||
 v.maximumAdditionalCrashes!==0||v.fullStartsRequiredForAnyOutcomeClaim!==30||
 plan.safety.noNewTrainingEpisodes!==true||plan.safety.noPlayerRewards!==true)
 throw Error('SURVIVAL_PREREGISTRATION_CHANGED');
const SHA=x=>createHash('sha256').update(x).digest('hex');
export const survivalBlindSeeds=Object.freeze(Array.from({length:v.newBlindCourses},(_,i)=>
 'phase0-p0-24-survival-unseen-'+SHA(v.courseSeedSalt+'|holdout|'+i).slice(0,32)));
if(new Set(survivalBlindSeeds).size!==4)throw Error('DUPLICATE_SURVIVAL_BLIND_SEEDS');
const average=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const assert=(yes,why)=>{if(!yes)throw Error('SURVIVAL_SELECTOR_INVALID '+why);};

/** Exactly one candidate per stored final-generation training grid. */
export function selectSurvivalChampion(finalGeneration){
 const c=finalGeneration?.candidates;
 assert(finalGeneration?.generation===1&&Array.isArray(c)&&c.length===8,
  'not-original-final-eight');
 const entries=c.map((candidate,index)=>{
  assert(candidate?.index===index&&Array.isArray(candidate.weights)&&
   Array.isArray(candidate.runs)&&candidate.runs.length===4,
   'candidate-or-training-count');
  const weights=checkedWeights(candidate.weights);
  for(const r of candidate.runs){
   assert(typeof r?.crashed==='boolean'&&Number.isFinite(r?.fitness)&&
    Number.isFinite(r?.distance)&&r.distance>=0&&
    Math.abs(fitness(r)-r.fitness)<1e-7,
    'unverified-training-fitness');
  }
  return {index,weights,trainingCrashes:candidate.runs.filter(r=>r.crashed).length,
   trainingMeanFitness:average(candidate.runs.map(r=>r.fitness))};
 });
 entries.sort((a,b)=>a.trainingCrashes-b.trainingCrashes||
  b.trainingMeanFitness-a.trainingMeanFitness||a.index-b.index);
 return entries[0];
}

/** Freeze all thirty intervention/original candidates before seeing new blind courses. */
export function freezeComparison(receipt){
 assert(Array.isArray(receipt?.starts)&&receipt.starts.length===30,
  'missing-original-thirty-starts');
 const seen=new Set();
 const picks=receipt.starts.map((start,i)=>{
  assert(start.index===i&&!seen.has(start.index),'missing-or-duplicate-start');
  seen.add(start.index);
  const gen=start.generations?.[1];
  const original=gen?.candidates?.[gen.selectedIndex];
  assert(original&&JSON.stringify(original.weights)===JSON.stringify(start.frozenChampion),
   'original-champion-mismatch');
  const candidate=selectSurvivalChampion(gen);
  return Object.freeze({start:i,originalIndex:gen.selectedIndex,
   originalWeights:checkedWeights(start.frozenChampion),
   alternativeIndex:candidate.index,alternativeWeights:candidate.weights,
   alternativeTrainingCrashes:candidate.trainingCrashes,
   alternativeTrainingMeanFitness:candidate.trainingMeanFitness,
   originalTrainingCrashes:original.runs.filter(r=>r.crashed).length,
   changed:gen.selectedIndex!==candidate.index});
 });
 return Object.freeze(picks);
}

/** Paired against the SAME reference seed with unchanged threshold #529. */
export function survivalVerdict(baseline,policy){
 assert(Array.isArray(baseline)&&baseline.length===4&&
  Array.isArray(policy)&&policy.length===4,'missing-heldout-courses');
 for(let i=0;i<4;i++)for(const r of [baseline[i],policy[i]]){
  assert(typeof r?.seed==='string'&&r.seed===survivalBlindSeeds[i]&&
   typeof r.crashed==='boolean'&&Number.isFinite(r.distance)&&r.distance>=0&&
   Number.isSafeInteger(r.tick)&&r.tick>0&&r.tick<=1200,
   'misaligned-or-invalid-real-heldout');
 }
 const distances=policy.map((r,i)=>r.distance-baseline[i].distance);
 const baselineCrashes=baseline.filter(x=>x.crashed).length;
 const policyCrashes=policy.filter(x=>x.crashed).length;
 const meanGainM=average(distances);
 const positive=distances.filter(x=>x>0).length;
 return {meanGainM,positive,negative:distances.filter(x=>x<0).length,
  baselineCrashes,policyCrashes,additionalCrashes:policyCrashes-baselineCrashes,
  distances,success:meanGainM>=10&&positive>=3&&policyCrashes<=baselineCrashes};
}
const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1];
export function summarizeSurvival(rows){
 assert(Array.isArray(rows)&&rows.length===30&&
  rows.every((r,i)=>r.start===i&&r.originalVerdict&&r.alternativeVerdict),
  'thirty-comparisons-required');
 const orig=rows.map(r=>r.originalVerdict),alt=rows.map(r=>r.alternativeVerdict);
 const changed=rows.filter(r=>r.changed);
 const compare=vs=>({successCount:vs.filter(v=>v.success).length,
  meanGainM:average(vs.map(v=>v.meanGainM)),
  medianGainM:percentile(vs.map(v=>v.meanGainM),.5),
  positiveDistancePopulations:vs.filter(v=>v.meanGainM>0).length,
  totalPolicyCrashes:vs.reduce((a,v)=>a+v.policyCrashes,0),
  totalAdditionalCrashes:vs.reduce((a,v)=>a+v.additionalCrashes,0),
  targetMet:vs.filter(v=>v.success).length>=27});
 return {starts:30,changedSelectionCount:changed.length,
  unchangedSelectionCount:30-changed.length,
  original:compare(orig),alternative:compare(alt),
  rescued:rows.filter(r=>!r.originalVerdict.success&&r.alternativeVerdict.success).length,
  broken:rows.filter(r=>r.originalVerdict.success&&!r.alternativeVerdict.success).length,
  verdict:'observation-only-not-two-minute-player-learning'};
}
