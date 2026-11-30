/** Deterministic postmortem: classifications from actual RunScene.crashInfo only. */
import plan from './phase0-crash556-plan.json' with {type:'json'};
export const PLAN=Object.freeze(plan);
if(PLAN.kind!=='PHASE0_556_60S_CRASH_CAUSE_AND_HAZARD_OBSERVABILITY_V1'||
 PLAN.simRevision!==9||PLAN.horizonTicks!==7200||PLAN.expectedEpisodes!==360||
 PLAN.populations!==30||PLAN.coursesPerPopulation!==4||
 JSON.stringify(PLAN.arms)!=='["reference","stock","risk"]')
 throw Error('CRASH556_PLAN_CHANGED');
export const CAUSES=Object.freeze(['survived','hazard','bsod','badLanding','terrain','chasm','unknown','other']);
export const classifyCause=raw=>{
 if(raw==='survived')return 'survived';
 if(raw==='hazard'||raw==='bsod'||raw==='badLanding'||raw==='terrain'||raw==='chasm')return raw;
 return raw==='unknown'||!raw?'unknown':'other';
};
const round=n=>Math.round(n*1000)/1000;
const rate=(x,total)=>total?round(100*x/total):null;
export function summarize(results){
 if(!Array.isArray(results)||results.length!==PLAN.expectedEpisodes)
  throw Error('CRASH556_WRONG_EPISODES');
 const arms={};
 for(const arm of PLAN.arms){
  const rows=results.filter(x=>x.arm===arm);
  if(rows.length!==120)throw Error('CRASH556_ARM_COUNT');
  const causes=Object.fromEntries(CAUSES.map(c=>[c,0]));
  let fatalAir=0,fatalGround=0,fatalUnknownPlacement=0;
  let hazardTargetAhead=0,groundFeatureBeforeFatal=0,hazardTelegraphed=0;
  let earlyHop1s=0,groundFeature3s=0,airAhead3s=0;
  const hazardIds={};
  let ticks=0;
  for(const row of rows){
   const cause=classifyCause(row.crash.cause);
   if(!row.physics.crashed&&cause!=='survived'||row.physics.crashed&&cause==='survived')
    throw Error('CRASH556_CONTRADICTORY_CRASH_REASON');
   causes[cause]++;
   ticks+=row.physics.tick;
   const pre=row.diagnostic;
   earlyHop1s+=pre.preCrash1s.groundedHops;
   groundFeature3s+=pre.preCrash3s.groundFeatureTicks;
   airAhead3s+=pre.preCrash3s.airAheadTicks;
   if(cause==='hazard'){
    const target=row.crash.target;
    if(!target?.id||!target.hazardId)fatalUnknownPlacement++;
    else{
     hazardIds[target.hazardId]=(hazardIds[target.hazardId]||0)+1;
     if(target.placement==='air')fatalAir++;
     else if(target.placement==='ground')fatalGround++;
     else fatalUnknownPlacement++;
     if(target.firstSeen?.firstAheadTick!==undefined)hazardTargetAhead++;
     if(target.placement==='ground'&&target.firstSeen?.firstGroundFeatureTick!=null)
      groundFeatureBeforeFatal++;
     if(target.teleAtMs!=null)hazardTelegraphed++;
    }
   }
  }
  arms[arm]={episodes:rows.length,crashed:rows.filter(r=>r.physics.crashed).length,
   survived:causes.survived,executedTicks:ticks,causes,
   hazard:{air:fatalAir,ground:fatalGround,unknownPlacement:fatalUnknownPlacement,
    hazardTargetAhead,groundFeatureBeforeFatal,hazardTelegraphed,hazardIds},
   overAllCrashSamples:{groundedHopPressesLastSecond:earlyHop1s,
    groundFeatureActiveTicksLast3s:groundFeature3s,
    airHazardAheadTicksLast3s:airAhead3s},
   fatalSharePct:Object.fromEntries(Object.entries(causes).filter(([k])=>k!=='survived')
    .map(([k,v])=>[k,rate(v,rows.length)]))};
 }
 return {arms,episodes:results.length,
  diagnosisOnly:true,noNewIndependentHoldout:true,noTraining:true,
  warning:'Source-locked replay of already exposed #554 60s courses; causal taxonomy and telemetry, NOT new generalization or proof a particular action would prevent death.'};
}
