/** Disposable Phase-0 candidate sensor/action hook. NOT a model ABI.
 * The policy reads real RunScene/Matter state; it never modifies the world.
 * No generated run is labeled a human demonstration or fed to imitation.
 */
const clamp=(x,low=-1,high=1)=>Math.max(low,Math.min(high,x));
export const OBSERVATION_VERSION='spike-obs-1';
export const WEIGHT_COUNT=6;

export function observe(scene){
 const sled=scene.sled;
 let target=null,dx=Infinity;
 for(const list of scene.hazards?.values?.()??[]){
  for(const h of list){
   if(h.hit||h.destroyed||h.def?.placement==='air'||
    h.def?.onHit?.effect && h.def.onHit.effect!=='crash')continue;
   const distance=h.cx-sled.x;
   if(distance>0&&distance<dx){dx=distance;target=h;}
  }
 }
 const speed=Math.max(60,sled.vx||0);
 const leadMs=target?1000*dx/speed:10000;
 const slope=sled.groundAngleDeg||0;
 return {
  targetId:target?.hid??null,
  leadMs,grounded:!!sled.grounded,
  // Feature ranges bounded and dimensionless; no frame/render-only fields.
  features:Object.freeze([
   1,
   clamp((500-leadMs)/500),
   clamp((750-leadMs)/750),
   clamp((speed-300)/500),
   clamp(slope/50),
   clamp((sled.y-scene.terrain.heightAt(sled.x))/100),
  ]),
 };
}

/** A small linear threshold policy, deliberately not called a trained brain.
 * Decision cadence is explicit; edge-triggered hop cannot autorepeat.
 */
export function linearController(weights,{hz=30}={}){
 if(!Array.isArray(weights)||weights.length!==WEIGHT_COUNT||
  !weights.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=32)||
  ![15,30,60].includes(hz))throw new TypeError('Invalid Phase 0 policy');
 const every=120/hz;
 let lastFired=null,cachedTarget=null,cachedWant=false,decisions=0,hops=0;
 const controller=(scene,tick)=>{
  const view=observe(scene);
  if(tick%every===1||tick===1){
   cachedTarget=view.targetId;
   cachedWant=view.targetId!==null&&view.leadMs<1600&&
    view.features.reduce((sum,v,i)=>sum+v*weights[i],0)>0;
   decisions++;
  }
  const fire=!!(cachedTarget&&cachedWant&&view.grounded&&lastFired!==cachedTarget&&
   view.targetId===cachedTarget);
  if(fire){lastFired=cachedTarget;hops++;}
  return {push:true,noAutoNudge:true,variableHop:true,
   pressed:{hop:fire},hop:fire,tilt:0,heli:0};
 };
 controller.stats=()=>({decisions,hops});
 return controller;
}
export function neverHop(){const p=()=>({push:true,noAutoNudge:true,
 variableHop:true,pressed:{hop:false},tilt:0,heli:0});
 p.stats=()=>({decisions:0,hops:0});return p;}
