#!/usr/bin/env node
/** #155 independent Chromium recreation of source-locked scripted QA captures.
 * This evidence is deliberately separate from #447's original marketing candidate files.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {inspectPng} from './check-steam-candidates.mjs';
import {verifySteamNaturalReview} from './check-steam-natural-play.mjs';
const root=resolve(import.meta.dirname,'../..');
const dir=join(root,'docs/store/steam/pulp155-recapture');
const manifest=JSON.parse(readFileSync(join(dir,'natural-play-manifest.json')));
const recipe=JSON.parse(readFileSync(join(dir,'natural-play-recipe.json')));
// Original #155 QA screenshot source is pinned to its recorded producer SHA;
// the latest compiled camera must independently reproduce the same run state.
const verdict=verifySteamNaturalReview(manifest,dir,{sourceMode:'pinned-commit'});
assert.equal(verdict.ok,true,'P1 #155 source-locked recapture inventory changed');
const temp=mkdtempSync(join(tmpdir(),'bsb-pulp155-steam-replay-'));
// Added QA-only diagnostics in the newer capture helper do not rewrite an
// older immutable receipt. Compare EVERY field that the historical capture
// originally pinned, exactly; never rewrite original source or scores.
const originalWitness=(actual,expected)=>Object.fromEntries(
 Object.keys(expected).map(key=>[key,actual?.[key]]));
try{
 const log=execFileSync(process.execPath,[join(root,'tools/sim/shots.mjs'),
  'steamNatural',temp,JSON.stringify(recipe.options)],{
  cwd:root,encoding:'utf8',timeout:180000,maxBuffer:2*1024*1024});
 assert(log.includes('done 5 shots'),'Capture runner did not return five screenshots');
 const result=JSON.parse(readFileSync(join(temp,'steamNatural.json'),'utf8'));
 assert.equal(result.steamNatural.records.length,3);
 const clips=result.steamNatural.records.flatMap(r=>r.captures);
 assert.equal(clips.length,5);
 for(const item of manifest.screenshots){
  // The newer QA driver uses the unpadded tick as its temporary output
  // filename; this changes no archived PNG names or provenance receipts.
  const source=`steam-real-${item.seed}-${item.captureAtFrame}.png`;
  const clip=clips.find(x=>x.file===source);
  assert(clip,`Missing real physics clip: ${source}`);
  assert.deepEqual(originalWitness(clip.meta,item.meta),item.meta,
   `Historically pinned causal witness changed: ${source}`);
  assert.equal(clip.meta.crashed,false);
  const png=inspectPng(readFileSync(join(temp,source)));
  assert.deepEqual({ok:png.ok,width:png.width,height:png.height},
   {ok:true,width:1920,height:1080},`Not a real full-frame PNG: ${source}`);
 }
 console.log('PASS_PULP155_CHROMIUM_STEAM_RECAPTURE',JSON.stringify({
  screenshots:clips.length,realPhysicsSeeds:result.steamNatural.records.map(r=>r.seed),
  captureTicks:clips.map(c=>c.meta.tick).sort((a,b)=>a-b),
  fixedDailyRule:true,noTeleport:true,sourceCommit:manifest.sourceGitHead,
  marketingAssetsUnchanged:true,storeUploadReady:false,ownerApprovalRequired:true}));
}finally{rmSync(temp,{recursive:true,force:true});}
