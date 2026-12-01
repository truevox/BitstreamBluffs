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
 assert.equal(result.steamNatural.records.length,recipe.options.courses.length);
 const clips=result.steamNatural.records.flatMap(r=>r.captures);
 assert.equal(clips.length,manifest.screenshots.length);
 assert.equal(clips.length,5);
 const names=new Set();
 for(const item of manifest.screenshots){
  const source=`steam-real-${item.captureId}-${item.captureAtFrame}.png`;
  const clip=clips.find(x=>x.file===source);
  assert(clip,`Missing real physics clip: ${source}`);
  const stripRealtimePursuit=x=>{const {bsodProximity,bsodGapPx,bsodWallSpeedPxS,bsodTimeToImpactMs,...stable}=x;return stable;};
  // The BSOD visual wall is a real-time presentation subsystem, not part of the
  // deterministic 120 Hz physics contract. Preserve its original capture telemetry
  // in the manifest, but compare the causal game state exactly and re-check that
  // a replayed wall is still inside the visible chase window.
  assert.deepEqual(stripRealtimePursuit(clip.meta),stripRealtimePursuit(item.meta),
   `Causal witness changed: ${source}`);
  assert.equal(clip.meta.crashed,false);
  assert.equal(clip.meta.id,item.captureId);
  assert.equal(clip.meta.sceneBiomeMask,item.biomeMask);
  assert.equal(clip.meta.terrainBiomeMask,item.biomeMask);
  if(item.captureRole==='bsod-chase'){
   assert(clip.meta.bsodGapPx<=500&&clip.meta.bsodProximity>=0.8&&
    Number.isFinite(clip.meta.bsodTimeToImpactMs)&&clip.meta.bsodTimeToImpactMs<=2000,
    'BSOD wall was not visibly pursuing the sled on replay');
  }
  if(item.captureRole==='trick'){
   assert(clip.meta.completedFlips>=1&&!clip.meta.grounded&&clip.meta.airtimeMs>0,
    'the screenshot does not show a completed airborne flip');
  }
  assert(!names.has(source));names.add(source);
  const png=inspectPng(readFileSync(join(temp,source)));
  assert.deepEqual({ok:png.ok,width:png.width,height:png.height},
   {ok:true,width:1920,height:1080},`Not a real full-frame PNG: ${source}`);
 }
 console.log('PASS_CHROMIUM_STEAM_REAL_GAMEPLAY_RECAPTURE',JSON.stringify({
  screenshots:clips.length,realPhysicsCourses:result.steamNatural.records.map(r=>({id:r.id,seed:r.seed,biomeMask:r.biomeMask,policy:r.policy})),
  representedBiomes:[...new Set(clips.map(c=>c.meta.biomeLabel))],
  bsodChase:clips.filter(c=>c.meta.controlProfile.speedTargetPxS!==null).map(c=>({gapPx:c.meta.bsodGapPx,proximity:c.meta.bsodProximity,timeToImpactMs:c.meta.bsodTimeToImpactMs})),
  bsodPursuitTelemetry:'realtime presentation state; thresholds rechecked on replay, not asserted bit-identical to fixed-step physics',
  completedFlips:clips.map(c=>c.meta.completedFlips),
  captureTicks:clips.map(c=>c.meta.tick).sort((a,b)=>a-b),
  fixedDailyRule:true,noTeleport:true,sourceCommit:manifest.sourceGitHead,
  storeUploadReady:false,ownerApprovalRequired:true}));
}finally{rmSync(temp,{recursive:true,force:true});}
