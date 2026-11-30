import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {auditRisk543Pilot} from './phase0-risk543-pilot-audit.mjs';
const source=new URL('../../../docs/lab/evidence/phase0-risk543-pilot-20261129.json.gz',import.meta.url);
const report=JSON.parse(gunzipSync(readFileSync(source)).toString());
test('all 256 actual training-only episodes, original source and stop rule audit',()=>{
 const result=auditRisk543Pilot(report);
 assert.equal(result.episodes,256);assert.equal(result.ticks,291131);
 assert.equal(result.summary.pilotGo,true);
});
for(const [name,mutate] of [
 ['change selected candidate',x=>{x.starts[0].arms.risk.generations[0].selectedIndex=7;}],
 ['forge reported distance',x=>{x.starts[0].arms.stock.generations[0].candidates[0].runs[0].distance+=10;}],
 ['forge causal witness',x=>{x.starts[0].arms.risk.generations[1].candidates[2].runs[0].witness='fabricated';}],
 ['replace training seed',x=>{x.starts[1].arms.stock.generations[0].seeds[0]='tampered';}],
 ['falsely claim blind evaluation',x=>{x.blindEpisodes=4;}],
 ['credit player rewards',x=>{x.safety.noPlayerRewards=false;}],
 ['misreport progress guard',x=>{x.summary.progressGuardBroken=true;}],
 ])test('pilot tamper refusal: '+name,()=>{
  const changed=structuredClone(report);mutate(changed);
  assert.throws(()=>auditRisk543Pilot(changed,{verifyGit:false}));
 });
