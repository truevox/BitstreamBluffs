/** P0 #535. Unapproved real-Matter Phase0 survival-penalty A/B. No product ABI. */
import {createHash} from 'node:crypto';
import {BASELINE,STARTERS,checkedWeights,makePrng,mutate,chooseChampion,fitness}
 from './linear27-controller.mjs';
import plan from './phase0-survival535-plan.json' with {type:'json'};
export const PLAN=Object.freeze(plan);
if(PLAN.kind!=='PHASE0_535_CRASH_AWARE_PAIRED_PREREG_V1'||
 !/^[0-9a-f]{32}$/.test(PLAN.salt)||
 PLAN.starts!==30||PLAN.generations!==2||PLAN.populationSize!==8||
 PLAN.trainingCoursesPerGen!==4||PLAN.blindCourses!==4||
 PLAN.ticksPerEpisode!==1200||PLAN.fullEpisodes!==4440||
 PLAN.goalBar.minimumStartsPassing!==27||PLAN.goalBar.minimumPositiveCourses!==3||
 PLAN.goalBar.meanGainM!==10||PLAN.goalBar.maximumAdditionalCrashes!==0||
 JSON.stringify(PLAN.arms)!==JSON.stringify(['stock','survival']))
 throw Error('P0_535_PREREG_INVALID');
const digest=s=>createHash('sha256').update(PLAN.salt+'|'+s).digest('hex').slice(0,20);
export function courseSeed(start,phase,gen,index){
 if(!Number.isInteger(start)||start<0||start>=30||
 !['train','blind'].includes(phase)||!Number.isInteger(index)||index<0||
 index>=(phase==='train'?4:4)||
 (phase==='train'&&(!Number.isInteger(gen)||gen<0||gen>1))||
 (phase==='blind'&&gen!==0))throw Error('P0_535_INVALID_SEED_REQUEST');
 return 'phase0-535-'+phase+'-'+digest(`${start}|${phase}|${gen}|${index}`);
}
export function candidates(start,gen,prior=null){
 if(!Number.isInteger(start)||start<0||start>=30||!Number.isInteger(gen)||gen<0||gen>1||
 (gen===1&&(!Array.isArray(prior)||prior.length!==27)))throw Error('P0_535_INVALID_POPULATION');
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
export function fit(run,arm){
 if(!['stock','survival'].includes(arm)||!Number.isFinite(run?.distance)||
 run.distance<0||typeof run.crashed!=='boolean')throw Error('P0_535_INVALID_TRAINING_RESULT');
 if(arm==='stock')return fitness(run);
 return Math.max(0,run.distance-(run.crashed?Math.min(200,run.distance*.75):0));
}
export function selected(candidatesList,rows,arm){
 if(candidatesList.length!==8||rows.length!==8||rows.some(x=>x.length!==4))
 throw Error('P0_535_INVALID_TRAIN_GRID');
 const chosen=chooseChampion(candidatesList,rows.map(r=>r.map(row=>fit(row,arm))));
 return {index:chosen.i,fitness:chosen.fit,weights:checkedWeights([...chosen.w])};
}
const mean=xs=>xs.reduce((s,n)=>s+n,0)/xs.length;
export function verdict(baseline,champion){
 if(baseline.length!==4||champion.length!==4||
 baseline.some((r,i)=>r.seed!==champion[i]?.seed)||
 [...baseline,...champion].some(r=>!Number.isFinite(r.distance)||r.distance<0||typeof r.crashed!=='boolean'))
 throw Error('P0_535_BAD_BLIND_ROWS');
 const ds=champion.map((r,i)=>r.distance-baseline[i].distance);
 const meanGainM=mean(ds),wins=ds.filter(d=>d>0).length;
 const referenceCrashes=baseline.filter(x=>x.crashed).length;
 const championCrashes=champion.filter(x=>x.crashed).length;
 return {meanGainM,wins,referenceCrashes,championCrashes,extraCrashes:championCrashes-referenceCrashes,
  passes:meanGainM>=10&&wins>=3&&championCrashes<=referenceCrashes,deltas:ds};
}
export function summary(starts){
 if(starts.length!==30)throw Error('P0_535_NOT_ALL_STARTS');
 const results={};
 for(const arm of PLAN.arms){
  const rows=starts.map(s=>s.arms[arm].verdict);
  if(rows.some(r=>!r||typeof r.passes!=='boolean'))throw Error('P0_535_MISSING_ARM');
  const count=rows.filter(r=>r.passes).length;
  results[arm]={passingStarts:count,failingStarts:30-count,
   passesPreregged27Of30:count>=27,
   meanGainM:mean(rows.map(r=>r.meanGainM)),
   medianGainM:[...rows.map(r=>r.meanGainM)].sort((a,b)=>a-b)[14],
   extraCrashes:rows.reduce((s,r)=>s+r.extraCrashes,0),
   winsAcrossStarts:rows.reduce((s,r)=>s+r.wins,0)};
 }
 const rescued=starts.filter(s=>!s.arms.stock.verdict.passes&&s.arms.survival.verdict.passes).length;
 const harmed=starts.filter(s=>s.arms.stock.verdict.passes&&!s.arms.survival.verdict.passes).length;
 return {arms:results,rescued,harmed,netPassingStarts:rescued-harmed,
  original29AcceptancePassed:results.survival.passingStarts>=27,
  caveat:'Both arms share per-start blind seeds and train source; not 60 independent starts or wallclock two-minute learning'};
}
