/** #454 Phase 0 only: disposable 2-output linear policy over actual RunScene.
 * Never a player brain, demonstration data, rank, wallet or model ABI.
 * No simulated physics in this file: all input observations come from the
 * production RunScene's live sled, terrain and hazard state.
 */
export const INPUTS=Object.freeze([
 'bias','grounded','speed','slope','hazardNear','dangerCloser','angleError','spin','airborne',
]);
export const PARAMS=INPUTS.length*3;
const template=(push={},hop={},tilt={})=>{
 const all=[];
 for(const weights of [push,hop,tilt])for(const name of INPUTS)all.push(weights[name]||0);
 return Object.freeze(all);
};
export const BASELINE=template({bias:1},{bias:-2});
// Start with distinct physical actions rather than a fake population of
// threshold-equivalent genomes. Mutants can refine every output weight.
export const STARTERS=Object.freeze([
 BASELINE,
 template({bias:-1},{bias:-2}), // coast
 template({bias:0.5,speed:-3},{bias:-2}), // slow-speed push
 template({bias:1.5,speed:-3},{bias:-2}), // faster-speed push
 template({grounded:2,speed:-1},{bias:-2},{angleError:-4,spin:-3}), // stabilize air
 template({grounded:2,speed:-1},{bias:-0.4,hazardNear:3,dangerCloser:2},{angleError:-4,spin:-3}),
 template({bias:0.2,slope:2,speed:-1},{bias:-0.7,hazardNear:4,dangerCloser:1},{angleError:4,spin:3}),
 template({bias:2,speed:-1},{bias:-0.4,hazardNear:3,dangerCloser:2},{bias:1}),
 template({bias:-1},{bias:-2},{bias:-1}),
]);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function policyObservation(scene){
 const s=scene.sled;
 if(!s||!scene.terrain||!Number.isFinite(s.vx)||!Number.isFinite(s.vy)||
  !Number.isFinite(s.angleDeg)||!Number.isFinite(s.groundAngleDeg))
  throw Error('No finite authoritative RunScene sled/terrain');
 const speed=clamp(s.vx/800,-1,1),slope=clamp(s.groundAngleDeg/35,-1,1);
 let eta=Infinity;
 for(const list of scene.hazards.values())for(const h of list){
  if(h.hit||h.def?.placement==='air'||(h.def?.onHit&&h.def.onHit.effect!=='crash'))continue;
  const dx=h.cx-s.x;
  if(dx>0&&dx<1000){const t=dx/Math.max(60,s.vx)*1000;if(t<eta)eta=t;}
 }
 const angleError=Math.sin((s.angleDeg-s.groundAngleDeg)*Math.PI/180);
 const spin=clamp((s.body?.angularVelocity||0)*25,-1,1);
 return [1,s.grounded?1:-1,speed,slope,
  clamp(1-eta/850,0,1),clamp(1-eta/400,0,1),
  angleError,spin,s.grounded?0:1];
}
export function checkedWeights(input){
 if(!Array.isArray(input)||input.length!==PARAMS||input.some(x=>!Number.isFinite(x)||Math.abs(x)>12))
  throw new TypeError('Bad disposable policy weights');
 return Object.freeze(input.map(x=>Object.is(x,-0)?0:x));
}
export function linearScore(weights,input,offset){
 let out=0;
 for(let i=0;i<INPUTS.length;i++)out+=weights[offset+i]*input[i];
 return out;
}
export function makeLinearPadProvider(weights){
 const w=checkedWeights(weights);
 let lastHop=-Infinity;
 return (scene,tick)=>{
  const obs=policyObservation(scene),s=scene.sled;
  const push=linearScore(w,obs,0)>0;
  // Native pressed.hop is an edge; never repeat a hold across ticks.
  // Use one consistent cooldown for all population members.
  const hop=s.grounded&&(tick-lastHop)>90&&linearScore(w,obs,INPUTS.length)>0;
  if(hop)lastHop=tick;
  const rawTilt=linearScore(w,obs,INPUTS.length*2);
  const tilt=obs.at(-1)>0&&Math.abs(rawTilt)>0.35?(rawTilt>0?1:-1):0;
  return {push,tilt,variableHop:true,noAutoNudge:true,
   pressed:{hop}};
 };
}
export function makePrng(seed){
 let state=2166136261;
 for(const ch of seed){state^=ch.charCodeAt(0);state=Math.imul(state,16777619);}
 return ()=>{state=(state+0x6D2B79F5)|0;let t=Math.imul(state^(state>>>15),1|state);
  t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};
}
export function mutate(weights,rng,sigma=0.7){
 const base=checkedWeights(weights);
 const next=base.map(x=>clamp(x+(rng()+rng()+rng()-1.5)*sigma*2,-12,12));
 return checkedWeights(next);
}
export function fitness(report){
 if(!Number.isFinite(report?.distance)||report.distance<0||typeof report.crashed!=='boolean')
  throw new TypeError('Invalid authoritative fitness result');
 // Penalize crashes, but never reward standing still or looping for score.
 return Math.max(0,report.distance-(report.crashed?Math.min(90,report.distance*0.25):0));
}
export function chooseChampion(candidates,measurements){
 if(candidates.length!==measurements.length||!candidates.length||
  measurements.some(m=>!Array.isArray(m)||!m.length||m.some(x=>!Number.isFinite(x))))
  throw Error('Missing or nonfinite measured candidates');
 return candidates.map((w,i)=>({w,i,fit:measurements[i].reduce((a,b)=>a+b,0)/measurements[i].length}))
  .sort((a,b)=>b.fit-a.fit||a.i-b.i)[0];
}
