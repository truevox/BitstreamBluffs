/** #78 import is diagnostic ONLY: strict digest binding and allowlisted receipt. */
import {createHash} from 'node:crypto';
import {digestOf} from '../../src/systems/replay/canonicalSha256.js';
import {mkdtempSync,rmSync,writeFileSync,symlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {admitBugReport,briefFromVerifiedReplays,bugReportMetadataAllowed,MAX_BUG_REPORT_BYTES} from '../../tools/qa/issue78-report-intake.js';
import {boundedFile} from '../../tools/qa/issue78-import-reproduce.mjs';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const raw=Uint8Array.from(Buffer.from('not even a replay'));
const name=`${sha(raw)}.bbreplay`;
const rulesetId=digestOf({});

test('no generic JSON/archive/other-file/altered-filename can impersonate canonical downloaded file',()=>{
 for(const bad of ['report.json','report.bbreplay','f'.repeat(64)+'.bbreplay.exe',
  '/tmp/'+sha(raw)+'.bbreplay',name.toUpperCase().replace('BBREPLAY','JSON')]){
  expect(()=>admitBugReport(bad,raw,{rulesetId,ruleset:{}})).toThrow('filename');
 }
 expect(()=>admitBugReport('a'.repeat(64)+'.bbreplay',raw,{rulesetId,ruleset:{}})).toThrow('sha256');
 expect(()=>admitBugReport(name,raw,{rulesetId,ruleset:{}})).toThrow('invalid-or-stale-evidence');
});

test('rejects nonbytes, empty, oversized and bad ruleset before any browser replay',()=>{
 for(const b of [null,{},new Uint8Array(0),new Uint8Array(MAX_BUG_REPORT_BYTES+1)])
  expect(()=>admitBugReport(name,b,{rulesetId,ruleset:{}})).toThrow('file-size');
});

test('single local bounded read refuses symlink, named pipe-style paths and changing/oversize file',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'bsb-issue78-private-'));
 try{
  const file=join(dir,'private.bbreplay');writeFileSync(file,raw);
  expect(await boundedFile(file)).toEqual(raw);
  const link=join(dir,'link.bbreplay');symlinkSync(file,link);
  await expect(boundedFile(link)).rejects.toThrow('unreadable-file');
  writeFileSync(file,Buffer.alloc(MAX_BUG_REPORT_BYTES+1));
  await expect(boundedFile(file)).rejects.toThrow('file-size');
  await expect(boundedFile(join(dir,'missing'))).rejects.toThrow('unreadable-file');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

const initial=()=>({start:{pose:['private:123'],rng:42},points:[[120,'private:xy']],
 seek:{done:true,crashed:true,tick:601,cause:'hazard',hazardId:'packetSpike',steps:600},
 score:280,distanceM:250,checked:5,noWrites:true});
const verdict=()=>({ok:true,actual:initial()});
const expected={endTick:600,checkpoints:Array.from({length:5},(_,i)=>[(i+1)*120,'abcdef1234567890']),score:280,distanceM:250};

test('two independently matching native browser replays produce only existing strict redacted crash brief',()=>{
 const r=briefFromVerifiedReplays(verdict(),verdict(),expected);
 expect(r).toEqual({kind:'local-replay-crash-brief',reportVersion:1,
  scope:'local unverified replay reproduction; not proof of the original crash',
  build:{sameBuildAsserted:true,independentlyVerified:false},
  replay:{freshRuns:2,checkpointsCheckedPerRun:5,matchedStateAndFatalEvent:true,savedRunsOrTapes:false},
  crash:{category:'hazard',hazardId:'packetSpike'}});
 const output=JSON.stringify(r);
 for(const secret of ['private:123','private:xy','280','250','601','packetSpikePersonalized','seed','score','runId','filename','sha256'])
  expect(output).not.toContain(secret);
});

test('no match/no side-effect proof/no actual fatal/no source-bound tick prevents printing success',()=>{
 const mutations=[
  r=>r.ok=false,r=>r.actual.start.rng=99,r=>r.actual.points[0][1]='bad',
  r=>r.actual.seek.cause='bsod',r=>r.actual.seek.tick=400,
  r=>r.actual.noWrites=false,r=>r.actual.seek.done=false,
  r=>r.actual.score=1,r=>r.actual.checked=4,
 ];
 for(const fn of mutations){const second=verdict();fn(second);
  expect(()=>briefFromVerifiedReplays(verdict(),second,expected)).toThrow('replay-diverged');
 }
 expect(()=>briefFromVerifiedReplays(verdict(),verdict(),{...expected,score:1})).toThrow('replay-diverged');
 expect(()=>briefFromVerifiedReplays(verdict(),verdict(),null)).toThrow('incomplete-evidence');
 const bad=verdict();bad.actual.seek.cause='secret-injected';
 expect(()=>briefFromVerifiedReplays(bad,bad,expected)).toThrow('unsupported-crash');
});


test('a canonical replay envelope still forbids noncritical hidden account/profile metadata in developer reports',()=>{
 const live={critical:[],ext:{},info:{
  provenance:'live-recording',gameVersion:'2.25.38',
  lane:{mode:'normal',dailyOfficial:false,dailyMode:'classic'},
  inputCapture:{edgeAssignment:'frame-first-tick'},capture:{errorCount:0},
  rngVisual:{visualSled:1,visualFx:2,visualCamera:3},
 }};
 expect(bugReportMetadataAllowed(live)).toBe(true);
 const changes=[
  m=>{m.ext.accountId='secret';},m=>{m.critical.push('secret');},
  m=>{m.info.email='secret@example.com';},m=>{m.info.profile={wallet:40};},
  m=>{m.info.lane.accountId='private';},m=>{m.info.inputCapture.token='private';},
  m=>{m.info.capture.userId='private';},m=>{m.info.rngVisual.private=99;},
  m=>{m.info.provenance='synthetic';},m=>{m.info.lane.mode='daily';},
 ];
 for(const change of changes){const next=JSON.parse(JSON.stringify(live));change(next);
  expect(bugReportMetadataAllowed(next)).toBe(false);
 }
});
