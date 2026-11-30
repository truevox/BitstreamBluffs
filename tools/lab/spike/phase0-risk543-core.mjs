/** Issue #543 research-only: progress-constrained course-consistent training selection.
 * No player model ABI, economy, or game code changes. This is a prospective hypothesis.
 */
import {createHash} from 'node:crypto';
import {BASELINE,STARTERS,checkedWeights,makePrng,mutate,chooseChampion,fitness} from './linear27-controller.mjs';
import plan from './phase0-risk543-plan.json' with {type:'json'};
export const PLAN=Object.freeze(plan);
if(PLAN.kind!=='PHASE0_543_COURSE_CONSISTENT_PROGRESS_PREREG_V1'||
 !/^[a-f0-9]{32}$/.test(PLAN.salt)||PLAN.simRevision!==9||
 PLAN.starts!==30||PLAN.pilotStarts!==2||PLAN.generations!==2||
 PLAN.populationSize!==8||PLAN.trainingCoursesPerGen!==4||
 PLAN.blindCourses!==4||PLAN.ticksPerEpisode!==1200||PLAN.weights!==27||
 PLAN.fullEpisodes!==4440||
 JSON.stringify(PLAN.arms)!==JSON.stringify(['stock','risk'])||
 PLAN.gate.minimumStartsPassing!==27||PLAN.gate.meanGainM!==10||
 PLAN.gate.minimumPositiveCourses!==3||PLAN.gate.maximumAdditionalCrashes!==0)
 throw Error('RISK543_PREREG_INVALID');
const digest=s=>createHash('sha256').update(PLAN.salt+'|'+s).digest('hex').slice(0,20);
export function courseSeed(start,phase,gen,index){
 if(!Number.isInteger(start)||start<0||start>=PLAN.starts||
 !['train','blind'].includes(phase)||!Number.isInteger(index)||index<0||
 index>=(phase==='train'?PLAN.trainingCoursesPerGen:PLAN.blindCourses)||
 (phase==='train'&&(!Number.isInteger(gen)||gen<0||gen>=PLAN.generations))||
 (phase==='blind'&&gen!==0))throw Error('RISK543_INVALID_SEED');
 return 'phase0-543-'+phase+'-'+digest(`${start}|${phase}|${gen}|${index}`);
}
export function candidates(start,gen,prior=null){
 if(!Number.isInteger(start)||start<0||start>=PLAN.starts||
 !Number.isInteger(gen)||gen<0||gen>=PLAN.generations||
 (gen===1&&(!Array.isArray(prior)||prior.length!==27)))
 throw Error('RISK543_INVALID_POPULATION');
 const rng=makePrng(PLAN.salt+'|'+start+'|generation-'+gen);
 if(gen===0){
  const out=[checkedWeights([...BASELINE])];
  for(let i=1;i<8;i++)out.push(mutate(STARTERS[i],rng,2.0));
  return out;
 }
 const out=[checkedWeights([...BASELINE]),checkedWeights([...prior])];
 while(out.length<8)out.push(mutate(prior,rng,3/1.3));
 return out;
}
const average=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
export function select(candidatesList,rows,arm){
 if(!PLAN.arms.includes(arm)||!Array.isArray(candidatesList)||candidatesList.length!==8||
 !Array.isArray(rows)||rows.length!==8||rows.some(x=>!Array.isArray(x)||x.length!==4||
 x.some(r=>!Number.isFinite(r?.distance)||r.distance<0||typeof r.crashed!=='boolean')))
 throw Error('RISK543_INVALID_TRAIN_GRID');
 const measured=rows.map((runs,i)=>{
  const distances=runs.map(x=>x.distance);
  return {index:i,meanDistance:average(distances),worstDistance:Math.min(...distances),
   crashes:runs.filter(x=>x.crashed).length,meanStockFitness:average(runs.map(fitness))};
 });
 const stock=chooseChampion(candidatesList,rows.map(r=>r.map(fitness)));
 const minMean=Math.max(30,Math.max(...measured.map(r=>r.meanDistance))*.8);
 const minWorst=Math.max(30,Math.max(...measured.map(r=>r.worstDistance))*.5);
 const eligible=measured.filter(x=>x.meanDistance>=minMean&&x.worstDistance>=minWorst);
 const fallback=arm==='risk'&&eligible.length===0;
 const winner=arm==='stock'||fallback?stock.i:
  [...eligible].sort((a,b)=>a.crashes-b.crashes||b.worstDistance-a.worstDistance||
   b.meanStockFitness-a.meanStockFitness||a.index-b.index)[0].index;
 const result=measured[winner];
 return {index:winner,weights:checkedWeights([...candidatesList[winner]]),
  fitness:result.meanStockFitness,stats:result,stockIndex:stock.i,
  fallback,eligibleCount:eligible.length,minMean,minWorst};
}
