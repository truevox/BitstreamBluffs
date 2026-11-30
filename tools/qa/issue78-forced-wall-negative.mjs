/** #78 independent QA: a canonical SHA-matched player-downloaded report
 * whose BSOD wall was forcibly teleported outside recorded input CANNOT be
 * said to reproduce a fatal original event. Genuine click, no faked bytes.
 * One disposable local directory and no network evidence upload.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {validateEvidenceBundle} from '../../src/systems/replay/manifest.js';

const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const dist=process.env.BSB_TAKEOVER_DIST;
assert.ok(dist,'Actual compiled game build required');
const head=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const exec=promisify(execFile),dir=await mkdtemp(join(tmpdir(),'bsb78-forced-wall-'));
try{
 // The existing real Game Over browser QA physically clicked REPORT and
 // EXPORT. It forces the wall after tick 140, an action the original pad
 // tape doesn't encode: the resulting file is valid evidence of *bytes*,
 // NOT a reproducible historical source event.
 const game=await exec(process.execPath,['tools/qa/issue78-report-gameover-browser.mjs'],{
  cwd:root,env:{...process.env,BSB_ISSUE78_FORCED_OUT_DIR:dir},
  timeout:140000,maxBuffer:2*1024*1024,
 });
 assert.match(game.stdout,/REAL_GAME_OVER_LOCAL_REPORT_EXPORT_PASS/);
 const names=(await readdir(dir)).filter(n=>/^[a-f0-9]{64}\.bbreplay$/.test(n));
 assert.equal(names.length,1,'Exactly one literal player-clicked forced-wall download expected');
 const file=join(dir,names[0]);
 const bytes=new Uint8Array(await readFile(file));
 assert.equal(createHash('sha256').update(bytes).digest('hex')+'.bbreplay',names[0]);
 assert.equal(validateEvidenceBundle(bytes).ok,true,'Forced-wall file is fully canonical and digest-valid');
 let result;
 try{
  const r=await exec(process.execPath,['tools/qa/issue78-import-reproduce.mjs',
   '--file',file,'--source-commit',head,'--dist',resolve(dist)],{
   cwd:root,env:process.env,timeout:145000,maxBuffer:2*1024*1024,
  });
  result={code:0,...r};
 }catch(e){result={code:e.code||1,stdout:e.stdout||'',stderr:e.stderr||''};}
 assert.equal(result.code,1,'Rehashed but unreplayable forced-wall evidence MUST refuse');
 assert.equal(result.stdout,'','No falsely reproduced crash report may be printed');
 const lines=result.stderr.trimEnd().split('\n');
 assert.equal(lines.at(-1),'Bug report refused: replay-diverged');
 for(const secret of [file,head,names[0]])assert.ok(!result.stderr.includes(secret));
 console.log('PASS authentic click-downloaded forced-wall report: checksum valid, private independent crash reproduction REFUSED');
}finally{await rm(dir,{recursive:true,force:true});}
