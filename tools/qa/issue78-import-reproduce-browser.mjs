/** #78 acceptance: authentic ordinary compiled RunScene -> natural fatal
 * -> actual persisted canonical .bbreplay -> external CLI two fresh physics
 * replays -> redacted fixed-shape result. Never a leaderboard/Human verdict.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalBytes} from '../../src/systems/replay/canonicalJson.js';
import {validateEvidenceBundle} from '../../src/systems/replay/manifest.js';
import {digestOf} from '../../src/systems/replay/canonicalSha256.js';
import {boot,recordRun,closeHarness} from '../test-takeover-browser.mjs';

const exec=promisify(execFile);
const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const dist=process.env.BSB_TAKEOVER_DIST;
assert.ok(dist,'Developer acceptance requires prebuilt production dist');
const head=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const directory=mkdtempSync(join(tmpdir(),'bsb78-evidence-intake-'));
const tool=join(root,'tools/qa/issue78-import-reproduce.mjs');
let source;
try{
 await boot();
 const {P,info}=await recordRun({seed:'issue78-genuine',fixture:'hazard'});
 try{
  source=await P.page.evaluate(async()=>{
   const g=window.__bbGame,status=g.registry.get('lastEvidenceStatus');
   if(!status?.ok||!status?.durable||typeof status.digest!=='string')
    throw Error('Actual finished normal run has no durable evidence');
   const db=await new Promise((good,bad)=>{const q=indexedDB.open('bitstream-replay-evidence');q.onsuccess=()=>good(q.result);q.onerror=()=>bad(Error('Evidence DB unavailable'));});
   try{
    const row=await new Promise((good,bad)=>{const q=db.transaction('bundles','readonly').objectStore('bundles').get(status.digest);q.onsuccess=()=>good(q.result);q.onerror=()=>bad(Error('Evidence bytes missing'));});
    if(!(row?.bytes instanceof Uint8Array))throw Error('No authentic canonical evidence bytes');
    return {bytes:Array.from(row.bytes),digest:status.digest,runId:g.registry.get('lastGhostTape')?.runId,
      recordId:g.registry.get('lastRecord')?.id};
   }finally{db.close();}
  });
 }finally{await P.close();}
}finally{await closeHarness();}

try{
 assert.equal(source?.runId,source?.recordId,'Source is same real crash, not a mixed private run');
 const bytes=Uint8Array.from(source.bytes),actual='sha256:'+createHash('sha256').update(bytes).digest('hex');
 assert.equal(actual,source.digest,'Native IndexedDB bytes identical to export digest');
 const filename=join(directory,`${actual.slice(7)}.bbreplay`);
 writeFileSync(filename,bytes);
 const cliArgs=['--file',filename,'--source-commit',head,'--dist',resolve(dist)];
 const env={...process.env,BSB_TAKEOVER_DIST:resolve(dist)};
 const run=async(args=cliArgs)=>{
  try{const r=await exec(process.execPath,[tool,...args],{cwd:root,env,timeout:150000,maxBuffer:2*1024*1024});return {code:0,...r};}
  catch(e){return {code:e.code===null?1:e.code,stdout:e.stdout||'',stderr:e.stderr||''};}
 };
 const assertRefusal=(result,code)=>{
  assert.equal(result.code,1);
  assert.equal(result.stdout,'');
  const lines=result.stderr.trimEnd().split('\n');
  assert.equal(lines.at(-1),`Bug report refused: ${code}`);
  // Node 22's warning about its own experimental SQLite implementation is
  // separate from the CLI's fixed error and must never include user data.
  for(const line of lines.slice(0,-1))assert.match(line,
   /^(?:\(node:\d+\) ExperimentalWarning: SQLite is an experimental feature and might change at any time|\(Use `node --trace-warnings \.\.\.` to show where the warning was created\))$/);
  for(const secret of [source.runId,source.digest,filename,head,'issue78-genuine'])
   assert.ok(!result.stderr.includes(secret),'Private report data leaked in refusal');
 };

 const good=await run();
 assert.equal(good.code,0,'Real .bbreplay could not reproduce the original source event twice: '+good.stderr);
 const receipt=JSON.parse(good.stdout);
 assert.equal(receipt.kind,'local-replay-crash-brief');
 assert.equal(receipt.reportVersion,1);
 assert.equal(receipt.replay.freshRuns,2);
 assert.equal(receipt.replay.matchedStateAndFatalEvent,true);
 assert.equal(receipt.replay.savedRunsOrTapes,false);
 assert.equal(receipt.build.independentlyVerified,false);
 assert.ok(['hazard','terrain','badLanding','chasm','bsod'].includes(receipt.crash.category));
 const output=JSON.stringify(receipt);
 for(const secret of [source.runId,source.digest,filename,head,'issue78-genuine','score','distanceM','startPose','publicRankEligible','runId'])
  assert.ok(!output.includes(secret),'Redacted receipt leaked source evidence or player details');
 console.log('PASS real player canonical .bbreplay -> two isolated same-build real-physics crashes -> redacted V1 brief',JSON.stringify(receipt));
 // File names/digests, existing canonical grammar, replay-score trust and
 // source commit are independently rejected without echoing private inputs.
 const altered=Uint8Array.from(bytes);altered[altered.length-1]^=1;
 writeFileSync(filename,altered);
 const digestBad=await run();
 assertRefusal(digestBad,'sha256');
 writeFileSync(filename,bytes);
 const wrongCommit=await run(['--file',filename,'--source-commit','f'.repeat(40),'--dist',resolve(dist)]);
 assertRefusal(wrongCommit,'source-mismatch');
 const inspected=validateEvidenceBundle(bytes);
 assert.equal(inspected.ok,true);
 assert.deepEqual(Object.keys(inspected.bundle).sort(),
  ['checkpoints','claims','exact','format','formatVersion','inputs','manifest','manifestDigest'].sort());
 assert.deepEqual(Object.keys(inspected.bundle.manifest.ext),[]);
 for(const banned of ['accountId','email','phone','userProfile','userId','authToken','wallet','inventory','otherRuns']){
  assert.ok(!JSON.stringify(inspected.bundle).includes('"'+banned+'"'),
    'Export contains an unrelated personal-profile field');
 }
 const fake=structuredClone(inspected.bundle);fake.claims.score+=777;
 const forged=canonicalBytes(fake),forgedDigest=createHash('sha256').update(forged).digest('hex');
 const forgedFile=join(directory,forgedDigest+'.bbreplay');writeFileSync(forgedFile,forged);
 const falseClaim=await run(['--file',forgedFile,'--source-commit',head,'--dist',resolve(dist)]);
 assertRefusal(falseClaim,'replay-diverged');
 // The v1 replay manifest intentionally permits noncritical extensions,
 // so a separately rehashed metadata-bearing file must be refused by this
 // privacy-specific BUG REPORT intake, not silently accepted.
 const polluted=structuredClone(inspected.bundle);
 polluted.manifest.info.accountId='private-account-secret';
 polluted.manifestDigest=digestOf(polluted.manifest);
 const pollutedBytes=canonicalBytes(polluted);
 const pollutedFile=join(directory,createHash('sha256').update(pollutedBytes).digest('hex')+'.bbreplay');
 writeFileSync(pollutedFile,pollutedBytes);
 const privacyFailure=await run(['--file',pollutedFile,'--source-commit',head,'--dist',resolve(dist)]);
 assertRefusal(privacyFailure,'unexpected-metadata');
 const oversized=join(directory,'a'.repeat(64)+'.bbreplay');writeFileSync(oversized,Buffer.alloc(16*1024*1024+1));
 const big=await run(['--file',oversized,'--source-commit',head,'--dist',resolve(dist)]);
 assertRefusal(big,'file-size');
 console.log('PASS authentic format, digest, source pin, score forgery, private-metadata smuggling and oversized-file fail-closed negatives');
}finally{rmSync(directory,{recursive:true,force:true});}
