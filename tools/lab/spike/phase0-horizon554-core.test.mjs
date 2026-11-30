import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN,courseSeed,verdict,summarize} from './phase0-horizon554-core.mjs';
const make=(seed,dist,crashed=false)=>({seed,tick:2400,distance:dist,score:dist,crashed});
test('precommitted 30 starts, 120 new distinct course labels, same seed paired across horizons',()=>{
 assert.equal(PLAN.episodeBudget,720);
 assert.deepEqual(PLAN.horizonTicks,[2400,7200]);
 const seeds=new Set();for(let s=0;s<30;s++)for(let j=0;j<4;j++){
  const x=courseSeed(s,j);assert(x.startsWith('phase0-554-blind-'));seeds.add(x);
 }
 assert.equal(seeds.size,120);
 assert.throws(()=>courseSeed(30,0));assert.throws(()=>courseSeed(0,4));
});
test('gate requires distance, at least 3/4 wins, zero extra fatal crashes, no threshold relaxation',()=>{
 const seeds=Array.from({length:4},(_,i)=>courseSeed(0,i));
 const b=seeds.map(x=>make(x,120));
 const c=seeds.map(x=>make(x,155));
 assert.equal(verdict(b,c).passes,true);
 c[0].crashed=true;assert.equal(verdict(b,c).passes,false);
 c[0].crashed=false;c[0].distance=119;c[1].distance=119;
 assert.equal(verdict(b,c).passes,false);
 assert.throws(()=>verdict(b,c.slice(1)));
});
test('fail closed for missing starts and unsafe receipt',()=>{
 assert.throws(()=>summarize([]));
 const seeds=Array.from({length:4},(_,i)=>courseSeed(0,i));
 const baseline=seeds.map(x=>make(x,100));
 const trained=seeds.map(x=>make(x,150));
 const starts=Array.from({length:30},(_,i)=>({index:i,horizons:Object.fromEntries(
  PLAN.horizonTicks.map(t=>[t,{reference:{runs:baseline},stock:{runs:trained,verdict:verdict(baseline,trained)},risk:{runs:trained,verdict:verdict(baseline,trained)}}]))}));
 assert.equal(summarize(starts).horizons['2400'].arms.stock.passingStarts,30);
});
