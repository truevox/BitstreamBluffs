import {checkSpikePlan,trainLinearSpike} from '../../tools/lab/spike/train-linear.mjs';
import {SPIKE_OBS_COUNT,observeSceneForSpike,createSpikeController,
 randomSpikePolicy,mutateSpikePolicy,spikeRng} from '../../tools/lab/spike/observe-linear.mjs';
test('candidate observation has precisely ten provisional sensor features',()=>{
 expect(SPIKE_OBS_COUNT).toBe(10);
});
const plan=()=>checkSpikePlan({runSeed:'phase0-fixture',
 trainingSeeds:['train-100','train-101','train-102','train-103'],
 heldoutSeeds:['hidden-200','hidden-201','hidden-202'],
 generations:2,population:3,courseCount:2,ticks:360,cadenceTicks:8});
const scene=()=>({sled:{x:100,y:60,vx:260,vy:35,grounded:true,
 angleDeg:4,body:{angularVelocity:0}},
 terrain:{heightAt:()=>70,slopeDegAt:()=>4},
 hazards:new Map([[0,[{cx:140,hit:false,def:{placement:'ground',onHit:{effect:'crash'}}}]]])});
test('bounded observations',()=>{
 const a=observeSceneForSpike(scene());
 expect(a).toHaveLength(SPIKE_OBS_COUNT);
});
test('deterministic mutation and invalid weights',()=>{
 const a=randomSpikePolicy(spikeRng('seed-001'));
 const b=randomSpikePolicy(spikeRng('seed-001'));
 expect(a).toEqual(b);
 expect(mutateSpikePolicy(a,spikeRng('mutation'))).toEqual(mutateSpikePolicy(b,spikeRng('mutation')));
 expect(()=>createSpikeController({...a,weights:[Infinity]})).toThrow();
});
test('hop presses once per edge, not continuously',()=>{
 const p=randomSpikePolicy(spikeRng('x'));
 p.weights.fill(0);p.weights[7]=7;
 const f=createSpikeController(p),s=scene();
 expect(f(s,1).pressed.hop).toBe(true);
 expect(f(s,2).pressed.hop).toBe(false);
 expect(f(s,91).pressed.hop).toBe(true);
});
test('plan refuses leaked holdout and excessive physics budget',()=>{
 expect(()=>checkSpikePlan({...plan(),heldoutSeeds:['train-101','hidden-201','hidden-202']})).toThrow();
 expect(()=>checkSpikePlan({...plan(),population:500})).toThrow();
 expect(()=>checkSpikePlan({...plan(),ticks:40000})).toThrow();
});
test('evolution freezes before any held-out seed, with honest zero gain',async()=>{
 const calls=[];
 const report=await trainLinearSpike(plan(),async({seed,ticks})=>{
  calls.push(seed);
  return {seed,tick:ticks,distance:20,crashed:false,experimentalTrace:[]};
 });
 expect(calls.slice(0,6)).toEqual(['train-100','train-101','train-100','train-101','train-100','train-101']);
 expect(calls.slice(6,12)).toEqual(['train-102','train-103','train-102','train-103','train-102','train-103']);
 expect(calls.slice(12)).toEqual(['hidden-200','hidden-201','hidden-202','hidden-200','hidden-201','hidden-202']);
 expect(report.heldout.verdict).toBe('inconclusive-no-credible-generalization');
 expect(report.episodes).toBe(18);
 expect(report.guarantees).toMatchObject({playerRewards:false,modelAbiLocked:false,
  aiGeneratedDemonstrationsUsed:false});
});
