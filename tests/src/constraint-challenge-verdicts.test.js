import {GhostRecorder} from '../../src/systems/ghost/GhostTape.js';
import {runRandomState,runRandomStreams} from '../../src/systems/RunRandom.js';
import {evaluateCompletedChallenges,independentSparseCounts,
 assertChallengeManifest,challengeManifest,challengeManifestSha256}
 from '../../tools/sim/constraint-challenge-verdicts.mjs';
import {evaluateInputConstraints} from '../../tools/sim/input-constraints.js';
const P='a'.repeat(40),R={freshRuns:2,matchedStateAndFatalEvent:true,
 savedRunsOrTapes:false,checkpointsCheckedPerRun:2};
function tapeFixture(changes=[],dist=510){
 const seed='qa-local-constraint',startedAt=Date.UTC(2026,0,5,12);
 const body={position:{x:2,y:3},angle:0,
  velocity:{x:2,y:1},angularVelocity:0};
 const rec=new GhostRecorder({seed,biomeMask:0,mode:'normal',startedAt,
  dailyRuleId:'featherweight',controlLayout:'tricksRight',
  boosts:[],upgradeRanks:null,magnetsDrop:false,kodiaksOn:false,
  kodiakPackMode:'same',kodiakVersion:3,startPose:[2,3,0,2,1,0],
  random:runRandomState(runRandomStreams(seed))});
 // Unit-only synthetic tape: test sparse control/distance logic, not fingerprint capture.
 rec._fingerprint=()=>{};
 const scene={sled:{body},score:{getTotal:()=>1}};
 for(let i=1;i<=245;i++)rec.afterTick(i,scene);
 for(const [tick,pad] of [[1,{}],...changes]){
  rec.input(tick,{variableHop:true,noAutoNudge:true,...pad});
 }
 return rec.finish({runId:`${startedAt}-${seed}`,distanceM:dist,
  score:12,endedAt:startedAt+2050});
}
const verdict=(tape,over={})=>evaluateCompletedChallenges(tape,{replay:R,
 physicalDistanceM:tape.distanceM,assertedSourceCommit:P,...over});

test('three stable versioned 500 m manifests, always segregated from ranked records',()=>{
 const m=assertChallengeManifest();
 expect(m.rules.map(r=>r.id)).toEqual(['no-hop-500','no-parachute-500','two-hop-500']);
 expect(m.ranked).toBe(false);
 expect(m.officialDaily).toBe(false);
 expect(challengeManifestSha256).toMatch(/^[a-f0-9]{64}$/);
});
test('a verified 510m neutral physical receipt qualifies three only LOCAL results',()=>{
 const out=verdict(tapeFixture());
 expect(out.rules.map(x=>x.completion)).toEqual([true,true,true]);
 expect(out.rules.every(x=>x.category==='LOCAL_UNRANKED_REPLAY_ONLY')).toBe(true);
 expect(out).toMatchObject({storageWrites:0,ranked:false,officialDaily:false,
  playerReward:false,allInputsIndependentlyRecomputed:true});
 expect(out).not.toHaveProperty('runId');
 expect(JSON.stringify(out)).not.toContain('qa-local-constraint');
});
test('mere control compliance is not completion below physical 500m',()=>{
 expect(verdict(tapeFixture([],499.99)).rules.map(x=>x.completion))
  .toEqual([false,false,false]);
});
test('independent sparse-bit accounting matches TapePlayer on holds, release and fatal-only presses',()=>{
 const t=tapeFixture([[10,{hop:true,pressed:{hop:true}}],
  [20,{hop:true,tilt:.5}],[28,{}],
  [245,{pressed:{hop:true}}],[246,{pressed:{parachute:true}}]]);
 expect(independentSparseCounts(t)).toEqual(evaluateInputConstraints(t).observed);
 expect(verdict(t).rules.map(x=>x.completion)).toEqual([false,false,true]);
});
test('candidate exactly 2 hops passes; 3 hop edges fails, no-parachute stays distinct',()=>{
 const good=tapeFixture([[5,{pressed:{hop:true}}],[6,{}],[20,{pressed:{hop:true}}],[21,{}]]);
 expect(verdict(good).rules.map(x=>x.completion)).toEqual([false,true,true]);
 const bad=tapeFixture([[5,{pressed:{hop:true}}],[6,{}],[20,{pressed:{hop:true}}],[21,{}],
  [246,{pressed:{hop:true}}]]);
 expect(verdict(bad).rules.map(x=>x.completion)).toEqual([false,true,false]);
});
test('replay proof cannot be self-asserted from stale/single/failing or writing browser paths',()=>{
 const t=tapeFixture();
 for(const replay of [null,{}, {...R,freshRuns:1},{...R,savedRunsOrTapes:true},
  {...R,matchedStateAndFatalEvent:false},{...R,checkpointsCheckedPerRun:0}]){
  expect(()=>verdict(t,{replay})).toThrow(/physical replays|required/);
 }
});
test('injected score-distance claim never qualifies without actual replayed 500m',()=>{
 const t=tapeFixture([],500.01);
 const out=verdict(t,{physicalDistanceM:30});
 expect(out.rules.map(r=>r.completion)).toEqual([false,false,false]);
 expect(out).not.toHaveProperty('recordedDistanceM');
 expect(()=>verdict(t,{physicalDistanceM:NaN})).toThrow(/measured distance/);
 expect(()=>verdict(t,{assertedSourceCommit:'short'})).toThrow(/source identity/);
});
test('tampered rule manifests cannot silently change thresholds or promote public ranking',()=>{
 const clone=JSON.parse(JSON.stringify(challengeManifest));
 clone.rules[0].minimumDistanceM=0;
 expect(()=>assertChallengeManifest(clone)).toThrow();
 clone.rules[0].minimumDistanceM=500;clone.ranked=true;
 expect(()=>assertChallengeManifest(clone)).toThrow();
});
test('reject unsafe or incomplete source input instead of granting rewards',()=>{
 const t=tapeFixture();
 t.inputs[0][1]=0xfffffff;
 expect(()=>verdict(t)).toThrow();
});
