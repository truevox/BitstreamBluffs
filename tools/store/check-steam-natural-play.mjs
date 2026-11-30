#!/usr/bin/env node
/** #447: audit genuine native-RunScene scripted QA screenshots for owner review.
 * A pass proves exact, replayable game frames and source provenance only. It
 * never claims human play, a shipping Steam build, rights clearance or upload approval.
 */
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve,dirname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {inspectPng} from './check-steam-candidates.mjs';
import {verifySteamLegacyNaturalReview} from './check-steam-natural-play-legacy.mjs';
const gameRoot=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(gameRoot,'docs/store/steam');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const BIOMES=new Set(['debutmont','arcade-bridge','garbage-dump-glacier','pyramid-peak',
 'underwater-mountain','crystal-cavern','candy-cane-canyon','sky-jellyfish-mountain',
 'space-mountain','steampunk-slopes','micro-mountain','vertigo-vents']);
const ROLES=new Set(['opening','arcade-bridge','biome','daily','trick','bsod-chase']);
const GENERATED_BY='native RunScene with actual fixed-date daily physics / scripted inputs / nonteleported / 960x540 canvas @ 2x';
const finiteOrNull=x=>x===null||Number.isFinite(x);

export function verifySteamNaturalReview(manifest,dir=base,{sourceMode='working-tree'}={}){
 // Historical five-Debutmont captures have a separate original source-pinned
 // recipe schema. Dispatch by the SHA-checked recipe shape, never by an
 // untrusted manifest claim or missing required fields.
 try{
  const recipe=JSON.parse(readFileSync(resolve(dir,'natural-play-recipe.json')));
  if(Array.isArray(recipe?.options?.seeds)&&!Array.isArray(recipe?.options?.courses))
   return verifySteamLegacyNaturalReview(manifest,dir,{sourceMode});
 }catch{/* new-schema validator below reports missing/invalid recipe */}
 const errors=[];
 if(!['working-tree','pinned-commit'].includes(sourceMode))
  errors.push('invalid-source-verification-mode');
 const reviewDir=resolve(dir,'screenshots/natural-play-candidates');
 if(!manifest||manifest.schemaVersion!==1||!Array.isArray(manifest.screenshots))
  return {ok:false,errors:['invalid-natural-review-manifest'],candidates:0};
 if(manifest.status!=='genuine-scripted-run-nonteleported-candidates-NOT-upload-approved'||
  manifest.humanPlayed!==false||manifest.syntheticGameplay!==false||
  manifest.usesFixedDateRealDailyRule!==true||manifest.allBiomesRepresented!==false)
  errors.push('refuse-fake-player-or-final-marketing-claim');
 const sources=manifest.captureSourceDigests;
 if(!sources||typeof sources!=='object'||Array.isArray(sources)||Object.keys(sources).length!==6)
  errors.push('missing-pinned-game-source-hashes');
 else for(const [name,digest] of Object.entries(sources)){
  if(!['tools/sim/shots.mjs','tools/sim/shots-page.js','tools/sim/shots-steam-natural.js',
   'src/scenes/RunScene.js','src/constants.js','src/systems/DailyPatch.js'].includes(name)||
   !/^[a-f0-9]{64}$/.test(digest)){
   errors.push('invalid-pinned-source:'+name);continue;
  }
  try{
   const bytes=sourceMode==='pinned-commit'
    ?execFileSync('git',['show',`${manifest.sourceGitHead}:${name}`],{cwd:gameRoot,maxBuffer:16*1024*1024})
    :readFileSync(resolve(gameRoot,name));
   if(hash(bytes)!==digest)errors.push('game-source-drift-recapture-required:'+name);
  }catch{errors.push(sourceMode==='pinned-commit'
   ?'missing-pinned-source-commit-or-file:'+name:'missing-source:'+name);}
 }
 if(!/^[0-9a-f]{40}$/.test(manifest.sourceGitHead||'')||
  manifest.captureHarness!=='tools/sim/shots.mjs steamNatural'||
  typeof manifest.sourceBuild!=='string'||!manifest.sourceBuild.includes('NOT Steam'))
  errors.push('untrusted-capture-source');
 let recipe;
 try{
  const bytes=readFileSync(resolve(dir,'natural-play-recipe.json'));
  if(hash(bytes)!==manifest.recipeSha256)errors.push('capture-recipe-sha256-changed');
  recipe=JSON.parse(bytes.toString());
 }catch{errors.push('missing-capture-recipe');}
 const opts=recipe?.options||{};
 const courses=opts.courses;
 if(!Array.isArray(courses)||!courses.length||!Number.isSafeInteger(opts.frames)||
  !opts.expectedDailyRuleId)errors.push('invalid-real-game-capture-recipe');
 const courseMap=new Map();
 for(const course of courses||[]){
  if(!course||typeof course.id!=='string'||!/^[a-z0-9-]{1,48}$/.test(course.id)||
   typeof course.seed!=='string'||!/^[a-z0-9-]{1,48}$/.test(course.seed)||
   !Number.isSafeInteger(course.biomeMask)||course.biomeMask<0||
   !Array.isArray(course.captureAt)||!course.captureAt.length||
   courseMap.has(course.id))errors.push('invalid-or-duplicate-course-in-recipe');
  else courseMap.set(course.id,course);
 }
 if(manifest.screenshots.length!==5)errors.push('exactly-five-real-run-candidates-required');
 const seen=new Set(),deltas=new Set(),roles=new Set();
 for(const c of manifest.screenshots){
  const filename=c?.file;
  if(typeof filename!=='string'||!/^[0-9]{2}-real-[a-z0-9-]+\.png$/.test(filename)||seen.has(filename)){
   errors.push('unsafe-or-duplicate-candidate-filename:'+String(filename));continue;
  }
  seen.add(filename);
  if(c.uploadApproved!==false)errors.push('cannot-claim-upload-approved:'+filename);
  if(!ROLES.has(c.captureRole))errors.push('missing-or-invalid-capture-role:'+filename);
  else roles.add(c.captureRole);
  if(typeof c.label!=='string'||c.label.length<10||c.label.length>90)
   errors.push('missing-accurate-candidate-label:'+filename);
  const course=courseMap.get(c.captureId);
  if(!course){errors.push('capture-not-in-pinned-course-recipe:'+filename);continue;}
  const frames=Number.isSafeInteger(course.frames)?course.frames:opts.frames;
  const expectedPolicy=course.policy||'hazard-aware-qa-hop';
  const expectedPush=course.pushWhenSlow!==false;
  const expectedBrake=Number.isSafeInteger(course.brakeAfterFrame)?course.brakeAfterFrame:null;
  const expectedSpeedTargetAfter=Number.isSafeInteger(course.speedTargetAfterFrame)?course.speedTargetAfterFrame:null;
  const expectedSpeedTarget=Number.isFinite(course.speedTargetPxS)?course.speedTargetPxS:null;
  const expectedFlipHold=expectedPolicy==='hop-flip'?(Number.isSafeInteger(course.flipHoldMs)?course.flipHoldMs:
   Number.isSafeInteger(opts.flipHoldMs)?opts.flipHoldMs:420):null;
  if(c.seed!==course.seed||c.biomeMask!==course.biomeMask||
   !course.captureAt.includes(c.captureAtFrame)||!Number.isSafeInteger(c.captureAtFrame)||
   c.captureAtFrame<0||c.captureAtFrame>=frames)
   errors.push('not-in-pinned-real-game-capture-recipe:'+filename);
  const m=c.meta;
  if(!m||m.id!==c.captureId||m.seed!==c.seed||m.biomeMask!==c.biomeMask||
   m.sceneBiomeMask!==c.biomeMask||m.terrainBiomeMask!==c.biomeMask||
   m.dailyRuleId!==opts.expectedDailyRuleId||m.crashed!==false||
   m.generatedBy!==GENERATED_BY||typeof m.grounded!=='boolean'||
   !Number.isSafeInteger(m.tick)||m.tick<2||!Number.isFinite(m.ms)||m.ms<=0||
   !Number.isFinite(m.runDistanceMeters)||m.runDistanceMeters<=0||
   !Number.isFinite(m.worldXMeters)||m.worldXMeters<=0||!Number.isFinite(m.score)||m.score<0||
   !Number.isSafeInteger(m.completedFlips)||m.completedFlips<0||
   !Number.isFinite(m.airtimeMs)||m.airtimeMs<0||!BIOMES.has(m.biomeLabel)||
   (m.biomeLabel==='arcade-bridge'?m.biome!==null:m.biome!==m.biomeLabel)||
   !Number.isFinite(m.speedPxS)||m.speedPxS<0||
   !Number.isFinite(m.bsodProximity)||m.bsodProximity<0||m.bsodProximity>1||
   !finiteOrNull(m.bsodGapPx)||!finiteOrNull(m.bsodWallSpeedPxS)||!finiteOrNull(m.bsodTimeToImpactMs))
   errors.push('invalid-or-fabricated-gameplay-state:'+filename);
  const control=m?.controlProfile;
  if(!control||control.policy!==expectedPolicy||control.pushWhenSlow!==expectedPush||
   control.brakeAfterFrame!==expectedBrake||control.speedTargetAfterFrame!==expectedSpeedTargetAfter||
   control.speedTargetPxS!==expectedSpeedTarget||control.flipHoldMs!==expectedFlipHold)
   errors.push('control-profile-not-source-pinned:'+filename);
  if(c.captureRole==='arcade-bridge'&&m?.biomeLabel!=='arcade-bridge')
   errors.push('arcade-bridge-role-mismatch:'+filename);
  if(c.captureRole==='daily'&&m?.dailyRuleId!==opts.expectedDailyRuleId)
   errors.push('daily-shot-missing-expected-live-rule:'+filename);
  if(c.captureRole==='trick'&&!(m?.completedFlips>=1&&m?.grounded===false&&
   m?.airtimeMs>0&&m?.controlProfile?.policy==='hop-flip'))
   errors.push('trick-shot-not-physically-completed:'+filename);
  if(c.captureRole==='bsod-chase'&&!(m?.bsodProximity>=0.8&&m?.bsodGapPx<=500&&
   Number.isFinite(m?.bsodTimeToImpactMs)&&m.bsodTimeToImpactMs<=2000))
   errors.push('bsod-chase-not-physically-visible:'+filename);
  if(m?.tick!==undefined)deltas.add(`${c.captureId}:${m.tick}`);
  const full=resolve(reviewDir,filename);
  if(!full.startsWith(reviewDir+sep)){errors.push('path-traversal:'+filename);continue;}
  try{
   const bytes=readFileSync(full);
   if(bytes.length>16*1024*1024)errors.push('oversized-capture:'+filename);
   const image=inspectPng(bytes);
   if(!image.ok||image.width!==1920||image.height!==1080)errors.push('bad-gameplay-png:'+filename);
   if(hash(bytes)!==c.sha256)errors.push('modified-gameplay-image:'+filename);
  }catch{errors.push('missing-gameplay-png:'+filename);}
 }
 if(deltas.size!==5)errors.push('duplicate-in-game-capture-tick');
 try{
  const present=readdirSync(reviewDir).filter(x=>x.endsWith('.png')).sort();
  if(present.join('|')!==[...seen].sort().join('|'))errors.push('unreviewed-extra-or-missing-image');
 }catch{errors.push('cannot-read-image-directory');}
 const airborne=manifest.screenshots.filter(x=>x.meta?.grounded===false).length;
 const representedBiomes=[...new Set(manifest.screenshots.map(x=>x.meta?.biomeLabel))];
 const nonHomeBiomes=representedBiomes.filter(x=>x!=='debutmont').length;
 const bsodChaseCandidates=manifest.screenshots.filter(x=>x.captureRole==='bsod-chase').length;
 const dailyCandidates=manifest.screenshots.filter(x=>x.captureRole==='daily'&&x.meta?.dailyRuleId===opts.expectedDailyRuleId).length;
 const trickCandidates=manifest.screenshots.filter(x=>x.captureRole==='trick'&&x.meta?.completedFlips>=1).length;
 if(airborne<2)errors.push('no-action-variety-airborne');
 if(representedBiomes.length<4||nonHomeBiomes<3)errors.push('insufficient-real-biome-variety');
 if(bsodChaseCandidates!==1)errors.push('exactly-one-source-verified-bsod-chase-candidate-required');
 if(dailyCandidates!==1)errors.push('exactly-one-source-verified-daily-run-candidate-required');
 if(trickCandidates!==1)errors.push('exactly-one-source-verified-airborne-trick-required');
 if(!roles.has('biome')||!roles.has('daily')||!roles.has('trick')||!roles.has('bsod-chase'))
  errors.push('missing-required-showcase-scenario');
 return {ok:errors.length===0,errors,candidates:seen.size,airborne,representedBiomes,
  bsodChaseCandidates,dailyCandidates,trickCandidates,storeUploadReady:false,ownerApprovalRequired:true,sourceMode,
  note:'Real generated biome frames, one visible fixed-date Daily Rule run, one completed airborne flip and one physical BSOD chase; scripted QA input, local Vite build, not human play or Steam production. Rights and owner approval remain pending.'};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const manifest=JSON.parse(readFileSync(resolve(base,'natural-play-manifest.json')));
 const sourceMode=process.argv.includes('--historical')?'pinned-commit':'working-tree';
 const result=verifySteamNaturalReview(manifest,base,{sourceMode});
 console.log(result.ok?'PASS_REAL_PLAY_REVIEW_CANDIDATES':'FAIL_REAL_PLAY_REVIEW',JSON.stringify(result));
 if(!result.ok)process.exitCode=1;
}
