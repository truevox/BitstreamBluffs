import {describe,expect,test} from '@jest/globals';
import {measureRealPhysicsMainThreadThroughput} from '../../tools/lab/qa-real-physics-throughput.mjs';

const cases=[{seed:'a'},{seed:'b'},{seed:'c'}];
const expected=cases.map((x,i)=>({seed:x.seed,tick:120*(i+1),score:i*10,checkpoints:[[120,'causal-'+i]]}));

describe('#122 actual headless main-thread reference bench fail closed',()=>{
 test('exact golden matches 12 repeats; time and tick measurement are honest',()=>{
  let t=10,called=0;
  const report=measureRealPhysicsMainThreadThroughput({
   runPhysicsEpisode:spec=>{called++;t+=4;return expected[cases.indexOf(spec)];},
   cases,expected,performanceRef:{now:()=>t},
  });
  expect(called).toBe(12);
  expect(report).toMatchObject({kind:'main-thread',jobs:12,actualTicks:2880,
   simulatedSeconds:24,elapsedMs:48,throughputTicksPerWallSec:60000,
   memoryMiB:null,thermalC:null});
  expect(Object.isFrozen(report)).toBe(true);
 });
 test('rejects a changed score, tick or subsystem fingerprint without bless-and-rebaseline',()=>{
  for(const change of [x=>({...x,score:x.score+1}),
   x=>({...x,tick:x.tick+1}),
   x=>({...x,checkpoints:[[120,'fake-hash']]})]){
   expect(()=>measureRealPhysicsMainThreadThroughput({
    runPhysicsEpisode:spec=>change(expected[cases.indexOf(spec)]),
    cases,expected,performanceRef:{now:()=>100},
   })).toThrow(/main-thread result\/golden mismatch/);
  }
 });
 test('rejects malformed inputs, missing ticks and invalid elapsed durations',()=>{
  expect(()=>measureRealPhysicsMainThreadThroughput({cases,expected})).toThrow(TypeError);
  expect(()=>measureRealPhysicsMainThreadThroughput({
   cases:cases.slice(1),expected,runPhysicsEpisode:()=>expected[0]
  })).toThrow(TypeError);
  expect(()=>measureRealPhysicsMainThreadThroughput({
   cases,expected,runPhysicsEpisode:()=>expected[0],
   performanceRef:{now:()=>0}
  })).toThrow(/main-thread result\/golden mismatch/);
  expect(()=>measureRealPhysicsMainThreadThroughput({
   cases,expected,runPhysicsEpisode:spec=>expected[cases.indexOf(spec)],
   performanceRef:{now:()=>0}
  })).toThrow(/Incomplete real main-thread physics workload/);
 });
});
