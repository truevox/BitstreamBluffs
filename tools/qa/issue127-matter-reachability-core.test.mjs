import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyReachabilityTrial,verifyReachabilityLabel,VALID_STATUS} from './issue127-matter-reachability-core.mjs';
const samples=t=>Array.from({length:Math.floor(t/120)},(_,i)=>({tick:(i+1)*120,combined:'xxh32x2:1234567890abcdef'}));
const fixture=()=>({seed:'a',biomeMask:0,policy:'stock-push',tick:400,ticksRequested:900,
 realEngine:'production-RunScene-PhaserMatter-120Hz',recorderFailures:0,
 target:{id:'packetSpike',chunk:4,x:7000,clearancePx:140},
 observedTarget:{id:'packetSpike',chunk:4,spawnX:7000},
 crashed:false,endX:6900,maxX:6920,clearanceTick:null,
 shieldedAtCrossing:false,boostedAtCrossing:false,everProtected:false,
 checkpoints:samples(400),crashInfo:null});
const status=r=>classifyReachabilityTrial(r).status;
test('bounded physical traversal is witnessed only when runtime target was actually loaded',()=>{
 assert.equal(status({...fixture(),endX:8000,maxX:8000,clearanceTick:375}),
  'passed-target-unprotected');
 assert.equal(status({...fixture(),endX:8000,maxX:8000,clearanceTick:375,
  observedTarget:null}),'unverified-target-passed-position');
 assert.equal(status({...fixture(),endX:8000,maxX:8000,clearanceTick:375,
  observedTarget:{id:'packetSpike',chunk:4,spawnX:9999}}),'unverified-target-passed-position');
});
test('shield, boost or earlier invulnerability never earn unprotected clearance',()=>{
 const base={...fixture(),endX:8000,maxX:8000,clearanceTick:375};
 for(const key of ['shieldedAtCrossing','boostedAtCrossing','everProtected'])
  assert.equal(status({...base,[key]:true}),'passed-target-assisted');
});
test('fatal collision, earlier death, horizon expiration and unknown stay advisory only',()=>{
 const fatal={...fixture(),crashed:true,endX:7050,
  crashInfo:{cause:'hazard',hazardId:'packetSpike'}};
 assert.equal(status(fatal),'died-near-pinned-target');
 assert.equal(status({...fatal,endX:6000}),'died-before-clearance');
 assert.equal(status({...fixture(),tick:900,checkpoints:samples(900)}),'horizon-ended-before-clearance');
 assert.equal(status(fixture()),'unknown-incomplete');
});
test('tampered sim tick, fake causal witness, missing stats and forged clearance refuse',()=>{
 const bad=[{...fixture(),tick:901},{...fixture(),recorderFailures:1},
  {...fixture(),checkpoints:[{tick:120,combined:'faker'}]},
  {...fixture(),checkpoints:[{tick:121,combined:'xxh32x2:1234567890abcdef'}]},
  {...fixture(),endX:NaN},{...fixture(),crashed:'false'},
  {...fixture(),clearanceTick:1000},
  {...fixture(),clearanceTick:375},
  {...fixture(),checkpoints:[]}];
 for(const r of bad)assert.throws(()=>classifyReachabilityTrial(r));
});
test('only grounded observation status labels are permitted, never fairness or impossible',()=>{
 const run=fixture(),entry={run,interpretation:classifyReachabilityTrial(run)};
 assert.equal(verifyReachabilityLabel(entry).status,'unknown-incomplete');
 for(const falseLabel of ['fair','unreachable','verified-human','guaranteed-safe']){
  assert(!VALID_STATUS.includes(falseLabel));
  assert.throws(()=>verifyReachabilityLabel({run,interpretation:{status:falseLabel,
   noImpossibilityOrHumanFairnessClaim:true}}));
 }
 assert.throws(()=>verifyReachabilityLabel({run,interpretation:{...entry.interpretation,
  status:'passed-target-unprotected'}}),/DOES_NOT_MATCH/);
});
