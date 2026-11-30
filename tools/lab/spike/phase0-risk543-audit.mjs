#!/usr/bin/env node
/** Independent source-stamped verifier: no model selection/physics/network side effects.
 * Failing training results remain in evidence. Never reinterpret 30 paired
 * starts as 60 independent populations or ship a policy on CI success alone.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fitness} from './linear27-controller.mjs';
import {PLAN,candidates,courseSeed,select,verdict,summary}
 from './phase0-risk543-core.mjs';
const root=resolve(fileURLToPath(new URL('../../..',import.meta.url)));
const sourceFiles=['tools/lab/spike/phase0-risk543-plan.json',
 'tools/lab/spike/phase0-risk543-core.mjs',
 'tools/lab/spike/phase0-risk543-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-client.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/systems/replay/ruleset.js'];
const nearly=(a,b,context)=>assert(Math.abs(a-b)<1e-7,context+': '+a+' vs '+b);
const same=(a,b,context)=>assert.equal(JSON.stringify(a),JSON.stringify(b),context);
function checkRun(r,seed,context){
 assert.equal(r.seed,seed,context+' seed');
 assert(Number.isSafeInteger(r.tick)&&r.tick>=1&&r.tick<=1200,context+' tick');
 assert(Number.isFinite(r.distance)&&r.distance>=0&&Number.isFinite(r.score),context+' metric');
 assert.equal(typeof r.crashed,'boolean');
 nearly(r.fitnessStock,fitness(r),context+' recorded stock fitness');
 assert(r.witness===null&&r.tick<120||
  /^xxh32x2:[0-9a-f]{16}$/.test(r.witness),context+' real causal witness');
 return r.tick;
}
export function auditRisk543(report,{verifyGit=true}={}){
 assert.equal(report.kind,'PHASE0_543_UNAPPROVED_RISK_CONSISTENT_REAL_MATTER_AB');
 assert.equal(report.sourceClean,true);
 assert.equal(report.simRevision,9);
 assert.equal(report.utcDailyRule,'2026-11-29');
 assert.equal(report.allSixtyChampionsFrozenBeforeBlind,true);
 assert.equal(report.plan.kind,PLAN.kind);
 same(report.plan,PLAN,'preregistered plan');
 same(report.sourceFiles,sourceFiles,'exact source file set');
 assert(report.source&&/^[a-f0-9]{40}$/.test(report.source));
 assert.match(report.sourceSha256,/^[a-f0-9]{64}$/);
 if(verifyGit){
  const locked=execFileSync('git',['show','b77167bdfe979a75ab728c6ba63557b956f2cf5e:tools/lab/spike/phase0-risk543-plan.json'],{cwd:root});
  assert.deepEqual(locked,readFileSync(resolve(root,'tools/lab/spike/phase0-risk543-plan.json')),
   'Preregistration contents changed since first signed commit');
  const hash=createHash('sha256');
  for(const file of sourceFiles){
   assert(!file.includes('..')&&(file.startsWith('tools/lab/')||file.startsWith('src/')));
   const content=execFileSync('git',['show',report.source+':'+file],{cwd:root,maxBuffer:6*1024*1024});
   hash.update(file+'\n');hash.update(content);
  }
  assert.equal(hash.digest('hex'),report.sourceSha256,'Report source does not match original committed bytes');
 }
 same(report.browserErrors,[],'browser errors');
 assert.equal(report.safety?.noPlayerRewards,true);
 assert.equal(report.safety?.noModelAbi,true);
 assert.equal(report.safety?.noTrainingFromAIOrTASDemonstrations,true);
 assert.equal(report.safety?.noTwoMinutePlayerProof,true);
 assert.equal(report.starts.length,30);
 assert(report.freezeMs>0&&report.freezeMs<report.elapsedMs);
 const unique=new Set();
 for(let i=0;i<30;i++){
  for(let gen=0;gen<2;gen++)for(let c=0;c<4;c++){
   const seed=courseSeed(i,'train',gen,c);assert(!unique.has(seed));unique.add(seed);
  }
  for(let c=0;c<4;c++){
   const seed=courseSeed(i,'blind',0,c);assert(!unique.has(seed));unique.add(seed);
  }
 }
 assert.equal(unique.size,360,'30 starts with separate train and untouched blind seed namespaces');
 let episodes=0,trainingTicks=0,blindTicks=0;
 const trainingTicksByArm={stock:0,risk:0};
 for(let index=0;index<30;index++){
  const record=report.starts[index];
  assert.equal(record.index,index);
  assert.deepEqual(Object.keys(record.arms),['stock','risk']);
  for(const arm of PLAN.arms){
   const branch=record.arms[arm];
   assert.equal(branch.generations.length,2);
   let champion=null,first=null;
   for(let gen=0;gen<2;gen++){
    const hist=branch.generations[gen];
    const current=candidates(index,gen,champion);
    const seeds=Array.from({length:4},(_,c)=>courseSeed(index,'train',gen,c));
    assert.equal(hist.generation,gen);
    same(hist.seeds,seeds,'candidate shared fixed training courses');
    assert.equal(hist.candidates.length,8);
    const rows=[];
    for(let c=0;c<8;c++){
     const row=hist.candidates[c];
     assert.equal(row.index,c);
     same(row.weights,current[c],'frozen initial/candidate weights');
     assert.equal(row.runs.length,4);
     for(let k=0;k<4;k++){
      const ticks=checkRun(row.runs[k],seeds[k],arm+' training');
      trainingTicks+=ticks;trainingTicksByArm[arm]+=ticks;episodes++;
     }
     rows.push(row.runs);
    }
    const chosen=select(current,rows,arm);
    assert.equal(hist.selectedIndex,chosen.index,'wrong best training candidate');
    nearly(hist.selectedFitness,chosen.fitness,'candidate average fitness');
    same(hist.selectedStats,chosen.stats,'selected candidate progress and crashes');
    assert.equal(hist.selectedFallback,chosen.fallback);
    assert.equal(hist.eligibleCount,chosen.eligibleCount);
    nearly(hist.minMean,chosen.minMean,'preregistered progress guard mean');
    nearly(hist.minWorst,chosen.minWorst,'preregistered progress guard worst');
    champion=[...chosen.weights];
    if(gen===0)first=[...champion];
   }
   same(branch.frozenGen1,first,'first-generation frozen weights');
   same(branch.frozenFinal,champion,'final frozen weights');
  }
  // The first-generation candidates are EXACTLY the same in both arms.
  same(record.arms.stock.generations[0].candidates,
   record.arms.risk.generations[0].candidates,
   'paired gen0 candidate weights and raw real physics episodes must be identical');
  assert.equal(record.reference.length,4);
  for(let j=0;j<4;j++){
   blindTicks+=checkRun(record.reference[j],courseSeed(index,'blind',0,j),'script reference');episodes++;
  }
  for(const arm of PLAN.arms){
   const branch=record.arms[arm];
   assert(branch.blindGen1.length===4&&branch.blindFinal.length===4);
   for(let j=0;j<4;j++){
    const s=courseSeed(index,'blind',0,j);
    blindTicks+=checkRun(branch.blindGen1[j],s,arm+' Gen1 blind');episodes++;
    blindTicks+=checkRun(branch.blindFinal[j],s,arm+' Gen2 blind');episodes++;
   }
   const expected=verdict(record.reference,branch.blindFinal);
   same(branch.verdict,expected,arm+' full original blind gate');
   same(branch.gen1ToFinal,verdict(branch.blindGen1,branch.blindFinal),arm+' Gen1->final contrast');
  }
 }
 assert.equal(episodes,4440);
 assert.equal(episodes,report.episodes);
 assert.equal(trainingTicks,report.trainingTicks);
 same(report.trainingTicksByArm,trainingTicksByArm,'actual executed physics-step cost by arm');
 assert.equal(blindTicks,report.blindTicks);
 assert(trainingTicks>0&&trainingTicks<=3840*1200);
 assert(blindTicks>0&&blindTicks<=600*1200);
 same(report.summary,summary(report.starts),'full independent per-pair gate recompute');
 return {kind:report.kind,source:report.source,sourceSha256:report.sourceSha256,
  episodes,trainingTicks,blindTicks,summary:report.summary};
}
const path=process.argv[2];
if(path&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const data=readFileSync(resolve(path));
 const report=JSON.parse(path.endsWith('.gz')?gunzipSync(data):data.toString('utf8'));
 console.log('RISK543_COMPLETE_RECEIPT_AUDIT_PASS',JSON.stringify(auditRisk543(report)));
}
