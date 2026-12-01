import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadBsodClosure,verifyBsodClosure,
 summarizeBsodStudy,verifyRecapturedBsodPanel}
 from '../../tools/sim/verify-bsod-sim9-closure.mjs';
const {short,long,meta}=loadBsodClosure({sourceMode:'pinned-commit'});
const clone=o=>JSON.parse(JSON.stringify(o));
const check=(s=short,l=long,m=meta)=>verifyBsodClosure(s,l,m,{sourceMode:'pinned-commit'});

test('historical producer SHA stays immutable after Pulp camera changes',()=>{
 const current=verifyBsodClosure(short,long,meta);
 assert.equal(current.ok,false);
 assert(current.errors.includes('source-drift:src/scenes/RunScene.js'));
 assert.equal(check().ok,true);
 const invented=clone(meta);invented.sourceCommit='0'.repeat(40);
 assert.equal(check(short,long,invented).ok,false);
 const stale=clone(meta);stale.sourceDigests['src/scenes/RunScene.js']='0'.repeat(64);
 assert(check(short,long,stale).errors.includes('source-drift:src/scenes/RunScene.js'));
 assert.equal(verifyBsodClosure(short,long,meta,{sourceMode:'invented'}).ok,false);
});

test('historical mode does not compare evidence to live SIM_REVISION or live BSOD constants',()=>{
 // Passes with the live tree on any SIM revision; the live-coupled mode is opt-in.
 assert.equal(check().ok,true);
 const live=verifyBsodClosure(short,long,meta);
 assert(!live.errors.includes('unapproved-wall-or-provenance'),JSON.stringify(live.errors));
 if(SIM_REVISION!==9)assert(live.errors.includes('live-revision-or-wall-differs-from-sim9'));
 // Recorded provenance remains enforced in historical mode.
 const wrongRev=clone(meta);wrongRev.simRevision=10;
 assert(check(short,long,wrongRev).errors.includes('unapproved-wall-or-provenance'));
 const wrongWall=clone(meta);wrongWall.ownerWall.dangerRangePx=1;
 assert(check(short,long,wrongWall).errors.includes('unapproved-wall-or-provenance'));
});
test('source-locked real SIM9 24×4 90s baseline and eight×four 240s pursuit both have all planned arms',()=>{
 const a=check();
 assert.equal(a.ok,true,JSON.stringify(a.errors));
 assert.equal(a.short.simulations,96);
 assert.equal(a.long.simulations,32);
 assert.equal(a.long.allFourPoliciesPaired,true);
 assert.equal(a.short.allFourPoliciesPaired,true);
 assert.deepEqual(Object.keys(a.long.policies),['handsOff','flip','canopyHop','canopyFlip']);
 assert.equal(a.short.policies.canopyHop.rightCensoredSurvivors,21);
 assert.equal(a.short.policies.canopyFlip.rightCensoredSurvivors,14);
});
test('long run reveals 5 actual BSOD catches in canopyHop, 2 canopyFlip; zero 240s survivors',()=>{
 const a=check();
 assert.deepEqual([a.long.policies.canopyHop.wallCatches,a.long.policies.canopyHop.otherDeaths,
  a.long.policies.canopyHop.rightCensoredSurvivors],[5,3,0]);
 assert.deepEqual([a.long.policies.canopyFlip.wallCatches,a.long.policies.canopyFlip.otherDeaths,
  a.long.policies.canopyFlip.rightCensoredSurvivors],[2,6,0]);
 assert.equal(a.long.policies.canopyHop.smallestObservedGapPx>0,true);
 assert.equal(a.long.policies.canopyHop.smallestObservedGapPx<1,true);
 assert.equal(a.long.policies.canopyFlip.smallestObservedGapPx<2,true);
 assert.equal(a.long.policies.handsOff.rightCensoredSurvivors,0);
 assert.equal(a.long.policies.flip.rightCensoredSurvivors,0);
});
test('13 matched 90s censored samples all reach terminal events by 240s, no infinite strategy claimed',()=>{
 const a=check();
 assert.deepEqual([a.transitions.canopyHop.ninetySecondCensored,
  a.transitions.canopyHop.censoredAt90ThenWallCatchBy240,
  a.transitions.canopyHop.censoredAt90ThenOtherDeathBy240],[7,5,2]);
 assert.deepEqual([a.transitions.canopyFlip.ninetySecondCensored,
  a.transitions.canopyFlip.censoredAt90ThenWallCatchBy240,
  a.transitions.canopyFlip.censoredAt90ThenOtherDeathBy240],[6,2,4]);
 assert.equal(a.transitions.canopyHop.censoredInBoth,0);
 assert.equal(a.transitions.canopyFlip.censoredInBoth,0);
 assert.match(a.caveat,/not optimized human or infinite-horizon proof/);
});
test('owner-approved, fixed Fast Approach Soft Finish source/policy remains byte identical',()=>{
 const a=check();
 assert.equal(a.ok,true);
 assert.equal(a.ownerWall.softFinishRangePx,3000);
 assert.equal(a.ownerWall.softFinishMaxReduction,.18);
 assert.equal(a.ownerWall.initialGapPx,4500);
 assert.equal(a.ownerWall.initialSpeedPxS,300);
 assert.equal(a.ownerWall.accelerationPxS2,4);
 assert.equal(a.sourceCommit,meta.sourceCommit);
});
test('missing policy, duplicate seed and tampered measured gap are rejected, regardless of empty failure list',()=>{
 const missing=clone(long);missing.runs.pop();
 assert.equal(check(short,missing).ok,false);
 const repeat=clone(long);repeat.runs[1].seed=repeat.runs[0].seed;
 assert.equal(check(short,repeat).ok,false);
 const badGap=clone(long);badGap.runs[0].minBsodGapPx=NaN;
 assert.equal(check(short,badGap).ok,false);
 const fake=clone(long);fake.runs[14].minBsodGapPx=0;
 assert.equal(check(short,fake).ok,false);
});
test('invented infinity, forged timeout with crash evidence or manipulated 240s cap fail',()=>{
 const infinity=clone(long);infinity.runs[0].endReason='infinite';
 assert.equal(check(short,infinity).ok,false);
 const forged=clone(long);const row=forged.runs.find(r=>r.policyName==='canopyHop');
 row.endReason='timeout';
 assert.equal(check(short,forged).ok,false);
 const altered=clone(long);altered.args.maxSec=90;
 assert.equal(check(short,altered).ok,false);
});
test('source SHA, owner constants, labels and summary cannot be rewritten to manufacture clearance',()=>{
 const stale=clone(meta);stale.sourceDigests['src/systems/BsodPursuit.js']='a'.repeat(64);
 assert.equal(check(short,long,stale).ok,false);
 const wall=clone(meta);wall.ownerWall.softFinishMaxReduction=.9;
 assert.equal(check(short,long,wall).ok,false);
 const invent=clone(meta);invent.summaries.long.policies.canopyHop.wallCatches=8;
 assert.equal(check(short,long,invent).ok,false);
 const missing=clone(meta);delete missing.summaries;
 assert.equal(check(short,long,missing).ok,false);
 const revision=clone(meta);revision.simRevision=10;
 assert.equal(check(short,long,revision).ok,false);
});
test('short horizon previously fatal records must match same native physics terminal outcomes',()=>{
 const changed=clone(long);const row=changed.runs.find(r=>r.seed==='sim-01'&&r.policyName==='handsOff');
 row.score+=1;
 assert.equal(check(short,changed).ok,false);
 assert(check(short,changed).errors.some(e=>e.includes('prior-90s-fatal-trajectory-changed')));
});
test('independent native Chromium recapture contract requires all six exact seed/policy witnesses',()=>{
 const expectedSeeds=['sim-02','sim-04'],expectedPolicies=['flip','canopyHop','canopyFlip'];
 const recapture=clone(long);
 recapture.runs=long.runs.filter(r=>expectedSeeds.includes(r.seed)&&expectedPolicies.includes(r.policyName)).map(clone);
 recapture.policySpecs=long.policySpecs.filter(s=>expectedPolicies.includes(s.name));
 recapture.args={...long.args,seedList:expectedSeeds,seeds:'sim-02,sim-04',policies:expectedPolicies,workers:2};
 const ok=verifyRecapturedBsodPanel(recapture,long);
 assert.equal(ok.ok,true,JSON.stringify(ok.errors));
 assert.equal(ok.verifiedEpisodes,6);
 recapture.runs[0].minBsodGapPx+=2;
 assert.equal(verifyRecapturedBsodPanel(recapture,long).ok,false);
 recapture.runs.pop();
 assert.equal(verifyRecapturedBsodPanel(recapture,long).ok,false);
});
test('CLI: historical audit passes, and a live recapture is refused when SIM_REVISION differs from the evidence',async()=>{
 const {spawnSync}=await import('node:child_process');
 const tool=new URL('../../tools/sim/verify-bsod-sim9-closure.mjs',import.meta.url).pathname;
 const a=spawnSync(process.execPath,[tool,'--historical'],{encoding:'utf8'});
 assert.equal(a.status,0,a.stderr);
 assert.match(a.stdout,/HISTORICAL_SIM9_EVIDENCE/);
 assert.match(a.stdout,/"liveCodeEquivalenceChecked":false/);
 if(SIM_REVISION!==meta.simRevision){
  const b=spawnSync(process.execPath,[tool,'--historical','--compare-recapture','/nonexistent.json'],{encoding:'utf8'});
  assert.equal(b.status,2);
  assert.match(b.stderr,/BSOD_RECAPTURE_NOT_COMPARABLE/);
 }
});
