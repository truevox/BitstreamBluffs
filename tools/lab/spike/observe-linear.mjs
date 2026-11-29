/** DISPOSABLE Phase-0 observation candidate, NOT a model/observation ABI.
 * Only scene-visible, bounded near-field real RunScene state. No future seed,
 * terrain generator, replay state, score, or hidden lookahead in policy input.
 */
export const SPIKE_OBS_NAMES=Object.freeze([
 'forward-vx','vertical-vy','grounded','slope-sin','sled-angle-sin',
 'angular-speed','height-above-local-terrain','visible-ground-hazard-proximity',
 'previous-hop','bias',
]);
export const SPIKE_OBS_COUNT=SPIKE_OBS_NAMES.length;
const clip=x=>Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0;
const n=x=>Number.isFinite(x)?x:0;
const RAD=Math.PI/180;
/** Deliberately excludes seed/terrain future and any reward; provisional only. */
export function observeSceneForSpike(scene,previousHop=false){
 const sled=scene?.sled,terrain=scene?.terrain;
 if(!sled||!terrain||!Number.isFinite(sled.x)||!Number.isFinite(sled.y))
  throw new TypeError('SPIKE_OBSERVATION_UNAVAILABLE');
 const slope=terrain.slopeDegAt(sled.x),height=terrain.heightAt(sled.x)-sled.y;
 let nearest=Infinity;
 // Loaded hazards are NOT automatically player visible. Restrict to a small
 // 0..220 px forward field for this exploratory sensor, not global chunks.
 if(scene.hazards?.values)for(const group of scene.hazards.values()){
  for(const h of group||[]){
   if(h.hit||h.def?.placement==='air'||
    (h.def?.onHit&&h.def.onHit.effect!=='crash'))continue;
   const dx=h.cx-sled.x;
   if(Number.isFinite(dx)&&dx>=0&&dx<=220)nearest=Math.min(nearest,dx);
  }
 }
 const w=n(sled.body?.angularVelocity);
 const features=[clip(n(sled.vx)/1100),clip(n(sled.vy)/900),sled.grounded?1:-1,
  clip(Math.sin(n(slope)*RAD)),clip(Math.sin((n(sled.angleDeg)-n(slope))*RAD)),
  clip(w*8),clip(height/180),Number.isFinite(nearest)?clip(1-nearest/220):0,
  previousHop?1:-1,1];
 if(features.length!==SPIKE_OBS_COUNT||features.some(x=>!Number.isFinite(x)||x>1||x< -1))
  throw new TypeError('SPIKE_OBSERVATION_INVALID');
 return Object.freeze(features);
}
const safePolicy=p=>Array.isArray(p?.weights)&&p.weights.length===2*SPIKE_OBS_COUNT&&
 p.weights.every(w=>typeof w==='number'&&Number.isFinite(w)&&w>=-8&&w<=8);
export function validateSpikePolicy(policy){
 if(!safePolicy(policy))throw new TypeError('SPIKE_INVALID_LINEAR_POLICY');
 return policy;
}
function dot(w,offset,obs){
 let acc=0;
 for(let i=0;i<obs.length;i++)acc+=w[offset+i]*obs[i];
 return clip(acc/4);
}
/** Fixed-topology small linear controller. 15Hz decisions, 120Hz sim ticks.
 * Held/pressed edges are explicit; no code or arbitrary user input executed.
 */
export function createSpikeController(policy,{cadenceTicks=8}={}){
 validateSpikePolicy(policy);
 if(![2,4,8].includes(cadenceTicks))throw new TypeError('SPIKE_INVALID_CADENCE');
 let holdHop=false,lastHop=-10000,lastDecision=null;
 const debug={nearHazardTicks:0,groundedNearTicks:0,maxNearHazard:0,maxHopLogit:-99,maxHopLogitNear:-99};
 const controller=(scene,tick)=>{
  if(!Number.isSafeInteger(tick)||tick<1)throw new TypeError('SPIKE_BAD_TICK');
  const obs=observeSceneForSpike(scene,holdHop);
  debug.maxNearHazard=Math.max(debug.maxNearHazard,obs[7]);
  if(obs[7]>0.15){debug.nearHazardTicks++;
   if(scene.sled.grounded)debug.groundedNearTicks++;}
  if(tick%cadenceTicks===1||!lastDecision){
   const hopLogit=dot(policy.weights,0,obs);
   const tiltLogit=dot(policy.weights,SPIKE_OBS_COUNT,obs);
   lastDecision={hopLogit,tiltLogit};
   debug.maxHopLogit=Math.max(debug.maxHopLogit,hopLogit);
  }
  const closeHazard=obs[7]>0.15;
  if(closeHazard)debug.maxHopLogitNear=Math.max(debug.maxHopLogitNear,lastDecision.hopLogit);
  const wantHop=closeHazard&&scene.sled.grounded&&
   lastDecision.hopLogit> -0.20&&tick-lastHop>=90;
  // One-tick edge, then explicit release; no retrigger while held.
  const pressHop=wantHop&&!holdHop;
  if(pressHop)lastHop=tick;
  holdHop=pressHop;
  const tilt=scene.sled.grounded?0:(lastDecision.tiltLogit>0.40?1:
   lastDecision.tiltLogit< -0.40?-1:0);
  return {push:true,tilt,hop:pressHop,pressed:{hop:pressHop},
   variableHop:true,noAutoNudge:true,lastSource:'keyboard'};
 };
 controller.debug=debug;
 return controller;
}
/** Splitmix-inspired integer mixer, no Math.random, no Date/clock. */
export function spikeSeed(value){
 let h=2166136261;
 for(const ch of String(value)){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}
 return h>>>0;
}
export function spikeRng(seed){
 let a=spikeSeed(seed);
 return ()=>{
  a=(a+0x6D2B79F5)|0;
  let t=Math.imul(a^(a>>>15),1|a);
  t^=t+Math.imul(t^(t>>>7),61|t);
  return ((t^(t>>>14))>>>0)/4294967296;
 };
}
export function randomSpikePolicy(rng){
 const weights=Array.from({length:2*SPIKE_OBS_COUNT},()=>Math.round((rng()*2-1)*10000)/10000);
 return {kind:'DISPOSABLE_LINEAR_SPIKE',weights};
}
export function mutateSpikePolicy(parent,rng,{scale=0.65}={}){
 validateSpikePolicy(parent);
 if(!Number.isFinite(scale)||scale<=0||scale>2)throw new TypeError('SPIKE_BAD_MUTATION_SCALE');
 return {kind:'DISPOSABLE_LINEAR_SPIKE',weights:parent.weights.map(w=>
  Math.round(Math.max(-8,Math.min(8,w+(rng()*2-1)*scale))*10000)/10000)};
}
