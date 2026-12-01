/** P0 #565 finite test-only legal inputs. No state cloning or physics mutation.
 * Every hypothesis is a FULL fresh initial seed replay, not an altered life.
 * TAS diagnostic only: NEVER import to any AI learning dataset/demo/ghost.
 */
import {makeLinearPadProvider} from './linear27-controller.mjs';
import {landingTilt} from './phase0-action563-controller.mjs';
import plan from './phase0-reach565-plan.json' with {type:'json'};
export const PLAN=Object.freeze(plan);
if(PLAN.kind!=='P0_565_BOUNDED_REAL_MATTER_ACTION_FEASIBILITY_V1'||
 PLAN.totalEpisodeBudget!==28||PLAN.totalPhysicsTickBudget!==201600||
 PLAN.candidateArms.length!==14||PLAN.trainPairs.length!==2||
 PLAN.oracleTrajectoriesNeverEnterAITrainingOrDemonstration!==true||
 PLAN.noGamePhysicsOrScoreOrSavesChange!==true||
 PLAN.rulesetRevision!==9)throw Error('REACH565_PLAN_DRIFT');
const isFinite=x=>typeof x==='number'&&Number.isFinite(x);
export const armById=id=>{
 const entry=PLAN.candidateArms.find(x=>x.id===id);
 if(!entry)throw Error('REACH565_UNKNOWN_PREDECLARED_ARM');
 return entry;
};
export function targetCandidate(scene,pair){
 const s=scene.sled,score=scene.score;
 if(!s||!scene.hazards||!isFinite(s.x)||!isFinite(s.vx))return null;
 const proposals=[];
 for(const list of scene.hazards.values())for(const h of list){
  if(h.def?.id!==pair.originalHazardId||h.def?.onHit?.effect!=='crash'||
     h.hit||h.destroyed||h.def?.placement==='air'||h.isPassable?.(scene.runTimeMs))continue;
  const dx=h.cx-s.x;
  if(!isFinite(dx)||dx<=0||dx>PLAN.targetRangeMaxPx)continue;
  const estimatedM=score.distanceM+dx/20;
  const diff=Math.abs(estimatedM-pair.originalRiskCrashDistanceM);
  if(diff>pair.maxTargetDistanceDeltaM)continue;
  proposals.push({id:h.hid??null,hazardId:h.def.id,x:h.cx,
   dx,estimatedM,etaMs:1000*dx/Math.max(60,s.vx),diff});
 }
 proposals.sort((a,b)=>a.diff-b.diff||a.dx-b.dx);
 return proposals[0]??null;
}
/** Immutable per-episode Pad callback with diagnostics only. */
export function makeReachController({weights,pair,armId}){
 const spec=armById(armId);
 if(!PLAN.trainPairs.some(x=>x.start===pair.start&&x.course===pair.course))
  throw Error('REACH565_UNPREREGISTERED_TRAIN_COURSE');
 const base=spec.controller==='frozen-risk'?makeLinearPadProvider(weights):null;
 const events=[],observations=[];
 let target=null,hopFired=false,clearTick=null,firstTouchdown=null,
  firstCrossTick=null,closestGapPx=Infinity,firstHopTick=null,overrideCount=0,
  firstHopEtaMs=null,firstHopDxPx=null;
 const seen={hazardObservations:0,nativeHops:0,forcedHops:0,landingTilts:0,
  afterTargetCrossGroundTicks:0,stopTicks:0};
 const pad=(scene,tick)=>{
  const s=scene.sled;
  const normal=base?base(scene,tick):{push:true,tilt:0,variableHop:true,
   noAutoNudge:true,pressed:{hop:false}};
  const action={...normal,pressed:{...normal.pressed}};
  if(normal.pressed?.hop)seen.nativeHops++;
  const eligible=targetCandidate(scene,pair);
  if(eligible)seen.hazardObservations++;
  if(!target&&eligible){target={id:eligible.id,hazardId:eligible.hazardId,x:eligible.x,
   estimatedM:eligible.estimatedM};
   events.push({type:'target-seen',tick,...target});}
  if(target&&isFinite(s.x)){
   const gapPx=target.x-s.x;
   closestGapPx=Math.min(closestGapPx,gapPx);
   if(gapPx<=0&&firstCrossTick===null){firstCrossTick=tick;
    events.push({type:'crossed-target-centre',tick,x:s.x,grounded:s.grounded});}
   if(firstCrossTick!==null&&s.grounded&&gapPx<=-PLAN.clearMarginPx)
    seen.afterTargetCrossGroundTicks++;
   if(firstCrossTick!==null&&clearTick===null&&s.grounded&&
      gapPx<=-PLAN.clearMarginPx&&
      scene.score.distanceM>=pair.originalRiskCrashDistanceM+
       PLAN.minimumProgressPastOriginalCrashM){
    clearTick=tick;
    firstTouchdown={tick,x:s.x,distanceM:scene.score.distanceM,
     vx:s.vx,vy:s.vy,grounded:true,clearancePx:-gapPx};
    events.push({type:'legal-safe-touchdown',...firstTouchdown});
   }
  }
  if(spec.etaMs!==null&&target&&!hopFired&&eligible?.id===target.id&&
     eligible.etaMs<=spec.etaMs&&s.grounded&&!action.pressed.hop){
   action.pressed.hop=true;hopFired=true;
   seen.forcedHops++;overrideCount++;firstHopTick=tick;
   firstHopEtaMs=eligible.etaMs;firstHopDxPx=eligible.dx;
   events.push({type:'legal-pad-hop',tick,etaMs:eligible.etaMs,
    dxPx:eligible.dx,grounded:true,hazardId:target.hazardId});
  }
  if(spec.pushMode==='always'&&target&&eligible?.id===target.id){
   action.push=true;
  }
  if(spec.tiltMode==='landing'&&target&&firstCrossTick!==null){
   const tilt=landingTilt(s);
   if(tilt!==0&&tilt!==action.tilt){action.tilt=tilt;
    seen.landingTilts++;}
  }
  if(!isFinite(s.vx)||![-1,0,1].includes(action.tilt)||
    typeof action.push!=='boolean'||typeof action.pressed.hop!=='boolean')
   throw Error('REACH565_ILLEGAL_PAD_ACTION');
  if(tick%120===0||events.at(-1)?.tick===tick&&observations.length<200){
   observations.push({tick,x:s.x,vx:s.vx,grounded:s.grounded,
    distanceM:scene.score.distanceM,visibleTarget:!!eligible,
    targetGapPx:target?target.x-s.x:null,
    nativeHop:!!normal.pressed?.hop,executedHop:action.pressed.hop,
    executedPush:action.push,executedTilt:action.tilt});
  }
  return action;
 };
 return {pad,events,observations,seen,finish(){return {target,firstHopTick,
  firstHopEtaMs,firstHopDxPx,hopFired,overrideCount,
  firstCrossTick,firstTouchdown,clearTick,
  closestGapPx:Number.isFinite(closestGapPx)?closestGapPx:null,
  events,observations,seen};}};
}
