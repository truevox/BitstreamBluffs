import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN,CAUSES,classifyCause,summarize} from './phase0-crash556-core.mjs';
test('original 360-episode diagnosis, not new blind or training',()=>{
 assert.equal(PLAN.expectedEpisodes,360);
 assert.equal(PLAN.horizonTicks,7200);
 assert(PLAN.originalSourceReplayed.includes('no new'));
});
test('authoritative crash-cause taxonomy does not hallucinate a hazard for BSOD',()=>{
 for(const c of ['bsod','badLanding','chasm','terrain','hazard','survived'])
  assert.equal(classifyCause(c),c);
 assert.equal(classifyCause('mystery'),'other');
 assert.equal(classifyCause(null),'unknown');
});
test('empty and incomplete replays are refused, not treated as a clean result',()=>{
 assert.throws(()=>summarize([]));
 const a=Array(360).fill(null).map(()=>({arm:'reference'}));
 assert.throws(()=>summarize(a));
 assert.deepEqual(CAUSES.slice(0,3),['survived','hazard','bsod']);
});
