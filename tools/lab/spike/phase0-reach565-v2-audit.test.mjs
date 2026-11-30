import test from 'node:test';
import assert from 'node:assert/strict';
import {loadReach565,auditReach565,deriveReach565Summary}
 from './phase0-reach565-v2-audit.mjs';
const {report,meta}=loadReach565();
const clone=x=>JSON.parse(JSON.stringify(x));
const audit=(r=report,m=meta,readSource=false)=>auditReach565(r,m,
 {requireSource:readSource,sourceMode:readSource?'pinned-commit':'working-tree'});

test('original source-locked frozen training archive remains immutable',()=>{
 const r=audit(report,meta,true);
 assert.equal(r.ok,true,r.failures.join(';'));
 assert.equal(r.episodes,36);
 assert.equal(r.executedTicks,72402);
 assert.equal(r.noNewBlind,true);
 assert.equal(r.notAiTraining,true);
});
test('honest postpilot origin: earlier 28 nonactuating, 36 V2, 20 safe first touchdowns',()=>{
 const a=audit();
 assert.equal(a.ok,true,a.failures.join(';'));
 assert.equal(a.results['1-1'].firstSafeTouchdowns,10);
 assert.equal(a.results['1-3'].firstSafeTouchdowns,10);
 assert.equal(a.results['1-1'].uniqueSafeCausalTrajectories,4);
 assert.equal(a.results['1-3'].uniqueSafeCausalTrajectories,10);
 assert.equal(a.results['1-1'].complete60sSurvivors,0);
 assert.equal(a.results['1-3'].complete60sSurvivors,0);
 assert.equal(a.results['1-1'].forcedHopTrials,15);
 assert.equal(a.results['1-3'].forcedHopTrials,15);
});
test('unchanged real risk controllers crash into exactly the predeclared target',()=>{
 for(const startCourse of [[1,1],[1,3]]){
  const r=report.results.find(r=>r.start===startCourse[0]&&r.course===startCourse[1]&&r.arm==='frozen-risk');
  assert.equal(r.cause,'hazard');assert.equal(r.hazardId,'packetSpike');
  assert.equal(r.clearTick,null);assert.equal(r.seen.forcedHops,0);
 }
});
test('a claimed safe touchdown must really be grounded, beyond the hazard and recorded crash distance',()=>{
 for(const alter of [r=>r.firstTouchdown.grounded=false,
  r=>r.firstTouchdown.x=r.target.x+1,
  r=>r.firstTouchdown.distanceM=1,
  r=>r.firstTouchdown.tick=r.tick+1,
  r=>r.firstTouchdown.clearancePx=1]){
  const d=clone(report),hit=d.results.find(r=>r.clearTick!==null);
  alter(hit);assert.equal(audit(d).ok,false);
 }
});
test('an edited event, extra fake pad press or impossible threshold is rejected',()=>{
 const f=clone(report),r=f.results.find(r=>r.seen.forcedHops===1);
 r.firstHopEtaMs=100000;assert.equal(audit(f).ok,false);
 const e=clone(report);e.results.find(r=>r.seen.forcedHops===1).events=
  e.results.find(r=>r.seen.forcedHops===1).events.filter(x=>x.type!=='legal-pad-hop');
 assert.equal(audit(e).ok,false);
});
test('drop and duplicate source arms can never masquerade as a complete 36-run search',()=>{
 const missing=clone(report);missing.results.pop();assert.equal(audit(missing).ok,false);
 const duplicate=clone(report);duplicate.results[2]=clone(duplicate.results[3]);
 assert.equal(audit(duplicate).ok,false);
});
test('fake attribution to a human demonstration, leaderboard, AI training or fresh blind fails',()=>{
 const props=['forbiddenForModelTraining','neverPublicGhost','noGameWrites','trainOnly','noNewBlind'];
 for(const prop of props){const data=clone(report);data[prop]=false;assert.equal(audit(data).ok,false);}
 const m=clone(meta);m.playerRewardsOrRankingsChanged=true;
 assert.equal(audit(report,m).ok,false);
});
test('fabricated full-horizon survivor and forged source result fail',()=>{
 const forged=clone(report);forged.results[0].crashed=false;
 assert.equal(audit(forged).ok,false);
 const fingerprint=clone(report);fingerprint.results[0].checkpoints[0].combined='FAKE';
 assert.equal(audit(fingerprint).ok,false);
 const identity=clone(report);identity.sourceSha256='0'.repeat(64);
 assert.equal(audit(identity).ok,false);
});
test('not allowed to erase original failed v1, alter preregistered plan or edit the owner evidence summary',()=>{
 const plan=clone(report);plan.plan.totalEpisodeBudget=1;
 assert.equal(audit(plan).ok,false);
 const metaChange=clone(meta);metaChange.originalV1Sha256='0'.repeat(64);
 assert.equal(audit(report,metaChange).ok,false);
 const tallied=clone(meta);tallied.summaries['1-3'].firstSafeTouchdowns=18;
 assert.equal(audit(report,tallied).ok,false);
});
test('unique physical outcomes are counted by actual causal fingerprint, never candidate-arm count',()=>{
 const reportClone=clone(report);
 const safe=reportClone.results.filter(r=>r.clearTick!==null);
 assert.equal(safe.length,20);
 const summary=deriveReach565Summary(reportClone);
 assert.equal(summary['1-1'].uniqueSafeCausalTrajectories+summary['1-3'].uniqueSafeCausalTrajectories,14);
});
