/** Experimental #24 phase-0 bake-off, not a production brain/model ABI.
 * The controller and optimizer deliberately run only through the real
 * Phaser/Matter `runPhysicsEpisode` QA hook. No human-demonstration training.
 */
import {linearController,observe} from './controller.mjs';
export const BAKEOFF_ALGORITHMS=Object.freeze(['random-linear','elitist-linear','diagonal-es-linear','elitist-mlp']);
export const BAKEOFF_MLP_SHAPE=Object.freeze([6,4,1]);
const MLP_WEIGHTS=6*4+4+4+1;
const LINEAR_WEIGHTS=6;
const REFERENCE=Object.freeze([-1.1,1,1,0,0,0]);
const toFinite=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=32;
const rounded=x=>Math.round(x*1000)/1000;
const mean=xs=>rounded(xs.reduce((s,x)=>s+x,0)/xs.length);
const validSeed=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{3,64}$/.test(s);
export function bakeoffPlan({runSeed,trainingSeeds,heldoutSeeds,generations=2,
 population=6,coursesPerGeneration=2,ticks=2400,hz=30}={}){
 if(!validSeed(runSeed)||!Array.isArray(trainingSeeds)||
  trainingSeeds.length<generations*coursesPerGeneration||trainingSeeds.length>30||
  !trainingSeeds.every(validSeed)||new Set(trainingSeeds).size!==trainingSeeds.length||
  !Array.isArray(heldoutSeeds)||heldoutSeeds.length<4||heldoutSeeds.length>30||
  !heldoutSeeds.every(validSeed)||new Set(heldoutSeeds).size!==heldoutSeeds.length||
  heldoutSeeds.some(x=>trainingSeeds.includes(x))||
  !Number.isSafeInteger(generations)||generations<2||generations>4||
  !Number.isSafeInteger(population)||population<4||population>10||
  !Number.isSafeInteger(coursesPerGeneration)||coursesPerGeneration<2||coursesPerGeneration>4||
  !Number.isSafeInteger(ticks)||ticks<600||ticks>3600||
  ![15,30,60].includes(hz)||generations*population*coursesPerGeneration>120)
  throw new TypeError('BAKEOFF_INVALID_PLAN');
 return Object.freeze({runSeed,trainingSeeds:Object.freeze([...trainingSeeds]),
  heldoutSeeds:Object.freeze([...heldoutSeeds]),generations,population,
  coursesPerGeneration,ticks,hz});
}
export function rngFor(label){
 let x=2166136261>>>0;
 for(let i=0;i<String(label).length;i++){
  x^=String(label).charCodeAt(i);x=Math.imul(x,16777619)>>>0;
 }
 return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
}
function gaussian(rng){
 const u=Math.max(0.00000001,rng()),v=rng();
 return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);
}
function clampWeight(x){return rounded(Math.max(-8,Math.min(8,x)));}
function randomWeights(rng,n){return Array.from({length:n},()=>clampWeight(gaussian(rng)));}
function mutation(parent,rng,scale){
 return parent.map(x=>clampWeight(x+gaussian(rng)*scale));
}
export function validateBakeoffPolicy(policy){
 const expected=policy?.family==='mlp'?MLP_WEIGHTS:
  policy?.family==='linear'?LINEAR_WEIGHTS:0;
 if(!expected||!Array.isArray(policy?.weights)||policy.weights.length!==expected||
  !policy.weights.every(toFinite))throw new TypeError('BAKEOFF_INVALID_POLICY');
 return policy;
}
/** MLP uses exactly the same six real RunScene sensor features, action API,
 * decision cadence and hazard-target trigger as all linear algorithms.
 * 6 -> 4 tanh -> 1 bounded logit, with no hidden input/score/seed leakage.
 */
export function createBakeoffController(policy,{hz=30}={}){
 validateBakeoffPolicy(policy);
 if(![15,30,60].includes(hz))throw new TypeError('BAKEOFF_BAD_CADENCE');
 if(policy.family==='linear')return linearController(policy.weights,{hz});
 const weights=policy.weights;
 const activation=(scene)=>{
  const features=observe(scene).features;
  const hidden=[];
  for(let h=0;h<4;h++){
   let sum=weights[24+h];
   for(let i=0;i<6;i++)sum+=features[i]*weights[h*6+i];
   hidden.push(Math.tanh(sum));
  }
  let out=weights[32];
  for(let h=0;h<4;h++)out+=hidden[h]*weights[28+h];
  return Math.tanh(out);
 };
 let lastFired=null,cachedTarget=null,want=false,decisions=0,hops=0;
 const ctrl=(scene,tick)=>{
  const view=observe(scene);
  if(tick%(120/hz)===1){
   cachedTarget=view.targetId;
   want=view.targetId!==null&&view.leadMs<1600&&activation(scene)>0;
   decisions++;
  }
  const press=!!(cachedTarget&&want&&view.grounded&&lastFired!==cachedTarget&&
   view.targetId===cachedTarget);
  if(press){lastFired=cachedTarget;hops++;}
  return {push:true,noAutoNudge:true,variableHop:true,
   pressed:{hop:press},hop:press,tilt:0,heli:0};
 };
 ctrl.stats=()=>({decisions,hops});
 return ctrl;
}
function newState(name){
 if(!BAKEOFF_ALGORITHMS.includes(name))throw new TypeError('BAKEOFF_BAD_ALGORITHM');
 return {name,best:null,mean:REFERENCE.slice(),sigma:Array(LINEAR_WEIGHTS).fill(.8)};
}
export function candidatePool(name,state,{runSeed,generation,population}){
 if(state.name!==name||!BAKEOFF_ALGORITHMS.includes(name)||
  !Number.isInteger(generation)||generation<0||!Number.isInteger(population)||
  population<4||population>10)throw new TypeError('BAKEOFF_BAD_POOL');
 const rng=rngFor(runSeed+':'+name+':gen:'+generation);
 const result=[];
 for(let i=0;i<population;i++){
  let family='linear',weights;
  if(name==='random-linear')weights=randomWeights(rng,LINEAR_WEIGHTS);
  else if(name==='elitist-linear'){
   if(generation===0&&i===0)weights=REFERENCE.slice();
   else if(i===0&&state.best)weights=state.best.weights.slice();
   else weights=mutation(state.best?.weights??REFERENCE,rng,generation===0?.8:.5);
  }else if(name==='diagonal-es-linear'){
   weights=state.mean.map((mu,k)=>clampWeight(mu+gaussian(rng)*state.sigma[k]));
  }else{
   family='mlp';
   if(generation>0&&i===0&&state.best)weights=state.best.weights.slice();
   else weights=state.best?mutation(state.best.weights,rng,.5):randomWeights(rng,MLP_WEIGHTS);
  }
  result.push(Object.freeze({family,weights:Object.freeze(weights)}));
 }
 return Object.freeze(result);
}
export function nextState(state,ranked){
 if(!Array.isArray(ranked)||!ranked.length||
  ranked.some((r,i)=>!Number.isFinite(r.meanDistanceM)||
   !Number.isInteger(r.index)||!r.policy)||
  new Set(ranked.map(r=>r.index)).size!==ranked.length)
  throw new TypeError('BAKEOFF_INVALID_TRAINING_RESULTS');
 const ordered=ranked.slice().sort((a,b)=>b.meanDistanceM-a.meanDistanceM||a.index-b.index);
 const first=ordered[0];
 const next={...state,best:first.policy};
 if(state.name==='diagonal-es-linear'){
  const top=ordered.slice(0,Math.max(2,Math.ceil(ordered.length/3)));
  next.mean=state.mean.map((_,i)=>mean(top.map(r=>r.policy.weights[i])));
  next.sigma=state.sigma.map((_,i)=>{
   const vals=top.map(r=>r.policy.weights[i]);
   const mu=next.mean[i];
   const sigma=Math.sqrt(vals.reduce((sum,v)=>sum+(v-mu)*(v-mu),0)/vals.length);
   return Math.max(.08,Math.min(1.5,rounded(sigma)));
  });
 }
 return next;
}
const trialResult=(r,seed,ticks)=>{
 if(r?.seed!==seed||!Number.isInteger(r.tick)||r.tick<0||r.tick>ticks||
  typeof r.distance!=='number'||!Number.isFinite(r.distance)||r.distance<0||
  typeof r.crashed!=='boolean'||!Number.isInteger(r.hops)||r.hops<0||r.hops>ticks)
  throw new Error('BAKEOFF_INVALID_REAL_PHYSICS_RESULT');
 return Object.freeze({seed,distanceM:rounded(r.distance),crashed:r.crashed,
  ticks:r.tick,hops:r.hops});
};
export async function runAlgorithmBakeoff(plan,runEpisode){
 plan=bakeoffPlan(plan);
 if(typeof runEpisode!=='function')throw new TypeError('BAKEOFF_MISSING_REAL_RUNNER');
 const states=new Map(BAKEOFF_ALGORITHMS.map(name=>[name,newState(name)]));
 const training=[];
 const counts=new Map(BAKEOFF_ALGORITHMS.map(name=>[name,{episodes:0,actualTicks:0}]));
 const evaluate=async(policy,seeds,algorithm,phase)=>{
  const rows=[];
  for(const seed of seeds){
   const original=await runEpisode({seed,policy,ticks:plan.ticks,hz:plan.hz});
   const row=trialResult(original,seed,plan.ticks);
   rows.push(row);
   if(counts.has(algorithm)&&phase==='training'){
    const c=counts.get(algorithm);c.episodes++;c.actualTicks+=row.ticks;
   }
  }
  return Object.freeze({rows,meanDistanceM:mean(rows.map(r=>r.distanceM)),
   crashes:rows.filter(r=>r.crashed).length,hops:rows.reduce((n,r)=>n+r.hops,0)});
 };
 for(let gen=0;gen<plan.generations;gen++){
  const seeds=plan.trainingSeeds.slice(gen*plan.coursesPerGeneration,
   (gen+1)*plan.coursesPerGeneration);
  for(const name of BAKEOFF_ALGORITHMS){
   const state=states.get(name),pool=candidatePool(name,state,{
    runSeed:plan.runSeed,generation:gen,population:plan.population});
   const ranked=[];
   for(let index=0;index<pool.length;index++){
    const fitness=await evaluate(pool[index],seeds,name,'training');
    ranked.push(Object.freeze({index,policy:pool[index],...fitness}));
   }
   const selected=nextState(state,ranked);
   states.set(name,selected);
   training.push(Object.freeze({name,generation:gen,seeds,
    candidateMeans:ranked.map(x=>x.meanDistanceM),
    candidates:ranked.map(({index,policy,meanDistanceM,rows,crashes,hops})=>
     Object.freeze({index,policy,meanDistanceM,rows,crashes,hops})),
    winnerIndex:ranked.slice().sort((a,b)=>b.meanDistanceM-a.meanDistanceM||a.index-b.index)[0].index}));
  }
 }
 // Frozen after training; no heldout result enters any optimizer's state.
 const finalModels=BAKEOFF_ALGORITHMS.map(name=>({name,policy:states.get(name).best}));
 const anchorPolicy={family:'linear',weights:REFERENCE.slice()};
 const reference=await evaluate(anchorPolicy,plan.heldoutSeeds,'anchor','heldout');
 const noHop=await evaluate(null,plan.heldoutSeeds,'no-hop','heldout');
 const heldout=[];
 for(const {name,policy} of finalModels){
  const measured=await evaluate(policy,plan.heldoutSeeds,name,'heldout');
  const changeM=rounded(measured.meanDistanceM-reference.meanDistanceM);
  const displayThresholdM=rounded(Math.max(10,Math.abs(reference.meanDistanceM)*.05));
  const verdict=changeM>=displayThresholdM?'exploratory-gain-not-validated':
   changeM<=-displayThresholdM?'observed-regression':
   'inconclusive-no-credible-generalization';
  heldout.push({name,policy,measured,changeM,displayThresholdM,verdict});
 }
 return Object.freeze({kind:'DISPOSABLE_PHASE0_ALGORITHM_BAKEOFF',plan,training,
  reference,noHop,heldout,
  trainingCost:BAKEOFF_ALGORITHMS.map(name=>({name,...counts.get(name),
   plannedEpisodeCap:plan.generations*plan.population*plan.coursesPerGeneration,
   maxScheduledTicks:plan.generations*plan.population*plan.coursesPerGeneration*plan.ticks})),
  fairness:{identicalTrainingSeeds:true,identicalEpisodeCounts:true,
   equalScheduledTickCaps:true,
   equalActualTicks:new Set([...counts.values()].map(x=>x.actualTicks)).size===1,
   modelsWarmStartedDifferently:true,
   note:'Early crashes consume fewer actual Matter ticks; equal requested work cap is not equal executed physics-step budget. Linear elitist/diagonal ES start from a hand-selected reference; random and MLP do not.'},
  phase0GateMet:false,progressionGranted:false,modelAbiLocked:false,
  noClaimOfChromebookPerformance:true,noClaimOf30SeedReliability:true});
}
