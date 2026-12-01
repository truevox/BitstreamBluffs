/** #565 v2: explicitly POST-PILOT physical controllability diagnostic.
 * Earlier legal input suppression may change the already airborne approach;
 * must never enter TRAIN demos, player GhostTape, or ranked records.
 */
import {makeLinearPadProvider} from './linear27-controller.mjs';
import {landingTilt} from './phase0-action563-controller.mjs';
import {targetCandidate} from './phase0-reach565-controller.mjs';
import plan from './phase0-reach565-plan-v2.json' with {type:'json'};
export const PLAN=Object.freeze(plan);
if(PLAN.kind!=='P0_565_REAL_MATTER_EARLIER_TAKEOFF_V2_POSTPILOT'||
 PLAN.totalEpisodeBudget!==36||PLAN.candidateArms.length!==18||
 PLAN.oracleNeverTrainsAiOrWritesHumanGhost!==true||
 PLAN.trainOnly!==true||PLAN.noNewBlind!==true||
 PLAN.rulesetRevision!==9)throw Error('REACH565_V2_PLAN_DRIFT');
const finite=x=>Number.isFinite(x);
export function makeV2Controller({weights,pair,armId}){
 const arm=PLAN.candidateArms.find(a=>a.id===armId);
 if(!arm||!PLAN.trainPairs.some(p=>p.start===pair.start&&p.course===pair.course))
  throw Error('REACH565_V2_INVALID_PREREGISTERED_CANDIDATE');
 const base=makeLinearPadProvider(weights);
 let target=null,forcedHop=false,firstHopTick=null,firstHopEtaMs=null,
  firstHopDxPx=null,firstCrossTick=null,firstTouchdown=null,
  clearTick=null,closestGapPx=Infinity;
 const events=[],observations=[],seen={nativeHops:0,suppressedNativeHops:0,
  forcedHops:0,landingTilts:0,targetObservedTicks:0,
  afterTargetCrossGroundTicks:0};
 const pad=(scene,tick)=>{
  const sled=scene.sled;
  const raw=base(scene,tick);
  const output={...raw,pressed:{...raw.pressed}};
  const match=targetCandidate(scene,pair);
  if(match)seen.targetObservedTicks++;
  if(!target&&match){target={id:match.id,x:match.x,hazardId:match.hazardId,
    estimatedM:match.estimatedM};
   events.push({type:'target-seen',tick,...target});}
  const nearTarget=target&&match?.id===target.id;
  if(raw.pressed?.hop)seen.nativeHops++;
  const suppression=arm.suppressOffsetM!==null&&
   scene.score.distanceM>=pair.originalRiskCrashDistanceM-arm.suppressOffsetM&&
   (target===null||sled.x<=target.x+PLAN.clearMarginPx);
  if(suppression&&output.pressed.hop){
   output.pressed.hop=false;seen.suppressedNativeHops++;
   if(events.filter(e=>e.type==='native-hop-suppressed').length<3)
    events.push({type:'native-hop-suppressed',tick,distanceM:scene.score.distanceM,
      grounded:sled.grounded});
  }
  if(arm.hopAtEtaMs!==null&&nearTarget&&!forcedHop&&
     match.etaMs<=arm.hopAtEtaMs&&sled.grounded){
   output.pressed.hop=true;forcedHop=true;seen.forcedHops++;
   firstHopTick=tick;firstHopEtaMs=match.etaMs;firstHopDxPx=match.dx;
   events.push({type:'legal-pad-hop',tick,etaMs:match.etaMs,dxPx:match.dx,
    grounded:true,originalHadHop:!!raw.pressed.hop});
  }
  if(arm.pushMode==='always'&&nearTarget)output.push=true;
  if(arm.tiltMode==='landing'&&target&&sled.x>=target.x-PLAN.targetRangeMaxPx){
   const tilt=landingTilt(sled);
   if(tilt!==0&&output.tilt!==tilt){output.tilt=tilt;seen.landingTilts++;}
  }
  if(target&&finite(sled.x)){
   const gap=target.x-sled.x;closestGapPx=Math.min(closestGapPx,gap);
   if(gap<=0&&firstCrossTick===null){firstCrossTick=tick;
    events.push({type:'crossed-target-centre',tick,x:sled.x,grounded:sled.grounded});}
   if(firstCrossTick!==null&&sled.grounded&&gap<=-PLAN.clearMarginPx)
    seen.afterTargetCrossGroundTicks++;
   if(firstCrossTick!==null&&clearTick===null&&sled.grounded&&
    gap<=-PLAN.clearMarginPx&&scene.score.distanceM>=
    pair.originalRiskCrashDistanceM+PLAN.minimumProgressPastOriginalCrashM){
    clearTick=tick;firstTouchdown={tick,x:sled.x,vx:sled.vx,
     distanceM:scene.score.distanceM,grounded:true,clearancePx:-gap};
    events.push({type:'legal-safe-touchdown',...firstTouchdown});
   }
  }
  if(!finite(sled.vx)||![-1,0,1].includes(output.tilt)||
     typeof output.push!=='boolean'||typeof output.pressed.hop!=='boolean')
   throw Error('REACH565_V2_NONLEGAL_PLAYER_PAD');
  if(tick%120===0||events.at(-1)?.tick===tick&&observations.length<200){
   observations.push({tick,x:sled.x,vx:sled.vx,
    grounded:sled.grounded,distanceM:scene.score.distanceM,
    visibleTarget:!!match,targetGapPx:target?target.x-sled.x:null,
    nativeHop:!!raw.pressed.hop,executedHop:output.pressed.hop,
    push:output.push,tilt:output.tilt});
  }
  return output;
 };
 return {pad,finish(){return {target,firstHopTick,firstHopEtaMs,firstHopDxPx,
  hopFired:forcedHop,overrideCount:seen.forcedHops,
  firstCrossTick,firstTouchdown,clearTick,
  closestGapPx:finite(closestGapPx)?closestGapPx:null,
  events,observations,seen};}};
}
