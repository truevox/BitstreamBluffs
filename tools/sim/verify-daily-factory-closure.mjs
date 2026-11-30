#!/usr/bin/env node
/** #70: source-bounded, explicitly unranked closure evidence from freshly executed real Matter panels.
 * This does NOT authenticate arbitrary preexisting JSON, select an official Daily,
 * or assert that synthetic bot outcomes estimate human fairness.
 */
import assert from 'node:assert/strict';
import {readFileSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {DailyPatch} from '../../src/systems/DailyPatch.js';
import {createDailyShortlist} from './daily-shortlist.js';

const files=process.argv.slice(2);
assert.equal(files.length,5,'usage: verify-daily-factory-closure.mjs PANEL TERRAIN HANDS_OFF FLIP ACTUAL_DAILY');
const sha256=(data)=>createHash('sha256').update(data).digest('hex');
const source=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.match(source,/^[a-f0-9]{40}$/);
function load(path){
 const stat=statSync(path);
 assert(stat.isFile()&&stat.size>0&&stat.size<=4*1024*1024,'expected bounded ordinary local evidence file');
 const raw=readFileSync(path);
 return {data:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),sha256:sha256(raw)};
}
const [panel,terrain,handsOff,flip,actualDaily]=files.map(load);
const shortlist=createDailyShortlist(panel.data,{sourceSha256:panel.sha256,buildCommit:source});
const seeds=['sim-01','sim-02','sim-03'];
assert.deepEqual(shortlist.settings.seeds,seeds);
assert.equal(shortlist.settings.rule,'none');
assert.equal(shortlist.settings.biomeMask,0);
assert.equal(shortlist.settings.passDistanceM,500);
assert.equal(shortlist.settings.maxSec,25);
assert.deepEqual(Object.keys(shortlist.settings.profiles),['ideal','steady','distracted']);
assert.equal(shortlist.source.checkedCells,9);
assert(shortlist.shortlist.length>=1,'No real-bot-profile contrast candidate verified; do not close as a curated shortlist');
assert(shortlist.shortlist.every(seed=>seeds.includes(seed)));
assert.equal(shortlist.summary.ideal.trials,3);
assert.equal(shortlist.summary.steady.trials,3);
assert.equal(shortlist.summary.distracted.trials,3);

function verifyIndependentPhysics(report,name){
 const {data}=report;
 assert.equal(data.verify,true,`${name} must be a full repeatable physics run`);
 assert.equal(data.args?.policy,name,`${name} must use the advertised actual physics policy`);
 assert.equal(data.args?.maxM,500);
 assert.equal(data.args?.maxSec,25);
 assert.equal(data.results?.length,6);
 const out=[];
 for(const seed of seeds){
  const runs=data.results.filter(r=>r.seed===seed);
  assert.equal(runs.length,2);
  const strip=r=>{const result={...r};delete result.wallMs;return result;};
  assert.deepEqual(strip(runs[0]),strip(runs[1]),`${name}: native physics repeat mismatch for ${seed}`);
  assert(['maxM','timeout','stalled'].includes(runs[0].endReason)||runs[0].endReason.startsWith('crash:'),
   `${name}: not a native terminal result`);
  assert(Number.isFinite(runs[0].distM));
  out.push({seed,outcome:runs[0].endReason,distanceM:runs[0].distM});
 }
 return out;
}
const handsOffOut=verifyIndependentPhysics(handsOff,'handsOff');
const flipOut=verifyIndependentPhysics(flip,'flip');
const t=terrain.data;
assert.equal(t.args?.policy,'terrain');
assert.equal(t.args?.maxM,500);
assert.equal(t.results?.length,3);
const terrainRows=seeds.map(seed=>{
 const rows=t.results.filter(x=>x.seed===seed);
 assert.equal(rows.length,1);
 const r=rows[0];
 assert.equal(r.endReason,'generated');
 assert.equal(r.generatedToM,500);
 assert(r.bands && typeof r.bands==='object');
 const first=r.bands['0']||{};
 assert(Number.isSafeInteger(first.total)&&first.total>=0,'expect a measured first 500m terrain band');
 const kinds=Object.entries(first.byDef||{}).filter(([_,n])=>Number.isSafeInteger(n)&&n>0).map(([k])=>k).sort();
 return {seed,first500m:{hazardCount:first.total,crashHazards:first.crash,
  launchLips:(first.genJumps||0)+(first.templateLips||0),bridges:first.bridges||0,
  hazardKinds:kinds}};
});

// Daily history is authoritative UTC date-based, not this synthetic seed shortlist.
// Pin the approved existing rule order and cutover so no test can quietly
// mutate Official Daily rotation as part of a curation experiment.
assert.deepEqual(DailyPatch.RULES.map(r=>r.id),[
 'tuckBoost','heavyPackets','featherweight','slickLines',
 'stickyBits','airDancer','stiffNeck','turboTuck']);
assert.equal(DailyPatch.CUTOVER_DATE_KEY,'2026-11-17');
const dates=['2025-05-01','2026-11-16','2026-11-17','2026-11-30','2027-01-01'];
const dailyHistory=dates.map(key=>{
 const early=new Date(`${key}T00:00:00.000Z`);
 const late=new Date(`${key}T23:59:59.999Z`);
 const info=DailyPatch.infoForDateKey(key);
 assert(info);
 assert.equal(info.seed,`daily-${key}`);
 assert.equal(DailyPatch.getDailyInfo(early).rule.id,DailyPatch.getDailyInfo(late).rule.id);
 assert.equal(info.rule.id,DailyPatch.getDailyInfo(early).rule.id);
 assert.equal(info.biomeMask,DailyPatch.biomeMaskForDate(early));
 assert.equal(info.biomeMask,DailyPatch.biomeMaskForDate(late));
 assert.equal(DailyPatch.ruleIdForSeed(info.seed,new Date('2029-01-01T12:00:00Z')),info.rule.id);
 return {key,ruleId:info.rule.id,biomeMask:info.biomeMask};
});

const today=DailyPatch.infoForDateKey('2026-11-30');
assert.equal(today.rule.id,'slickLines');
assert.equal(today.biomeMask,8);
const daily=actualDaily.data;
assert.equal(daily.verify,true,'The actual Daily rule must reproduce real Matter physics');
assert.equal(daily.args?.policy,'handsOff');
assert.equal(daily.args?.rule,today.rule.id);
assert.equal(Number(daily.args?.biomeMask),today.biomeMask);
assert.equal(daily.args?.maxM,500);
assert.equal(daily.args?.maxSec,25);
assert.equal(daily.results?.length,2);
assert(daily.results.every(r=>r.seed===today.seed));
const withoutWallTime=r=>{const copy={...r};delete copy.wallMs;return copy;};
assert.deepEqual(withoutWallTime(daily.results[0]),withoutWallTime(daily.results[1]),
 'Actual UTC Daily seed, modifier and biome real-Matter replay did not repeat');
const dailyPhysicalWitness={dateKey:today.dateKey,seed:today.seed,ruleId:today.rule.id,
 biomeMask:today.biomeMask,policy:'handsOff',nativeRepeat:true,
 outcome:daily.results[0].endReason,distanceM:daily.results[0].distM};

const report={kind:'local-unranked-curated-daily-screening-evidence',version:1,
 source:{exactCheckout:source,sourceFilesSha256:{panel:panel.sha256,terrain:terrain.sha256,
  handsOff:handsOff.sha256,flip:flip.sha256,actualDaily:actualDaily.sha256}},
 category:'LOCAL_DEVELOPER_QA_ONLY',officialDailyPublished:false,ranked:false,
 humanSkillCertified:false,authenticatedPublicVerification:false,officialDailySelectionPerformed:false,
 evidence:{fixedTickHz:120,numberOfCandidateSeeds:shortlist.shortlist.length,
  verifiedHopProfiles:shortlist.summary,runnerReportedNineCellSeededRepeatAndTapePlayback:true,
  shortlist:shortlist.shortlist,
  candidates:shortlist.seeds.map(s=>({seed:s.seed,reason:s.observation,
   profiles:s.trials.map(tr=>({profile:tr.profile,outcome:tr.outcome,distanceM:tr.distanceM}))})),
  terrainFirst500m:terrainRows,handsOff: handsOffOut,flip:flipOut,
  frozenDailyHistory:dailyHistory,actualDailyRulePhysicalRepeat:dailyPhysicalWitness},
 limitations:'Terrain bands are generation-only, not physics. Hop/noise, handsOff and flip are synthetic policies, NOT human fairness. No candidate is selected or published as an official Daily. All run outputs are disposable developer QA, not authenticated remote records.'};
console.log(JSON.stringify(report,null,2));
