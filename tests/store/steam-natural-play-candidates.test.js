import {readFileSync} from 'node:fs';
import {verifySteamNaturalReview} from '../../tools/store/check-steam-natural-play.mjs';
import {verifySteamCandidates} from '../../tools/store/check-steam-candidates.mjs';
const root=new URL('../../docs/store/steam/',import.meta.url).pathname;
const actual=JSON.parse(readFileSync(root+'natural-play-manifest.json','utf8'));
const old=JSON.parse(readFileSync(root+'candidate-manifest.json','utf8'));
const copy=x=>JSON.parse(JSON.stringify(x));

test('five source-pinned real-game QA captures show biomes, a completed flip and a physical BSOD chase',()=>{
 const audit=verifySteamNaturalReview(actual,root);
 expect(audit).toMatchObject({ok:true,errors:[],candidates:5,airborne:2,
  representedBiomes:expect.arrayContaining(['debutmont','candy-cane-canyon','sky-jellyfish-mountain','crystal-cavern','underwater-mountain']),
  bsodChaseCandidates:1,trickCandidates:1,storeUploadReady:false,ownerApprovalRequired:true});
 const meterScores=actual.screenshots.map(x=>x.meta.runDistanceMeters);
 expect(new Set(meterScores).size).toBe(5);
 expect(Math.max(...meterScores)).toBeGreaterThan(1300);
 expect(actual.sourceGitHead).toHaveLength(40);
 expect(actual.screenshots.every(x=>x.uploadApproved===false&&x.meta.crashed===false)).toBe(true);
 const trick=actual.screenshots.find(x=>x.captureRole==='trick');
 expect(trick.meta.completedFlips).toBeGreaterThanOrEqual(1);
 expect(trick.meta.grounded).toBe(false);
 const chase=actual.screenshots.find(x=>x.captureRole==='bsod-chase');
 expect(chase.meta.bsodGapPx).toBeLessThanOrEqual(500);
 expect(chase.meta.bsodProximity).toBeGreaterThanOrEqual(0.8);
 expect(chase.meta.bsodTimeToImpactMs).toBeLessThanOrEqual(2000);
});
test('reject fake human input and final Steam publication approval',()=>{
 for(const edit of [x=>x.humanPlayed=true,x=>x.syntheticGameplay=true,
  x=>x.usesFixedDateRealDailyRule=false,x=>x.status='approved-for-steam-upload',
  x=>x.screenshots[0].uploadApproved=true]){
  const v=copy(actual);edit(v);
  expect(verifySteamNaturalReview(v,root).ok).toBe(false);
 }
});
test('exact screenshot image hashes, source files and capture recipe are protected against later drift',()=>{
 const v=copy(actual);v.screenshots[2].sha256='0'.repeat(64);
 expect(verifySteamNaturalReview(v,root).errors).toContain('modified-gameplay-image:'+v.screenshots[2].file);
 const w=copy(actual);w.captureSourceDigests['src/scenes/RunScene.js']='a'.repeat(64);
 expect(verifySteamNaturalReview(w,root).errors.some(x=>x.includes('game-source-drift'))).toBe(true);
 const r=copy(actual);r.recipeSha256='0'.repeat(64);
 expect(verifySteamNaturalReview(r,root).errors).toContain('capture-recipe-sha256-changed');
});
test('reject forged biome, mask, chase, flip, physical state, control profile, frame and missing candidate',()=>{
 for(const edit of [x=>x.screenshots[0].meta.crashed=true,
  x=>x.screenshots[0].meta.runDistanceMeters=-5,
  x=>x.screenshots[0].meta.biome='crystal-cavern',
  x=>x.screenshots[0].meta.sceneBiomeMask=999,
  x=>x.screenshots.find(s=>s.captureRole==='bsod-chase').meta.bsodGapPx=9999,
  x=>x.screenshots.find(s=>s.captureRole==='trick').meta.completedFlips=0,
  x=>x.screenshots[0].meta.controlProfile.flipHoldMs=12,
  x=>x.screenshots[0].captureAtFrame=999,
  x=>x.screenshots[0].captureId='invented-id',
  x=>x.screenshots.pop()]){
  const v=copy(actual);edit(v);
  expect(verifySteamNaturalReview(v,root).ok).toBe(false);
 }
});
test('old staged biome candidates remain separate, unapproved and unchanged',()=>{
 expect(verifySteamCandidates(old,root)).toMatchObject({ok:true,screenshots:5});
 expect(old.status).toBe('illustrative-unapproved-candidates');
 expect(old.screenshots.every(x=>x.uploadApproved===false)).toBe(true);
 expect(new Set(actual.screenshots.map(x=>x.meta.biomeLabel)).size).toBeGreaterThanOrEqual(5);
});
