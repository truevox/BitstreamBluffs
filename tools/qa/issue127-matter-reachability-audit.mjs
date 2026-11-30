#!/usr/bin/env node
/** Independent receipt/provenance verifier for developer-only #127 fixed-tick
 * Matter hazard traversals. Does NOT prove that a player can react to a hazard,
 * nor turn a failed scripted policy into an impossibility certificate.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyReachabilityLabel} from './issue127-matter-reachability-core.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const sha=x=>createHash('sha256').update(x).digest('hex');
const same=(a,b,name)=>assert.equal(JSON.stringify(a),JSON.stringify(b),name);
const SOURCE_CACHE=new Map();
const EXPECTED_CASES=Object.freeze([
 {id:'fair1153-first-spike',seed:'fair1153',biomeMask:16,
  target:{id:'packetSpike',chunk:3,x:6327,clearancePx:140},biome:'debutmont'},
 {id:'fair15-first-spike',seed:'fair15',biomeMask:0,
  target:{id:'packetSpike',chunk:4,x:7022,clearancePx:140},biome:'debutmont'},
 {id:'fair4-first-chasm',seed:'fair4',biomeMask:16,
  target:{id:'glitchChasm',chunk:3,x:7745,clearancePx:200},biome:'debutmont'},
 {id:'fair15-crystal-blind-successor',seed:'fair15',biomeMask:16,
  target:{id:'packetSpike',chunk:29,x:57548,clearancePx:140},biome:'crystal-cavern'},
]);
const EXPECTED_POLICIES=['stock-push','oracle-hop-320','oracle-hop-200','oracle-hop-120'];
const REQUIRED_FILES=['tools/qa/issue127-matter-reachability-core.mjs',
 'tools/qa/issue127-matter-reachability-client.mjs',
 'tools/qa/issue127-matter-reachability-run.mjs',
 'tools/qa/issue127-matter-reachability.html',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'tools/lab/qa-real-physics-fake-phaser.mjs',
 'tools/lab/qa-real-physics-policy.mjs',
 'src/scenes/RunScene.js','src/systems/TerrainGenerator.js',
 'src/systems/HazardMotion.js','src/systems/Rng.js',
 'src/systems/replay/fingerprintCapture.js','src/constants.js'];
const DATA_DIRS=['src/data/biomes','src/data/chunks','src/data/hazards',
 'src/data/powerups','src/data/terrainMods'];
function sourceAudit(r){
 assert(/^[0-9a-f]{40}$/.test(r.sourceCommit),'missing original source commit');
 assert(Array.isArray(r.sourceFiles)&&r.sourceFiles.length>=65&&r.sourceFiles.length<=150,
  'missing source dependencies');
 const actual=r.sourceFiles;
 same([...new Set(actual)].sort(),actual,'source paths must be sorted/unique');
 for(const file of actual)assert(REQUIRED_FILES.includes(file)||
  DATA_DIRS.some(dir=>file.startsWith(dir+'/')&&/^[A-Za-z0-9._-]+\.json$/.test(file.slice(dir.length+1))),
  'unexpected or unsafe source path '+file);
 const content=execFileSync('git',['ls-tree','-r','--name-only',r.sourceCommit,'--',...DATA_DIRS],
  {cwd:root,encoding:'utf8'}).trim().split('\n').filter(x=>x.endsWith('.json'));
 same([...REQUIRED_FILES,...content].sort(),actual,'entire production geometry content must be pinned');
 const key=r.sourceCommit+'\0'+actual.join('\0');
 if(!SOURCE_CACHE.has(key)){
  const h=createHash('sha256');
  for(const path of actual){
   const bytes=execFileSync('git',['show',r.sourceCommit+':'+path],
    {cwd:root,encoding:null,maxBuffer:6*1024*1024});
   h.update(path+'\n').update(bytes);
  }
  SOURCE_CACHE.set(key,h.digest('hex'));
 }
 assert.equal(r.sourceSha256,SOURCE_CACHE.get(key),'causal source code/content SHA mismatch');
}
export function auditIssue127RealMatter(r){
 assert.equal(r?.kind,'ISSUE127_DEV_ONLY_REAL_MATTER_REACHABILITY_ADVISORY');
 assert.equal(r.sourceDirty,false);
 assert.equal(r.simRevision,9);
 assert.equal(r.qaRuleDateUTC,'2026-11-29');
 assert.deepEqual(r.browserErrors,[]);
 const safety=['noImpossibilityClaim','noHumanReactionProof','oracleHopIsScripted',
  'noPlayerRewards','noRankedTapeClaim','noTerrainOrPhysicsChanges',
  'noBranchReachabilityProven','notEvidenceOfAIModelLearning'];
 for(const k of safety)assert.equal(r.safety?.[k],true,'unsafe unsupported claim: '+k);
 sourceAudit(r);
 assert.equal(r.cases.length,EXPECTED_CASES.length,'missing or omitted seed case');
 assert.deepEqual(r.policies,EXPECTED_POLICIES,'missing or cherry-picked input policies');
 assert.equal(r.repeats,2);
 for(let i=0;i<EXPECTED_CASES.length;i++){
  const expected=EXPECTED_CASES[i],actual=r.cases[i];
  for(const key of ['id','seed','biomeMask'])assert.equal(actual[key],expected[key]);
  same(actual.target,expected.target,'changed target contract');
  assert.equal(actual.originGeometry.biome,expected.biome,'wrong source biome');
  assert.equal(actual.originGeometry.spawnX,expected.target.x,'wrong static spawn X');
  for(const k of ['spawnY','chunkStartX','chunkEndX'])
   assert(Number.isFinite(actual.originGeometry[k]),'invalid static spawn '+k);
  assert(actual.originGeometry.chunkStartX<=expected.target.x&&
   actual.originGeometry.chunkEndX>=expected.target.x,'target not in its generated chunk');
 }
 assert(Array.isArray(r.entries)&&
  r.entries.length===EXPECTED_CASES.length*EXPECTED_POLICIES.length,
  'omitted or invented physical trials');
 let totalTicks=0,physicalExecutions=0;
 const statuses=[];
 for(let i=0;i<r.entries.length;i++){
  const c=r.cases[Math.floor(i/EXPECTED_POLICIES.length)],
   policy=EXPECTED_POLICIES[i%EXPECTED_POLICIES.length],e=r.entries[i];
  assert.equal(e.caseId,c.id);assert.equal(e.seed,c.seed);
  assert.equal(e.biomeMask,c.biomeMask);assert.equal(e.policy,policy);
  same(e.target,c.target,'entry target changed');
  same(e.geometry,c.originGeometry,'entry generator evidence changed');
  assert.equal(e.repeatCount,2);assert.equal(e.repeatEqual,true);
  assert(Array.isArray(e.replicateRuns)&&e.replicateRuns.length===2,
   'both true physical repetitions must be preserved');
  same(e.run,e.replicateRuns[0],'lead sample mismatches raw repeat');
  same(e.replicateRuns[0],e.replicateRuns[1],'genuine physics repetitions diverged');
  const run=e.run;
  assert.equal(run.seed,c.seed);assert.equal(run.biomeMask,c.biomeMask);
  assert.equal(run.policy,policy);assert.equal(run.ticksRequested,c.ticks);
  same(run.target,c.target,'runtime target mismatch');
  assert(Number.isFinite(run.distanceM)&&run.distanceM>=0&&
   Number.isFinite(run.score),'invalid real-score read');
  // Policy observation precedes each fixed physics step: the final post-step
  // sled x can be a few pixels beyond the pre-step sampled maximum.
  assert(Number.isFinite(run.initialX)&&Number.isFinite(run.endX)&&
   Number.isFinite(run.maxX)&&run.maxX>=run.endX-20,'invalid sled position');
  assert(Array.isArray(run.events)&&Array.isArray(run.hops),'missing real event/input trace');
  assert(run.hops.length<2,'scripted oracle may only attempt one Hop');
  if(policy==='stock-push')assert.equal(run.hops.length,0);
  for(const hop of run.hops){
   assert(Number.isSafeInteger(hop.tick)&&hop.tick>=1&&hop.tick<=run.tick);
   assert.equal(hop.grounded,true);
   assert(Number.isFinite(hop.atX)&&hop.atX<run.target.x);
   assert(Number.isFinite(hop.leadPx)&&hop.leadPx>0);
  }
  if(run.firstAirborneTick!==null){
   assert(run.hops.length===1&&Number.isSafeInteger(run.firstAirborneTick)&&
    run.firstAirborneTick>run.hops[0].tick&&
    run.firstAirborneTick<=run.tick,'fake airborne claim');
  }
  if(run.crashed){
   const fatal=run.events.filter(x=>x.cause!==undefined);
   assert.equal(fatal.length,1,'missing/wrong real fatal scene event');
   assert.equal(fatal[0].cause,run.crashInfo?.cause);
   assert.equal(fatal[0].hazardId,run.crashInfo?.hazardId);
  }
  if(run.clearanceTick!==null)assert(run.observedTarget,
   'cannot claim target passage without actual loaded hazard');
  const interpretation=verifyReachabilityLabel(e);
  statuses.push(interpretation.status);
  totalTicks+=run.tick*e.repeatCount;physicalExecutions+=e.repeatCount;
 }
 const summary=Object.fromEntries([...new Set(statuses)].map(s=>
  [s,statuses.filter(x=>x===s).length]));
 same(r.summary,summary,'selective/forged advisory outcome summary');
 assert(physicalExecutions===32&&Number.isFinite(r.wallMs)&&r.wallMs>=0);
 return Object.freeze({sourceCommit:r.sourceCommit,sourceSha256:r.sourceSha256,
  cases:r.cases.length,policies:r.policies.length,physicalExecutions,totalTicks,
  summary,noFairnessCertificate:true});
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const file=process.argv[2];
 if(!file)throw Error('Usage: node tools/qa/issue127-matter-reachability-audit.mjs file.json[.gz]');
 const b=readFileSync(resolve(file));
 const raw=JSON.parse((file.endsWith('.gz')?gunzipSync(b):b).toString('utf8'));
 console.log('ISSUE127_INDEPENDENT_RECEIPT_AUDIT_PASS',JSON.stringify(auditIssue127RealMatter(raw)));
}
