#!/usr/bin/env node
/** #447 independent Chromium recreation of all 5 source-pinned real gameplay
 * review shots. --historical validates their original source commit while
 * replaying their causal witnesses on the current default-Original build.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {inspectPng} from './check-steam-candidates.mjs';
import {verifySteamNaturalReview} from './check-steam-natural-play.mjs';
const root=resolve(import.meta.dirname,'../..');
const dir=join(root,'docs/store/steam');
const manifest=JSON.parse(readFileSync(join(dir,'natural-play-manifest.json')));
const recipe=JSON.parse(readFileSync(join(dir,'natural-play-recipe.json')));
const sourceMode=process.argv.includes('--historical')?'pinned-commit':'working-tree';
const verdict=verifySteamNaturalReview(manifest,dir,{sourceMode});
assert.equal(verdict.ok,true,'Stored review inventory has changed');
const temp=mkdtempSync(join(tmpdir(),'bsb-real-play-steam-'));
try{
 const log=execFileSync(process.execPath,[join(root,'tools/sim/shots.mjs'),
  'steamNatural',temp,JSON.stringify(recipe.options)],{
  cwd:root,encoding:'utf8',timeout:180000,maxBuffer:2*1024*1024});
 assert(log.includes('done 5 shots'),'Capture runner did not return five screenshots');
 const result=JSON.parse(readFileSync(join(temp,'steamNatural.json'),'utf8'));
 assert.equal(result.steamNatural.records.length,3);
 const clips=result.steamNatural.records.flatMap(r=>r.captures);
 assert.equal(clips.length,5);
 const names=new Set();
 for(const item of manifest.screenshots){
  const source=`steam-real-${item.seed}-${String(item.captureAtFrame).padStart(4,'0')}.png`;
  const clip=clips.find(x=>x.file===source);
  assert(clip,`Missing real physics clip: ${source}`);
  assert.deepEqual(clip.meta,item.meta,`Causal witness changed: ${source}`);
  assert.equal(clip.meta.crashed,false);
  assert(!names.has(source));names.add(source);
  const png=inspectPng(readFileSync(join(temp,source)));
  assert.deepEqual({ok:png.ok,width:png.width,height:png.height},
   {ok:true,width:1920,height:1080},`Not a real full-frame PNG: ${source}`);
 }
 console.log('PASS_CHROMIUM_STEAM_REAL_GAMEPLAY_RECAPTURE',JSON.stringify({
  screenshots:clips.length,realPhysicsSeeds:result.steamNatural.records.map(r=>r.seed),
  captureTicks:clips.map(c=>c.meta.tick).sort((a,b)=>a-b),
  fixedDailyRule:true,noTeleport:true,sourceCommit:manifest.sourceGitHead,
  storeUploadReady:false,ownerApprovalRequired:true}));
}finally{rmSync(temp,{recursive:true,force:true});}
