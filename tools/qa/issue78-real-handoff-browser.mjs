/** #78 closure: actual recorded fatal Matter hazard -> player pointer REPORT/EXPORT
 * -> the exact downloaded .bbreplay -> independent LOCAL Chromium replay.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,symlink,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {boot,recordRun,closeHarness} from '../test-takeover-browser.mjs';
import {inspectEvidenceFile,reproduceEvidence} from './issue78-reproduce-bbreplay.mjs';

const nameFor=bytes=>createHash('sha256').update(bytes).digest('hex')+'.bbreplay';
const dir=await mkdtemp(join(tmpdir(),'bsb78-native-handoff-'));
let P;
try{
 await boot();
 const observed=await recordRun({seed:'A',fixture:'hazard'});
 P=observed.P;
 const {page}=P,{rec,info}=observed;
 assert.equal(rec.crashed,true,'natural hazard did not kill the original player run');
 assert.equal(info.lastCrash.cause,'hazard','the original death must be actual terrain hazard contact');
 assert.equal(info.evidence?.ok,true);
 assert.equal(info.evidence?.outcome,'valid');
 assert.equal(info.evidence?.detail,'combined');
 assert.ok(info.tape.endTick>=120&&info.tape.endTick<40000);
 await page.evaluate(()=>window.__bbGame.loop.wake());
 // Real leaderboard initials own the keyboard; Escape skips initials WITHOUT
 // granting a high score or starting another run. Advance only Phaser frames.
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),t=o.time.now;for(let i=1;i<=100;i++)g.step(t+i*16,16);});
 await page.waitForFunction(()=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene');
  return g.scene.isActive('GameOverScene')&&o?._reportButtonReady()===true;
 },null,{timeout:14000}).catch(async error=>{
  const d=await page.evaluate(()=>{const g=window.__bbGame,o=g.scene.getScene('GameOverScene');return {active:g.scene.isActive('GameOverScene'),title:g.scene.isActive('TitleScene'),pending:o._reportBoardPending,entry:!!o.entry,report:!!o.reportBtn,disabled:o.reportBtn?.disabled,left:{alpha:o.left?.alpha,scaleX:o.left?.scaleX,scaleY:o.left?.scaleY},revealDone:o.revealDone,starting:o.leaving,saveStatus:g.registry.get('lastEvidenceStatus')?.ok};});
  throw Error('PROBE '+JSON.stringify(d),{cause:error});
 });
 const clickAt=async kind=>page.evaluate(which=>{
  const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),v=o.ghostView;
  const zone=which==='report'?o.reportBtn.zone:v.buttons[1].zone;
  const pt=zone.getWorldTransformMatrix().transformPoint(zone.width/2,zone.height/2);
  const rect=g.canvas.getBoundingClientRect();
  return {x:rect.left+pt.x/g.scale.gameSize.width*rect.width,
    y:rect.top+pt.y/g.scale.gameSize.height*rect.height};
 },kind);
 await page.mouse.click(...Object.values(await clickAt('report')));
 await page.waitForFunction(()=>window.__bbGame.scene.getScene('GameOverScene').ghostView?.buttons?.[1] &&
   !window.__bbGame.scene.getScene('GameOverScene').ghostView.buttons[1].disabled,
 null,{timeout:20000});
 // The witness recorder runs in a deterministic slept GameLoop. Advance
 // the genuine Phaser CRT panel animation with headlessStep, not timers.
 await page.evaluate(()=>{const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),t=o.time.now;for(let i=1;i<=65;i++)g.step(t+i*16,16);});
 // The deterministic source recorder intentionally disables rAF. Settle
 // PRESENTATION-ONLY CRT geometry for a real pointer click; production
 // animation is separately verified by issue78-report-gameover-browser.
 await page.evaluate(()=>{const v=window.__bbGame.scene.getScene('GameOverScene').ghostView;v.panel.setAlpha(1).setScale(1);});
 await page.waitForFunction(()=>{
  const v=window.__bbGame.scene.getScene('GameOverScene').ghostView,p=v?.panel;
  return p?.alpha===1&&p.scaleX===1&&p.scaleY===1;
 },null,{timeout:8000}).catch(async e=>{const x=await page.evaluate(()=>{const g=window.__bbGame,o=g.scene.getScene('GameOverScene'),v=o.ghostView;return {alive:v?.alive,panel:{alpha:v?.panel?.alpha,scaleX:v?.panel?.scaleX,scaleY:v?.panel?.scaleY,y:v?.panel?.y},btn:v?.buttons?.[1]?.disabled,tweens:g.scene.getScene('GameOverScene').tweens.getTweens().length,loopSleeping:g.loop.sleeping,sceneTime:o.time.now};});throw Error('MODAL_SETTLE '+JSON.stringify(x),{cause:e});});
 const downloadPromise=page.waitForEvent('download',{timeout:15000});
 const exportPoint=await clickAt('export');
 await page.mouse.click(exportPoint.x,exportPoint.y);
 const download=await downloadPromise;
 const bytes=new Uint8Array(await readFile(await download.path()));
 assert.equal(download.suggestedFilename(),nameFor(bytes));
 const filepath=join(dir,download.suggestedFilename());
 await writeFile(filepath,bytes,{flag:'wx'});
 const prepared=await inspectEvidenceFile(filepath);
 assert.equal(prepared.ok,true);
 assert.equal(prepared.expected.endTick,info.tape.endTick);
 const reproduced=await reproduceEvidence(prepared,{dist:'dist',
   browserPath:process.env.CHROMIUM_EXECUTABLE});
 assert.equal(reproduced.verdict,'reproduced-unverified');
 assert.equal(reproduced.publicVerified,false);
 assert.equal(reproduced.originalHumanClaimVerified,false);
 assert.ok(reproduced.checkpointsMatched>0);
 const cli=spawnSync(process.execPath,['tools/qa/issue78-reproduce-bbreplay.mjs',
  '--file',filepath],{cwd:process.cwd(),env:process.env,encoding:'utf8',timeout:120000});
 assert.equal(cli.status,0,'the public-facing CLI must accept actual exported evidence');
 assert.equal(cli.stderr,'','successful local CLI cannot leak private diagnostics');
 const cliReceipt=JSON.parse(cli.stdout);
 assert.deepEqual(cliReceipt,reproduced,'CLI and library cannot diverge');
 assert.equal(cli.stdout.includes('seed'),false,'redacted CLI output may not contain seed');
 assert.equal(cli.stdout.includes(filepath),false,'redacted CLI output may not reveal private file path');
 console.log('PASS_78_REAL_PLAYER_EXPORT_TO_INDEPENDENT_MATTER_REPRODUCTION',
  JSON.stringify({originalCrash:'natural-hazard',playerExportBytes:bytes.length,
    matchingDigest:true,receipt:reproduced}));
 // All rejected files must remain rejected BEFORE opening an executable replay.
 const wrongName=join(dir,'0'.repeat(64)+'.bbreplay');
 await writeFile(wrongName,bytes,{flag:'wx'});
 await assert.rejects(inspectEvidenceFile(wrongName));
 const flipped=new Uint8Array(bytes);flipped[flipped.length-1]^=1;
 const corrupted=join(dir,nameFor(flipped));
 await writeFile(corrupted,flipped,{flag:'wx'});
 await assert.rejects(inspectEvidenceFile(corrupted));
 await assert.rejects(inspectEvidenceFile(join(dir,'missing.bbreplay')));
 const link=join(dir,'f'.repeat(64)+'.bbreplay');
 await symlink(filepath,link);
 await assert.rejects(inspectEvidenceFile(link));
 console.log('PASS_78_PLAYER_REPORT_TAMPER_WRONG_HASH_CORRUPTION_MISSING_SYMLINK');
}finally{
 await P?.close();
 await closeHarness();
 await rm(dir,{recursive:true,force:true});
}
