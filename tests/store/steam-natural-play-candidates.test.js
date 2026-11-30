import {readFileSync} from 'node:fs';
import {verifySteamNaturalReview} from '../../tools/store/check-steam-natural-play.mjs';
import {verifySteamCandidates} from '../../tools/store/check-steam-candidates.mjs';
const root=new URL('../../docs/store/steam/',import.meta.url).pathname;
const actual=JSON.parse(readFileSync(root+'natural-play-manifest.json','utf8'));
const old=JSON.parse(readFileSync(root+'candidate-manifest.json','utf8'));
const pulpDir=root+'pulp155-recapture/';
const pulp=JSON.parse(readFileSync(pulpDir+'natural-play-manifest.json','utf8'));
const copy=x=>JSON.parse(JSON.stringify(x));

test('5 actual local natural daily-rule gameplay captures are source pinned and unapproved',()=>{
 const audit=verifySteamNaturalReview(actual,root,{sourceMode:'pinned-commit'});
 expect(audit).toMatchObject({ok:true,errors:[],candidates:5,airborne:3,
  representedBiomes:['debutmont'],storeUploadReady:false,ownerApprovalRequired:true});
 const meterScores=actual.screenshots.map(x=>x.meta.runDistanceMeters);
 expect(new Set(meterScores).size).toBe(5);
 expect(Math.max(...meterScores)).toBeGreaterThan(950);
 expect(actual.sourceGitHead).toHaveLength(40);
 expect(actual.screenshots.every(x=>x.uploadApproved===false&&x.meta.crashed===false)).toBe(true);
});
test('reject fake human input and final Steam publication approval',()=>{
 for(const edit of [x=>x.humanPlayed=true,x=>x.syntheticGameplay=true,
  x=>x.usesFixedDateRealDailyRule=false,x=>x.status='approved-for-steam-upload',
  x=>x.screenshots[0].uploadApproved=true]){
  const v=copy(actual);edit(v);
  expect(verifySteamNaturalReview(v,root,{sourceMode:'pinned-commit'}).ok).toBe(false);
 }
});
test('exact screenshot image hashes, source files and capture recipe are protected against later drift',()=>{
 const v=copy(actual);v.screenshots[2].sha256='0'.repeat(64);
 expect(verifySteamNaturalReview(v,root).errors).toContain('modified-gameplay-image:03-real-midrun-airborne.png');
 const w=copy(actual);w.captureSourceDigests['src/scenes/RunScene.js']='a'.repeat(64);
 expect(verifySteamNaturalReview(w,root,{sourceMode:'pinned-commit'}).errors.some(x=>x.includes('game-source-drift'))).toBe(true);
 expect(verifySteamNaturalReview(actual,root,{sourceMode:'working-tree'}).errors).toContain('game-source-drift-recapture-required:src/scenes/RunScene.js');
 const r=copy(actual);r.recipeSha256='0'.repeat(64);
 expect(verifySteamNaturalReview(r,root).errors).toContain('capture-recipe-sha256-changed');
});

test('P1 #155 prior source recaptures stay honestly pinned; current camera source is different',()=>{
 const audit=verifySteamNaturalReview(pulp,pulpDir,{sourceMode:'pinned-commit'});
 expect(audit).toMatchObject({ok:true,errors:[],candidates:5,airborne:3,
  representedBiomes:['debutmont'],storeUploadReady:false,ownerApprovalRequired:true,sourceMode:'pinned-commit'});
 expect(pulp.sourceGitHead).toBe(pulp.recapture.sourceCommit);
 expect(actual.sourceGitHead).not.toBe(pulp.sourceGitHead);
 // Exact-source history is unchanged; the later cosmetic camera and tick-zero
 // improvements DO NOT magically become the producing source of old images.
 const current=verifySteamNaturalReview(pulp,pulpDir,{sourceMode:'working-tree'});
 expect(current.ok).toBe(false);
 expect(current.errors).toContain('game-source-drift-recapture-required:src/scenes/RunScene.js');
});
test('reject forged biome, physical state, invalid seed, frame and missing candidate',()=>{
 for(const edit of [x=>x.screenshots[0].meta.crashed=true,
  x=>x.screenshots[0].meta.runDistanceMeters=-5,
  x=>x.screenshots[0].meta.biome='crystal-cavern',
  x=>x.screenshots[0].captureAtFrame=999,
  x=>x.screenshots[0].seed='invented-seed',
  x=>x.screenshots.pop()]){
  const v=copy(actual);edit(v);
  expect(verifySteamNaturalReview(v,root,{sourceMode:'pinned-commit'}).ok).toBe(false);
 }
});
test('old staged biome candidates remain separate, have no upload permission and are unchanged',()=>{
 expect(verifySteamCandidates(old,root)).toMatchObject({ok:true,screenshots:5});
 expect(old.status).toBe('illustrative-unapproved-candidates');
 expect(old.screenshots.every(x=>x.uploadApproved===false)).toBe(true);
 expect(actual.screenshots.some(x=>x.meta.biome!=='debutmont')).toBe(false);
});
