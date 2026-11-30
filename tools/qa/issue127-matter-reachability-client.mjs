/** Developer-only #127 real compiled RunScene/Phaser Matter fixed-tick trial.
 * Use production physics and generator; scripted oracle hop is NOT a human
 * reachability/fairness proof, training demo, verified score, or player tape.
 */
import {runPhysicsEpisode} from '../lab/qa-real-physics-runner.mjs';
import {EVT} from '../../src/events.js';
const MAX_TICKS=12000;
const POLICIES=Object.freeze({
 'stock-push':null,
 'oracle-hop-320':320,
 'oracle-hop-200':200,
 'oracle-hop-120':120,
 // Negative values are bounded warning-to-input response times in ms. These
 // controls never trigger from world X; they require the actual scene cue.
 'warn-response-250':-250,
 'warn-response-450':-450,
 // Player reacts after the actual lime GO cue, not the early warning.
 'go-response-150':Object.freeze({cue:'go',ms:150}),
 'go-response-250':Object.freeze({cue:'go',ms:250}),
});
function test({seed,biomeMask,target,ticks,policy}){
 if(typeof seed!=='string'||!seed||seed.length>64||
  !Number.isSafeInteger(biomeMask)||biomeMask<0||biomeMask>2047||
  !Number.isSafeInteger(ticks)||ticks<1||ticks>MAX_TICKS||
  !Object.hasOwn(POLICIES,policy)||
  !target||typeof target.id!=='string'||!Number.isSafeInteger(target.chunk)||
  target.chunk<0||target.chunk>128||!Number.isFinite(target.x)||target.x<0||
  !Number.isFinite(target.clearancePx)||target.clearancePx<30||target.clearancePx>500)
  throw TypeError('ISSUE127_INVALID_BOUNDED_TRIAL');
 const leadPx=POLICIES[policy];
 let sceneRef=null,hopped=false,maxX=-Infinity,clearedAtTick=null,
  seenTarget=null,shieldedAtCrossing=false,boostedAtCrossing=false,
  everProtected=false,events=[],lastTick=0,lastX=null,firstAirborneTick=null,
  warningSeenTick=null,goCueSeenTick=null,firstWarningMs=null,
  responseScheduledTick=null,responseUnableToHop=false;
 const hops=[];
 const pad=(scene,tick)=>{
  if(!sceneRef){
   sceneRef=scene;
   scene.game.events.on(EVT.CRASH,e=>{
    if(e.fatal)events.push({tick:scene.simClock.tick,cause:e.cause,
     hazardId:e.hazardId??null,x:e.x,negated:e.negated});
   });
   scene.game.events.on(EVT.POWERUP_COLLECTED,e=>{
    events.push({tick:scene.simClock.tick,type:'pickup',id:e.id});
   });
  }
  const sled=scene.sled;
  const x=sled.x;
  lastTick=tick;lastX=x;
  if(hopped&&firstAirborneTick===null&&!sled.grounded)firstAirborneTick=tick;
  if(x>maxX)maxX=x;
  if(scene.shieldCharges>0||sled.invulnerableMs>0||scene.boostMs>0)everProtected=true;
  const active=scene.hazards?.get(target.chunk)?.find(h=>
   h.def?.id===target.id&&Math.abs(h.spawn?.x-target.x)<.01);
  // The signal is observed from the PREVIOUS completed simTick, like a
  // player's controller polling before the next tick. First warning is the
  // actual tracker event, not an oracle distance-to-hazard threshold.
  if(active){
   const sourceWarnMs=scene.teleTracker?.firstWarnMs(active);
   if(warningSeenTick===null&&Number.isFinite(sourceWarnMs)){
    warningSeenTick=tick;firstWarningMs=sourceWarnMs;
    if(leadPx<0)responseScheduledTick=tick+Math.ceil(-leadPx*120/1000);
   }
   if(goCueSeenTick===null&&scene._teleMarks?.some(m=>
    m.ref?.hid===active.hid&&m.state==='go')){
    goCueSeenTick=tick;
    if(leadPx?.cue==='go')responseScheduledTick=tick+Math.ceil(leadPx.ms*120/1000);
   }
  }
  if(active&&!seenTarget){
   seenTarget={id:active.def.id,chunk:target.chunk,spawnX:active.spawn.x,
    spawnY:active.spawn.y,centerX:active.cx,centerY:active.cy};
  }
  if(clearedAtTick===null&&sled.body?.bounds?.min?.x>target.x+target.clearancePx){
   clearedAtTick=tick-1;
   shieldedAtCrossing=Boolean(scene.shieldCharges>0||sled.invulnerableMs>0);
   boostedAtCrossing=Boolean(scene.boostMs>0);
  }
  let hop=false;
  if((leadPx<0||leadPx?.cue==='go')&&tick===responseScheduledTick){
   // No magical retries: an airborne or interrupted player cannot hop at
   // the intended response tick, even if the later world-X would suit us.
   hopped=true;responseUnableToHop=!sled.grounded;
   if(!responseUnableToHop){
    hop=true;hops.push({tick,atX:x,
     signal:leadPx?.cue==='go'?'ground-telegraph-go':'ground-telegraph-warn',
     reactionMs:leadPx?.cue==='go'?leadPx.ms:-leadPx,grounded:true});
   }
  }else if(leadPx!==null&&leadPx>=0&&!hopped&&sled.grounded&&
   x>=target.x-leadPx&&x<target.x){
   hopped=true;hop=true;
   hops.push({tick,atX:x,leadPx:target.x-x,grounded:sled.grounded});
  }
  return {push:true,tilt:0,variableHop:true,noAutoNudge:true,
   pressed:{hop}};
 };
 const raw=runPhysicsEpisode({seed,biomeMask,ticks,policy:'neutral',
  experimentalPad:pad,stubRender:true,dailyRuleUtcDate:'2026-11-29'});
 return {seed,biomeMask,ticksRequested:ticks,policy,target,
  realEngine:'production-RunScene-PhaserMatter-120Hz',
  tick:raw.tick,crashed:raw.crashed,crashInfo:sceneRef?.crashInfo??null,
  score:raw.score,distanceM:raw.distance,initialX:sceneRef?.startX??null,
  endX:sceneRef?.sled?.x??lastX,maxX,
  observedTarget:seenTarget,clearanceTick:clearedAtTick,
  shieldedAtCrossing,boostedAtCrossing,everProtected,
  hops,firstAirborneTick,events,
  reactionEvidence:{warningSeenTick,firstWarningMs,goCueSeenTick,
   responseScheduledTick,responseUnableToHop,
   signalDerivedFromActualTracker:true,
   idealOracleDisabled:leadPx<0||leadPx?.cue==='go'},
  checkpoints:raw.checkpoints.map(p=>({tick:p.tick,combined:p.combined})),
  recorderFailures:raw.recorderFailures};
}
window.__issue127RealTrial=test;
