import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN,candidates,courseSeed,fit,selected,verdict} from './phase0-survival535-core.mjs';
test('all fresh course identities distinct across starts, phases and gen',()=>{
 const names=[];
 for(let s=0;s<30;s++){
  for(let g=0;g<2;g++)for(let i=0;i<4;i++)names.push(courseSeed(s,'train',g,i));
  for(let i=0;i<4;i++)names.push(courseSeed(s,'blind',0,i));
 }
 assert.equal(names.length,360);assert.equal(new Set(names).size,360);
 assert.equal(PLAN.fullEpisodes,4440);
 assert.equal(PLAN.goalBar.minimumStartsPassing,27);
});
test('stock and survival use SAME initial candidates; fitness only changes selection',()=>{
 const models=candidates(3,0);
 assert.deepEqual(models,candidates(3,0));
 assert.notDeepEqual(models,candidates(4,0));
 const rows=models.map((_,i)=>Array.from({length:4},(_,k)=>({
  distance:i===0?300:i===1?200:50,crashed:i===0})));
 assert.equal(selected(models,rows,'stock').index,0);
 assert.equal(selected(models,rows,'survival').index,1);
 assert.equal(fit({distance:300,crashed:true},'stock'),225);
 assert.equal(fit({distance:300,crashed:true},'survival'),100);
 assert.equal(fit({distance:200,crashed:false},'stock'),200);
 assert.equal(fit({distance:200,crashed:false},'survival'),200);
});
test('blind gate is unchanged, including fatal crash rule',()=>{
 const base=Array.from({length:4},(_,i)=>({seed:'common-'+i,distance:200,crashed:false}));
 const fast=base.map(x=>({...x,distance:240}));
 assert.equal(verdict(base,fast).passes,true);
 fast[0].crashed=true;
 assert.equal(verdict(base,fast).passes,false);
});
test('malformed seed and blind outcome inputs reject',()=>{
 assert.throws(()=>courseSeed(30,'train',0,0));
 assert.throws(()=>courseSeed(0,'blind',1,0));
 assert.throws(()=>candidates(0,1));
 assert.throws(()=>fit({distance:Infinity,crashed:true},'stock'));
 assert.throws(()=>selected(candidates(0,0),[], 'survival'));
 assert.throws(()=>verdict([],[]));
});
