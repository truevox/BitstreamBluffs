import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {verifyCleanCapsules} from '../../tools/store/check-steam-capsule-clean-drafts.mjs';
import {pngDimensions} from '../../tools/store/check-steam-capsule-drafts.mjs';
const root=resolve(import.meta.dirname,'../..');
const raw=JSON.parse(readFileSync(join(root,'docs/store/steam/capsules/clean-manifest.json'),'utf8'));
const cloned=()=>structuredClone(raw);
test('four authentic real-run-only cropped capsule source and output bytes accepted, upload not approved',()=>{
 const x=verifyCleanCapsules(raw);
 assert.equal(x.ok,true,JSON.stringify(x.errors));
 assert.equal(x.uploadApproved,false);
 assert.deepEqual(x.checked,[
  {kind:'header',width:920,height:430},
  {kind:'small',width:462,height:174},
  {kind:'main',width:1232,height:706},
  {kind:'vertical',width:748,height:896}]);
 assert.equal(raw.noSyntheticGameplay,true);
 assert.equal(raw.noNaturalHumanPlayClaim,true);
 assert.equal(raw.notGameplayScreenshot,true);
 assert.equal(raw.originalDraftsRemainUnchanged,true);
});
test('120x45 smallest store thumbnail has real pixels and stays an unapproved legibility preview',()=>{
 const file=join(root,'docs/store/steam/capsules/clean-drafts/small-120x45-CLEAN-PREVIEW.png');
 assert.deepEqual(pngDimensions(readFileSync(file)),[120,45]);
 assert.equal(raw.thumbnail.uploadApproved,false);
 assert.equal(raw.outputs.find(x=>x.kind==='small').logo[2],410);
});
test('all original physical source screenshot packets are from nonteleported runs not staged old examples',()=>{
 for(const source of ['opening','pickup','late']){
  assert(raw.sourceFiles[source].path.includes('natural-play-candidates'));
 }
 assert.match(raw.sourceGitHead,/^[a-f0-9]{40}$/);
 const game=JSON.parse(readFileSync(join(root,'docs/store/steam/natural-play-manifest.json'),'utf8'));
 assert.equal(raw.sourceGitHead,game.sourceGitHead);
 assert(raw.excludedSourceRegions.some(x=>x.name==='bottom-qa-seed-and-controls'));
});
for(const [description,modify] of [
 ['claims creative owner approval',m=>m.uploadApproved=true],
 ['claims already uploaded to Steam',m=>m.uploadedToSteam=true],
 ['claims official subtitle chosen',m=>m.subtitleApproved=true],
 ['pretends full genuine screenshot',m=>m.notGameplayScreenshot=false],
 ['pretends human user played',m=>m.noNaturalHumanPlayClaim=false],
 ['pretends game is synthetic/fabricated',m=>m.noSyntheticGameplay=false],
 ['rewrites game title',m=>m.title='Steam Coming Soon NOW'],
 ['supplants original staged screenshots',m=>m.originalDraftsRemainUnchanged=false],
 ['changes approved origin build',m=>m.sourceGitHead='a'.repeat(40)],
 ['forges new source contract',m=>m.inputStatus='approved-natural-play'],
 ['swaps original svg brand logo',m=>m.sourceFiles.first.path='public/assets/not-bsb.svg'],
 ['fakes original logo checksum',m=>m.sourceFiles.second.sha256='f'.repeat(64)],
 ['swaps screenshot source',m=>m.sourceFiles.opening.path=m.sourceFiles.pickup.path],
 ['fakes screenshot checksum',m=>m.sourceFiles.late.sha256='c'.repeat(64)],
 ['breaks missing source slot',m=>delete m.sourceFiles.pickup],
 ['invents a fourth unrelated source',m=>m.sourceFiles.stock={path:'elsewhere',sha256:'d'.repeat(64)}],
 ['moves source rectangle into scoreboard',m=>m.outputs[0].roi=[0,0,1340,626]],
 ['moves source crop into minimap',m=>m.outputs[3].roi=[0,700,680,450]],
 ['moves source crop into QA seed',m=>m.outputs[1].roi=[230,940,1110,418]],
 ['changes safe crop to unknown',m=>m.outputs[2].roi=[230,0,1190,680]],
 ['changes scene destination stretch',m=>m.outputs[2].scene=[0,0,1232,700]],
 ['replaces header art with different real run',m=>m.outputs[0].source='opening'],
 ['shrinks visible brand title',m=>m.outputs[1].logo[2]=50],
 ['pushes brand title out of frame',m=>m.outputs[3].logo[1]=860],
 ['changes file type or name',m=>m.outputs[0].file='header-FINAL.png'],
 ['forges output hash',m=>m.outputs[0].sha256='1'.repeat(64)],
 ['forges output physical dimensions',m=>m.outputs[2].width=1200],
 ['marks one output as upload-approved',m=>m.outputs[2].uploadApproved=true],
 ['drops output',m=>m.outputs.pop()],
 ['duplicates an output role',m=>m.outputs[3].kind='small'],
 ['damages smallest search preview',m=>m.thumbnail.sha256='a'.repeat(64)],
 ['removes HUD exclusion rules',m=>m.excludedSourceRegions=[]],
 ['calls local crop an unauthorized offsite generation',m=>m.composition='AI-generated gameplay'],
])test('reject tampering: '+description,()=>{
 const m=cloned();modify(m);
 const x=verifyCleanCapsules(m);
 assert.equal(x.ok,false,'Tampered manifest accepted: '+description);
 assert(x.errors.length>0);
});
