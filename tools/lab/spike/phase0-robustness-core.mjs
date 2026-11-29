/** Phase 0 (P0 #454): preregistered reliability experiment over multiple
 * independent optimizer initializations. No gameplay files or model ABI.
 * Candidate selection is TRAINING ONLY. Holdout lives behind a separate stage.
 */
import {BASELINE,STARTERS,checkedWeights,mutate,makePrng,chooseChampion} from './linear27-controller.mjs';

export const ROBUSTNESS_STUDY='lab-robustness-independent-20261129-v1';
export const ROBUSTNESS_RULE_UTC='2026-11-29';
export const DEFAULT_STUDY=Object.freeze({starts:30,generations:2,population:5,
 train:2,holdout:4,ticks:1200});
export const FIRST_MILESTONE=Object.freeze({
 meanDistanceGainM:10,minimumImprovedCoursesFraction:.75,
 maxAdditionalCrashes:0,requiredStartSuccessFraction:.90,
});
const bounded=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function validatedStudy(o){
 const cfg={...DEFAULT_STUDY,...o};
 if(!bounded(cfg.starts,1,30)||!bounded(cfg.generations,1,3)||
  !bounded(cfg.population,3,8)||!bounded(cfg.train,2,6)||
  !bounded(cfg.holdout,2,8)||!bounded(cfg.ticks,600,3600))
  throw new TypeError('Invalid bounded real-Matter robustness experiment');
 return Object.freeze(cfg);
}
export function preregisteredSeeds(cfg){
 const train=Array.from({length:cfg.generations},(_,g)=>Object.freeze(
  Array.from({length:cfg.train},(_,i)=>`${ROBUSTNESS_STUDY}|TRAIN|G${g}|C${i}`)));
 const holdout=Object.freeze(Array.from({length:cfg.holdout},(_,i)=>
  `${ROBUSTNESS_STUDY}|BLIND|C${i}`));
 if(new Set([...train.flat(),...holdout]).size!==train.flat().length+holdout.length)
  throw Error('Experiment seed leakage');
 return Object.freeze({training:Object.freeze(train),holdout});
}
/** Initial genome varies between optimizer starts; candidate 0 is a common
 * never-mutated control. Each start has its own seeded initial diversity and
 * generational mutation stream. No holdout information can enter this call.
 */
export function studyPopulation({start,generation,previousChampion,population}){
 if(!bounded(start,0,29)||!bounded(generation,0,2)||
  !bounded(population,3,8)||
  (generation>0&&!Array.isArray(previousChampion)))
  throw new TypeError('Invalid robustness population');
 const rng=makePrng(`${ROBUSTNESS_STUDY}|OPTIMIZER-START=${start}|GEN=${generation}`);
 const genomes=[checkedWeights([...BASELINE])];
 if(generation===0){
  // A different second seed policy per start — no identical generation-zero
  // "independent" replicates disguised by changing only the label.
  const starter=STARTERS[1+Math.floor(rng()*(STARTERS.length-1))];
  genomes.push(mutate(starter,rng,2.0));
 }else genomes.push(checkedWeights([...previousChampion]));
 while(genomes.length<population){
  const parent=generation===0?STARTERS[Math.floor(rng()*STARTERS.length)]:previousChampion;
  genomes.push(mutate(parent,rng,2.5/(1+generation*.35)));
 }
 return Object.freeze(genomes);
}
export function selectTrainedWinner(genomes,runFitness){
 if(!Array.isArray(genomes)||!Array.isArray(runFitness)||genomes.length!==runFitness.length)
  throw TypeError('Invalid training candidate grid');
 return chooseChampion(genomes,runFitness);
}
export const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
export function distanceStats(runs){
 if(!Array.isArray(runs)||!runs.length||runs.some(r=>
  !r||!Number.isFinite(r.distance)||r.distance<0||typeof r.crashed!=='boolean'))
  throw TypeError('Invalid real Matter episode evidence');
 return Object.freeze({meanM:mean(runs.map(x=>x.distance)),
  crashes:runs.filter(x=>x.crashed).length});
}
/** Calculated AFTER all 30 champions are frozen, never used to select. */
export function independentStartVerdict(baselineRuns,championRuns){
 if(baselineRuns.length!==championRuns.length||!baselineRuns.length||
  baselineRuns.some((r,i)=>r.seed!==championRuns[i].seed))
  throw Error('Course mismatch in blind evaluation');
 const base=distanceStats(baselineRuns),champ=distanceStats(championRuns);
 const deltas=championRuns.map((r,i)=>r.distance-baselineRuns[i].distance);
 const success=champ.meanM-base.meanM>=FIRST_MILESTONE.meanDistanceGainM&&
  deltas.filter(x=>x>0).length>=Math.ceil(deltas.length*FIRST_MILESTONE.minimumImprovedCoursesFraction)&&
  champ.crashes-base.crashes<=FIRST_MILESTONE.maxAdditionalCrashes;
 return Object.freeze({success,baseline:base,champion:champ,
  meanGainM:mean(deltas),improved:deltas.filter(x=>x>0).length,
  regressed:deltas.filter(x=>x<0).length,
  extraCrashes:champ.crashes-base.crashes,deltas});
}
export function percentile(vals,p){
 if(!Array.isArray(vals)||!vals.length||vals.some(x=>!Number.isFinite(x)||x<0)||
  !Number.isFinite(p)||p<0||p>1)throw TypeError('Invalid sample percentile');
 const a=[...vals].sort((x,y)=>x-y);
 return a[Math.min(a.length-1,Math.ceil(a.length*p)-1)];
}
