import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';

const SCREENSHOT_DIR='docs/store/steam/screenshots/diverse-natural-play-candidates';
const REQUIRED_BIOMES=[
 'space-mountain','sky-jellyfish-mountain','vertigo-vents',
 'underwater-mountain','garbage-dump-glacier',
];
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

export function verifySteamDiverseNaturalManifest(manifest,root=process.cwd(),
 {sourceMode='working-tree'}={}){
 // Source-locked screenshot evidence may be reverified against the exact
 // historical producing commit. This never claims the old capture came from
 // the new camera: current-source recaptures are a different fixture.

 const errors=[];
 if(!['working-tree','pinned-commit'].includes(sourceMode))errors.push('invalid-source-mode');
 const add=(condition,code)=>{if(!condition)errors.push(code);};
 add(manifest?.schemaVersion===1,'bad-schema-version');
 add(/^[0-9a-f]{40}$/.test(manifest?.sourceGitHead||''),'bad-source-git-head');
 add(manifest?.sourceBuild?.includes('NOT Steam shipping build')===true,'misleading-build-claim');
 add(manifest?.captureHarness==='tools/store/capture-steam-diverse-natural.mjs','wrong-capture-harness');
 add(manifest?.fixedDailyRule?.dateKey==='2026-01-05'&&
  manifest?.fixedDailyRule?.ruleId==='featherweight','daily-rule-not-pinned');
 add(manifest?.biomeMask===2047,'not-all-biomes-enabled');
 add(manifest?.screenshotDimensions?.width===1920&&
  manifest?.screenshotDimensions?.height===1080,'bad-declared-dimensions');
 add(manifest?.humanPlayed===false&&manifest?.scriptedInputs===true&&
  manifest?.syntheticGameplay===false&&manifest?.teleported===false&&
  manifest?.poseEdited===false,'misleading-play-provenance');
 add(manifest?.ownerApproval===false&&manifest?.steamUploadApproved===false&&
  manifest?.rightsCleared===false,'forged-owner-or-rights-approval');
 add(Array.isArray(manifest?.screenshots)&&manifest.screenshots.length===6,
  'wrong-screenshot-count');
 const sources=manifest?.captureSourceDigests;
 add(!!sources&&Object.keys(sources).length>=20,'incomplete-source-digests');
 for(const [name,want] of Object.entries(sources||{})){
  if(!/^[0-9a-f]{64}$/.test(want)){errors.push('bad-source-digest:'+name);continue;}
  if(typeof name!=='string'||!(/^(src|tools|package-lock\.json)(\/|$)/.test(name))||
   name.includes('..')||name.startsWith('/')||name.includes('\\')){
   errors.push('unsafe-source-path:'+name);continue;
  }
  try{
   const bytes=sourceMode==='pinned-commit'
    ?execFileSync('git',['show',manifest.sourceGitHead+':'+name],{cwd:root,maxBuffer:16*1024*1024})
    :fs.readFileSync(path.resolve(root,name));
   if(sha256(bytes)!==want)errors.push('source-drift:'+name);
  }catch{errors.push(sourceMode==='pinned-commit'?'missing-pinned-source:'+name:'missing-source:'+name);}
 }
 const names=new Set(),biomes=new Set();let bsodCount=0;
 for(const item of manifest?.screenshots||[]){
  const file=item?.file;
  add(typeof file==='string'&&path.basename(file)===file,'unsafe-screenshot-name');
  if(typeof file!=='string'||names.has(file)){errors.push('duplicate-or-invalid-screenshot');continue;}
  names.add(file);
  add(item?.width===1920&&item?.height===1080,'bad-screenshot-dimensions:'+file);
  add(item?.humanPlayed===false&&item?.uploadApproved===false&&
   item?.teleported===false&&item?.poseEdited===false&&
   item?.invulnerabilityInjected===false,'misleading-screenshot-claim:'+file);
  const m=item?.meta;
  add(!!m&&m.crashed===false&&Number.isSafeInteger(m.tick)&&m.tick>0&&
   Number.isFinite(m.runDistanceMeters)&&m.runDistanceMeters>0&&
   Number.isFinite(m.speedPxS)&&typeof m.biome==='string'&&
   typeof m.generatedBy==='string'&&m.generatedBy.includes('native RunScene'),
   'invalid-native-gameplay-witness:'+file);
  if(item?.mode==='bsod'){
   bsodCount++;
   add(item?.biomeMask===2047&&item?.targetProximity>=0.6&&
    m?.bsodProximity>=0.6&&Number.isFinite(m?.bsodGapPx)&&m.bsodGapPx>0&&
    Number.isFinite(m?.bsodTimeToImpactMs)&&m.bsodTimeToImpactMs>0&&m.speedPxS>0,
    'invalid-bsod-chase-witness:'+file);
  }else if(item?.mode==='natural-biome'){
   add(item?.biomeMask===2047&&m?.runDistanceMeters>=1000,
    'invalid-natural-biome-run:'+file);
   if(typeof m?.biome==='string')biomes.add(m.biome);
  }else errors.push('unknown-capture-mode:'+file);
  try{
   const imagePath=path.resolve(root,SCREENSHOT_DIR,file);
   const base=path.resolve(root,SCREENSHOT_DIR)+path.sep;
   if(!imagePath.startsWith(base)){errors.push('screenshot-path-escape:'+file);continue;}
   const bytes=fs.readFileSync(imagePath);
   add(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
    'not-png:'+file);
   if(bytes.length>=24){
    add(bytes.readUInt32BE(16)===1920&&bytes.readUInt32BE(20)===1080,
     'png-ihdr-dimensions:'+file);
   }else errors.push('truncated-png:'+file);
   add(sha256(bytes)===item.sha256,'screenshot-hash-mismatch:'+file);
  }catch{errors.push('missing-screenshot:'+file);}
 }
 add(bsodCount===1,'need-exactly-one-bsod-chase');
 for(const biome of REQUIRED_BIOMES)add(biomes.has(biome),'missing-biome:'+biome);
 return {ok:errors.length===0,errors,biomeCount:biomes.size,screenshotCount:names.size};
}
