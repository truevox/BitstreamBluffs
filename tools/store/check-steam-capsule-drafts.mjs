#!/usr/bin/env node
/** #544: fail-closed audit of unapproved real game-art capsule drafts.
 * A valid result verifies source hashes, dimensions, bounds and unapproved
 * state only. It is NOT a content-rights, screenshot, or Steamworks approval.
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join,dirname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const repo=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const store=join(repo,'docs/store/steam');
const sizes=Object.freeze({header:[920,430],small:[462,174],main:[1232,706],vertical:[748,896]});
const files=Object.freeze({
 logo1:'public/assets/menu/logo-bitstream-fill.svg',
 logo2:'public/assets/menu/logo-bluffs-fill.svg',
 snow:'docs/store/steam/screenshots/candidates/01-opening-downhill.png',
 arcade:'docs/store/steam/screenshots/candidates/02-arcade-bridge.png',
 garbage:'docs/store/steam/screenshots/candidates/03-garbage-dump-glacier.png',
});
const expectedBackgrounds={header:'snow',small:'arcade',main:'snow',vertical:'garbage'};
const sha=b=>createHash('sha256').update(b).digest('hex');
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
export function pngDimensions(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<58||!bytes.subarray(0,8).equals(signature)||
  bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR'||
  bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')return null;
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 if(!width||!height||width>8192||height>8192)return null;
 return [width,height];
}
/** @param {any} manifest @param {string} root */
export function auditSteamCapsuleDrafts(manifest,root=repo){
 const errors=[];
 const checked=[];
 if(!manifest||manifest.kind!=='SOURCE_AUTHENTIC_BITSTREAM_STEAM_CAPSULE_DRAFT_V1')
  return {ok:false,errors:['wrong-or-missing-capsule-draft-contract']};
 if(manifest.status!=='designer-and-owner-approval-required'||manifest.uploadApproved!==false||
  manifest.subtitleApproved!==false||manifest.steamworksStatus!=='not-checked-no-access-or-appid')
  errors.push('unapproved-status-replaced-with-false-authority');
 if(manifest.title!=='Bitstream Bluffs'||manifest.noStandaloneAIGeneratedGameplay!==true||
  !String(manifest.noScreenshotAlterationClaim).includes('NEVER use these as Steam gameplay screenshots'))
  errors.push('source-gameplay-and-title-disclosure-invalid');
 if(manifest.specs!=='https://partner.steamgames.com/doc/store/assets/standard'||
  manifest.rules!=='https://partner.steamgames.com/doc/store/assets/rules'||
  manifest.sourceScreenshotStatus!=='illustrative-staged-real-gameplay-candidates-not-natural-final-play')
  errors.push('steam-rules-or-screenshot-status-misrepresented');
 let candidate;
 try{candidate=JSON.parse(readFileSync(join(root,'docs/store/steam/candidate-manifest.json'),'utf8'));}
 catch{errors.push('missing-original-game-screenshot-manifest');}
 if(candidate?.status!=='illustrative-unapproved-candidates'||
  candidate?.sourceGitHead!==manifest.sourceBuild)
  errors.push('source-gameplay-candidate-status-or-build-mismatch');
 if(Object.keys(manifest.sourceFiles||{}).sort().join('|')!==Object.keys(files).sort().join('|'))
  errors.push('added-or-missing-source-assets');
 for(const [id,path] of Object.entries(files)){
  const record=manifest.sourceFiles?.[id];
  if(!record||record.path!==path||!/^[a-f0-9]{64}$/.test(record.sha256||'')){
   errors.push('invalid-source-reference:'+id);continue;
  }
  let bytes;
  try{bytes=readFileSync(join(root,path));}catch{errors.push('missing-source:'+id);continue;}
  if(sha(bytes)!==record.sha256)errors.push('changed-source:'+id);
  if(id==='snow'||id==='arcade'||id==='garbage'){
   const which={snow:0,arcade:1,garbage:2}[id];
   if(candidate?.screenshots?.[which]?.sha256!==record.sha256||
    candidate?.screenshots?.[which]?.uploadApproved!==false)
    errors.push('original-screenshot-changed-or-falsely-approved:'+id);
   if(!pngDimensions(bytes))errors.push('original-screenshot-not-png:'+id);
  }else if(!bytes.toString('utf8').includes('<svg'))errors.push('missing-original-svg-logo:'+id);
 }
 if(!Array.isArray(manifest.images)||manifest.images.length!==4){
  errors.push('four-required-store-capsules-missing');return {ok:false,errors};
 }
 const seen=new Set();
 const folder=join(root,'docs/store/steam/capsules/drafts');
 for(const item of manifest.images){
  const id=item?.kind,shape=sizes[id];
  if(!shape||seen.has(id)||item.file!==id+'-DRAFT.png'){
   errors.push('unexpected-duplicate-or-unsafe-store-capsule:'+String(id));continue;
  }
  seen.add(id);
  if(item.width!==shape[0]||item.height!==shape[1]||
   item.backgroundSource!==expectedBackgrounds[id]||item.uploadApproved!==false)
   errors.push('invalid-capsule-dimensions-source-or-approval:'+id);
  const b=item.logoBounds;
  if(!b||[b.x,b.y,b.width,b.height].some(n=>!Number.isFinite(n)||n<0)||
   b.x+b.width>item.width||b.y+b.height>item.height||
   (id==='small'&&b.width<shape[0]*.7))
   errors.push('logo-out-of-frame-or-too-narrow:'+id);
  const target=resolve(folder,item.file);
  if(!target.startsWith(folder+sep)){
   errors.push('image-path-escape:'+id);continue;
  }
  let bytes;
  try{bytes=readFileSync(target);}catch{errors.push('image-missing:'+id);continue;}
  if(bytes.length>16*1024*1024||bytes.length<1000||
   item.bytes!==bytes.length||sha(bytes)!==item.sha256||
   JSON.stringify(pngDimensions(bytes))!==JSON.stringify(shape))
   errors.push('image-bytes-hash-or-actual-png-dimensions-invalid:'+id);
  checked.push({kind:id,width:shape[0],height:shape[1],sha256:item.sha256});
 }
 if(seen.size!==4)errors.push('four-unique-capsule-kinds-required');
 if(manifest.thumbnail?.file!=='small-120x45-PREVIEW-ONLY.png'||
  manifest.thumbnail?.width!==120||manifest.thumbnail?.height!==45||
  manifest.thumbnail?.approval!==false)errors.push('missing-safe-smallest-legibility-preview');
 else{
  const thumb=readFileSync(join(folder,manifest.thumbnail.file));
  if(JSON.stringify(pngDimensions(thumb))!=='[120,45]'||
   sha(thumb)!==manifest.thumbnail.sha256)
   errors.push('smallest-legibility-preview-corrupt');
 }
 return {ok:errors.length===0,errors,capsules:checked.length,checked,
  uploadApproved:false,steamSubmissionMade:false,
  warning:'Four source-verified unapproved key-art composites only; NOT genuine gameplay screenshots, rights clearance, Steam login, or owner authorization'};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const data=JSON.parse(readFileSync(join(store,'capsules/draft-manifest.json'),'utf8'));
 const report=auditSteamCapsuleDrafts(data);
 console.log(JSON.stringify(report,null,2));
 if(!report.ok)process.exitCode=1;
}
