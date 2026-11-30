#!/usr/bin/env node
/** #447: historical v1 Debutmont-only natural-play schema verification.
 * The later multi-biome manifest has a different pinned recipe/metadata schema.
 * Preserve this validation contract instead of watering down either.
 * Default verifies the working tree; --historical verifies the exact source
 * commit named by the manifest. Neither mode grants Steam publication rights.
 */
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve,dirname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {inspectPng} from './check-steam-candidates.mjs';
const gameRoot=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const base=resolve(gameRoot,'docs/store/steam');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export function verifySteamLegacyNaturalReview(manifest,dir=base,{sourceMode='working-tree'}={}){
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
 if(!sources||typeof sources!=='object'||Array.isArray(sources)||
  Object.keys(sources).length!==6)errors.push('missing-pinned-game-source-hashes');
 else for(const [name,digest] of Object.entries(sources)){
  if(!['tools/sim/shots.mjs','tools/sim/shots-page.js',
   'tools/sim/shots-steam-natural.js','src/scenes/RunScene.js',
   'src/constants.js','src/systems/DailyPatch.js'].includes(name)||
   !/^[a-f0-9]{64}$/.test(digest)){
   errors.push('invalid-pinned-source:'+name);continue;
  }
  try {
   // Historical marketing candidates remain valid evidence for the exact
   // source commit that produced them. Current-source recaptures use the
   // working tree. Never rewrite old digests to make a newer build fit.
   const bytes=sourceMode==='pinned-commit'
    ?execFileSync('git',['show',`${manifest.sourceGitHead}:${name}`],
      {cwd:gameRoot,maxBuffer:16*1024*1024})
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
 try{const bytes=readFileSync(resolve(dir,'natural-play-recipe.json'));
  if(hash(bytes)!==manifest.recipeSha256)errors.push('capture-recipe-sha256-changed');
  recipe=JSON.parse(bytes.toString());
 }catch{errors.push('missing-capture-recipe');}
 if(manifest.screenshots.length!==5)errors.push('exactly-five-real-run-candidates-required');
 const seen=new Set(),deltas=new Set();
 for(const c of manifest.screenshots){
  const filename=c?.file;
  if(typeof filename!=='string'||!/^[0-9]{2}-real-[a-z0-9-]+\.png$/.test(filename)||seen.has(filename)){
   errors.push('unsafe-or-duplicate-candidate-filename:'+String(filename));continue;
  }
  seen.add(filename);
  if(c.uploadApproved!==false)errors.push('cannot-claim-upload-approved:'+filename);
  if(typeof c.label!=='string'||c.label.length<10||c.label.length>90)
   errors.push('missing-accurate-candidate-label:'+filename);
  if(!recipe?.options?.seeds?.includes(c.seed)||
   !recipe.options.captureAt?.[c.seed]?.includes(c.captureAtFrame)||
   !Number.isSafeInteger(c.captureAtFrame))errors.push('not-in-pinned-real-game-capture-recipe:'+filename);
  const m=c.meta;
  if(!m||m.seed!==c.seed||m.crashed!==false||
   m.generatedBy!=='native RunScene with actual fixed-date daily physics / scripted inputs / nonteleported / 960x540 canvas @ 2x'||
   typeof m.grounded!=='boolean'||!Number.isSafeInteger(m.tick)||m.tick<2||
   !Number.isFinite(m.ms)||m.ms<=0||!Number.isFinite(m.runDistanceMeters)||m.runDistanceMeters<=0||
   !Number.isFinite(m.worldXMeters)||m.worldXMeters<=0||
   !Number.isFinite(m.score)||m.score<0||m.biome!=='debutmont'||
   !Number.isFinite(m.bsodProximity)||m.bsodProximity<0||m.bsodProximity>1)
   errors.push('invalid-or-fabricated-gameplay-state:'+filename);
  if(m?.tick!==undefined)deltas.add(`${c.seed}:${m.tick}`);
  const full=resolve(reviewDir,filename);
  if(!full.startsWith(reviewDir+sep)){errors.push('path-traversal:'+filename);continue;}
  try{
   const bytes=readFileSync(full);
   if(bytes.length>16*1024*1024)errors.push('oversized-capture:'+filename);
   const image=inspectPng(bytes);
   if(!image.ok||image.width!==1920||image.height!==1080)
    errors.push('bad-gameplay-png:'+filename);
   if(hash(bytes)!==c.sha256)errors.push('modified-gameplay-image:'+filename);
  }catch{errors.push('missing-gameplay-png:'+filename);}
 }
 if(deltas.size!==5)errors.push('duplicate-in-game-capture-tick');
 try{
  const present=readdirSync(reviewDir).filter(x=>x.endsWith('.png')).sort();
  if(present.join('|')!==[...seen].sort().join('|'))errors.push('unreviewed-extra-or-missing-image');
 }catch{errors.push('cannot-read-image-directory');}
 const airborne=manifest.screenshots.filter(x=>x.meta?.grounded===false).length;
 if(airborne<2)errors.push('no-action-variety-airborne');
 return {ok:errors.length===0,errors,candidates:seen.size,airborne,
  representedBiomes:[...new Set(manifest.screenshots.map(x=>x.meta?.biome))],
  storeUploadReady:false,ownerApprovalRequired:true,sourceMode,
  note:'One opening biome only, scripted controls, fixed-date Daily Rule; visual/legal owner signoff required.'};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const manifest=JSON.parse(readFileSync(resolve(base,'natural-play-manifest.json')));
 const sourceMode=process.argv.includes('--historical')?'pinned-commit':'working-tree';
 const result=verifySteamLegacyNaturalReview(manifest,base,{sourceMode});
 console.log(result.ok?'PASS_REAL_PLAY_REVIEW_CANDIDATES':'FAIL_REAL_PLAY_REVIEW',JSON.stringify(result));
 if(!result.ok)process.exitCode=1;
}
