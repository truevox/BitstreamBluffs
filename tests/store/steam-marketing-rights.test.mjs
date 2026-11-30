import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {discoverMarketingMedia,evaluateMarketingMedia,FORMAT} from '../../tools/store/check-steam-marketing-rights.mjs';
const root=resolve(import.meta.dirname,'../..');
const original=JSON.parse(readFileSync(resolve(root,'docs/store/steam/marketing-rights-review.json'),'utf8'));
const discovered=discoverMarketingMedia({cwd:root});
const copy=o=>JSON.parse(JSON.stringify(o));
const audit=v=>evaluateMarketingMedia(discovered,v);
const strict=v=>evaluateMarketingMedia(discovered,v,{requireStorefront:true});

test('exact 28 CURRENT original/marketing candidate files are covered without paid-game music',()=>{
 assert.equal(discovered.length,28);
 assert.equal(new Set(discovered.map(x=>x.path)).size,28);
 assert.equal(discovered.filter(x=>x.role==='logo').length,2);
 assert.equal(discovered.filter(x=>x.role==='preview').length,2);
 assert.equal(discovered.filter(x=>x.role==='capsule').length,8);
 assert.equal(discovered.filter(x=>x.role==='screenshot').length,16);
 const diverse=discovered.filter(x=>x.path.includes('/diverse-natural-play-candidates/'));
 assert.equal(diverse.length,6);
 const diverseLedger=original.assets.filter(x=>x.path.includes('/diverse-natural-play-candidates/'));
 assert.equal(diverseLedger.length,6);
 assert(diverseLedger.every(x=>x.rightsStatus==='pending'&&x.aiOrigin==='unknown'&&
  x.selectedForStore===false&&x.ownerApproved===false));
 assert(discovered.every(x=>x.sha256.length===64));
 assert(discovered.every(x=>!x.path.includes('/music/')&&!x.path.endsWith('.ogg')));
 assert.equal(original.scope,'storefront-assets-only-no-paid-game-audio');
});
test('inventory audit PASSES but storefront submission STRICTLY BLOCKED by owner and survey',()=>{
 assert.equal(original.format,FORMAT);
 assert.deepEqual(audit(original).errors,[]);
 assert.equal(audit(original).coverage,true);
 assert.equal(audit(original).storefrontReady,false);
 assert.equal(strict(original).ok,false);
 assert.deepEqual(strict(original).pending.map(x=>x.code),[
  'owner-steam-survey-still-pending','owner-marketing-approval-pending',
  'owner-has-not-authorized-final-storefront','five-final-gameplay-screenshots-not-selected','four-store-capsules-not-selected']);
});
test('unused candidates never require release licenses just to post a wishlist',()=>{
 const v=copy(original);
 for(const row of v.assets)assert.equal(row.rightsStatus,'pending');
 assert.equal(audit(v).pending.some(x=>x.code==='media-rights-pending'),false);
 assert.equal(audit(v).counts.selected,0);
});
test('removal, injected file, duplicate and forged SHA all fail exact inventory',()=>{
 for(const change of [
  x=>x.assets.pop(),
  x=>x.assets.push({...x.assets[0],path:'docs/store/steam/screenshots/evil.png'}),
  x=>x.assets[0].path=x.assets[1].path,
  x=>x.assets[0].sha256='0'.repeat(64),
  x=>x.assets[0].bytes=1,
  x=>x.assets[0].role='screenshot',
 ]){
  const x=copy(original);change(x);
  assert.equal(audit(x).ok,false);
 }
});
test('selected art MUST have human rights attestation and owner approval, not file possession',()=>{
 const scenarios=[
  x=>x.assets[0].selectedForStore=true,
  x=>x.assets[0].ownerApproved=true,
  x=>x.assets[0].rightsStatus='cleared',
  x=>{x.assets[0].selectedForStore=true;x.assets[0].rightsStatus='cleared';},
  x=>{const z=x.assets.find(a=>a.role==='preview');z.selectedForStore=true;},
 ];
 for(const f of scenarios){const x=copy(original);f(x);assert.equal(audit(x).ok,false);}
});
test('changing original candidate manifest or capsule input SHA invalidates re-review',()=>{
 const x=copy(original);x.source.staged='docs/store/steam/not-real.json';
 assert(audit(x).errors.some(e=>e.code==='source-manifests-unpinned'));
 const y=copy(original);y.source.originalCapsules='not-capsules.json';
 assert(audit(y).errors.some(e=>e.code==='source-manifests-unpinned'));
});
test('valid-looking survey answers do not substitute for owner signoff or chosen art',()=>{
 const x=copy(original);
 x.contentSurvey={preGeneratedMusic:'yes',preGeneratedArt:'no',
  preGeneratedVoice:'yes',preGeneratedStoreArt:'no',liveGeneratedGameContent:'no',
  aiDisclosureReviewed:true,matureContentReviewed:true,
  submissionEvidenceRef:'private-register:steamworks-survey-owner-20261130'};
 assert.equal(strict(x).ok,false);
 assert(strict(x).pending.some(e=>e.code==='owner-marketing-approval-pending'));
 assert(strict(x).pending.some(e=>e.code==='four-store-capsules-not-selected'));
});
test('fake Steam AI survey status and invalid final owner signature are rejected',()=>{
 for(const change of [
  x=>x.contentSurvey.preGeneratedMusic='none',
  x=>x.contentSurvey.aiDisclosureReviewed='yes',
  x=>x.contentSurvey.liveGeneratedGameContent='not-a-disclosure',
  x=>x.contentSurvey.submissionEvidenceRef='https://example.com/private-receipt',
  x=>x.ownerSignoff={reviewer:'someone',reviewedOn:'2026-11-30',privateEvidenceRef:'https://private'},
 ]){const x=copy(original);change(x);assert.equal(audit(x).ok,false);}
});
test('future selected item may have independent review but unreviewed items remain optional',()=>{
 const x=copy(original);const a=x.assets.find(i=>i.role==='screenshot');
 a.selectedForStore=true;a.ownerApproved=true;a.rightsStatus='cleared';a.aiOrigin='no';
 a.evidenceRef='private-register:artwork-source-rights-review-1';
 a.reviewer='Owner';a.reviewedOn='2026-11-30';
 assert.equal(audit(x).ok,true);
 assert.equal(strict(x).ok,false);
 assert.equal(strict(x).counts.selectedScreenshots,1);
});
