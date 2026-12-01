/** #448: a build identity/provenance COVERAGE check, not legal advice. */
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {discoverReleaseMedia,evaluateReleaseRights,RIGHTS_FORMAT} from '../../tools/release/commercial-rights-gate.mjs';
const clone=x=>JSON.parse(JSON.stringify(x));
const candidateRef='private-register:qa/fixture-only-not-legal-evidence';
let inventory,manifest;
beforeAll(async()=>{
 inventory=await discoverReleaseMedia();
 manifest=JSON.parse(await readFile('docs/release/commercial-media-rights-review.json','utf8'));
});

test('real pinned R2 release and tracked-public media are both covered, without invented clearance',()=>{
 expect(inventory.format).toBe(RIGHTS_FORMAT);
 expect(inventory.songs).toHaveLength(33);
 expect(inventory.songs.find(s=>s.sourceId==='local-one-more-run-bitstream-bluffs').title)
  .toMatch(/One More Run/);
 expect(inventory.remoteOggCount).toBe(22032);
 expect(inventory.publicMediaCount).toBe(4818);
 expect(inventory.publicStandalone).toHaveLength(73);
 expect(inventory.publicStandalone.filter(x=>x.kind==='image')).toHaveLength(61);
 expect(inventory.publicStandalone.filter(x=>x.kind==='other-audio')).toHaveLength(12);
 expect(inventory.songs.reduce((n,x)=>n+x.legacyPublicOggCount,0)).toBe(4745);
 const a=evaluateReleaseRights(inventory,manifest);
 expect(a).toMatchObject({ok:true,coverage:true,commercialReleaseReady:false,errors:[]});
 expect(a.pending.length).toBe(108); // 33 songs, 73 standalone, Steam survey, signoff.
 const strict=evaluateReleaseRights(inventory,manifest,{requireClearance:true});
 expect(strict).toMatchObject({ok:false,coverage:true,commercialReleaseReady:false});
});

test('changed published music release, R2 variants or tracked public file identity fail the audit',()=>{
 for(const key of ['release','offlineIndexSha256','catalogSha256','remoteOggCount',
  'remoteOggDigest','publicMediaCount','publicMediaDigest']){
  const edited=clone(manifest);edited[key]='tampered';
  expect(evaluateReleaseRights(inventory,edited).ok).toBe(false);
  expect(evaluateReleaseRights(inventory,edited).errors).toContainEqual({code:'inventory-mismatch',id:key});
 }
});

test('unreviewed added, removed or duplicated source songs cannot disappear from asset rights review',()=>{
 for(const mutation of [m=>m.songs.pop(),m=>m.songs.push(clone(m.songs[0])),
  m=>m.songs[0].sourceId='forged-song',m=>m.songs[0].remoteOggDigest='0'.repeat(64),
  m=>m.songs[0].title='Unverified replacement title',
  m=>m.songs[0].legacyPublicOggCount++]){
  const edited=clone(manifest);mutation(edited);
  expect(evaluateReleaseRights(inventory,edited).ok).toBe(false);
 }
});

test('publicly served artwork and music review clips require exact tracked blob identity',()=>{
 for(const mutation of [m=>m.publicStandalone.pop(),
  m=>m.publicStandalone.push(clone(m.publicStandalone[0])),
  m=>m.publicStandalone[0].gitBlobOid='f'.repeat(40),
  m=>m.publicStandalone[0].kind='hidden-music',
  m=>m.publicStandalone[0].path='public/removed.jpg']){
  const edited=clone(manifest);mutation(edited);
  expect(evaluateReleaseRights(inventory,edited).ok).toBe(false);
 }
});

test('claiming cleared rights without independent evidence, reviewer, date and disclosure is refused',()=>{
 const changed=clone(manifest);
 changed.songs[0].rightsStatus='cleared';
 expect(evaluateReleaseRights(inventory,changed).errors).toContainEqual({
  code:'unsupported-clearance-claim',id:changed.songs[0].sourceId});
 changed.songs[0].evidenceRef=candidateRef;
 changed.songs[0].reviewer='QA fixture (not an actual clearance)';
 changed.songs[0].reviewedOn='2026-02-31';
 changed.songs[0].aiGenerated='yes';changed.songs[0].steamDisclosure='not-applicable';
 expect(evaluateReleaseRights(inventory,changed).ok).toBe(false);
 changed.songs[0].reviewedOn='2026-11-28';
 changed.songs[0].steamDisclosure='disclose';
 expect(evaluateReleaseRights(inventory,changed).ok).toBe(true);
 expect(evaluateReleaseRights(inventory,changed).commercialReleaseReady).toBe(false);
});

test('global owner rights decision and Steam content survey remain independent release gates',()=>{
 const reviewed=clone(manifest);
 for(const item of [...reviewed.songs,...reviewed.publicStandalone]){
  item.rightsStatus='cleared';item.aiGenerated='yes';item.steamDisclosure='disclose';
  item.evidenceRef=candidateRef;item.reviewer='QA fixture (not a legal assertion)';
  item.reviewedOn='2026-11-28';
 }
 let result=evaluateReleaseRights(inventory,reviewed,{requireClearance:true});
 expect(result).toMatchObject({ok:false,coverage:true,commercialReleaseReady:false});
 reviewed.rightsSignoff={reviewer:'QA test placeholder',reviewedOn:'2026-11-28',
  evidenceRegisterRef:candidateRef};
 result=evaluateReleaseRights(inventory,reviewed,{requireClearance:true});
 expect(result.ok).toBe(false);
 reviewed.steamSurvey={preGeneratedMusic:'yes',preGeneratedArt:'yes',
  preGeneratedVoice:'no',voiceInventoryReviewed:true,submissionEvidenceRef:candidateRef};
 // Tests only the contract's structural completeness. Private evidence must
 // still be inspected by a real owner and legal reviewer outside software.
 result=evaluateReleaseRights(inventory,reviewed,{requireClearance:true});
 expect(result).toMatchObject({ok:true,coverage:true,commercialReleaseReady:true});
 reviewed.steamSurvey.voiceInventoryReviewed=false;
 expect(evaluateReleaseRights(inventory,reviewed,{requireClearance:true}).ok).toBe(false);
});

test('unknown or excluded/replace rights stay pending, never silently treated as a release grant',()=>{
 const changed=clone(manifest);
 for(const state of ['pending','excluded','replace']){
  changed.songs[0].rightsStatus=state;
  expect(evaluateReleaseRights(inventory,changed,{requireClearance:true}).commercialReleaseReady).toBe(false);
 }
 changed.songs[0].rightsStatus='secretly-approved';
 expect(evaluateReleaseRights(inventory,changed).ok).toBe(false);
});

test('malformed schema, bogus extra approvals, and Steam declarations are not accepted',()=>{
 const cases=[m=>m.format='unexpected',m=>m.extraApproval=true,m=>delete m.steamSurvey,
  m=>m.steamSurvey.preGeneratedMusic='unknown-but-fine',
  m=>m.publicStandalone[0].newField='quiet-bypass',
  m=>m.rightsSignoff={reviewer:[],reviewedOn:'2026-11-28',evidenceRegisterRef:candidateRef}];
 for(const change of cases){const x=clone(manifest);change(x);
  expect(evaluateReleaseRights(inventory,x).ok).toBe(false);
 }
});

test('standalone commercial CLI exits 2 with no owner evidence; audit exits 0 without claiming clearance',()=>{
 const command=['tools/release/commercial-rights-gate.mjs'];
 const audit=spawnSync(process.execPath,[...command,'--audit'],{encoding:'utf8',timeout:15000});
 expect(audit.status).toBe(0);
 expect(audit.stdout).toContain('PASS_RIGHTS_INVENTORY');
 expect(audit.stdout).toContain('"commercialReleaseReady":false');
 const strict=spawnSync(process.execPath,[...command,'--require-clearance'],{encoding:'utf8',timeout:15000});
 expect(strict.status).toBe(2);
 expect(strict.stdout).toContain('BLOCK_COMMERCIAL_RELEASE');
 expect(strict.stdout).toContain('"pendingCount":108');
});
