/** Validate 4,440 genuine source-bounded records and audit fail-closed tamper refusal. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {auditSurvival535} from './phase0-survival535-audit.mjs';
const source=new URL('../../../docs/lab/evidence/phase0-survival535-20261129.json.gz',import.meta.url);
const raw=JSON.parse(gunzipSync(readFileSync(source)).toString('utf8'));
test('all source-clean physically measured episodes, origins, zero AI/player authority and true gate',()=>{
 const result=auditSurvival535(raw);
 assert.equal(result.episodes,4440);
 assert.equal(result.source,'38a4f22941072d5ec5f6431cd0ab0695da02a79d');
 assert.equal(result.summary.arms.stock.passingStarts>=27,raw.summary.arms.stock.passesPreregged27Of30);
 assert.equal(result.summary.arms.survival.passingStarts>=27,raw.summary.original29AcceptancePassed);
});
for(const [name,mutate] of [
 ['replace chosen winner',x=>{x.starts[0].arms.stock.generations[0].selectedIndex=(x.starts[0].arms.stock.generations[0].selectedIndex+1)%8;}],
 ['fabricate real physics distance',x=>{x.starts[0].arms.survival.generations[0].candidates[0].runs[0].distance+=4;}],
 ['replace causal checkpoint with invalid format',x=>{x.starts[0].arms.stock.generations[1].candidates[1].runs[0].witness='not-a-causal-witness';}],
 ['swap out a blind course',x=>{x.starts[29].arms.stock.blindFinal[0].seed='tampered';}],
 ['promote the model to a player reward',x=>{x.safety.noPlayerRewards=false;}],
 ['pretend a different tested source',x=>{x.sourceSha256='f'.repeat(64);}],
 ['invent a 60th independent population',x=>{x.starts.push(structuredClone(x.starts[0]));}],
]){
 test('reject altered evidence: '+name,()=>{
  const altered=structuredClone(raw);mutate(altered);
  assert.throws(()=>auditSurvival535(altered,{verifyGit:false}));
 });
}
