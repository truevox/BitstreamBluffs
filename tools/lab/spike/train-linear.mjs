/** DISPOSABLE PHASE 0. True physics fitness; not a deployed neural brain.
 * Policies never train from AI-generated demonstration tapes or future seeds.
 * Phase-0 contract is intentionally NOT a stable model ABI.
 */
import {createSpikeController,mutateSpikePolicy,randomSpikePolicy,spikeRng,
 validateSpikePolicy} from './observe-linear.mjs';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
const validSeed=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{2,63}$/.test(s);
const rounded=n=>Math.round(n*1000)/1000;
const mean=rows=>rounded(rows.reduce((sum,r)=>sum+r.fitness,0)/rows.length);
const rawDistance=(report,ticks)=>{
 if(!report||!Number.isFinite(report.distance)||report.distance<0||
  !Number.isInteger(report.tick)||report.tick<0||report.tick>ticks||
  typeof report.crashed!=='boolean')throw new Error('SPIKE_INVALID_REAL_PHYSICS_REPORT');
 return rounded(report.distance);
};
export function checkSpikePlan({runSeed,trainingSeeds,heldoutSeeds,generations=3,
 population=5,courseCount=2,ticks=1200,cadenceTicks=8}={}){
 if(!validSeed(runSeed)||!Array.isArray(trainingSeeds)||trainingSeeds.length<4||trainingSeeds.length>24||
  trainingSeeds.some(s=>!validSeed(s))||new Set(trainingSeeds).size!==trainingSeeds.length||
  !Array.isArray(heldoutSeeds)||heldoutSeeds.length<3||heldoutSeeds.length>30||
  heldoutSeeds.some(s=>!validSeed(s)||trainingSeeds.includes(s))||
  new Set(heldoutSeeds).size!==heldoutSeeds.length||
  !Number.isInteger(generations)||generations<2||generations>5||
  !Number.isInteger(population)||population<3||population>10||
  !Number.isInteger(courseCount)||courseCount<2||courseCount>trainingSeeds.length||
  !Number.isInteger(ticks)||ticks<360||ticks>3600||
  ![2,4,8].includes(cadenceTicks)||generations*population*courseCount>140)
  throw new TypeError('SPIKE_INVALID_EXPERIMENT_PLAN');
 return Object.freeze({runSeed,trainingSeeds:Object.freeze([...trainingSeeds]),
  heldoutSeeds:Object.freeze([...heldoutSeeds]),generations,population,
  courseCount,ticks,cadenceTicks});
}
export function createRealSpikeRunner(runPhysicsEpisode){
 if(typeof runPhysicsEpisode!=='function')throw new TypeError('missing actual Phaser/Matter runner');
 return async({seed,policy,ticks,cadenceTicks,traceEvery=0})=>{
  validateSpikePolicy(policy);
  const report=await runPhysicsEpisode({seed,policy:'spike',ticks,
   experimentalPad:createSpikeController(policy,{cadenceTicks}),
   experimentalTraceEvery:traceEvery,stubRender:true});
  return report;
 };
}
const scoreReport=(raw,ticks)=>{
 const distanceM=rawDistance(raw,ticks);
 // Phase-0 candidate fitness: actual progress, slight crash penalty; an idle
 // rider never earns survival points or fabricated learning rewards.
 return Object.freeze({seed:raw.seed,ticks:raw.tick,distanceM,
  crashed:raw.crashed,fitness:rounded(distanceM-(raw.crashed?10:0)),
  fingerprint:raw.checkpoints?.at(-1)?.combined??null,
  inputs:raw.experimentalInputs??null,sensor:raw.experimentalSensor??null});
};
export async function trainLinearSpike(plan,runEpisode){
 plan=checkSpikePlan(plan);
 if(typeof runEpisode!=='function')throw new TypeError('SPIKE_RUNNER_REQUIRED');
 const started=Date.now();let completedPhysicsSteps=0,episodes=0;
 const history=[];
 let champion=null,initialChampion=null;
 for(let gen=0;gen<plan.generations;gen++){
  // Counter-based seeding: rerunning generation N does not consume RNG state
  // from generation N-1. Every candidate sees the exact SAME course cohort.
  const rng=spikeRng(`${plan.runSeed}:generation:${gen}`);
  const population=[];
  for(let i=0;i<plan.population;i++){
   const policy=gen===0||i===plan.population-1?randomSpikePolicy(rng):
    i===0?champion.policy:mutateSpikePolicy(champion.policy,rng,
     {scale:0.8/(gen+1)});
   population.push(policy);
  }
  const seeds=Array.from({length:plan.courseCount},(_,i)=>
   plan.trainingSeeds[(gen*plan.courseCount+i)%plan.trainingSeeds.length]);
  const rows=[];
  for(let i=0;i<population.length;i++){
   const policy=population[i],trials=[];
   for(const seed of seeds){
    const report=await runEpisode({seed,policy,ticks:plan.ticks,cadenceTicks:plan.cadenceTicks});
    if(report.seed!==seed)throw new Error('SPIKE_SEED_MISMATCH');
    const observed=scoreReport(report,plan.ticks);
    completedPhysicsSteps+=observed.ticks;episodes++;
    trials.push(observed);
   }
   rows.push(Object.freeze({index:i,policy,meanFitness:mean(trials),trials}));
  }
  rows.sort((a,b)=>b.meanFitness-a.meanFitness||a.index-b.index);
  champion=rows[0];
  if(gen===0)initialChampion=champion;
  history.push(Object.freeze({generation:gen,seeds,winnerIndex:champion.index,
   meanFitness:champion.meanFitness,rows}));
 }
 // Train is complete: ONLY NOW reveal held-out courses, never used by RNG,
 // candidate creation, parent selection, or mutation.
 const evaluate=async(candidate,role)=>{
  const rows=[];
  for(const seed of plan.heldoutSeeds){
   const report=await runEpisode({seed,policy:candidate.policy,ticks:plan.ticks,
    cadenceTicks:plan.cadenceTicks,traceEvery:seed===plan.heldoutSeeds[0]?24:0});
   if(report.seed!==seed)throw new Error('SPIKE_SEED_MISMATCH');
   const observed=scoreReport(report,plan.ticks);
   episodes++;completedPhysicsSteps+=observed.ticks;
   rows.push({...observed,trace:seed===plan.heldoutSeeds[0]?
    report.experimentalTrace??[]:undefined});
  }
  return Object.freeze({role,meanFitness:mean(rows),rows});
 };
 const first=await evaluate(initialChampion,'initial-champion');
 const final=await evaluate(champion,'final-champion');
 const heldoutChange=rounded(final.meanFitness-first.meanFitness);
 const threshold=rounded(Math.max(5,Math.abs(first.meanFitness)*0.02));
 const verdict=heldoutChange>=threshold?'exploratory-heldout-gain':
  heldoutChange<=-threshold?'heldout-regression':
  'inconclusive-no-credible-generalization';
 return Object.freeze({kind:'DISPOSABLE_PHASE0_REAL_GAME_SPIKE',
  simRevision:SIM_REVISION,plan,generations:history,initialPolicy:initialChampion.policy,
  championPolicy:champion.policy,heldout:{initial:first,final,change:heldoutChange,
   visibilityThreshold:threshold,verdict},completedPhysicsSteps,episodes,
  wallMs:Date.now()-started,
  guarantees:{runScenePhysics:true,trainingAndHeldoutDistinct:true,
   frozenChampionBeforeHeldout:true,aiGeneratedDemonstrationsUsed:false,
   simRevisionStable:true,modelAbiLocked:false,playerRewards:false,
   noClaimOfPlayerVisibleTraining:true,playtestAcceptancePassed:false}});
}
