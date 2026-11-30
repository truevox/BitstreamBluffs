import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {auditSteamCapsuleDrafts,pngDimensions} from '../../tools/store/check-steam-capsule-drafts.mjs';
const root=resolve(import.meta.dirname,'../..');
const original=JSON.parse(readFileSync(join(root,'docs/store/steam/capsules/draft-manifest.json'),'utf8'));
const clone=()=>structuredClone(original);

test('four actual PNG bytes have their exact Valve 2026 sizes, game-owned source, and strict NOT APPROVED status',()=>{
 const out=auditSteamCapsuleDrafts(original);
 assert.equal(out.ok,true,JSON.stringify(out.errors));
 assert.equal(out.capsules,4);
 assert.equal(out.steamSubmissionMade,false);
 assert.equal(out.uploadApproved,false);
 assert.deepEqual(out.checked.map(x=>[x.kind,x.width,x.height]),[
  ['header',920,430],['small',462,174],['main',1232,706],['vertical',748,896]]);
 assert.equal(original.sourceScreenshotStatus,'illustrative-staged-real-gameplay-candidates-not-natural-final-play');
 assert.equal(original.noStandaloneAIGeneratedGameplay,true);
 assert.equal(original.subtitleApproved,false);
 assert.equal(original.title,'Bitstream Bluffs');
});

test('smallest 120x45 thumbnail is physically present, source-referenced and not upload-approved',()=>{
 const p=join(root,'docs/store/steam/capsules/drafts/small-120x45-PREVIEW-ONLY.png');
 assert.deepEqual(pngDimensions(readFileSync(p)),[120,45]);
 assert.equal(original.thumbnail.approval,false);
 assert(original.images.find(x=>x.kind==='small').logoBounds.width>=462*.7);
});

for(const [label,alter] of [
 ['claim approval',m=>{m.uploadApproved=true;}],
 ['claim submitted to steam',m=>{m.steamworksStatus='approved';}],
 ['claim approved subtitle',m=>{m.subtitleApproved=true;}],
 ['claim actual player screenshot',m=>{m.sourceScreenshotStatus='natural-human-racing';}],
 ['replace game title',m=>{m.title='BSB 2: Next Fest NOW';}],
 ['assert AI-generated gameplay exists',m=>{m.noStandaloneAIGeneratedGameplay=false;}],
 ['game logo source swapped',m=>{m.sourceFiles.logo1.path='other-brand.svg';}],
 ['logo byte tamper',m=>{m.sourceFiles.logo1.sha256='a'.repeat(64);}],
 ['original screenshot source tamper',m=>{m.sourceFiles.snow.sha256='b'.repeat(64);}],
 ['wrong Steam header dimensions',m=>{m.images[0].width=900;}],
 ['wrong Steam small thumbnail size',m=>{m.thumbnail.height=44;}],
 ['small title physically too narrow',m=>{m.images[1].logoBounds.width=90;}],
 ['logo off frame',m=>{m.images[2].logoBounds.x=1200;}],
 ['forged file checksum',m=>{m.images[3].sha256='f'.repeat(64);}],
 ['screenshot is incorrectly upload-approved',m=>{m.images[1].uploadApproved=true;}],
 ['extra capsule with false approval',m=>{m.images.push({...m.images[0],file:'extra.png'});}],
 ['duplicate capsule',m=>{m.images[3].kind='header';}],
 ['unsafe capsule path',m=>{m.images[0].file='../../secret.png';}],
]){
 test('fail closed when manifest tries to '+label,()=>{
  const m=clone();alter(m);
  const out=auditSteamCapsuleDrafts(m);
  assert.equal(out.ok,false,label+' was accepted');
  assert(out.errors.length>0);
 });
}
test('reject short or malformed PNG bytes without allowing parser over-read',()=>{
 assert.equal(pngDimensions(Buffer.alloc(0)),null);
 assert.equal(pngDimensions(Buffer.from('not a real PNG')),null);
 const bad=Buffer.from(readFileSync(join(root,'docs/store/steam/capsules/drafts/small-DRAFT.png')));
 bad.writeUInt32BE(0,16);assert.equal(pngDimensions(bad),null);
 bad.writeUInt32BE(99999999,16);assert.equal(pngDimensions(bad),null);
});
