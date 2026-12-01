/** Dev-only read-only RunScene/Matter instrumentation.
 * Replays the EXACT same pads: original fixed QA script or frozen 27 weights.
 * Its observer never writes to scene; control and physics must match #554.
 */
import {runPhysicsEpisode} from '../qa-real-physics-runner.mjs';
import {physicsQaPad} from '../qa-real-physics-policy.mjs';
import {makeLinearPadProvider,policyObservation} from './linear27-controller.mjs';
const round=x=>Number.isFinite(x)?Math.round(x*1000)/1000:null;
function snapshot(scene,tick,pad,obs,firstAhead){
 const sled=scene.sled;
 let fatalGround=0,fatalAir=0,nearestGround=null,nearestAir=null;
 for(const list of scene.hazards.values())for(const h of list){
  if(h.hit||h.destroyed||h.isPassable?.(scene.runTimeMs)||
   (h.def.onHit&&h.def.onHit.effect!=='crash'))continue;
  const dx=h.cx-sled.x;
  if(dx<0||dx>=1000)continue;
  const placement=h.def.placement==='air'?'air':'ground';
  const id=h.hid??null;
  const rawEtaMs=1000*dx/Math.max(60,sled.vx);
  if(id!==null){
   const f=firstAhead.get(id)??{id,placement,firstAheadTick:tick,
    firstGroundFeatureTick:null,firstAirAheadTick:null,firstPhysicalTelegraphMs:null};
   if(placement==='ground'&&rawEtaMs<850&&f.firstGroundFeatureTick===null)
    f.firstGroundFeatureTick=tick;
   if(placement==='air'&&f.firstAirAheadTick===null)f.firstAirAheadTick=tick;
   if(Number.isFinite(h.teleAtMs)&&f.firstPhysicalTelegraphMs===null)
    f.firstPhysicalTelegraphMs=round(h.teleAtMs);
   firstAhead.set(id,f);
  }
  const point={id,placement,dx:round(dx),rawEtaMs:round(rawEtaMs),
   hazardId:h.def.id,hit:false};
  if(placement==='air'){
   fatalAir++;if(!nearestAir||dx<nearestAir.dx)nearestAir=point;
  }else{
   fatalGround++;if(!nearestGround||dx<nearestGround.dx)nearestGround=point;
  }
 }
 return {tick,grounded:!!sled.grounded,speedPxS:round(sled.vx),
  slopeDeg:round(sled.groundAngleDeg),angleDeg:round(sled.angleDeg),
  obsHazardNear:round(obs[4]),obsDangerCloser:round(obs[5]),
  rawGround:nearestGround,rawAir:nearestAir,
  fatalGround,fatalAir,hop:!!pad?.pressed?.hop,
  push:!!pad?.push,tilt:pad?.tilt??0};
}
const avg=xs=>xs.length?round(xs.reduce((a,b)=>a+b,0)/xs.length):null;
const reduced=(rows,tick,n)=>{
 const r=rows.filter(x=>tick-x.tick<=n);
 return {samples:r.length,hops:r.filter(x=>x.hop).length,
  groundedHops:r.filter(x=>x.hop&&x.grounded).length,
  pushTicks:r.filter(x=>x.push).length,
  tiltedTicks:r.filter(x=>x.tilt!==0).length,
  groundedTicks:r.filter(x=>x.grounded).length,
  groundFeatureTicks:r.filter(x=>x.obsHazardNear>0).length,
  airAheadTicks:r.filter(x=>x.fatalAir>0).length,
  avgSpeedPxS:avg(r.map(x=>x.speedPxS).filter(Number.isFinite)),
  maxGroundSignal:Math.max(0,...r.map(x=>x.obsHazardNear))};
};
window.__labHazard556=(seed,weights,ticks=7200)=>{
 const rows=[],firstAhead=new Map();
 let lastScene=null,lastHopTick=null;
 const fixed=weights===null?null:makeLinearPadProvider(weights);
 const pad=(scene,tick)=>{
  lastScene=scene;
  const obs=policyObservation(scene);
  const action=fixed?fixed(scene,tick):physicsQaPad('neutral',tick);
  const sample=snapshot(scene,tick,action,obs,firstAhead);
  if(sample.hop&&sample.grounded)lastHopTick=tick;
  rows.push(sample);
  if(rows.length>360)rows.shift();
  return action;
 };
 const r=runPhysicsEpisode({seed,ticks,policy:'neutral',experimentalPad:pad,
  dailyRuleUtcDate:'2026-11-29',stubRender:true});
 const crash=lastScene?.crashInfo??null;
 const direct=crash?.cause==='hazard'?lastScene?._crashHazard:null;
 const target=direct?{
  id:direct.hid??null,hazardId:direct.def?.id??null,
  placement:direct.def?.placement==='air'?'air':'ground',
  teleAtMs:Number.isFinite(direct.teleAtMs)?round(direct.teleAtMs):null,
  firstSeen:firstAhead.get(direct.hid)??null}:null;
 const final=rows.at(-1)??null;
 return {physics:{seed:r.seed,tick:r.tick,crashed:r.crashed,
  distance:r.distance,score:r.score,
  witness:r.checkpoints.at(-1)?.combined??null,
  recorderFailures:r.recorderFailures},
  crash:{cause:crash?.cause??(r.crashed?'unknown':'survived'),
   hazardId:crash?.hazardId??null,target},
  diagnostic:{samplesSeen:rows.length,lastInputTick:final?.tick??null,
   lastHopTick,lastHopAgeTicks:lastHopTick===null?null:r.tick-lastHopTick,
   lastInput:final,preCrash1s:reduced(rows,r.tick,120),
   preCrash3s:reduced(rows,r.tick,360)}};
};
