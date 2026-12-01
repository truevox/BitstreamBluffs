/** Source-locked #554 20s/60s diagnostic. No new training, no optimizer. */
import {createHash} from 'node:crypto';
import {checkedWeights} from './linear27-controller.mjs';
import plan from './phase0-horizon554-plan.json' with {type:'json'};
export const PLAN=Object.freeze(plan);
if(PLAN.kind!=='PHASE0_554_FROZEN_MULTISTART_20S_60S_PREREG_V1'||
 !/^[a-f0-9]{32}$/.test(PLAN.salt)||PLAN.simRevision!==9||
 PLAN.populations!==30||PLAN.freshCoursesPerPopulation!==4||PLAN.episodeBudget!==720||
 JSON.stringify(PLAN.horizonTicks)!=='[2400,7200]'||
 JSON.stringify(PLAN.arms)!=='["reference","stock","risk"]'||
 PLAN.passRule.minimumDistanceGainM!==10||PLAN.passRule.minimumPositiveCourses!==3||
 PLAN.passRule.maxAdditionalCrashesPerStart!==0||PLAN.passRule.minimumPassingStarts!==27||
 PLAN.noRetraining!==true||PLAN.noPostBlindTuning!==true||PLAN.noGameplayChange!==true)
 throw Error('HORIZON554_PREREG_MISMATCH');
export function courseSeed(start,index){
 if(!Number.isInteger(start)||start<0||start>=PLAN.populations||
 !Number.isInteger(index)||index<0||index>=PLAN.freshCoursesPerPopulation)
 throw Error('HORIZON554_BAD_SEED_INDEX');
 return 'phase0-554-blind-'+createHash('sha256')
  .update(PLAN.salt+'|unseen-20s-60s|'+start+'|'+index).digest('hex').slice(0,24);
}
export function weightsAt(archive,start,arm){
 if(!Number.isInteger(start)||start<0||start>=PLAN.populations||
 !['stock','risk'].includes(arm)||archive?.kind!==
 'PHASE0_543_UNAPPROVED_RISK_CONSISTENT_REAL_MATTER_AB'||
 archive?.source!=='7551a2c77d070c8aeb0fc55ab5ce9c8c854227d1'||
 archive?.starts?.length!==PLAN.populations||archive.starts[start].index!==start)
 throw Error('HORIZON554_UNVERIFIED_FROZEN_BRAIN');
 return checkedWeights(archive.starts[start].arms[arm].frozenFinal);
}
const average=rows=>rows.reduce((s,x)=>s+x,0)/rows.length;
export function verdict(base,champion){
 if(!Array.isArray(base)||!Array.isArray(champion)||base.length!==4||champion.length!==4||
 base.some((r,i)=>r.seed!==champion[i]?.seed)||
 [...base,...champion].some(r=>!Number.isFinite(r?.distance)||r.distance<0||
  !Number.isSafeInteger(r.tick)||r.tick<1||typeof r.crashed!=='boolean'))
 throw Error('HORIZON554_MALFORMED_RESULTS');
 const differences=champion.map((r,i)=>r.distance-base[i].distance);
 const baseCrashes=base.filter(r=>r.crashed).length,
  championCrashes=champion.filter(r=>r.crashed).length;
 const meanGainM=average(differences),wins=differences.filter(d=>d>0).length;
 return {meanGainM,wins,baseCrashes,championCrashes,
  extraCrashes:championCrashes-baseCrashes,
  passes:meanGainM>=PLAN.passRule.minimumDistanceGainM&&
   wins>=PLAN.passRule.minimumPositiveCourses&&
   championCrashes-baseCrashes<=PLAN.passRule.maxAdditionalCrashesPerStart,
  deltas:differences};
}
export function summarize(starts){
 if(!Array.isArray(starts)||starts.length!==PLAN.populations)
 throw Error('HORIZON554_WRONG_POPULATION_COUNT');
 const horizons={};
 for(const ticks of PLAN.horizonTicks){
  const all=starts.map(s=>s.horizons[String(ticks)]);
  if(all.some(h=>!h?.reference||!h?.stock?.verdict||!h?.risk?.verdict))
   throw Error('HORIZON554_MISSING_RESULTS');
  const arms={};
  for(const arm of ['reference','stock','risk']){
   const rows=all.flatMap(x=>x[arm].runs),total=rows.length;
   const base={episodes:total,fatalCrashes:rows.filter(r=>r.crashed).length,
    fullHorizonSurvivals:rows.filter(r=>!r.crashed&&r.tick===ticks).length,
    distanceMeanM:average(rows.map(r=>r.distance)),executedTicks:rows.reduce((s,r)=>s+r.tick,0)};
   if(arm==='reference'){arms[arm]=base;continue;}
   const gates=all.map(h=>h[arm].verdict),passCount=gates.filter(g=>g.passes).length;
   arms[arm]={...base,passingStarts:passCount,
    passes27Of30:passCount>=PLAN.passRule.minimumPassingStarts,
    meanGainM:average(gates.map(g=>g.meanGainM)),
    positiveCourseCount:gates.reduce((s,g)=>s+g.wins,0),
    extraFatalCrashes:gates.reduce((s,g)=>s+g.extraCrashes,0)};
  }
  const rescued=all.filter(h=>!h.stock.verdict.passes&&h.risk.verdict.passes).length;
  const harmed=all.filter(h=>h.stock.verdict.passes&&!h.risk.verdict.passes).length;
  horizons[String(ticks)]={arms,rescued,harmed,netPassingStarts:rescued-harmed};
 }
 return {horizons,original10sCohortFails:true,
  independence:'30 trained policy starts; 4 fresh course labels per start; same 120 course labels reused across both horizons and all 3 arms, NOT 720 independent policy starts',
  noTwoMinuteLiveTrainingProof:true,noChromebookProof:true};
}
