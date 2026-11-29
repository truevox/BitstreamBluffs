import test from 'node:test';
import assert from 'node:assert/strict';
import {linearController,neverHop,observe,OBSERVATION_VERSION} from './controller.mjs';
const mk=(hazard=true)=>({sled:{x:0,y:-14,vx:350,grounded:true,groundAngleDeg:0},
 terrain:{heightAt:()=>0},hazards:new Map([['0',hazard?[{
  hid:'1:0',cx:105,hit:false,destroyed:false,def:{placement:'ground'}}]:[]]])});
test('controlled observation bounded, deterministic and does not modify scene',()=>{
 const scene=mk();const before=JSON.stringify(scene.sled);
 assert.equal(OBSERVATION_VERSION,'spike-obs-1');
 const a=observe(scene),b=observe(scene);
 assert.deepEqual(a,b);assert.equal(a.features.length,6);
 assert.ok(a.features.every(n=>Number.isFinite(n)&&n>=-1&&n<=1));
 assert.equal(a.targetId,'1:0');assert.equal(JSON.stringify(scene.sled),before);
});
test('hop is a single pressed edge per new named physical hazard, not held every frame',()=>{
 const s=mk(),c=linearController([0.5,1,1,0,0,0]);
 const first=c(s,1);assert.equal(first.pressed.hop,true);
 for(let t=2;t<32;t++)assert.equal(c(s,t).pressed.hop,false);
 s.hazards.get('0')[0].hid='1:1';
 assert.equal(c(s,33).pressed.hop,true);
 assert.equal(c.stats().hops,2);
});
test('no hazard means no fabricated hop; noHop refuses all input actions',()=>{
 const s=mk(false),c=linearController([10,0,0,0,0,0]);
 for(let t=1;t<=120;t++)assert.equal(c(s,t).pressed.hop,false);
 const p=neverHop()(s,1);assert.equal(p.pressed.hop,false);
});
test('15/30/60Hz have bounded stable decision clocks, reject invalid or nonfinite weights',()=>{
 const s=mk(false);
 for(const hz of [15,30,60]){
  const c=linearController([0,0,0,0,0,0],{hz});
  for(let tick=1;tick<=120;tick++)c(s,tick);
  assert.equal(c.stats().decisions,hz);
 }
 for(const weights of [[NaN,1,1,0,0,0],[0],[100,0,0,0,0,0]])
  assert.throws(()=>linearController(weights),TypeError);
 assert.throws(()=>linearController([0,0,0,0,0,0],{hz:29}),TypeError);
});
