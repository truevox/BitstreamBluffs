#!/usr/bin/env node
/**
 * One-shot recapture of the two Steam natural-play candidate inventories after a SIM change
 * (docs/store/steam/natural-play-manifest.json, 5 shots; diverse-natural-play-manifest.json, 6 shots).
 *
 *   NODE_OPTIONS=... node tools/store/recapture-steam-natural.mjs [--dry]
 *
 * It re-runs the pinned recipes through the REAL RunScene/Matter harnesses (tools/sim/shots.mjs steamNatural and
 * tools/store/capture-steam-diverse-natural.mjs), copies the fresh 1920x1080 PNGs into the review folders and
 * rewrites ONLY evidence fields: per-shot sha256/meta/captureAtFrame/label-number, recipeSha256, sourceGitHead
 * (= current HEAD, so COMMIT THE SOURCE FIRST and run this on a clean tree), captureSourceDigests, and the
 * diverse recertification record. It never touches approval/status/rights fields: every candidate stays
 * NOT upload approved. Capsule drafts (render-steam-capsule-clean-drafts.mjs) and the rights ledger hashes are
 * refreshed by separate steps (see the recapture commit); this tool prints which changed-meta keys it saw.
 */
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,copyFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const root=resolve(import.meta.dirname,'../..');
const store=join(root,'docs/store/steam');
const dry=process.argv.includes('--dry');
const sha=b=>createHash('sha256').update(b).digest('hex');
const fileSha=p=>sha(readFileSync(join(root,p)));
const git=(...a)=>execFileSync('git',a,{cwd:root,encoding:'utf8'}).trim();
const readJson=p=>JSON.parse(readFileSync(p,'utf8'));
const writeJson=(p,o)=>{if(!dry)writeFileSync(p,JSON.stringify(o,null,2)+'\n');};
const head=git('rev-parse','HEAD');
const dirty=git('status','--porcelain','--','src','tools/sim','package-lock.json','tools/store/capture-steam-diverse-natural.mjs');
if(dirty)throw Error('Refusing to pin sources from a dirty tree:\n'+dirty);
const diffKeys=(a,b)=>Object.keys({...a,...b}).filter(k=>JSON.stringify(a?.[k])!==JSON.stringify(b?.[k]));
const realtime=new Set(['bsodProximity','bsodGapPx','bsodWallSpeedPxS','bsodTimeToImpactMs']);

/* ---------- natural five ---------- */
{
 const manifestPath=join(store,'natural-play-manifest.json');
 const recipePath=join(store,'natural-play-recipe.json');
 const manifest=readJson(manifestPath),recipeBytes=readFileSync(recipePath),recipe=JSON.parse(recipeBytes);
 const temp=mkdtempSync(join(tmpdir(),'bsb-recapture-natural-'));
 try{
  const log=execFileSync(process.execPath,[join(root,'tools/sim/shots.mjs'),'steamNatural',temp,
   JSON.stringify(recipe.options)],{cwd:root,encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024});
  if(!log.includes('done 5 shots'))throw Error('natural capture did not return five shots');
  const result=readJson(join(temp,'steamNatural.json'));
  const clips=result.steamNatural.records.flatMap(r=>r.captures);
  for(const item of manifest.screenshots){
   const course=recipe.options.courses.find(c=>c.id===item.captureId);
   const frame=course.captureAt[0];
   const clip=clips.find(x=>x.file===`steam-real-${item.captureId}-${frame}.png`);
   if(!clip)throw Error('missing clip for '+item.captureId);
   const changed=diffKeys(item.meta,clip.meta);
   console.log('natural',item.file,'frame',frame,'changed meta keys:',changed.join(',')||'(none)',
    'causal-changed:',changed.filter(k=>!realtime.has(k)).join(',')||'(none)');
   item.captureAtFrame=frame;item.meta=clip.meta;
   if(item.captureRole==='bsod-chase')
    item.label=`BSOD chase: wall ${clip.meta.bsodGapPx} px behind a moving sled in Underwater Mountain`;
   const png=readFileSync(join(temp,clip.file));
   item.sha256=sha(png);
   if(!dry)copyFileSync(join(temp,clip.file),join(store,'screenshots/natural-play-candidates',item.file));
  }
  manifest.sourceGitHead=head;
  manifest.recipeSha256=sha(recipeBytes);
  for(const k of Object.keys(manifest.captureSourceDigests))manifest.captureSourceDigests[k]=fileSha(k);
  writeJson(manifestPath,manifest);
 }finally{rmSync(temp,{recursive:true,force:true});}
}

/* ---------- diverse six ---------- */
{
 const manifestPath=join(store,'diverse-natural-play-manifest.json');
 const manifest=readJson(manifestPath);
 const temp=mkdtempSync(join(tmpdir(),'bsb-recapture-diverse-'));
 const helper=join(root,'tools/store/capture-steam-diverse-natural.mjs');
 const run=(name,options)=>{
  const out=join(temp,name);
  execFileSync(process.execPath,[helper,out,JSON.stringify(options)],
   {cwd:root,encoding:'utf8',timeout:8*60*1000,maxBuffer:8*1024*1024});
  return {out,receipt:readJson(join(out,'steamNatural.json'))};
 };
 try{
  const natural=run('natural',{...manifest.recipes.naturalBiome});
  const b=manifest.recipes.bsod;
  const bsod=run('bsod',{mode:'bsod',seeds:[b.seed],frames:b.frames,biomeMask:b.biomeMask,
   accelerateFrames:b.accelerateFrames,targetSpeedPxS:b.targetSpeedPxS,targetProximity:b.targetProximity});
  if(natural.receipt.errors.length||bsod.receipt.errors.length)throw Error('diverse capture reported errors');
  const pick=(item)=>{
   if(item.mode==='bsod'){
    const c=bsod.receipt.result.capture;return {meta:c.meta,png:join(bsod.out,c.file)};
   }
   const shot=natural.receipt.shots.find(s=>s.meta.seed===item.meta.seed);
   if(!shot)throw Error('missing natural shot '+item.meta.seed);
   return {meta:shot.meta,png:join(natural.out,shot.file)};
  };
  const changedSeeds=[];
  for(const item of manifest.screenshots){
   const {meta,png}=pick(item);
   const next=Object.fromEntries(Object.keys(item.meta).map(k=>[k,meta[k]]));
   const changed=diffKeys(item.meta,next);
   console.log('diverse',item.file,'changed meta keys:',changed.join(',')||'(none)');
   if(changed.length)changedSeeds.push(item.meta.seed);
   item.meta=next;
   item.sha256=sha(readFileSync(png));
   if(!dry)copyFileSync(png,join(store,'screenshots/diverse-natural-play-candidates',item.file));
  }
  const previous=manifest.sourceGitHead;
  manifest.sourceGitHead=head;
  for(const k of Object.keys(manifest.captureSourceDigests))manifest.captureSourceDigests[k]=fileSha(k);
  manifest.recertificationEvidence={
   ...manifest.recertificationEvidence,
   reason:'SIM13 (v2.30.0 fun pass: scoring overhaul, Momentum Overclock, Glitch Mods, grounded tuck) changed causal state and the in-run HUD',
   previousSourceGitHead:previous,currentSourceGitHead:head,
   mechanism:'mechanical recapture (tools/store/recapture-steam-natural.mjs) with the unchanged recipes: all six PNGs replaced with current-source pixels; witnesses re-recorded from the new build'
    +(changedSeeds.length?' (causal witnesses that moved: '+changedSeeds.join(', ')+')':' (no causal witness moved)')
    +'; no human play, no approval, no rights claim',
  };
  manifest.recertifiedOn=new Date().toISOString().slice(0,10);
  writeJson(manifestPath,manifest);
 }finally{rmSync(temp,{recursive:true,force:true});}
}
console.log(dry?'DRY RUN: no files written':'RECAPTURED natural + diverse Steam candidates at '+head);
