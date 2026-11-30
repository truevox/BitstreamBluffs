/** Tamper tests deliberately include false success and source changes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {auditHorizon554} from './phase0-horizon554-audit.mjs';
const source=new URL('../../../docs/lab/evidence/phase0-horizon554-20261129.json.gz',import.meta.url);
const original=JSON.parse(gunzipSync(readFileSync(source)).toString());
test('exact source-lock full 720 genuine 20-60s actual physical episodes',()=>{
 const audit=auditHorizon554(original);
 assert.equal(audit.episodes,720);
 assert.equal(audit.consistency.prefixChecked,360);
 assert.equal(audit.totalTicks,original.totalTicks);
});
for(const [title,change] of [
 ['replace frozen 27-weight champion',p=>{p.frozen[0].stock[0]++;}],
 ['forge a source hash',p=>{p.sourceSha256='f'.repeat(64);}],
 ['claim no learning while changing provenance',p=>{p.noNewTraining=false;}],
 ['claim a 31st policy start',p=>{p.starts.push(structuredClone(p.starts[0]));}],
 ['fabricate physical crash result',p=>{p.starts[0].horizons['7200'].risk.runs[0].crashed=false;}],
 ['fabricate physical tick count',p=>{p.starts[10].horizons['2400'].reference.runs[0].tick=0;}],
 ['fabricate score or distance',p=>{p.starts[14].horizons['7200'].stock.runs[2].distance+=100;}],
 ['replace long-run causal fingerprint',p=>{p.starts[0].horizons['7200'].risk.runs[0].witness='fabricated';}],
 ['tamper 2400 prefix witness',p=>{p.starts[0].horizons['7200'].risk.runs[0].witness2400='fabricated';}],
 ['claim extra fake course seed',p=>{p.starts[3].horizons['2400'].risk.runs[1].seed='tampered';}],
 ['fabricate original combined per-start gate',p=>{p.starts[0].horizons['2400'].stock.verdict.passes=true;}],
 ['fabricate summary pass count',p=>{p.summary.horizons['7200'].arms.stock.passingStarts=30;}],
 ['claim player rewards',p=>{p.safety.noPlayerRewards=false;}],
 ['claim different archived training provenance',p=>{p.archivedTrainedReceiptSha256='f'.repeat(64);}],
])test('reject adversarial receipt mutation: '+title,()=>{
 const p=structuredClone(original);change(p);
 assert.throws(()=>auditHorizon554(p,{verifyGit:title==='forge a source hash'}));
});
