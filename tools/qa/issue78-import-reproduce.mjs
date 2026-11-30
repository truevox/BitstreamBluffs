#!/usr/bin/env node
/** #78 developer-only local report import: no file upload, network egress,
 * account, personal data, reward or Verified claim. Requires explicit file.
 * A separate full pinned source checkout + production build is mandatory.
 */
import {parseArgs} from 'node:util';
import {open,readFile} from 'node:fs/promises';
import {constants as FS} from 'node:fs';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {repoRoot,currentBuildIdentity} from '../ruleset/lib.mjs';
import {BugReportRefusal,MAX_BUG_REPORT_BYTES,admitBugReport,briefFromVerifiedReplays} from './issue78-report-intake.js';

const root=repoRoot();
const refuse=code=>{throw new BugReportRefusal(code);};
const SHA=/^[0-9a-f]{40}$/i;
const usage='Usage: node tools/qa/issue78-import-reproduce.mjs --file /path/to/<sha256>.bbreplay --source-commit FULL_40_HEX_SHA --dist /absolute/path/to/compiled/dist\nRequires a freshly built exact-head local game. Explicit user-selected file, two independent offline loopback browser replays. Outputs ONLY a redacted local v1 crash brief; never uploads, writes saves or grants Verified status.';

export async function boundedFile(file){
 let fd;
 try{
  fd=await open(file,FS.O_RDONLY|FS.O_NOFOLLOW|FS.O_NONBLOCK);
  const stat=await fd.stat();
  if(!stat.isFile()||stat.size<10||stat.size>MAX_BUG_REPORT_BYTES)refuse('file-size');
  const buf=Buffer.allocUnsafe(stat.size+1); // +1 detects growth during the read
  let offset=0;
  while(offset<buf.length){
   const {bytesRead}=await fd.read(buf,offset,buf.length-offset,offset);
   if(!bytesRead)break;
   offset+=bytesRead;
  }
  if(offset!==stat.size)refuse('file-changed');
  return Uint8Array.from(buf.subarray(0,offset));
 }catch(e){
  if(e instanceof BugReportRefusal)throw e;
  refuse('unreadable-file');
 }finally{await fd?.close().catch(()=>{});}
}

async function main(){
 const {values}=parseArgs({options:{file:{type:'string'},'source-commit':{type:'string'},dist:{type:'string'},help:{type:'boolean',short:'h'}},strict:true});
 if(values.help){console.log(usage);return;}
 if(!values.file||!values.dist||!SHA.test(values['source-commit']||''))refuse('arguments');
 const gitHead=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 if(gitHead.toLowerCase()!==values['source-commit'].toLowerCase())refuse('source-mismatch');
 // Source checkout must be the exact committed source, not a dirty branch
 // masquerading as a pinned commit. Untracked files are irrelevant inputs
 // (test-generated fixture files never enter the game or ruleset).
 const dirty=execFileSync('git',['-C',root,'status','--porcelain','--untracked-files=no'],
  {encoding:'utf8',stdio:['ignore','pipe','ignore'],maxBuffer:1024*1024}).trim();
 if(dirty)refuse('source-dirty');
 const dist=resolve(values.dist);
 const built=await readFile(join(dist,'index.html')).catch(()=>null);
 if(!built||built.length<10||built.length>1000000)refuse('compiled-game-required');
 const expectedBuildId=currentBuildIdentity(root).record.buildId;
 const filename=basename(values.file);
 // Never open an arbitrary file before checking its exact expected filename.
 if(!/^([a-f0-9]{64})(?: \([1-9][0-9]{0,5}\))?\.bbreplay$/i.test(filename))refuse('filename');
 const bytes=await boundedFile(values.file);
 const pointer=JSON.parse(await readFile(join(root,'tools/ruleset/current.json'),'utf8'));
 const ruleset=JSON.parse(await readFile(join(root,pointer.archivePath),'utf8'));
 const admission=admitBugReport(filename,bytes,{rulesetId:pointer.rulesetId,ruleset});
 // Deliberately load the same trusted source's two existing independent real
 // native RunScene/Matter observations, in new contexts with egress blocked.
 const {boot,closeHarness}=await import('../test-takeover-browser.mjs');
 const {replay}=await import('../trust/test-real-independent-replay.mjs');
 const previous=process.env.BSB_TAKEOVER_DIST;
 process.env.BSB_TAKEOVER_DIST=dist;
 try{
  await boot();
  const a=await replay(bytes,{localOnly:true,expectedBuildId});
  if(!a?.ok)refuse('replay-diverged');
  const b=await replay(bytes,{localOnly:true,expectedBuildId});
  const brief=briefFromVerifiedReplays(a,b,admission.expected);
  console.log(JSON.stringify(brief,null,2));
 }finally{
  try{await closeHarness();}finally{
   if(previous===undefined)delete process.env.BSB_TAKEOVER_DIST;
   else process.env.BSB_TAKEOVER_DIST=previous;
  }
 }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 main().catch(e=>{
  const code=e instanceof BugReportRefusal?e.code:'local-verification-failed';
  // Never print user paths, input bytes, start state or Playwright context.
  console.error(`Bug report refused: ${code}`);
  process.exitCode=1;
 });
}
