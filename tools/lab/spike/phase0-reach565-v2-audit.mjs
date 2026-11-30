#!/usr/bin/env node
/** #565 source/receipt audit of a BOUNDED TRAIN-ONLY legal-pad diagnostic.
 * Self-reported counters alone are NOT acceptance: independently replay all
 * 36 native Matter lives with phase0-reach565-v2-browser-replay.mjs.
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {PLAN} from './phase0-reach565-v2-controller.mjs';
const root=resolve(fileURLToPath(new URL('../../..',import.meta.url)));
const rel='docs/lab/evidence/phase0-reach565-v2-20261130.json.gz';
const provenanceRel='docs/lab/evidence/phase0-reach565-v2-20261130.provenance.json';
export const sha=x=>createHash('sha256').update(x).digest('hex');
const expectedSources=['tools/lab/spike/phase0-reach565-plan-v2.json',
 'tools/lab/spike/phase0-reach565-v2-controller.mjs',
 'tools/lab/spike/phase0-reach565-v2-client.mjs',
 'tools/lab/spike/phase0-reach565-v2-run.mjs',
 'tools/lab/spike/phase0-reach565-controller.mjs',
 'tools/lab/spike/phase0-reach565-plan.json',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/phase0-action563-controller.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/entities/Sled.js',
 'src/systems/replay/ruleset.js'];
const almost=(a,b)=>typeof a==='number'&&typeof b==='number'&&
 Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7;
const fp=r=>JSON.stringify((r.checkpoints||[]).map(c=>c.combined));
const fatalTaxonomy=new Set(['hazard','badLanding','terrain','bsod','chasm','survived']);

export function deriveReach565Summary(report){
 const summaries={};
 for(const pair of PLAN.trainPairs){
  const rows=(report.results||[]).filter(r=>r.start===pair.start&&r.course===pair.course);
  const safe=rows.filter(r=>r.clearTick!==null);
  summaries[`${pair.start}-${pair.course}`]={episodes:rows.length,
   forcedHopTrials:rows.filter(r=>r.seen?.forcedHops>0).length,
   firstSafeTouchdowns:safe.length,
   uniqueSafeCausalTrajectories:new Set(safe.map(fp)).size,
   complete60sSurvivors:rows.filter(r=>r.crashed===false&&r.tick===PLAN.episodeTicksCap).length,
   maxDistanceM:rows.length?Math.max(...rows.map(r=>r.distance)):-1,
   fatalCauses:rows.reduce((d,r)=>(d[r.cause]=(d[r.cause]||0)+1,d),{})};
 }
 return summaries;
}

export function auditReach565(report,meta,{cwd=root,requireSource=true,sourceMode='working-tree'}={}){
 const failures=[];
 const fail=message=>failures.push(message);
 if(!report||!meta||typeof report!=='object'||typeof meta!=='object')
  return {ok:false,failures:['missing-report-or-provenance']};
 if(report.kind!==PLAN.kind||report.plan?.kind!==PLAN.kind||
  JSON.stringify(report.plan)!==JSON.stringify(PLAN)||
  report.episodeCount!==36||report.sourceClean!==true||
  report.trainOnly!==true||report.noNewBlind!==true||
  report.forbiddenForModelTraining!==true||report.neverPublicGhost!==true||
  report.noGameWrites!==true||
  !Array.isArray(report.browserErrors)||report.browserErrors.length||
  !Array.isArray(report.results)||report.results.length!==PLAN.totalEpisodeBudget||
  !Number.isSafeInteger(report.executedTicks)||report.executedTicks<1||
  report.executedTicks>PLAN.totalPhysicsTickBudget)
  fail('prohibited-training-or-untrusted-episode-budget');
 if(meta.kind!=='P0_565_REAL_MATTER_EARLY_TAKEOFF_V2_SOURCE_ATTESTATION'||
  meta.sourceCommit!==report.source||meta.sourceSha256!==report.sourceSha256||
  !/^[a-f0-9]{40}$/.test(meta.sourceCommit||'')||meta.simRevision!==9||
  meta.planKind!==PLAN.kind||meta.noBlindUnsealed!==true||
  meta.playerRewardsOrRankingsChanged!==false||meta.noGameWrites!==true||
  !/NEVER|Never|never/.test(meta.humanOnlyDemonstrationTrainingPolicy||''))
  fail('invalid-source-or-training-provenance');
 if(JSON.stringify(report.sourceFiles)!==JSON.stringify(expectedSources))
  fail('incomplete-source-file-inventory');
 if(requireSource){
  try{
   const digest=createHash('sha256');
   for(const file of expectedSources){
    const tested=execFileSync('git',['show',`${report.source}:${file}`],{cwd,maxBuffer:8*1024*1024});
    // Recorded episode bytes remain source-bound to their original Git commit,
    // never retroactively relabeled as the latest presentation-only source.
    // A separate real compiled Chromium replay checks current-source behavior.
    const bytes=sourceMode==='pinned-commit'?tested:readFileSync(join(cwd,file));
    digest.update(file+'\n');digest.update(bytes);
    if(sourceMode!=='pinned-commit'&&!bytes.equals(tested))fail('source-drift-since-test:'+file);
   }
   if(digest.digest('hex')!==report.sourceSha256)
    fail('source-content-sha-mismatch');
  }catch(e){fail('source-git-identity-failed:'+String(e.message).slice(0,150));}
 }
 if(meta.originalV1Sha256!==PLAN.v1Sha256||
  report.archivedSha!==PLAN.original543Sha256||
  meta.original543Sha256!==PLAN.original543Sha256||
  !/^[a-f0-9]{64}$/.test(meta.original563Sha256||'')||
  report.priorSha!==meta.original563Sha256)
  fail('earlier-study-identity-mismatch');
 if(requireSource){
  try{
   const v1Bytes=readFileSync(join(cwd,PLAN.v1Receipt));
   const v1=JSON.parse(gunzipSync(v1Bytes));
   if(sha(v1Bytes)!==PLAN.v1Sha256||v1.source!==PLAN.v1SourceCommit||
      v1.episodeCount!==28||v1.results?.some(r=>r.seen.forcedHops!==0)||
      v1.results?.some(r=>r.clearTick!==null))
      fail('original-nonactuation-v1-falsified');
   const original543=readFileSync(join(cwd,PLAN.original543Receipt));
   const original563=readFileSync(join(cwd,
      'docs/lab/evidence/phase0-action563-pilot-20261130.json.gz'));
   if(sha(original543)!==PLAN.original543Sha256||sha(original563)!==report.priorSha)
    fail('original-frozen-training-studies-mutated');
  }catch(e){fail('cannot-verify-original-training:'+String(e.message).slice(0,100));}
 }
 let sumTicks=0;const seen=new Set();
 for(const pair of PLAN.trainPairs){
  const baseline=(report.results||[]).find(r=>r.start===pair.start&&
   r.course===pair.course&&r.arm==='frozen-risk');
  if(!baseline||baseline.cause!==pair.originalFatalCause||
   baseline.hazardId!==pair.originalHazardId||
   !almost(baseline.distance,pair.originalRiskCrashDistanceM)||
   baseline.clearTick!==null||baseline.seen?.forcedHops!==0)
   fail('frozen-risk-not-original-fatal:'+pair.start+'-'+pair.course);
  const target=baseline?.target;
  for(const arm of PLAN.candidateArms){
   const key=`${pair.start}-${pair.course}:${arm.id}`;
   const matching=(report.results||[]).filter(r=>r.start===pair.start&&
    r.course===pair.course&&r.arm===arm.id);
   if(matching.length!==1){fail('missing-or-repeated-action:'+key);continue;}
   const r=matching[0];seen.add(key);sumTicks+=r.tick;
   if(r.armId!==arm.id||r.pairStart!==pair.start||r.pairCourse!==pair.course||
    !Number.isSafeInteger(r.tick)||r.tick<1||r.tick>PLAN.episodeTicksCap||
    !Number.isFinite(r.score)||!Number.isFinite(r.distance)||r.distance<0||
    !fatalTaxonomy.has(r.cause)||r.crashed!==(r.cause!=='survived')||
    r.recorderFailures!==0||
    (r.crashed&&r.tick===0)||
    !r.target||r.target.id!==target?.id||r.target.hazardId!==pair.originalHazardId||
    !almost(r.target.x,target?.x)||!Number.isFinite(r.closestGapPx))
    fail('bad-physical-episode:'+key);
   const checkpoints=r.checkpoints;
   if(!Array.isArray(checkpoints)||checkpoints.some((c,i)=>
    !Number.isSafeInteger(c.tick)||c.tick!==120*(i+1)||c.tick>r.tick||
    !/^xxh32x2:[0-9a-f]{16}$/.test(c.combined||'')||
    !c.subsystems||typeof c.subsystems!=='object'))
    fail('broken-causal-fingerprint:'+key);
   const events=r.events||[],hopEvents=events.filter(e=>e.type==='legal-pad-hop');
   if(!Array.isArray(r.observations)||r.observations.length>300||
    !Array.isArray(r.events)||events.length>205||!r.seen||
    !Number.isSafeInteger(r.seen.forcedHops)||r.seen.forcedHops<0||
    r.seen.forcedHops>1||hopEvents.length!==r.seen.forcedHops||
    r.overrideCount!==r.seen.forcedHops||
    r.hopFired!==(r.seen.forcedHops===1)||
    (arm.hopAtEtaMs===null&&r.seen.forcedHops!==0))
    fail('forged-action-evidence:'+key);
   if(arm.suppressOffsetM!==null&&r.seen.suppressedNativeHops<1)
    fail('suppression-never-exercised:'+key);
   if(r.seen.forcedHops===1){
    const e=hopEvents[0];
    if(!e||e.tick!==r.firstHopTick||e.grounded!==true||
     !almost(e.etaMs,r.firstHopEtaMs)||
     !almost(e.dxPx,r.firstHopDxPx)||
     r.firstHopEtaMs>arm.hopAtEtaMs||r.firstHopEtaMs<0||
     r.firstHopDxPx<=0||r.firstHopDxPx>PLAN.targetRangeMaxPx)
      fail('invalid-legal-pad-hop:'+key);
   }else if(r.firstHopTick!==null||r.firstHopEtaMs!==null)
    fail('phantom-hop:'+key);
   const touchdownEvents=events.filter(e=>e.type==='legal-safe-touchdown');
   if(r.clearTick!==null){
    const t=r.firstTouchdown;
    if(!t||touchdownEvents.length!==1||
     !Number.isSafeInteger(t.tick)||t.tick!==r.clearTick||
     t.tick>r.tick||t.tick<r.firstCrossTick||
     t.grounded!==true||!Number.isFinite(t.x)||
     !Number.isFinite(t.vx)||!Number.isFinite(t.distanceM)||
     t.x<r.target.x+PLAN.clearMarginPx||
     t.distanceM<pair.originalRiskCrashDistanceM+
       PLAN.minimumProgressPastOriginalCrashM||
     !almost(t.clearancePx,t.x-r.target.x)||
     JSON.stringify(touchdownEvents[0])!==JSON.stringify({type:'legal-safe-touchdown',...t}))
     fail('fake-safe-touchdown:'+key);
   }else if(r.firstTouchdown!==null||touchdownEvents.length)
    fail('undeclared-safe-touchdown:'+key);
  }
 }
 if(sumTicks!==report.executedTicks||seen.size!==PLAN.totalEpisodeBudget)
  fail('wrong-executed-physics-budget');
 const summaries=deriveReach565Summary(report);
 if(JSON.stringify(summaries)!==JSON.stringify(meta.summaries))
  fail('published-conclusions-not-from-raw-causes');
 if(Object.values(summaries).some(x=>x.firstSafeTouchdowns===0))
  fail('no-physical-action-reachability-witness-on-selected-course');
 return {ok:failures.length===0,failures,source:report.source,
  sourceSha256:report.sourceSha256,episodes:report.episodeCount,
  executedTicks:report.executedTicks,results:summaries,
  notAiTraining:true,noNewBlind:true,
  limitations:'Two already-exposed courses; postpilot adaptive plan; physical first target clearance only, zero fully surviving 60s; distinct variants may replay identical physics.'};
}
export function loadReach565({cwd=root}={}){
 const bytes=readFileSync(join(cwd,rel));
 const meta=JSON.parse(readFileSync(join(cwd,provenanceRel),'utf8'));
 if(sha(bytes)!==meta.archiveSha256)throw Error('REACH565_ARCHIVE_SHA_FAIL');
 const report=JSON.parse(gunzipSync(bytes));
 return {report,meta};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const {report,meta}=loadReach565();
  const sourceMode=process.argv.includes('--historical')?'pinned-commit':'working-tree';
  const result=auditReach565(report,meta,{sourceMode});
  console.log(result.ok?(sourceMode==='pinned-commit'?'PASS_HISTORICAL_REAL_MATTER_ACTION_REACHABILITY':'PASS_CURRENT_REAL_MATTER_ACTION_REACHABILITY'):'BLOCK_REAL_MATTER_ACTION_REACHABILITY',JSON.stringify(result));
  if(!result.ok)process.exitCode=2;
 }catch(e){console.error('REACH565_AUDIT_FAILED',e.message);process.exitCode=2;}
}
