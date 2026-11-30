#!/usr/bin/env node
/** P0 #448: store-page-only candidate asset rights/inventory gate.
 * Does NOT investigate paid-game R2/music or adjudicate legal ownership.
 * Exact file/source coverage is audited separately from human rights approval.
 */
import {readFileSync,readdirSync,statSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
export const FORMAT='bsb-steam-marketing-scope-v1';
const ROOT=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const REVIEW='docs/store/steam/marketing-rights-review.json';
const MEDIA_FOLDERS=['docs/store/steam/screenshots','docs/store/steam/capsules'];
const LOGO_FILES=['public/assets/menu/logo-bitstream-fill.svg','public/assets/menu/logo-bluffs-fill.svg'];
const cleanPath=x=>typeof x==='string'&&x.length>0&&x.length<=220&&
 !x.includes('..')&&!x.startsWith('/')&&!x.includes('\\')&&
 /^[a-zA-Z0-9_./-]+$/.test(x);
const sha=b=>createHash('sha256').update(b).digest('hex');
const auditRef=x=>typeof x==='string'&&/^private-register:[a-zA-Z0-9_-][a-zA-Z0-9_./-]{10,150}$/.test(x)&&!x.includes('..');
const isoDate=s=>typeof s==='string'&&/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(s)&&
 new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const storeScopes=['screenshot','capsule','logo','preview'];

/** Honest complete discovery: all current Steam screenshots/capsule PNGs, plus
 * the two existing logotypes. An unregistered NEW file is an error, not a
 * claim that the older review remains exhaustive. */
export function discoverMarketingMedia({cwd=ROOT}={}){
 const found=[...LOGO_FILES];
 const walk=dir=>{
  for(const d of readdirSync(resolve(cwd,dir),{withFileTypes:true})){
   const p=dir+'/'+d.name;
   if(d.isSymbolicLink())throw Error('Symlink in marketing media tree '+p);
   if(d.isDirectory())walk(p);
   else if(d.isFile()&&/\.(png|jpg|jpeg|webp|svg|gif)$/i.test(d.name))found.push(p);
  }
 };
 for(const dir of MEDIA_FOLDERS)walk(dir);
 const unique=[...new Set(found)].sort();
 return unique.map(path=>{
  if(!cleanPath(path))throw Error('Unsafe marketing media path');
  const full=resolve(cwd,path);
  if(!full.startsWith(cwd+sep)||!statSync(full).isFile())throw Error('Invalid media');
  const bytes=readFileSync(full);
  if(bytes.length>16*1024*1024)throw Error('Oversized marketing media: '+path);
  let role=LOGO_FILES.includes(path)?'logo':path.includes('120x45-')?'preview':
   path.includes('/capsules/')?'capsule':'screenshot';
  return {path,sha256:sha(bytes),role,bytes:bytes.length,
   rightsStatus:'pending',aiOrigin:'unknown',evidenceRef:null,
   reviewer:null,reviewedOn:null,selectedForStore:false,ownerApproved:false};
 });
}
const expectedKeys=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
 Object.keys(obj).sort().join('|')===keys.slice().sort().join('|');

/** Validity of an existing ledger is not permission to use ANY candidate. */
export function evaluateMarketingMedia(found,ledger,{requireStorefront=false}={}){
 const errors=[],pending=[];
 const missing=(code,path)=>errors.push({code,path});
 const mark=(code,path)=>pending.push({code,path});
 if(!expectedKeys(ledger,['format','scope','status','source','assets','ownerSignoff','contentSurvey'])||
  ledger.format!==FORMAT||ledger.scope!=='storefront-assets-only-no-paid-game-audio'||
  !['owner-review-pending','owner-approved-with-evidence'].includes(ledger.status))
  return {ok:false,coverage:false,storefrontReady:false,errors:[{code:'bad-ledger',path:'root'}],pending};
 const names=['path','sha256','role','bytes','rightsStatus','aiOrigin',
  'evidenceRef','reviewer','reviewedOn','selectedForStore','ownerApproved'];
 const expected=new Map(found.map(x=>[x.path,x]));
 if(!Array.isArray(ledger.assets)||ledger.assets.length!==found.length)
  missing('marketing-media-count-mismatch','assets');
 const actual=new Map();
 for(const f of Array.isArray(ledger.assets)?ledger.assets:[]){
  if(!expectedKeys(f,names)||!cleanPath(f.path)||actual.has(f.path)){
   missing('bad-or-duplicate-media-row','assets');continue;
  }
  actual.set(f.path,f);
 }
 const selected=[];
 for(const [path,upstream] of expected){
  const entry=actual.get(path);
  if(!entry){missing('missing-marketing-media',path);continue;}
  if(['sha256','role','bytes'].some(k=>entry[k]!==upstream[k]))
   missing('source-sha-or-role-drift',path);
  if(!storeScopes.includes(entry.role)||
   !['pending','cleared','excluded'].includes(entry.rightsStatus)||
   !['unknown','yes','no'].includes(entry.aiOrigin)||
   typeof entry.selectedForStore!=='boolean'||typeof entry.ownerApproved!=='boolean')
   missing('invalid-review-field',path);
  if(entry.rightsStatus==='cleared'){
   if(!auditRef(entry.evidenceRef)||!isoDate(entry.reviewedOn)||
    typeof entry.reviewer!=='string'||entry.reviewer.trim().length<2||
    entry.aiOrigin==='unknown')missing('unsupported-asset-clearance',path);
  }else if(entry.selectedForStore)mark('selected-media-rights-pending',path);
  // Unselected development candidates DO NOT need commercial clearance
  // merely to post a wishlist page. Paid-game audio is wholly out of scope.
  if(entry.selectedForStore){
   selected.push(entry);
   if(entry.role==='preview'||entry.rightsStatus!=='cleared'||!entry.ownerApproved)
    missing('selected-without-cleared-rights-or-approval',path);
  }else if(entry.ownerApproved)missing('approval-not-bound-to-selected-media',path);
 }
 for(const path of actual.keys())if(!expected.has(path))missing('orphan-rights-row',path);
 const expectedSource={
  staged:'docs/store/steam/candidate-manifest.json',
  realPlay:'docs/store/steam/natural-play-manifest.json',
  originalCapsules:'docs/store/steam/capsules/draft-manifest.json',
 };
 const cleanManifestPath='docs/store/steam/capsules/clean-manifest.json';
 if(existsSync(resolve(ROOT,cleanManifestPath)))expectedSource.cleanCapsules=cleanManifestPath;
 if(!expectedKeys(ledger.source,Object.keys(expectedSource))||
  Object.entries(expectedSource).some(([k,v])=>ledger.source[k]!==v))
  missing('source-manifests-unpinned','source');
 // The three original source inventories may evolve; never trust a manifest
 // which silently drops or misidentifies an actual store media source.
 const fromFiles=[];
 for(const [role,filename] of Object.entries(expectedSource)){
  let m;
  try{m=JSON.parse(readFileSync(resolve(ROOT,filename),'utf8'))}
  catch{missing('missing-marketing-source-manifest',filename);continue;}
  const group=role==='originalCapsules'?m.images:
   role==='cleanCapsules'?m.outputs:m.screenshots;
  if(!Array.isArray(group)){missing('broken-source-manifest',filename);continue;}
  const folder=role==='originalCapsules'?'docs/store/steam/capsules/drafts':
    role==='cleanCapsules'?'docs/store/steam/capsules/clean-drafts':
    role==='staged'?'docs/store/steam/screenshots/candidates':
      'docs/store/steam/screenshots/natural-play-candidates';
  for(const item of group){
   const path=folder+'/'+item.file;
   if(!cleanPath(path)||!expected.has(path)||
     item.sha256!==expected.get(path).sha256||item.uploadApproved!==false)
    missing('source-image-sha-or-approval-mismatch',path);
   fromFiles.push(path);
  }
  if(role==='originalCapsules'||role==='cleanCapsules'){
   const path=folder+'/'+m.thumbnail?.file;
   if(!cleanPath(path)||!expected.has(path)||
     m.thumbnail?.sha256!==expected.get(path)?.sha256||
     (role==='cleanCapsules'?m.thumbnail?.uploadApproved!==false:m.thumbnail?.approval!==false))
    missing('preview-image-invalid-or-claimed-approved',path);
   fromFiles.push(path);
   for(const obj of Object.values(m.sourceFiles??{})){
    if(!cleanPath(obj.path)||!expected.has(obj.path)||
       expected.get(obj.path)?.sha256!==obj.sha256)
     missing('capsule-input-asset-sha-invalid',obj.path);
   }
  }
 }
 if(new Set(fromFiles).size!==fromFiles.length)
  missing('duplicate-source-image-entry','source');
 // A brand owner must approve both final media and accurate Steam content survey.
 const survey=ledger.contentSurvey;
 if(!expectedKeys(survey,['preGeneratedMusic','preGeneratedArt','preGeneratedVoice',
  'preGeneratedStoreArt','liveGeneratedGameContent',
  'aiDisclosureReviewed','matureContentReviewed','submissionEvidenceRef'])||
  ['preGeneratedMusic','preGeneratedArt','preGeneratedVoice',
   'preGeneratedStoreArt','liveGeneratedGameContent'].some(key=>
    !['pending','yes','no'].includes(survey[key]))||
  typeof survey.aiDisclosureReviewed!=='boolean'||
  typeof survey.matureContentReviewed!=='boolean'||
  !(survey.submissionEvidenceRef===null||auditRef(survey.submissionEvidenceRef)))
  missing('invalid-content-survey','contentSurvey');
 else if(['preGeneratedMusic','preGeneratedArt','preGeneratedVoice',
    'preGeneratedStoreArt','liveGeneratedGameContent'].some(key=>survey[key]==='pending')||
   !survey.aiDisclosureReviewed||!survey.matureContentReviewed||!auditRef(survey.submissionEvidenceRef))
  mark('owner-steam-survey-still-pending','contentSurvey');
 if(ledger.ownerSignoff===null)mark('owner-marketing-approval-pending','ownerSignoff');
 else if(!expectedKeys(ledger.ownerSignoff,['reviewer','reviewedOn','privateEvidenceRef'])||
  typeof ledger.ownerSignoff.reviewer!=='string'||ledger.ownerSignoff.reviewer.trim().length<2||
  !isoDate(ledger.ownerSignoff.reviewedOn)||!auditRef(ledger.ownerSignoff.privateEvidenceRef))
  missing('invalid-owner-signoff','ownerSignoff');
 if(ledger.status!=='owner-approved-with-evidence')
  mark('owner-has-not-authorized-final-storefront','status');
 if(selected.filter(x=>x.role==='screenshot').length<5)
  mark('five-final-gameplay-screenshots-not-selected','screenshots');
 if(selected.filter(x=>x.role==='capsule').length<4)
  mark('four-store-capsules-not-selected','capsules');
 const coverage=errors.length===0,storefrontReady=coverage&&pending.length===0;
 return {ok:requireStorefront?storefrontReady:coverage,
  coverage,storefrontReady,errors,pending,counts:{media:found.length,
   selected:selected.length,selectedScreenshots:selected.filter(x=>x.role==='screenshot').length,
   selectedCapsules:selected.filter(x=>x.role==='capsule').length}};
}
function run(){
 const mode=process.argv[2]||'--audit';
 if(!['--audit','--require-storefront','--generate-template'].includes(mode))throw Error('Unknown mode');
 const found=discoverMarketingMedia();
 if(mode==='--generate-template'){
  const ledger={format:FORMAT,scope:'storefront-assets-only-no-paid-game-audio',
   status:'owner-review-pending',source:{
    staged:'docs/store/steam/candidate-manifest.json',
    realPlay:'docs/store/steam/natural-play-manifest.json',
    originalCapsules:'docs/store/steam/capsules/draft-manifest.json'},
   assets:found,ownerSignoff:null,contentSurvey:{preGeneratedMusic:'pending',
    preGeneratedArt:'pending',preGeneratedVoice:'pending',
    preGeneratedStoreArt:'pending',liveGeneratedGameContent:'pending',
    aiDisclosureReviewed:false,
    matureContentReviewed:false,submissionEvidenceRef:null}};
  writeFileSync(resolve(ROOT,REVIEW),JSON.stringify(ledger,null,2)+'\n',{flag:'wx'});
  console.log('TEMPLATE_CREATED',JSON.stringify({media:found.length,review:REVIEW}));return;
 }
 const ledger=JSON.parse(readFileSync(resolve(ROOT,REVIEW),'utf8'));
 const result=evaluateMarketingMedia(found,ledger,{requireStorefront:mode==='--require-storefront'});
 console.log(result.ok?'PASS_STOREFRONT_MEDIA_INVENTORY':'BLOCK_STOREFRONT_MEDIA',JSON.stringify({
  ...result,errors:result.errors.slice(0,6),pending:result.pending.slice(0,6),
  note:'Candidate file coverage is NOT a license, Steamworks content survey or owner upload authorization.'}));
 if(!result.ok)process.exitCode=2;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{run()}catch(e){console.error('MARKETING_RIGHTS_GATE_ERROR',e.message);process.exitCode=2;}
}
