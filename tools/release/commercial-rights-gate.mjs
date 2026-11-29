/** P0 #448. A provenance/coverage gate, NEVER a legal-rights adjudicator.
 * Reads the immutable release index and tracked PUBLIC media identities.
 * Audit is CI-safe; --require-clearance fails while evidence remains pending.
 * Does not access private receipts, remote storage, or Steam accounts.
 */
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

export const RIGHTS_FORMAT='bsb-commercial-rights-review-v1';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const INDEX_PATH='tools/pwa/releases/melody-only-748a0670/offline-melody-index.bin';
const MANIFEST_PATH='docs/release/commercial-media-rights-review.json';
const CATALOG_PATH='docs/release/pinned-r2-song-catalog.json';
const hash=b=>createHash('sha256').update(b).digest('hex');
const mediaPattern=/\.(?:ogg|mp3|wav|flac|opus|m4a|png|jpe?g|svg|webp|gif)$/i;
const imagePattern=/\.(?:png|jpe?g|svg|webp|gif)$/i;
const digestRows=rows=>hash(rows.slice().sort().join('\n')+'\n');
const exactKeys=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&
 Object.keys(value).sort().join('|')===keys.slice().sort().join('|');
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validDate=s=>typeof s==='string'&&/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&
 !Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const reference=x=>typeof x==='string'&&x.length>=12&&x.length<=180&&
 /^private-register:[a-zA-Z0-9._/-]+$/.test(x)&&!x.includes('..');
const issue=(out,code,id)=>out.push({code,id});
const sourceId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{2,100}$/.test(id);

/** Git blob identity is NOT the audio SHA-256 or license receipt.
 * In sparse/LFS checkouts the material audio may not even be present.
 */
function trackedPublicMedia(cwd){
 const raw=execFileSync('git',['ls-files','-s','-z','--','public'],{cwd,maxBuffer:8*1024*1024});
 const result=[];
 for(const line of raw.toString('utf8').split('\0').filter(Boolean)){
  const m=/^(\d{6}) ([a-f0-9]{40,64}) 0\t(.+)$/.exec(line);
  if(!m)throw Error('Unexpected tracked-public tree entry; inspect index');
  if(!mediaPattern.test(m[3]))continue;
  result.push({path:m[3],gitBlobOid:m[2]});
 }
 return result.sort((a,b)=>a.path.localeCompare(b.path,'en'));
}
function approvedFields(){return {rightsStatus:'pending',aiGenerated:'unknown',
 steamDisclosure:'pending',evidenceRef:null,reviewer:null,reviewedOn:null};}
function manifestApproval(){return {rightsSignoff:null,steamSurvey:{
 preGeneratedMusic:'pending',preGeneratedArt:'pending',preGeneratedVoice:'pending',
 voiceInventoryReviewed:false,submissionEvidenceRef:null}};}

export async function discoverReleaseMedia({cwd=root}={}){
 const builder=await readFile(resolve(cwd,'tools/pwa/build-pwa-release.mjs'),'utf8');
 const config=builder.match(/const pinned=\{([\s\S]*?)\n\};/);
 if(!config)throw Error('Release pin missing from actual production builder');
 const pick=key=>config[1].match(new RegExp('\\b'+key+":\\s*'([^']+)'"))?.[1];
 const release=pick('release'),pinnedHash=pick('sha256'),catalogHash=pick('catalogSha256');
 if(!release||!validHash(pinnedHash)||!validHash(catalogHash))throw Error('Bad release pin');
 const compressed=await readFile(resolve(cwd,INDEX_PATH));
 if(hash(compressed)!==pinnedHash)throw Error('Release index changed without build-pinned digest update');
 const index=JSON.parse(gunzipSync(compressed));
 if(index.format!=='bb-melody-runtime-index-v1'||
  !index.release?.endsWith('/'+release+'/')||index.catalog?.[1]!==catalogHash||
  !Array.isArray(index.groups)||index.groups.length!==792)
  throw Error('Published pinned index layout changed; independently re-review');
 const songMap=new Map(),remoteObjects=new Map();
 for(const group of index.groups){
  if(!Array.isArray(group)||typeof group[0]!=='string'||!['lite','full'].includes(group[1])||!Array.isArray(group[2]))
   throw Error('Invalid pinned song group');
  const id=group[0].split(':',1)[0];if(!sourceId(id))throw Error('Unsafe source song ID');
  if(!songMap.has(id))songMap.set(id,new Map());
  for(const obj of group[2]){
   if(!Array.isArray(obj)||typeof obj[0]!=='string'||!obj[0].endsWith('.ogg'))continue;
   if(!Number.isSafeInteger(obj[1])||obj[1]<=0||!validHash(obj[2]))
    throw Error('Pinned Ogg entry invalid');
   // Lite and full variants share the logical source path but are distinct
   // encoded objects with different byte sizes/checksums.
   const identity=group[1]+':'+obj[0];
   const prior=remoteObjects.get(identity);
   if(prior&&(prior.sha256!==obj[2]||prior.size!==obj[1]))
    throw Error('Remote object path has inconsistent checksums');
   remoteObjects.set(identity,{size:obj[1],sha256:obj[2]});
   const prev=songMap.get(id).get(identity);
   if(prev&&prev!==obj[2])throw Error('Remote song object identity collision');
   songMap.get(id).set(identity,obj[2]);
  }
 }
 if(songMap.size!==33||remoteObjects.size<1000)throw Error('Unreviewed source song count');
 // Human-readable song names come only from the independently SHA-pinned R2
 // catalog snapshot, NOT guessed from filenames or untrusted review prose.
 const catalogBytes=await readFile(resolve(cwd,CATALOG_PATH));
 if(hash(catalogBytes)!==catalogHash)throw Error('Pinned R2 song catalog snapshot changed');
 const catalog=JSON.parse(catalogBytes);
 if(!Array.isArray(catalog.tracks)||catalog.tracks.length!==33)
  throw Error('Unexpected pinned R2 song catalog');
 const songTitles=new Map();
 for(const track of catalog.tracks){
  if(!sourceId(track.id)||typeof track.title!=='string'||
   !track.title.trim()||songTitles.has(track.id)||!songMap.has(track.id))
   throw Error('Song title/source identity mismatch');
  songTitles.set(track.id,track.title);
 }
 if(songTitles.size!==songMap.size)throw Error('R2 songs missing named catalog entries');
 const publicMedia=trackedPublicMedia(cwd),localBySong=new Map(),standalone=[];
 for(const f of publicMedia){
  const pack=/^public\/music\/packs\/\d+_([a-zA-Z0-9_-]+)\//.exec(f.path);
  if(pack){
   if(!songMap.has(pack[1]))throw Error('Local Ogg belongs to missing R2 song: '+pack[1]);
   if(!f.path.endsWith('.ogg'))throw Error('Unexpected tracked media in source pack');
   if(!localBySong.has(pack[1]))localBySong.set(pack[1],[]);
   localBySong.get(pack[1]).push(f.path+'\0'+f.gitBlobOid);
  }else standalone.push({path:f.path,gitBlobOid:f.gitBlobOid,
   kind:imagePattern.test(f.path)?'image':'other-audio',...approvedFields()});
 }
 const songs=[...songMap].sort(([a],[b])=>a.localeCompare(b,'en')).map(([id,assets])=>({
  sourceId:id,title:songTitles.get(id),remoteOggCount:assets.size,
  remoteOggDigest:digestRows([...assets].map(([path,sha])=>path+'\0'+sha)),
  legacyPublicOggCount:localBySong.get(id)?.length??0,
  legacyPublicOggDigest:digestRows(localBySong.get(id)??[]),
  ...approvedFields(),
 }));
 if(publicMedia.length!==4818||standalone.length!==73)
  throw Error('Tracked public media inventory changed: update reviewed scope and gate');
 return {format:RIGHTS_FORMAT,release,offlineIndexSha256:pinnedHash,
  catalogSha256:catalogHash,
  remoteOggCount:remoteObjects.size,
  remoteOggDigest:digestRows([...remoteObjects].map(([path,o])=>path+'\0'+o.sha256)),
  publicMediaCount:publicMedia.length,
  publicMediaDigest:digestRows(publicMedia.map(f=>f.path+'\0'+f.gitBlobOid)),
  songs,publicStandalone:standalone,
  ...manifestApproval()};
}

/** Scrutinize coverage separately from human-reviewed rights statements.
 * No rights approval follows from hashes, subscription, file possession or
 * successful API downloads. The approval register MUST remain human-reviewed.
 */
export function evaluateReleaseRights(inventory,manifest,{requireClearance=false}={}){
 const errors=[],pending=[];
 const topKeys=['format','release','offlineIndexSha256','catalogSha256',
  'remoteOggCount','remoteOggDigest','publicMediaCount','publicMediaDigest',
  'songs','publicStandalone','rightsSignoff','steamSurvey'];
 if(!exactKeys(manifest,topKeys)||manifest.format!==RIGHTS_FORMAT){
  issue(errors,'invalid-manifest','root');
  return {ok:false,coverage:false,commercialReleaseReady:false,errors,pending};
 }
 const compare=['release','offlineIndexSha256','catalogSha256','remoteOggCount',
  'remoteOggDigest','publicMediaCount','publicMediaDigest'];
 for(const key of compare)if(manifest[key]!==inventory[key])issue(errors,'inventory-mismatch',key);
 const sourceKeys=['sourceId','title','remoteOggCount','remoteOggDigest','legacyPublicOggCount',
  'legacyPublicOggDigest','rightsStatus','aiGenerated','steamDisclosure',
  'evidenceRef','reviewer','reviewedOn'];
 const assetKeys=['path','gitBlobOid','kind','rightsStatus','aiGenerated',
  'steamDisclosure','evidenceRef','reviewer','reviewedOn'];
 const matchItems=(kind,source,key,keys)=>{
  const given=manifest[kind],required=inventory[kind];
  if(!Array.isArray(given)||given.length!==required.length){
   issue(errors,'item-count-mismatch',kind);return;
  }
  const byKey=new Map();
  for(const v of given){
   if(!exactKeys(v,keys)||typeof v[key]!=='string'||byKey.has(v[key])){
    issue(errors,'invalid-or-duplicate-entry',kind);continue;
   }
   byKey.set(v[key],v);
  }
  const identity=kind==='songs'?['sourceId','title','remoteOggCount','remoteOggDigest',
   'legacyPublicOggCount','legacyPublicOggDigest']:['path','gitBlobOid','kind'];
  for(const entry of required){
   const id=entry[key],real=byKey.get(id);
   if(!real){issue(errors,'missing-media-source',id);continue;}
   if(identity.some(k=>real[k]!==entry[k]))issue(errors,'media-identity-changed',id);
   const state=real.rightsStatus;
   if(!['pending','cleared','replace','excluded'].includes(state)||
    !['unknown','yes','no'].includes(real.aiGenerated)||
    !['pending','disclose','not-applicable'].includes(real.steamDisclosure)){
    issue(errors,'invalid-review-state',id);continue;
   }
   if(state==='cleared'){
    if(!reference(real.evidenceRef)||typeof real.reviewer!=='string'||
     !real.reviewer.trim()||!validDate(real.reviewedOn)||real.aiGenerated==='unknown'||
     (real.aiGenerated==='yes'&&real.steamDisclosure!=='disclose')||
     (real.aiGenerated==='no'&&real.steamDisclosure!=='not-applicable'))
     issue(errors,'unsupported-clearance-claim',id);
   }else issue(pending,'rights-not-reviewed',id);
  }
 };
 matchItems('songs',inventory.songs,'sourceId',sourceKeys);
 matchItems('publicStandalone',inventory.publicStandalone,'path',assetKeys);
 const survey=manifest.steamSurvey;
 if(!exactKeys(survey,['preGeneratedMusic','preGeneratedArt','preGeneratedVoice',
  'voiceInventoryReviewed','submissionEvidenceRef']))issue(errors,'invalid-steam-survey','steamSurvey');
 else{
  if(['preGeneratedMusic','preGeneratedArt','preGeneratedVoice'].some(k=>
   !['yes','no','pending'].includes(survey[k]))||typeof survey.voiceInventoryReviewed!=='boolean')
   issue(errors,'invalid-steam-survey','responses');
  if(['preGeneratedMusic','preGeneratedArt','preGeneratedVoice'].some(k=>survey[k]==='pending')||
   !survey.voiceInventoryReviewed||!reference(survey.submissionEvidenceRef))
   issue(pending,'steam-disclosure-not-reviewed','steamSurvey');
 }
 const approval=manifest.rightsSignoff;
 if(approval===null)issue(pending,'owner-rights-signoff-missing','rightsSignoff');
 else if(!exactKeys(approval,['reviewer','reviewedOn','evidenceRegisterRef'])||
  typeof approval.reviewer!=='string'||!approval.reviewer.trim()||
  !validDate(approval.reviewedOn)||!reference(approval.evidenceRegisterRef))
  issue(errors,'invalid-owner-rights-signoff','rightsSignoff');
 const coverage=errors.length===0,ready=coverage&&pending.length===0;
 return {ok:requireClearance?ready:coverage,coverage,commercialReleaseReady:ready,
  errors,pending,counts:{songs:inventory.songs.length,remoteOgg:inventory.remoteOggCount,
   publicMedia:inventory.publicMediaCount,standalone:inventory.publicStandalone.length}};
}

async function run(){
 const cmd=process.argv[2]??'--audit';
 if(!['--audit','--require-clearance','--generate-template'].includes(cmd))
  throw Error('Usage: node tools/release/commercial-rights-gate.mjs --audit|--require-clearance|--generate-template');
 const found=await discoverReleaseMedia();
 if(cmd==='--generate-template'){
  await writeFile(resolve(root,MANIFEST_PATH),JSON.stringify(found,null,2)+'\n',{flag:'wx'});
  console.log('PENDING_RIGHTS_TEMPLATE_CREATED',JSON.stringify({file:MANIFEST_PATH,songs:found.songs.length,
   publicStandalone:found.publicStandalone.length}));return;
 }
 const manifest=JSON.parse(await readFile(resolve(root,MANIFEST_PATH),'utf8'));
 const result=evaluateReleaseRights(found,manifest,{requireClearance:cmd==='--require-clearance'});
 console.log(result.ok?'PASS_RIGHTS_INVENTORY': 'BLOCK_COMMERCIAL_RELEASE',JSON.stringify({
  ...result,errorCount:result.errors.length,pendingCount:result.pending.length,
  errors:result.errors.slice(0,8),pending:result.pending.slice(0,8),
  note:'Manifest coverage is not legal clearance. Private receipts and actual Steam survey need independent owner review.'}));
 if(!result.ok)process.exitCode=2;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
 run().catch(e=>{console.error('RIGHTS_INVENTORY_ERROR',e.message);process.exitCode=2;});
