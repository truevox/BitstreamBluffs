/** Disposable #454 reliability study. Never a player brain or a model ABI. */
import {BASELINE, STARTERS, checkedWeights, makePrng, mutate, fitness, chooseChampion} from './linear27-controller.mjs';
const safe=s=>typeof s==='string'&&/^[a-zA-Z][a-zA-Z0-9-]{6,64}$/.test(s);
const avg=a=>a.reduce((s,n)=>s+n,0)/a.length;
const round=n=>Math.round(n*1000)/1000;
const pct=(a,p)=>{const s=[...a].sort((x,y)=>x-y),i=(s.length-1)*p,low=Math.floor(i),high=Math.ceil(i);return s[low]+(s[high]-s[low])*(i-low);};
export function reliabilityPlan({runSeed,populations=30,generations=2,
 populationSize=6,trainingCourses=3,heldoutCourses=6,ticks=1200}={}){
 const total=populations*(generations*populationSize*trainingCourses+3*heldoutCourses);
 if(!safe(runSeed)||!Number.isSafeInteger(populations)||populations<2||populations>30||
  !Number.isSafeInteger(generations)||generations<2||generations>4||
  !Number.isSafeInteger(populationSize)||populationSize<4||populationSize>12||
  !Number.isSafeInteger(trainingCourses)||trainingCourses<2||trainingCourses>8||
  !Number.isSafeInteger(heldoutCourses)||heldoutCourses<4||heldoutCourses>12||
  !Number.isSafeInteger(ticks)||ticks<600||ticks>3600||total>2600)
  throw new TypeError('PHASE0_RELIABILITY_INVALID_PLAN');
 return Object.freeze({runSeed,populations,generations,populationSize,trainingCourses,
  heldoutCourses,ticks,totalScheduledEpisodes:total,maxScheduledPhysicsTicks:total*ticks});
}
export function populationCourseIds(plan,idx){
 if(!Number.isInteger(idx)||idx<0||idx>=plan.populations)throw new TypeError('PHASE0_BAD_POPULATION_INDEX');
 const stem=`${plan.runSeed}-p${String(idx).padStart(2,'0')}`;
 const train=Array.from({length:plan.generations},(_,g)=>Array.from(
  {length:plan.trainingCourses},(_,i)=>`${stem}-g${g}-train-${i}`));
 const heldout=Array.from({length:plan.heldoutCourses},(_,i)=>`${stem}-blind-${i}`);
 const flat=[...train.flat(),...heldout];
 if(new Set(flat).size!==flat.length)throw new Error('PHASE0_COURSE_REUSE');
 return {train,heldout};
}
/** One common untrained reference; all other members get population-specific
 * mutations, not thirty relabeled copies of the same first-generation models.
 */
export function initialPopulation(plan,populationIndex){
 const rng=makePrng(`${plan.runSeed}|init|${populationIndex}`);
 const models=[checkedWeights([...BASELINE])];
 for(let i=1;i<plan.populationSize;i++){
  const parent=STARTERS[(i+populationIndex)%STARTERS.length];
  models.push(mutate(parent,rng,2.3));
 }
 return models;
}
function breed(plan,popIndex,generation,champion){
 const rng=makePrng(`${plan.runSeed}|breed|${popIndex}|${generation}`);
 const models=[checkedWeights([...champion]),checkedWeights([...BASELINE])];
 while(models.length<plan.populationSize)models.push(
  mutate(champion,rng,1.9/(1+generation*.35)));
 return models;
}
function capture(raw,seed,ticks){
 if(raw?.seed!==seed||!Number.isSafeInteger(raw.tick)||raw.tick<0||raw.tick>ticks||
  !Number.isFinite(raw.distance)||raw.distance<0||!Number.isFinite(raw.score)||
  typeof raw.crashed!=='boolean'||raw.recorderFailures!==0||
  !(typeof raw.witness==='string'&&/^xxh32x2:[0-9a-f]{16}$/.test(raw.witness))&&
  !(raw.witness===null&&raw.tick<120))
  throw new Error('PHASE0_INVALID_REAL_MATTER_WITNESS');
 return {seed,tick:raw.tick,crashed:raw.crashed,distance:raw.distance,
  score:raw.score,fitness:fitness(raw),witness:raw.witness};
}

/** The callback must run the real game's physics and return authoritative
 * distance/crash/ticks/recorder fingerprint. Unit tests inject only fixtures.
 */
export async function runReliabilityStudy(request,runEpisode,{onPopulation=()=>{}}={}){
 const plan=reliabilityPlan(request);
 if(typeof runEpisode!=='function'||typeof onPopulation!=='function')
  throw new TypeError('PHASE0_MISSING_REAL_GAME_EXECUTOR');
 const populationReports=[];
 let trainingEpisodes=0,heldoutEpisodes=0,actualTrainingTicks=0,actualHeldoutTicks=0;
 const evaluate=async(seed,weights,kind)=>{
  const raw=await runEpisode({seed,weights,ticks:plan.ticks,kind});
  const report=capture(raw,seed,plan.ticks);
  if(kind==='training'){trainingEpisodes++;actualTrainingTicks+=report.tick;}
  else{heldoutEpisodes++;actualHeldoutTicks+=report.tick;}
  return report;
 };
 for(let popIndex=0;popIndex<plan.populations;popIndex++){
  const ids=populationCourseIds(plan,popIndex);
  let champion=null,firstChampion=null,trainingHistory=[];
  const startTrainingTicks=actualTrainingTicks,startHeldoutTicks=actualHeldoutTicks;
  for(let gen=0;gen<plan.generations;gen++){
   const models=gen===0?initialPopulation(plan,popIndex):
    breed(plan,popIndex,gen,champion);
   const candidates=[];
   for(let index=0;index<models.length;index++){
    const runs=[];
    for(const seed of ids.train[gen])runs.push(await evaluate(seed,models[index],'training'));
    candidates.push({index,weights:models[index],runs,
     meanFitness:avg(runs.map(r=>r.fitness)),
     meanDistance:avg(runs.map(r=>r.distance))});
   }
   const selected=chooseChampion(models,candidates.map(c=>c.runs.map(r=>r.fitness)));
   champion=checkedWeights([...selected.w]);
   if(gen===0)firstChampion=checkedWeights([...champion]);
   trainingHistory.push({generation:gen,courseSeeds:ids.train[gen],
    selectedIndex:selected.i,selectedFitness:selected.fit,candidates});
  }
  // ALL candidates have been frozen and evaluated on training-only courses.
  // The following heldout seeds have never been passed to the optimizer.
  const frozenChampion=checkedWeights([...champion]);
  const baseline=[],first=[],learned=[];
  for(const seed of ids.heldout){
   baseline.push(await evaluate(seed,null,'heldout'));
   first.push(await evaluate(seed,firstChampion,'heldout'));
   learned.push(await evaluate(seed,frozenChampion,'heldout'));
  }
  // The key *learning* comparator is first-generation versus final,
  // not an existing hand-coded baseline that might be weak.
  const deltas=learned.map((row,i)=>row.distance-first[i].distance);
  const referenceDeltas=learned.map((row,i)=>row.distance-baseline[i].distance);
  const referenceM=avg(baseline.map(r=>r.distance));
  const firstM=avg(first.map(r=>r.distance));
  const learnedM=avg(learned.map(r=>r.distance));
  const meanDeltaM=avg(deltas),meanDeltaFromBaselineM=avg(referenceDeltas);
  const observedGainThresholdM=Math.max(5,firstM*.01);
  const improvedCourses=deltas.filter(d=>d>0).length;
  const provisionalSignal=meanDeltaM>=observedGainThresholdM&&
   meanDeltaFromBaselineM>0&&improvedCourses>=Math.ceil(plan.heldoutCourses*.6);
  const record={populationIndex:popIndex,trainingSeeds:ids.train,
   heldoutSeeds:ids.heldout,firstGeneration:trainingHistory[0].candidates.map(c=>c.weights),
   frozenFirstGeneration:firstChampion,trainingHistory,frozenChampion,
   trainingActualTicks:actualTrainingTicks-startTrainingTicks,
   heldoutActualTicks:actualHeldoutTicks-startHeldoutTicks,
   heldout:{baseline,first,learned,deltas,referenceDeltas,referenceM,firstM,learnedM,
    meanDeltaM,meanDeltaFromBaselineM,medianDeltaM:pct(deltas,.5),p10DeltaM:pct(deltas,.1),
    improvedCourses,regressedCourses:deltas.filter(x=>x<0).length,
    baselineCrashes:baseline.filter(r=>r.crashed).length,
    championCrashes:learned.filter(r=>r.crashed).length,
    observedGainThresholdM,provisionalSignal}};
  populationReports.push(record);
  onPopulation({populationIndex:popIndex+1,populations:plan.populations,
   meanDeltaM:round(meanDeltaM),improvedCourses,provisionalSignal});
 }
 const gains=populationReports.map(x=>x.heldout.meanDeltaM);
 const successCount=populationReports.filter(x=>x.heldout.provisionalSignal).length;
 const initialFingerprints=populationReports.map(x=>JSON.stringify(
  x.firstGeneration.slice(1).map(w=>w.map(v=>round(v)))));
 return {kind:'DEVELOPER_ONLY_INDEPENDENT_POPULATION_RELIABILITY',
  plan,ruleDateUTC:'2026-11-29',populations:populationReports,
  summary:{testedPopulations:plan.populations,successCount,
   provisionalSignalRate:successCount/plan.populations,
   meanGainM:avg(gains),medianGainM:pct(gains,.5),
   p10GainM:pct(gains,.1),p90GainM:pct(gains,.9),
   positivePopulations:gains.filter(g=>g>0).length,
   initializationsUnique:new Set(initialFingerprints).size===plan.populations},
  cost:{trainingEpisodes,heldoutEpisodes,actualTrainingTicks,actualHeldoutTicks,
   maxScheduledTrainingTicks:plan.populations*plan.generations*
    plan.populationSize*plan.trainingCourses*plan.ticks,
   totalScheduledEpisodes:plan.totalScheduledEpisodes,
   actualTrainingTicksEqualBetweenPopulations:new Set(
    populationReports.map(x=>x.trainingActualTicks)).size===1},
  guarantees:{sourceIsActualRunSceneRequired:true,trainingHeldoutDisjoint:true,
   independentInitializationSeeds:true,championFrozenBeforeHoldout:true,
   noDemonstrationDistillation:true,noPlayerRewards:true,
   noStableBrainAbi:true,noPlayerMilestoneClaim:true,
   noClaimOfStatisticalIndependenceAcrossTrainingStrategies:true,
   phase0OwnerAcceptanceProven:false}};
}
