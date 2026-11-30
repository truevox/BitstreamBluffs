import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {auditAction563} from './phase0-action563-audit.mjs';
const archive=JSON.parse(gunzipSync(readFileSync(new URL(
 '../../../docs/lab/evidence/phase0-action563-pilot-20261130.json.gz',import.meta.url))));
test('pilot original source+immutable prereg audit all 56 real physics episodes',()=>{
 const audited=auditAction563(archive);
 assert.equal(audited.episodes,56);
});
for(const [name,change] of [
 ['fake new blind',x=>{x.noFreshBlind=false;}],
 ['fake changed training policy',x=>{x.results[2].arm='risk';}],
 ['fake impossible physics distance',x=>{x.results[4].distance=Infinity;}],
 ['fake physical tick',x=>{x.results[3].tick=0;}],
 ['fake first pilot seed',x=>{x.results[0].seed='fake';}],
 ['fake causal fingerprint',x=>{x.results[0].witness='garbage';}],
 ['fake pilot episode count',x=>{x.episodeCount=57;}],
 ['fake source SHA',x=>{x.sourceSha256='f'.repeat(64);}],
 ['fake archived-trained SHA',x=>{x.archivedSha='f'.repeat(64);}],
 ['fake policy gate',x=>{x.plan.gate.etaMaxMs=999;}],
 ['fake intervention event',x=>{x.results[1].counts.forcedHop++;}],
 ['fake impossible tilt count',x=>{x.results[2].counts.stabilizerTilt=100000;}],
 ['fake renderer rewards',x=>{x.browserErrors.push('fake');}],
])test('reject falsified receipt: '+name,()=>{
 const report=structuredClone(archive);change(report);
 assert.throws(()=>auditAction563(report,{verifyGit:name==='fake source SHA'}));
});
