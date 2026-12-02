import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe,expect,test} from '@jest/globals';
import {verifySteamDiverseNaturalManifest} from '../../tools/store/steam-diverse-natural-policy.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const source=JSON.parse(fs.readFileSync(path.join(root,
 'docs/store/steam/diverse-natural-play-manifest.json'),'utf8'));
const clone=()=>JSON.parse(JSON.stringify(source));

describe('#447 diverse Steam screenshot evidence is honest and source-pinned',()=>{
 test('all six real-gameplay candidates and source hashes validate',()=>{
  expect(verifySteamDiverseNaturalManifest(source,root,{sourceMode:'pinned-commit'})).toMatchObject({
   ok:true,errors:[],screenshotCount:6,biomeCount:5
  });
 });
 test('does not silently relabel source from the pre-Pulp camera as current',()=>{
  // 2026-12-02 SIM12 recapture: the working tree now equals the capture source, so simulate a later
  // RunScene.js; working-tree mode must still refuse to relabel the old capture as current.
  const drifted=JSON.parse(JSON.stringify(source));
  drifted.captureSourceDigests['src/scenes/RunScene.js']='a'.repeat(64);
  const fresh=verifySteamDiverseNaturalManifest(drifted,root);
  expect(fresh.ok).toBe(false);
  expect(fresh.errors).toContain('source-drift:src/scenes/RunScene.js');
  expect(verifySteamDiverseNaturalManifest(source,root,{sourceMode:'pinned-commit'}).ok).toBe(true);
 });
 test('rejects any implied human-play, upload, or rights approval',()=>{
  for(const mutate of [
   m=>{m.humanPlayed=true;},
   m=>{m.ownerApproval=true;},
   m=>{m.steamUploadApproved=true;},
   m=>{m.rightsCleared=true;},
  ]){
   const m=clone();mutate(m);
   expect(verifySteamDiverseNaturalManifest(m,root,{sourceMode:'pinned-commit'}).ok).toBe(false);
  }
 });
 test('rejects missing biome evidence, weak BSOD witness, and fake crash-free state',()=>{
  const missing=clone();missing.screenshots[1].meta.biome='debutmont';
  expect(verifySteamDiverseNaturalManifest(missing,root,{sourceMode:'pinned-commit'}).errors).toContain('missing-biome:space-mountain');
  const bsod=clone();bsod.screenshots[0].meta.bsodProximity=0;
  expect(verifySteamDiverseNaturalManifest(bsod,root,{sourceMode:'pinned-commit'}).errors).toContain('invalid-bsod-chase-witness:01-bsod-chase.png');
  const crashed=clone();crashed.screenshots[2].meta.crashed=true;
  expect(verifySteamDiverseNaturalManifest(crashed,root,{sourceMode:'pinned-commit'}).errors).toContain('invalid-native-gameplay-witness:03-sky-jellyfish-mountain.png');
 });
 test('rejects modified pixels and stale source files',()=>{
  const pixels=clone();pixels.screenshots[0].sha256='0'.repeat(64);
  expect(verifySteamDiverseNaturalManifest(pixels,root,{sourceMode:'pinned-commit'}).errors).toContain('screenshot-hash-mismatch:01-bsod-chase.png');
  const code=clone();code.captureSourceDigests['src/scenes/RunScene.js']='0'.repeat(64);
  expect(verifySteamDiverseNaturalManifest(code,root,{sourceMode:'pinned-commit'}).errors).toContain('source-drift:src/scenes/RunScene.js');
 });
});
