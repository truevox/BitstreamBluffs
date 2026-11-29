/** Phase0 #529 preregistered 64-episode budget-matched control.
 * No model ABI or runtime game imports. Absolutely no holdout-driven choice.
 */
import {createHash} from 'node:crypto';
import {BASELINE,STARTERS,checkedWeights,makePrng,mutate,chooseChampion,fitness}
 from './linear27-controller.mjs';
import plan from './phase0-matched64-plan.json' with {type:'json'};
export const PLAN=Object.freeze(plan);
const n=plan.training,v=plan.validation;
if(plan.kind!=='PHASE0_MATCHED64_PREREGISTERED_PLAN'||
 n.starts!==30||n.generations!==2||n.candidates!==8||
 n.trainingCoursesPerGeneration!==4||n.ticksPerEpisode!==1200||
 n.maximumScheduledTrainingEpisodesPerStart!==64||
 v.blindCourses!==4||v.meanDistanceGainM!==10||
 v.minimumPositiveCourses!==3||v.maximumAdditionalCrashes!==0||
 v.successPopulationMinimum!==27||plan.expectedRealEpisodes!==2044||
 plan.maximumScheduledTrainingPhysicsTicks!==2304000)
 throw new TypeError('PREREGISTERED_MATCHED64_PLAN_CHANGED');
const hex=x=>createHash('sha256').update(plan.randomizationSalt+'|'+x).digest('hex').slice(0,32);
export const trainingSeeds=Object.freeze(Array.from({length:2},(_,g)=>
 Object.freeze(Array.from({length:4},(_,i)=>'phase0-529-train-'+hex('T|'+g+'|'+i)))));
export const blindSeeds=Object.freeze(Array.from({length:4},(_,i)=>
 'phase0-529-blind-'+hex('B|'+i)));
if(new Set([...trainingSeeds.flat(),...blindSeeds]).size!==12)
 throw new Error('PREREGISTERED_SEEDS_DUPLICATE');
/** Compared to #516, only initial candidate genomes must vary by start.
 * Candidate zero is common baseline; seven other starting archetypes each
 * mutated by an independent PRNG. Generation 2 matches #516 construction.
 */
export function population(start,generation,previousChampion=null){
 if(!Number.isSafeInteger(start)||start<0||start>=30||
  !Number.isSafeInteger(generation)||generation<0||generation>1||
  (generation===1&&!Array.isArray(previousChampion)))
  throw new TypeError('MATCHED64_BAD_POPULATION');
 const rng=makePrng(plan.protocol+'|init|'+start+'|gen|'+generation);
 if(generation===0){
  const candidates=[checkedWeights([...BASELINE])];
  for(let i=1;i<8;i++)candidates.push(mutate(STARTERS[i],rng,2.0));
  return candidates;
 }
 const candidates=[checkedWeights([...BASELINE]),checkedWeights([...previousChampion])];
 while(candidates.length<8)candidates.push(mutate(previousChampion,rng,3/1.3));
 return candidates;
}
export function selectWinner(candidates,rows){
 if(!Array.isArray(rows)||rows.length!==8||
  rows.some(r=>!Array.isArray(r)||r.length!==4))
  throw new TypeError('MATCHED64_BAD_TRAINING_GRID');
 const picked=chooseChampion(candidates,rows.map(r=>r.map(fitness)));
 return {index:picked.i,fitness:picked.fit,weights:checkedWeights([...picked.w])};
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
export function blindVerdict(baseline,champion){
 if(!Array.isArray(baseline)||!Array.isArray(champion)||
  baseline.length!==4||champion.length!==4||
  baseline.some((x,i)=>x.seed!==champion[i]?.seed||
   !Number.isFinite(x.distance)||typeof x.crashed!=='boolean')||
  champion.some(x=>!Number.isFinite(x.distance)||typeof x.crashed!=='boolean'))
  throw new TypeError('MATCHED64_BAD_BLIND_COMPARISON');
 const deltas=champion.map((r,i)=>r.distance-baseline[i].distance);
 const meanGainM=mean(deltas);
 const positive=deltas.filter(x=>x>0).length;
 const crashBaseline=baseline.filter(x=>x.crashed).length;
 const crashChampion=champion.filter(x=>x.crashed).length;
 return {meanGainM,positive,negative:deltas.filter(x=>x<0).length,
  additionalCrashes:crashChampion-crashBaseline,deltas,
  success:meanGainM>=10&&positive>=3&&crashChampion<=crashBaseline};
}
export function summarize(starts){
 if(starts.length!==30||starts.some(x=>!x.blindVerdict))
  throw Error('MATCHED64_INCOMPLETE_STARTS');
 const successCount=starts.filter(x=>x.blindVerdict.success).length;
 const gains=starts.map(x=>x.blindVerdict.meanGainM).sort((a,b)=>a-b);
 const pct=p=>gains[Math.max(0,Math.ceil(gains.length*p)-1)];
 return {starts:30,successCount,failureCount:30-successCount,
  successRate:successCount/30,acceptanceMet:successCount>=27,
  averageGainM:mean(gains),medianGainM:pct(.5),p10GainM:pct(.1),p90GainM:pct(.9),
  positiveGains:gains.filter(x=>x>0).length,negativeGains:gains.filter(x=>x<0).length};
}
