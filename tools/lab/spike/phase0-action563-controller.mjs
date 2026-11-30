/** Research-only closed loop action ablation: only legal pad inputs.
 * All actual physics remain RunScene+Matter; never used as real game AI.
 */
import {makeLinearPadProvider} from './linear27-controller.mjs';
import plan from './phase0-action563-plan.json' with {type:'json'};
export const PLAN=Object.freeze(plan);
if(PLAN.kind!=='PHASE0_563_HOP_LANDING_ACTION_ABLATION_V1'||
 PLAN.pilotOnly!==true||PLAN.pilotEpisodeBudget!==56||
 JSON.stringify(PLAN.arms)!=='["stock","stock-gate","stock-gate-land","risk","risk-gate","risk-gate-land","heuristic"]'||
 PLAN.gate.etaMinMs!==300||PLAN.gate.etaMaxMs!==570||PLAN.gate.cooldownTicks!==90||
 PLAN.landing.minTiltErrorDeg!==8||PLAN.landing.onlyAirborne!==true||
 PLAN.noProductionPhysicsOrRewardChange!==true)throw Error('ACTION563_PLAN_DRIFT');
const DEG=Math.PI/180;
const signedAngle=deg=>((deg+180)%360+360)%360-180;
const finite=(v,fallback)=>Number.isFinite(v)?v:fallback;
export function nextGroundHazard(scene){
 const s=scene.sled;
 let nearest=null;
 for(const list of scene.hazards.values())for(const h of list){
  if(h.hit||h.destroyed||h.def?.placement==='air'||
    (h.def?.onHit&&h.def.onHit.effect!=='crash')||h.isPassable?.(scene.runTimeMs))continue;
  const dx=h.cx-s.x;
  if(dx>0&&dx<PLAN.gate.forwardMaxPx){
   const etaMs=1000*dx/Math.max(60,s.vx);
   if(!nearest||etaMs<nearest.etaMs)nearest={id:h.hid??null,
    hazardId:h.def.id,dx,etaMs};
  }
 }
 return nearest;
}
/** A fixed, test-only feed-forward stabilizer. Error is to predicted terrain at landing,
 * NOT to current ground slope when airborne; the actual physics still decide landing.
 */
export function landingTilt(s){
 if(s.grounded||!Number.isFinite(s.airEtaMs)||s.airEtaMs>PLAN.landing.onlyNearLandingWithinMs||
 s.airEtaMs<0||!Number.isFinite(s.airSlopeDeg))return 0;
 const error=signedAngle(s.angleDeg-s.airSlopeDeg);
 if(Math.abs(error)<PLAN.landing.minTiltErrorDeg||
 Math.abs(error)>PLAN.landing.maxTiltErrorDeg)return 0;
 const spinDegPerTick=finite(s.body?.angularVelocity,0)/DEG;
 const predictedErr=error+spinDegPerTick*Math.min(s.airEtaMs/1000*120,36);
 if(Math.abs(predictedErr)<PLAN.landing.minTiltErrorDeg)return 0;
 return predictedErr>0?-1:1;
}
/** Supplier used only as runPhysicsEpisode({experimentalPad}).
 * Counterfactuals preserve original weights and original physical inputs except
 * the explicit experimental hop/landing overrides. Traces are observation-only.
 */
export function createActionVariant({arm,weights=null}={}){
 if(!PLAN.arms.includes(arm))throw Error('ACTION563_UNKNOWN_ARM');
 const heuristic=arm==='heuristic';
 const isGate=heuristic||arm.endsWith('-gate')||arm.endsWith('-gate-land');
 const isLand=heuristic||arm.endsWith('-gate-land');
 const base=heuristic?null:makeLinearPadProvider(weights);
 let lastActualHopTick=-Infinity;
 const acted=new Set();
 const events=[],counts={originalHop:0,forcedHop:0,stabilizerTilt:0,unsafeCooldown:0,
  hazardWarningTicks:0,hazardWindowTicks:0};
 const pad=(scene,tick)=>{
  const s=scene.sled;
  const original=base?base(scene,tick):{
   push:true,tilt:0,variableHop:true,noAutoNudge:true,pressed:{hop:false}};
  const out={...original,pressed:{...original.pressed}};
  const hazard=nextGroundHazard(scene);
  if(hazard&&hazard.etaMs<=850)counts.hazardWarningTicks++;
  if(original.pressed?.hop){counts.originalHop++;lastActualHopTick=tick;}
  const inWindow=hazard&&hazard.etaMs<=PLAN.gate.etaMaxMs&&
   hazard.etaMs>=PLAN.gate.etaMinMs;
  if(isGate&&inWindow){
   counts.hazardWindowTicks++;
   const eligible=!!s.grounded&&tick-lastActualHopTick>PLAN.gate.cooldownTicks&&
    !out.pressed.hop&&hazard.id!==null&&!acted.has(hazard.id);
   if(!eligible&&s.grounded&&tick-lastActualHopTick<=PLAN.gate.cooldownTicks)
    counts.unsafeCooldown++;
   if(eligible){out.pressed.hop=true;lastActualHopTick=tick;
    acted.add(hazard.id);counts.forcedHop++;
    events.push({tick,type:'forced-hop',hazardId:hazard.hazardId,
     id:hazard.id,etaMs:Math.round(hazard.etaMs),dx:Math.round(hazard.dx)});
   }
  }
  if(isLand){const tilt=landingTilt(s);
   if(tilt!==0&&tilt!==out.tilt){out.tilt=tilt;counts.stabilizerTilt++;
    if(events.length<200)events.push({tick,type:'landing-tilt',tilt});
   }
  }
  return out;
 };
 return {pad,events,counts};
}
