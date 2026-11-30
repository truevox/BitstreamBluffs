import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {auditCrash556} from './phase0-crash556-audit.mjs';
const report=JSON.parse(gunzipSync(readFileSync(
 new URL('../../../docs/lab/evidence/phase0-crash556-20261130.json.gz',import.meta.url))));
test('independent all-original-source and all-360-episode real physics diagnostic audit',()=>{
 const a=auditCrash556(report);
 assert.equal(a.episodes,360);
 assert.equal(a.originalCourses,120);
});
for(const [name,mutate] of [
 ['forged physical crash cause',x=>{const q=x.results.find(z=>z.crash.cause!=='hazard');q.crash.cause='hazard';}],
 ['forged real distance',x=>{x.results[10].physics.distance+=22;}],
 ['forged physics tick',x=>{x.results[10].physics.tick++;}],
 ['forged causal fingerprint',x=>{x.results[10].physics.witness='forged';}],
 ['forged source digest',x=>{x.sourceSha256='f'.repeat(64);}],
 ['forged parent source hash',x=>{x.original554Sha256='f'.repeat(64);}],
 ['false training claim',x=>{x.noTraining=false;}],
 ['fake 31st trial',x=>{x.results.push(structuredClone(x.results[0]));}],
 ['fabricated 121st course',x=>{x.results[0].physics.seed='fabricated';}],
 ['fabricated crash-cause summary',x=>{x.summary.arms.stock.causes.bsod+=1;}],
 ['attributed nonhazard death to hazard target',x=>{
  const q=x.results.find(z=>z.crash.cause!=='hazard');
  q.crash.target={id:'fake',hazardId:'fake',placement:'ground'};}],
 ['false action telemetry count',x=>{x.results[0].diagnostic.preCrash1s.hops=1000;}],
 ['false hazard seen before simulation',x=>{
  const q=x.results.find(z=>z.crash.cause==='hazard'&&z.crash.target?.firstSeen);
  if(q)q.crash.target.firstSeen.firstAheadTick=-123;
  else x.results[0].physics.tick=0;}],
 ['fabricated full episode count',x=>{x.episodes=500;}],
])test('refuses evidence tampering: '+name,()=>{
 const altered=structuredClone(report);mutate(altered);
 assert.throws(()=>auditCrash556(altered,{verifyGit:name==='forged source digest'}));
});
