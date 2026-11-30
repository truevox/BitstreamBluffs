#!/usr/bin/env node
/** Check #544 clean marketing key art, authentic cropped real RunScene sources.
 * Does NOT confer upload rights, Valve approval or proof of human gameplay.
 * Explicit independent expected ROI layout prevents silent HUD-region drift.
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join,dirname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {pngDimensions} from './check-steam-capsule-drafts.mjs';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const steam=join('docs','store','steam');
const SHA=/^[0-9a-f]{64}$/;
const sha=b=>createHash('sha256').update(b).digest('hex');
const assets=Object.freeze({
 first:'public/assets/menu/logo-bitstream-fill.svg',
 second:'public/assets/menu/logo-bluffs-fill.svg',
 opening:'docs/store/steam/screenshots/natural-play-candidates/05-real-crystal-cavern.png',
 pickup:'docs/store/steam/screenshots/natural-play-candidates/03-real-sky-jellyfish.png',
 late:'docs/store/steam/screenshots/natural-play-candidates/02-real-candy-cane.png',
});
const expected=Object.freeze({
 header:{width:920,height:430,source:'late',roi:[230,70,1340,556],scene:[0,0,920,430],logo:[462,60,428]},
 small:{width:462,height:174,source:'pickup',roi:[230,100,1110,418],scene:[0,0,462,174],logo:[20,11,410]},
 main:{width:1232,height:706,source:'late',roi:[230,70,1190,612],scene:[0,0,1232,706],logo:[635,118,545]},
 vertical:{width:748,height:896,source:'opening',roi:[260,240,680,450],scene:[0,260,748,492],logo:[92,42,564]},
});
const rejectRegions=Object.freeze([
 {name:'score-top-left',x:0,y:0,width:230,height:260},
 {name:'combo-top-right',x:1660,y:0,width:260,height:220},
 {name:'minimap-lower-left',x:0,y:700,width:480,height:250},
 {name:'bottom-qa-seed-and-controls',x:0,y:950,width:1920,height:130},
]);
const overlap=([x,y,w,h],b)=>x<b.x+b.width&&x+w>b.x&&y<b.y+b.height&&y+h>b.y;
export function verifyCleanCapsules(m,root=repo){
 const errors=[],checked=[];
 if(m?.kind!=='STEAM_GENUINE_RIDE_CLEAN_CROPPED_KEY_ART_DRAFT_V2')return {ok:false,errors:['unknown-clean-capsule-schema']};
 if(m.status!=='PREVIEW_ONLY_ART_DIRECTOR_RIGHTS_AND_OWNER_APPROVAL_REQUIRED'||
 m.uploadedToSteam!==false||m.uploadApproved!==false||m.subtitleApproved!==false||
 m.title!=='Bitstream Bluffs'||m.noSyntheticGameplay!==true||m.noNaturalHumanPlayClaim!==true||
 m.notGameplayScreenshot!==true||m.originalDraftsRemainUnchanged!==true)
  errors.push('unauthorized-approval-publication-or-misleading-gameplay-claim');
 if(!/^[a-f0-9]{40}$/.test(m.sourceGitHead||'')||
 m.inputStatus!=='genuine-scripted-run-nonteleported-candidates-NOT-upload-approved'||
 JSON.stringify(m.sourceImageDimensions)!=='[1920,1080]'||
 !String(m.composition).includes('Cropped original real RunScene frame')||
 m.requiredSteamSpecifications!=='https://partner.steamgames.com/doc/store/assets/standard'||
 m.designRules!=='https://partner.steamgames.com/doc/store/assets/rules')
  errors.push('gameplay-source-visual-crop-or-steam-provenance-invalid');
 if(JSON.stringify(m.excludedSourceRegions)!==JSON.stringify(rejectRegions))
  errors.push('hud-exclusion-rules-altered');
 let game;
 try{game=JSON.parse(readFileSync(join(root,steam,'natural-play-manifest.json'),'utf8'));}
 catch{errors.push('missing-original-real-physics-gameplay-manifest');}
 if(game?.sourceGitHead!==m.sourceGitHead||game?.status!==m.inputStatus||
 game?.humanPlayed!==false||game?.syntheticGameplay!==false)
  errors.push('gameplay-is-not-source-verified-unapproved-real-ride');
 if(Object.keys(m.sourceFiles||{}).sort().join('|')!==Object.keys(assets).sort().join('|'))
  errors.push('missing-or-extra-pixel-sources');
 for(const [id,rel] of Object.entries(assets)){
  const row=m.sourceFiles?.[id];
  if(!row||row.path!==rel||!SHA.test(row.sha256||'')){
   errors.push('source-reference-invalid:'+id);continue;
  }
  let data;
  try{data=readFileSync(join(root,rel));}catch{errors.push('source-file-missing:'+id);continue;}
  if(sha(data)!==row.sha256)errors.push('source-image-or-logo-byte-tamper:'+id);
  if(id==='first'||id==='second'){
   if(!data.toString('utf8').includes('<svg'))errors.push('not-the-original-svg-logo:'+id);
  }else{
   const names={opening:'05-real-crystal-cavern.png',pickup:'03-real-sky-jellyfish.png',late:'02-real-candy-cane.png'};
   const match=game?.screenshots?.find(s=>s.file===names[id]);
   if(match?.sha256!==row.sha256||match?.uploadApproved!==false||
     match?.meta?.crashed!==false||match?.meta?.sceneBiomeMask!==match?.biomeMask||
     match?.meta?.terrainBiomeMask!==match?.biomeMask||typeof match?.meta?.biomeLabel!=='string'||
     JSON.stringify(pngDimensions(data))!=='[1920,1080]')
    errors.push('source-real-play-manifest-or-pixels-mismatch:'+id);
  }
 }
 if(!Array.isArray(m.outputs)||m.outputs.length!==4){
  errors.push('must-have-four-unapproved-steam-capsules');return {ok:false,errors,checked};
 }
 const seen=new Set(),folder=join(root,steam,'capsules/clean-drafts');
 for(const row of m.outputs){
  const key=row?.kind,plan=expected[key];
  if(!plan||seen.has(key)||row.file!==key+'-CLEAN-DRAFT.png'){
   errors.push('unexpected-capsule-or-duplicate:'+String(key));continue;
  }
  seen.add(key);
  if(row.width!==plan.width||row.height!==plan.height||row.source!==plan.source||
   JSON.stringify(row.roi)!==JSON.stringify(plan.roi)||
   JSON.stringify(row.scene)!==JSON.stringify(plan.scene)||
   JSON.stringify(row.logo)!==JSON.stringify(plan.logo)||row.uploadApproved!==false)
   errors.push('asset-crop-logo-sizing-or-approval-altered:'+key);
  const [x,y,w,h]=row.roi||[];
  if(![x,y,w,h].every(Number.isInteger)||x<0||y<0||x+w>1920||y+h>1080||
   rejectRegions.some(region=>overlap(row.roi,region)))
   errors.push('cropped-real-gameplay-HUD-score-seed-or-unsupported-ROI:'+key);
  const [lx,ly,lw]=row.logo||[];
  const logoh=lw*42/249+lw*.83*51/205+5;
  if(![lx,ly,lw].every(Number.isInteger)||lx<0||ly<0||lw<250||lx+lw>plan.width||ly+logoh>plan.height)
   errors.push('brand-title-outside-readable-frame:'+key);
  if(!SHA.test(row.sha256||'')||!Number.isSafeInteger(row.bytes))errors.push('bad-output-hash-or-size:'+key);
  const file=resolve(folder,row.file);
  if(!file.startsWith(folder+sep)){errors.push('path-escape:'+key);continue;}
  let png;
  try{png=readFileSync(file);}catch{errors.push('missing-output:'+key);continue;}
  if(png.length<1000||png.length>16*1024*1024||sha(png)!==row.sha256||row.bytes!==png.length||
   JSON.stringify(pngDimensions(png))!==JSON.stringify([plan.width,plan.height]))
   errors.push('output-png-hash-dimension-or-bytes-mismatch:'+key);
  checked.push({kind:key,width:plan.width,height:plan.height});
 }
 if(seen.size!==4)errors.push('missing-unique-steam-capsule-types');
 const t=m.thumbnail;
 if(t?.file!=='small-120x45-CLEAN-PREVIEW.png'||t?.width!==120||t?.height!==45||t?.uploadApproved!==false||
  !SHA.test(t?.sha256||''))errors.push('smallest-steam-preview-not-checkable-or-falsely-approved');
 else{
  const b=readFileSync(join(folder,t.file));
  if(sha(b)!==t.sha256||JSON.stringify(pngDimensions(b))!=='[120,45]')
   errors.push('smallest-steam-preview-bytes-or-pixels-invalid');
 }
 return {ok:errors.length===0,errors,checked,uploadApproved:false,
  disclaimer:'Source image ROI geometry/HUD exclusion and bytes verified, NOT AI/rights survey clearance or Valve graphics approval; no human gameplay claim and not public.'};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const m=JSON.parse(readFileSync(join(repo,steam,'capsules/clean-manifest.json'),'utf8'));
 const r=verifyCleanCapsules(m);
 console.log(JSON.stringify(r,null,2));
 if(!r.ok)process.exitCode=1;
}
