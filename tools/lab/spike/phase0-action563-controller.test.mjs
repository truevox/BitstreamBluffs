import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN,nextGroundHazard,landingTilt,createActionVariant} from './phase0-action563-controller.mjs';
const sled=()=>({x:0,vx:500,grounded:true,angleDeg:0,airEtaMs:Infinity,airSlopeDeg:null,body:{angularVelocity:0}});
const scene=(hazardId='test')=>({sled:sled(),runTimeMs:0,hazards:new Map([[0,[{hid:'0:0',cx:200,hit:false,destroyed:false,def:{id:hazardId,placement:'ground'}}]]])});
test('pre-registered pilot is training-only and exactly 56 physical arms',()=>{
 assert(PLAN.pilotOnly);assert(PLAN.noProductionPhysicsOrRewardChange);assert.equal(PLAN.pilotEpisodeBudget,56);
});
test('original read-only hazard logic sees nearest valid ground hazard, not airborne nonfatal or touched',()=>{
 const s=scene();s.hazards.get(0).unshift({hid:'0:1',cx:10,hit:false,def:{id:'air',placement:'air'}});
 assert.equal(nextGroundHazard(s).hazardId,'test');
 s.hazards.get(0).at(-1).hit=true;assert.equal(nextGroundHazard(s),null);
});
test('gate accepts physical pad, observes 90tick cooldown and deduplicates each obstacle',()=>{
 const t=createActionVariant({arm:'heuristic'}),s=scene();
 assert.equal(t.pad(s,1).pressed.hop,true);assert.equal(t.counts.forcedHop,1);
 assert.equal(t.pad(s,2).pressed.hop,false);
 assert.equal(t.counts.forcedHop,1);assert(t.counts.unsafeCooldown>0);
});
test('airborne landing correction uses predicted landing slope, no ground force',()=>{
 const s=sled();s.grounded=false;s.airEtaMs=300;s.airSlopeDeg=0;s.angleDeg=20;
 assert.equal(landingTilt(s),-1);
 s.grounded=true;assert.equal(landingTilt(s),0);
 s.grounded=false;s.airEtaMs=800;assert.equal(landingTilt(s),0);
});
test('unknown intervention arm fails',()=>assert.throws(()=>createActionVariant({arm:'nonsense'})));
