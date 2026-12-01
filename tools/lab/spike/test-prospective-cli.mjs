import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
const tool=fileURLToPath(new URL('./prospective-frozen-generalization.mjs',import.meta.url));
const receiptPath=fileURLToPath(new URL('./evidence/phase0-prospective-v1-results.json',import.meta.url));
const plan=JSON.parse(readFileSync(new URL('./evidence/phase0-prospective-v1-plan.json',import.meta.url)));
const run=args=>spawnSync(process.execPath,[tool,...args],{encoding:'utf8',timeout:60000});
// When live physics equals the plan's revision the tool launches Chromium; these
// CLI-contract tests only cover the live-revision-differs (historical) branch.
const historical={skip:SIM_REVISION===plan.simRevision&&'live SIM_REVISION equals plan; replay path needs Chromium'};

test('historical SIM9 receipt verifies against plan revision, not live code',historical,()=>{
 const r=run(['--verify-receipt',receiptPath]);
 assert.equal(r.status,0,r.stderr);
 assert.match(r.stdout,/HISTORICAL_SIM9_EVIDENCE/);
 assert.match(r.stdout,/"liveCodeEquivalenceChecked":false/);
 assert.match(r.stdout,new RegExp('"liveSimRevision":'+SIM_REVISION));
 assert.match(r.stdout,/PASS_PROSPECTIVE_RECEIPT_HISTORICAL_ONLY/);
});
test('tampered historical receipt still fails',historical,()=>{
 const dir=mkdtempSync(join(tmpdir(),'p0-'));
 const mutate=(name,fn)=>{
  const rec=JSON.parse(readFileSync(receiptPath,'utf8'));fn(rec);
  const p=join(dir,name+'.json');writeFileSync(p,JSON.stringify(rec));
  const r=run(['--verify-receipt',p]);
  assert.notEqual(r.status,0,name+' must fail');
 };
 mutate('plan-hash',r=>{r.planSha256='0'.repeat(64);});
 mutate('sim-revision',r=>{r.simRevision=plan.simRevision+1;});
 mutate('weights',r=>{r.modelWeights.champion[0]+=1;});
 mutate('seed',r=>{r.results[0].seed='phase0-prospective-blind-20261129-v1-course-999';});
 mutate('training',r=>{r.trainingAllowed=true;});
});
test('fresh evaluation refuses when live SIM_REVISION differs from the plan',historical,()=>{
 const out=join(mkdtempSync(join(tmpdir(),'p0-')),'fresh.json');
 const r=run(['--out',out]);
 assert.notEqual(r.status,0);
 assert.match(r.stderr,/Refusing a fresh evaluation/);
 assert.equal(existsSync(out),false);
});
