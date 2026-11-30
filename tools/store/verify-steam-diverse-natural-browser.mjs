#!/usr/bin/env node
/** Re-run every diverse Steam candidate through real RunScene/Matter in Chromium.
 * Compare exact causal-adjacent gameplay metadata, not GPU-specific PNG bytes.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {verifySteamDiverseNaturalManifest} from './steam-diverse-natural-policy.mjs';

const root=resolve(import.meta.dirname,'../..');
const manifest=JSON.parse(readFileSync(resolve(root,
 'docs/store/steam/diverse-natural-play-manifest.json'),'utf8'));
const sourceMode=process.argv.includes('--historical')?'pinned-commit':'working-tree';
const audit=verifySteamDiverseNaturalManifest(manifest,root,{sourceMode});
assert.equal(audit.ok,true,'Historical diverse capture inventory/source provenance changed: '+JSON.stringify(audit.errors));
const helper=resolve(root,'tools/store/capture-steam-diverse-natural.mjs');
const temp=mkdtempSync(join(tmpdir(),'bsb-steam-diverse-replay-'));
// The newer Steam capture helper adds *diagnostic* fields. Preserve the full
// exact historical physics witness contract, without pretending the original
// manifest contained those additional measurements. Every key originally
// pinned by #592 must still be equal to the newly executed real Matter result.
const originalWitness=(actual,expected)=>Object.fromEntries(
 Object.keys(expected).map(key=>[key,actual?.[key]]));
const run=options=>{
 const out=join(temp,String(Date.now())+'-'+Math.random().toString(16).slice(2));
 const log=execFileSync(process.execPath,[helper,out,JSON.stringify(options)],{
  cwd:root,encoding:'utf8',timeout:8*60*1000,maxBuffer:4*1024*1024
 });
 const receipt=JSON.parse(readFileSync(join(out,'steamNatural.json'),'utf8'));
 return {receipt,log};
};
try{
 const natural=run({...manifest.recipes.naturalBiome});
 assert.equal(natural.receipt.result.mode,'natural-biome');
 const naturalMeta=natural.receipt.shots.map(x=>x.meta);
 const expectedNatural=manifest.screenshots.filter(x=>x.mode==='natural-biome').map(x=>x.meta);
 assert.deepEqual(naturalMeta.map((actual,i)=>originalWitness(actual,expectedNatural[i])),
  expectedNatural,'Natural RunScene/Matter pinned gameplay metadata drifted');
 assert.equal(natural.receipt.errors.length,0);
 const b=manifest.recipes.bsod;
 const bsod=run({mode:'bsod',seeds:[b.seed],frames:b.frames,biomeMask:b.biomeMask,
  accelerateFrames:b.accelerateFrames,targetSpeedPxS:b.targetSpeedPxS,
  targetProximity:b.targetProximity});
 assert.equal(bsod.receipt.result.mode,'bsod');
 const bsodOriginal=manifest.screenshots.find(x=>x.mode==='bsod').meta;
 assert.deepEqual(originalWitness(bsod.receipt.result.capture.meta,bsodOriginal),
  bsodOriginal,'BSOD pursuit RunScene/Matter pinned gameplay witness drifted');
 assert.equal(bsod.receipt.errors.length,0);
 console.log('PASS_STEAM_DIVERSE_REAL_BROWSER_RECAPTURE',JSON.stringify({
  screenshots:manifest.screenshots.length,
  biomes:expectedNatural.map(x=>x.biome),
  bsod:{proximity:bsod.receipt.result.capture.meta.bsodProximity,
   gapPx:bsod.receipt.result.capture.meta.bsodGapPx,
   speedPxS:bsod.receipt.result.capture.meta.speedPxS},
  fixedDailyRule:manifest.fixedDailyRule,
  ownerApproval:false,steamUploadApproved:false,sourceMode
 }));
}finally{rmSync(temp,{recursive:true,force:true});}
