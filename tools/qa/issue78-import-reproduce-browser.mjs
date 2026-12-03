/** #78 acceptance: authentic ordinary compiled RunScene -> natural fatal
 * -> actual persisted canonical .bbreplay -> external CLI two fresh physics
 * replays -> redacted fixed-shape result. Never a leaderboard/Human verdict.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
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
let sender;
try{
 await boot();
 const {P,info,rec}=await recordRun({seed:'issue78-genuine',fixture:'hazard'});
 sender=P;
 assert.equal(rec.crashed,true,'Original Matter source must end naturally');
 assert.equal(info.evidence?.ok,true,'Real source run must have canonical evidence');
 assert.equal(info.evidence?.outcome,'valid','Canonical live source must be complete');
 const page=P.page;
 // Reuse the original physical player UI, not a hidden direct export or IDB
 // byte fabrication. This source harness deliberately sleeps GameLoop while
 // recording: advance only Phaser presentation frames to expose click targets.
 await page.evaluate(()=>window.__bbGame.loop.wake());
 const hasEntry=await page.evaluate(()=>!!window.__bbGame.scene.getScene('GameOverScene').entry);
 if(hasEntry)await page.keyboard.press('Escape');
 await page.evaluate(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),t=o.time.now;
  for(let i=1;i<=100;i++)g.step(t+i*16,16);
 });
 await page.waitForFunction(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene');
  return g.scene.isActive('GameOverScene')&&o?._reportButtonReady()===true;
 },null,{timeout:16000});
 const clickAt=which=>page.evaluate(which=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),v=o.ghostView;
  const z=which==='tab'?o.tabBtn.zone:which==='report'?o.reportBtn.zone:v.buttons[1].zone;
  const pt=z.getWorldTransformMatrix().transformPoint(z.width/2,z.height/2);
  const rect=g.canvas.getBoundingClientRect();
  return {x:rect.left+pt.x/g.scale.gameSize.width*rect.width,
   y:rect.top+pt.y/g.scale.gameSize.height*rect.height};
 },which);
 // #495: REPORT sits on the DETAILS tab of the Game Over report. Click the real tab button first, as a player does.
 const tabPoint=await clickAt('tab');
 await page.mouse.click(tabPoint.x,tabPoint.y);
 await page.waitForFunction(()=>window.__bbGame.scene.getScene('GameOverScene').tab==='details',null,{timeout:10000});
 const reportPoint=await clickAt('report');
 await page.mouse.click(reportPoint.x,reportPoint.y);
 await page.waitForFunction(()=>{
  const v=window.__bbGame.scene.getScene('GameOverScene').ghostView;
  return !!v?.buttons?.[1]&&!v.buttons[1].disabled;
 },null,{timeout:20000});
 await page.evaluate(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),t=o.time.now;
  for(let i=1;i<=65;i++)g.step(t+i*16,16);
  // With deterministic headless source capture, synthetic wall-clock RAF
  // doesn't advance panel tween. Only settle PRESENTATION geometry; actual
  // pointer action, file export and evidence remain entirely real.
  o.ghostView.panel.setAlpha(1).setScale(1);
 });
 const view=await page.evaluate(()=>{
  const v=window.__bbGame.scene.getScene('GameOverScene').ghostView;
  const label=v?.panel?.list?.find?.(o=>o.main?.text==='FILE HAS SEED, INPUTS AND GEAR. SHARE BY CHOICE.');
  return {modal:!!v,exportReady:!!v?.buttons?.[1]&&!v.buttons[1].disabled,
   privacyLabel:!!label,sourceRun:v?.tape?.runId};
 });
 assert.equal(view.exportReady,true);assert.equal(view.privacyLabel,true);
 assert.equal(view.sourceRun,info.tape.runId);
 const downloadPromise=page.waitForEvent('download',{timeout:15000});
 const exportPoint=await clickAt('export');
 await page.mouse.click(exportPoint.x,exportPoint.y);
 const downloaded=await downloadPromise;
 const bytes=new Uint8Array(await readFile(await downloaded.path()));
 assert.ok(bytes.length>0);
 source={bytes:Array.from(bytes),digest:info.evidence.digest,
  runId:info.tape.runId,recordId:info.record.id,
  suggestedFilename:downloaded.suggestedFilename()};
 console.log('PASS actual physical REPORT then EXPORT gave source-identical local file',
  JSON.stringify({bytes:bytes.length,origin:'player-clicked-download'}));
}finally{await sender?.close();await closeHarness();}

try{
 assert.equal(source?.runId,source?.recordId,'Source is same real crash, not a mixed private run');
 const bytes=Uint8Array.from(source.bytes),actual='sha256:'+createHash('sha256').update(bytes).digest('hex');
 assert.equal(actual,source.digest,'Actual click-downloaded bytes must match native evidence digest');
 assert.equal(source.suggestedFilename,actual.slice(7)+'.bbreplay','Download filename must match native source digest');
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
 console.log('PASS physical player-clicked canonical .bbreplay -> two isolated same-build real-physics crashes -> redacted V1 brief',JSON.stringify(receipt));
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
