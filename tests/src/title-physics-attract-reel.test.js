import physicsReel from '../../src/data/attractPhysicsReel.json';
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
import {validateTitleAttractReel,sampleTitleAttractReel} from '../../src/systems/TitleAttractReel.js';
const copy=o=>JSON.parse(JSON.stringify(o));
test('real Matter title reel is pinned to current SIM and authoritative QA witness metadata',()=>{
 const v=validateTitleAttractReel(physicsReel);
 expect(v).toBe(physicsReel);
 expect(v.simRevision).toBe(SIM_REVISION);
 expect(v.endTick).toBe(400);
 expect(v.frames).toHaveLength(100);
 expect(v.inputs.length).toBeGreaterThan(10);
 expect(v.checkpoints).toEqual([
  [120,'xxh32x2:3201d791beaf4b95'],
  [240,'xxh32x2:c87deea8583db131'],
  [360,'xxh32x2:b55b6e4bb9018088'],
 ]);
});
test('pure interpolator loops, bounded in both directions and ignores nonfinite clocks',()=>{
 const v=validateTitleAttractReel(physicsReel);
 expect(sampleTitleAttractReel(v,0).tick).toBe(4);
 for(const t of [0,4,25,400,2000,3333,3500,999999]){
  const pose=sampleTitleAttractReel(v,t);
  expect(Number.isFinite(pose.tick)).toBe(true);
  expect(pose.airPx).toBeGreaterThanOrEqual(0);
  expect(pose.airPx).toBeLessThanOrEqual(38);
  expect(pose.angleRad).toBeGreaterThanOrEqual(-8);
  expect(pose.angleRad).toBeLessThanOrEqual(8);
 }
 expect(sampleTitleAttractReel(v,0)).toEqual(sampleTitleAttractReel(v,3300));
 expect(sampleTitleAttractReel(v,Infinity)).toBeNull();
});
test('tampered/revision-wrong/oversized reel fails closed, rather than trusting a replay',()=>{
 for(const mutation of [r=>r.simRevision++,r=>r.frames[0][1]=Infinity,
  r=>r.frames[5][0]=99,r=>r.frames[10][2]=9999,
  r=>r.inputs[0][0]=0,r=>r.inputs[0][1]=0x100000000,
  r=>r.checkpoints[0][1]='xxh32x2:faked',r=>r.frames.push([999,0,0])]){
  const v=copy(physicsReel);mutation(v);
  expect(validateTitleAttractReel(v)).toBeNull();
 }
});
