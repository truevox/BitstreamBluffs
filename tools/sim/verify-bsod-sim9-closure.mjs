#!/usr/bin/env node
/** P1 #128: source-locked 90s / 240s native Phaser/Matter BSOD pressure study.
 * Diagnostic evidence, never mathematical proof that a controller cannot
 * escape indefinitely and NEVER permission to alter an owner-approved wall.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {BSOD_DEFAULTS} from '../../src/systems/BsodPursuit.js';
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const require=createRequire(import.meta.url);
const {auditRecord}=require('../exploits/lib/record-audit.cjs');
const metaFile='docs/qa/issue128-current-sim9-pursuit-20261130.provenance.json';
const sha=b=>createHash('sha256').update(b).digest('hex');
const policies=['handsOff','flip','canopyHop','canopyFlip'];
const seedList=Array.from({length:8},(_,i)=>`sim-${String(i+1).padStart(2,'0')}`);
const median=x=>{const n=[...x].sort((a,b)=>a-b);return (n[(n.length-1)>>1]+n[n.length>>1])/2;};
const isFiniteNumber=x=>typeof x==='number'&&Number.isFinite(x);
// Preserve original source attribution after harmless later camera changes.
// Historical verification checks ACTUAL bytes in the recorded producing Git
// commit, not a rewritten digest or an excuse to trust altered run results.
const SOURCE_MODES=['working-tree','pinned-commit'];
const sourceBytes=(cwd,name,commit,mode)=>mode==='pinned-commit'
 ?execFileSync('git',['show',commit+':'+name],{cwd,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']})
 :readFileSync(resolve(cwd,name));
const expectedWall={initialGapPx:4500,initialSpeedPxS:300,accelerationPxS2:4,
 softFinishRangePx:3000,softFinishMaxReduction:.18,dangerRangePx:3400,compressionPxS:600};

export function summarizeBsodStudy(record, {horizon,sourcePolicy='SIM9-owner-approved-fast-approach-soft-finish'}={}){
 const errors=[];
 const error=(code)=>errors.push(code);
 if(!record||typeof record!=='object'||Array.isArray(record))return {ok:false,errors:['not-a-record']};
 const a=auditRecord(record);
 if(!a.ok||a.problems.length||a.arms.length||a.failedPolicies.length||
    (record.failures||[]).length)error('not-a-complete-eight-seed-four-arm-record');
 const args=record.args||{};
 if(JSON.stringify(args.seedList)!==JSON.stringify(horizon===90?Array.from({length:24},(_,i)=>`sim-${String(i+1).padStart(2,'0')}`):seedList)||
    Number(args.seeds)!==(horizon===90?24:8)||args.maxSec!==horizon||
    args.biomeMask!==0||args.workers!==4||args.baseline!=='flip'||
    JSON.stringify(args.policies)!==JSON.stringify(policies)||
    args.maxM!==(horizon===90?3000:100000))error('unexpected-source-study-conditions');
 if(JSON.stringify(record.policySpecs?.map(x=>x.name))!==JSON.stringify(policies))
  error('unexpected-policy-control-set');
 const perArm={};
 for(const policy of policies){
  const rows=(record.runs||[]).filter(r=>r.policyName===policy);
  if(rows.length!==(horizon===90?24:8)){
   error('missing-policy-results:'+policy);continue;
  }
  if(rows.some(r=>!isFiniteNumber(r.distM)||!isFiniteNumber(r.simSec)||
   !isFiniteNumber(r.minBsodGapPx)||!isFiniteNumber(r.finalBsodGapPx)||
   !isFiniteNumber(r.maxAirtimeMs)||!Number.isSafeInteger(r.bsodActiveFrames)||
   r.bsodActiveFrames<0||r.simSec<0||r.simSec>horizon+.01||r.distM<0||
   r.maxAirtimeMs<0||r.minBsodGapPx>r.finalBsodGapPx+.001||
   typeof r.endReason!=='string'||
   !(r.endReason==='timeout'||/^crash:(?:bsod|hazard|terrain|badLanding|chasm)$/.test(r.endReason))||
   (r.endReason==='timeout'&&(r.crash!==null||Math.abs(r.simSec-horizon)>.05))||
   (r.endReason.startsWith('crash:')&&r.crash?.cause!==r.endReason.slice(6)))){
   error('invalid-physical-BSOD-witness:'+policy);continue;
  }
  const timeouts=rows.filter(r=>r.endReason==='timeout').length;
  const wallCatches=rows.filter(r=>r.endReason==='crash:bsod').length;
  const otherDeaths=rows.filter(r=>r.endReason.startsWith('crash:')&&r.endReason!=='crash:bsod').length;
  if(timeouts+wallCatches+otherDeaths!==rows.length)error('unclassified-terminal-state:'+policy);
  const byCause={};
  for(const r of rows)byCause[r.endReason]=(byCause[r.endReason]??0)+1;
  perArm[policy]={runs:rows.length,wallCatches,otherDeaths,
   rightCensoredAtSeconds:horizon,rightCensoredSurvivors:timeouts,
   medianActualDurationSec:median(rows.map(r=>r.simSec)),
   medianMinBsodGapPx:median(rows.map(r=>r.minBsodGapPx)),
   smallestObservedGapPx:Math.min(...rows.map(r=>r.minBsodGapPx)),
   medianLongestAirtimeMs:median(rows.map(r=>r.maxAirtimeMs)),
   totalBsodActiveFrames:rows.reduce((s,r)=>s+r.bsodActiveFrames,0),
   terminalReasons:byCause};
 }
 if(!perArm.canopyHop||!perArm.canopyFlip||!perArm.flip||!perArm.handsOff)
  error('no-comparable-policy-envelope');
 const pairedOnly=seedList.filter(seed=>policies.every(p=>(record.runs||[]).some(r=>r.seed===seed&&r.policyName===p)));
 return {ok:errors.length===0,errors,sourcePolicy,horizonSeconds:horizon,
  seedCount:horizon===90?24:8,simulations:record.runs?.length||0,
  allFourPoliciesPaired:pairedOnly.length===8,
  interpretation:'Fixed-duration policy search. Timeout is right-censored survival, NOT indefinite safety or impossibility of wall catch.',
  policies:perArm};
}

export function verifyBsodClosure(short,extra,meta,{cwd=root,sourceMode='working-tree'}={}){
 const errors=[];
 const error=x=>errors.push(x);
 if(!SOURCE_MODES.includes(sourceMode))error('invalid-source-verification-mode');
 const sourceFiles=['src/systems/BsodPursuit.js','src/systems/BsodAerodynamics.js',
  'src/constants.js','src/systems/PhysicsTuner.js',
  'src/systems/replay/ruleset.js','src/scenes/RunScene.js',
  'tools/exploits/run-exploits.mjs','tools/sim/browser.js','tools/sim/run.mjs'];
 if(JSON.stringify(Object.keys(meta?.sourceDigests||{}).sort())!==JSON.stringify([...sourceFiles].sort()))
  error('source-file-inventory-incomplete');
 else for(const name of sourceFiles){
  try {if(sha(sourceBytes(cwd,name,meta.sourceCommit,sourceMode))!==meta.sourceDigests[name])
   error('source-drift:'+name);}
  catch{error(sourceMode==='pinned-commit'?'missing-pinned-source:'+name:'missing-source:'+name);}
 }
 if(meta?.kind!=='p1-128-sim9-native-pursuit-study'||
  !/^[0-9a-f]{40}$/.test(meta?.sourceCommit||'')||
  meta?.simRevision!==9||
  JSON.stringify(meta?.ownerWall)!==JSON.stringify(expectedWall))
  error('unapproved-wall-or-provenance');
 // Live-tree coupling (working-tree mode only): the evidence is only "current"
 // while the live revision and BSOD constants are still the approved SIM9 ones.
 // Historical (pinned-commit) mode deliberately skips this; the wall is then
 // pinned by the recorded ownerWall plus the BsodPursuit.js digest at sourceCommit.
 if(sourceMode==='working-tree'&&(SIM_REVISION!==9||
  JSON.stringify(BSOD_DEFAULTS)!==JSON.stringify(expectedWall)))
  error('live-revision-or-wall-differs-from-sim9');
 if(!/^[0-9a-f]{40}$/.test(meta?.shortSourceCommit||'')||
  meta?.shortHorizonSeconds!==90||meta?.longHorizonSeconds!==240||
  !/^[0-9a-f]{64}$/.test(meta?.shortArchiveSha256||'')||
  !/^[0-9a-f]{64}$/.test(meta?.longArchiveSha256||''))
  error('bad-archive-identity');
 const s=summarizeBsodStudy(short,{horizon:90}),l=summarizeBsodStudy(extra,{horizon:240});
 if(!s.ok)error('invalid-90s:'+s.errors.join(','));
 if(!l.ok)error('invalid-240s:'+l.errors.join(','));
 // Any early fatal episode must remain byte-consistent in the longer run;
 // otherwise a changed physics source or drift would make the 90s/240s
 // side-by-side misleading even if both individual panels were complete.
 for(const policy of policies)for(const seed of seedList){
  const old=short.runs.find(r=>r.seed===seed&&r.policyName===policy);
  const newer=extra.runs.find(r=>r.seed===seed&&r.policyName===policy);
  if(old&&newer&&old.endReason!=='timeout'&&
   (old.endReason!==newer.endReason||old.frames!==newer.frames||
    old.score!==newer.score||old.crash?.cause!==newer.crash?.cause||
    old.simSec!==newer.simSec||old.distM!==newer.distM||
    old.minBsodGapPx!==newer.minBsodGapPx||
    old.finalBsodGapPx!==newer.finalBsodGapPx))
   error('prior-90s-fatal-trajectory-changed:'+policy+':'+seed);
 }
 const transitions={};
 for(const policy of policies){
  const pairs=seedList.map(seed=>({seed,
   at90:short.runs.find(r=>r.seed===seed&&r.policyName===policy)?.endReason,
   at240:extra.runs.find(r=>r.seed===seed&&r.policyName===policy)?.endReason}));
  transitions[policy]={pairedSeeds:pairs.length,
   ninetySecondCensored:pairs.filter(p=>p.at90==='timeout').length,
   censoredAt90ThenWallCatchBy240:pairs.filter(p=>p.at90==='timeout'&&p.at240==='crash:bsod').length,
   censoredAt90ThenOtherDeathBy240:pairs.filter(p=>p.at90==='timeout'&&p.at240!=='timeout'&&p.at240!=='crash:bsod').length,
   censoredInBoth:pairs.filter(p=>p.at90==='timeout'&&p.at240==='timeout').length};
 }
 // This comparison is descriptive: max distance cutoff differs between
 // archives, and no tested policy can prove an infinite escape from 240 s.
 if(!meta?.summaries||JSON.stringify(meta.summaries)!==JSON.stringify({short:s,long:l,transitions}))
  error('reported-summary-not-matching-source-records');
 return {ok:errors.length===0,errors,sourceCommit:meta?.sourceCommit,
  ownerWall:expectedWall,short:s,long:l,transitions,
  caveat:'Current-stock base terrain only; scripted policies; not optimized human or infinite-horizon proof; long-run and 90s maxM differ.'};
}

/** Independent fresh short panel compared with an unchanged pinned long run. */
export function verifyRecapturedBsodPanel(recaptured,archive,{seeds=['sim-02','sim-04'],policies=['flip','canopyHop','canopyFlip']}={}){
 const problems=[];
 const fail=code=>problems.push(code);
 const audit=auditRecord(recaptured);
 if(!audit.ok||audit.problems.length||audit.arms.length||
   audit.failedPolicies.length||(recaptured.failures||[]).length)
  fail('recapture-seed-or-policy-incomplete');
 const args=recaptured.args||{};
 if(JSON.stringify(args.seedList)!==JSON.stringify(seeds)||
   JSON.stringify(args.policies)!==JSON.stringify(policies)||
   JSON.stringify(recaptured.policySpecs?.map(x=>x.name))!==JSON.stringify(policies)||
   args.baseline!=='flip'||args.maxM!==100000||args.maxSec!==240||
   args.biomeMask!==0||args.workers!==2)
  fail('wrong-recapture-conditions');
 const samples=[];
 for(const policy of policies)for(const seed of seeds){
  const original=archive?.runs?.find(r=>r.seed===seed&&r.policyName===policy);
  const recent=recaptured?.runs?.find(r=>r.seed===seed&&r.policyName===policy);
  if(!recent||!original){fail('missing-trial:'+policy+':'+seed);continue;}
  // Recompute native physics with actual Chromium / independent browser and
  // compare causal measurements, NOT wall-clock runtime/render/GPU artefacts.
  const almost=(x,y)=>isFiniteNumber(x)&&isFiniteNumber(y)&&Math.abs(x-y)<=1e-5;
  if(recent.endReason!==original.endReason||recent.frames!==original.frames||
   recent.score!==original.score||recent.crash?.cause!==original.crash?.cause||
   !almost(recent.simSec,original.simSec)||!almost(recent.distM,original.distM)||
   !almost(recent.minBsodGapPx,original.minBsodGapPx)||
   !almost(recent.finalBsodGapPx,original.finalBsodGapPx)||
   !almost(recent.maxAirtimeMs,original.maxAirtimeMs)||
   recent.bsodActiveFrames!==original.bsodActiveFrames)
   fail('independent-physics-mismatch:'+policy+':'+seed);
  samples.push({policy,seed,endReason:recent.endReason,
   minBsodGapPx:recent.minBsodGapPx,simSec:recent.simSec});
 }
 return {ok:problems.length===0,errors:problems,verifiedEpisodes:samples.length,
  samples,scope:'real native Chromium recapture, same scripted policies; not independent human play'};
}

export function loadBsodClosure({cwd=root,sourceMode='working-tree'}={}){
 const meta=JSON.parse(readFileSync(resolve(cwd,metaFile),'utf8'));
 const shortMeta=JSON.parse(readFileSync(resolve(cwd,'docs/qa/issue247-current-sim9-24seed-20261130.provenance.json'),'utf8'));
 const shortPath=resolve(cwd,'docs/qa/issue247-current-sim9-24seed-20261130.json.gz');
 const longPath=resolve(cwd,'docs/qa/issue128-current-sim9-240s-20261130.json.gz');
 const a=readFileSync(shortPath),b=readFileSync(longPath);
 if(sha(a)!==meta.shortArchiveSha256||sha(b)!==meta.longArchiveSha256||
    sha(a)!==shortMeta.archiveGzipSha256||
    shortMeta.simRevision!==9||
    meta.shortSourceCommit!==shortMeta.sourceCommit||
    Object.entries(shortMeta.sourceDigests||{}).some(([name,digest])=>
     sha(sourceBytes(cwd,name,shortMeta.sourceCommit,sourceMode))!==digest))
  throw Error('raw native-physics study archive hash mismatch');
 return {short:JSON.parse(gunzipSync(a)),long:JSON.parse(gunzipSync(b)),meta};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const args=process.argv.slice(2);
  const historical=args[0]==='--historical';
  const rest=historical?args.slice(1):args;
  if(rest.length!==0&&!(rest.length===2&&rest[0]==='--compare-recapture'))
   throw Error('Use [--historical] [--compare-recapture LOCAL_COMPLETE_RECAPTURE_RECORD]');
  const sourceMode=historical?'pinned-commit':'working-tree';
  const {short,long,meta}=loadBsodClosure({sourceMode});
  const verdict=verifyBsodClosure(short,long,meta,{sourceMode});
  if(historical)console.log('HISTORICAL_SIM9_EVIDENCE',JSON.stringify({
   evidenceSimRevision:meta.simRevision,liveSimRevision:SIM_REVISION,sourceCommit:meta.sourceCommit,
   liveCodeEquivalenceChecked:false,
   note:'Verified against source bytes pinned at the recorded commits, NOT the live tree or live BSOD constants; live SIM_REVISION '+
    SIM_REVISION+' behaviour was not re-measured. BSOD closure must be re-run and re-approved under the live revision.'}));
  console.log(verdict.ok?(historical?'PASS_HISTORICAL_SIM9_BSOD_PURSUIT_CLOSURE':'PASS_CURRENT_SIM9_BSOD_PURSUIT_CLOSURE'):'BLOCK_BSOD_CLOSURE',JSON.stringify({...verdict,sourceMode}));
  if(!verdict.ok){process.exitCode=2;}
  else if(rest.length&&SIM_REVISION!==meta.simRevision){
   // A fresh run of the CURRENT sim cannot be compared with SIM9 records.
   console.error('BSOD_RECAPTURE_NOT_COMPARABLE live SIM_REVISION '+SIM_REVISION+' != evidence SIM_REVISION '+meta.simRevision+'; refusing to compare');
   process.exitCode=2;
  }else if(rest.length){
   const recaptured=JSON.parse(readFileSync(resolve(rest[1]),'utf8'));
   const latest=verifyRecapturedBsodPanel(recaptured,long);
   console.log(latest.ok?'PASS_NATIVE_CHROMIUM_BSOD_RECAPTURE':'FAIL_NATIVE_BSOD_RECAPTURE',JSON.stringify(latest));
   if(!latest.ok)process.exitCode=2;
  }
 }catch(e){console.error('BSOD_CLOSURE_EVIDENCE_ERROR',e.message);process.exitCode=2;}
}
