import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN,courseSeed,candidates,select} from './phase0-risk543-core.mjs';
const make=(distance,crashes=[])=>Array.from({length:4},(_,i)=>({distance,crashed:crashes.includes(i)}));
test('locked plan, seed disjointness and independent initial populations',()=>{
 assert.equal(PLAN.pilotStarts,2);assert.equal(PLAN.fullEpisodes,4440);
 const seeds=new Set();
 for(let s=0;s<30;s++){
  for(let g=0;g<2;g++)for(let i=0;i<4;i++)seeds.add(courseSeed(s,'train',g,i));
  for(let i=0;i<4;i++)seeds.add(courseSeed(s,'blind',0,i));
 }
 assert.equal(seeds.size,360);
 assert.notDeepEqual(candidates(0,0),candidates(1,0));
 assert.throws(()=>courseSeed(0,'blind',1,0));
 assert.throws(()=>courseSeed(30,'train',0,0));
});
test('risk selector prefers zero crashes only when progress is competitive',()=>{
 const genomes=candidates(0,0);
 const rows=[make(220,[0]),make(205),make(10),make(210,[0]),make(120),
  make(150),make(145),make(170)];
 const stock=select(genomes,rows,'stock');const risk=select(genomes,rows,'risk');
 assert.equal(stock.index,0);assert.equal(risk.index,1);
 assert.equal(risk.stats.crashes,0);assert.ok(risk.stats.meanDistance>=risk.minMean);
 assert.ok(risk.stats.worstDistance>=risk.minWorst);
 assert.equal(risk.fallback,false);
});
test('crash-free immobile genome cannot beat a viable moving candidate',()=>{
 const genomes=candidates(0,0);
 const rows=[make(300,[0,1]),make(2),make(240,[0]),make(50),make(75),make(100),make(110),make(125)];
 const risk=select(genomes,rows,'risk');assert.equal(risk.index,2);
 assert.ok(risk.stats.meanDistance>=240);
});
test('worst-course progress breaks crash ties, then deterministic index',()=>{
 const genomes=candidates(0,0),rows=Array.from({length:8},()=>make(180,[0]));
 rows[1]=[{distance:180,crashed:true},{distance:200,crashed:false},{distance:195,crashed:false},{distance:210,crashed:false}];
 assert.equal(select(genomes,rows,'risk').index,1);
 rows[1]=make(180,[0]);
 assert.equal(select(genomes,rows,'risk').index,0);
});
test('reject malformed results, retain stock objective for control',()=>{
 const genomes=candidates(0,0),rows=Array.from({length:8},()=>make(180));
 assert.equal(select(genomes,rows,'stock').index,0);
 rows[0][0].distance=NaN;
 assert.throws(()=>select(genomes,rows,'risk'));
 assert.throws(()=>select(genomes,rows,'wrong'));
});
