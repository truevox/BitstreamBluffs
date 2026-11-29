import {readFileSync} from 'node:fs';
import {inspectPng,verifySteamCandidates} from '../../tools/store/check-steam-candidates.mjs';
const base=new URL('../../docs/store/steam/',import.meta.url).pathname;
const manifest=JSON.parse(readFileSync(base+'candidate-manifest.json','utf8'));

const clone=o=>JSON.parse(JSON.stringify(o));

test('#447 selected screenshots are real 16:9 >=1920x1080 PNG candidates with SHA-256 source provenance',()=>{
 const r=verifySteamCandidates(manifest,base);
 expect(r).toMatchObject({ok:true,errors:[],screenshots:5});
 expect(r.shortDescriptionChars).toBeGreaterThan(120);
 expect(r.shortDescriptionChars).toBeLessThanOrEqual(300);
});

test('#447 reject fabricated approval or a missing source SHA',()=>{
 const v=clone(manifest);v.screenshots[0].uploadApproved=true;
 expect(verifySteamCandidates(v,base).errors).toContain('candidate-cannot-claim-upload-approval:01-opening-downhill.png');
 v.sourceGitHead='not-a-source-commit';
 expect(verifySteamCandidates(v,base).errors).toContain('missing-source-revision');
});

test('#447 detect screenshot hash mismatch and biome miscaption',()=>{
 const v=clone(manifest);v.screenshots[0].sha256='0'.repeat(64);
 expect(verifySteamCandidates(v,base).errors).toContain('sha256-mismatch:01-opening-downhill.png');
 v.screenshots[2].source.biome='debutmont';
 expect(verifySteamCandidates(v,base).errors).toContain('biome-metadata-mismatch:03-garbage-dump-glacier.png');
});

test('#447 reject too-few, duplicates and unsafe screenshot filenames',()=>{
 const v=clone(manifest);v.screenshots=v.screenshots.slice(0,2);
 expect(verifySteamCandidates(v,base).errors).toContain('fewer-than-five-candidates');
 const d=clone(manifest);d.screenshots[1].file=d.screenshots[0].file;
 expect(verifySteamCandidates(d,base).errors.some(x=>x.startsWith('unsafe-or-duplicate-filename'))).toBe(true);
 const t=clone(manifest);t.screenshots[0].file='../escape.png';
 expect(verifySteamCandidates(t,base).errors.some(x=>x.startsWith('unsafe-or-duplicate-filename'))).toBe(true);
});

test('#447 reject undersized and false PNG image header',()=>{
 const real=readFileSync(base+'screenshots/candidates/01-opening-downhill.png');
 expect(inspectPng(real)).toMatchObject({ok:true,width:1920,height:1080});
 const small=Buffer.from(real);small.writeUInt32BE(960,16);small.writeUInt32BE(540,20);
 expect(inspectPng(small)).toMatchObject({ok:false,code:'wrong-dimensions'});
 expect(inspectPng(Buffer.alloc(200))).toEqual({ok:false,code:'not-png'});
});
