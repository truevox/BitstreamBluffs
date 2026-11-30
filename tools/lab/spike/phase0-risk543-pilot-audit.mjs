#!/usr/bin/env node
/** Independently recompute every #543 pilot candidate and source witness. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fitness} from './linear27-controller.mjs';
import {PLAN,candidates,courseSeed,select} from './phase0-risk543-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const equal=(a,b,reason)=>assert.equal(JSON.stringify(a),JSON.stringify(b),reason);
export function auditRisk543Pilot(p,{verifyGit=true}={}){
 assert.equal(p.kind,'PHASE0_543_REAL_MATTER_TRAIN_ONLY_PILOT');
 assert.equal(p.sourceHead,'b77167bdfe979a75ab728c6ba63557b956f2cf5e');
 assert.equal(p.sourceClean,true);assert.equal(p.simRevision,PLAN.simRevision);
 equal(p.plan,PLAN,'plan drift');
 assert.equal(p.episodes,256);assert.equal(p.blindEpisodes,0);
 assert.equal(p.neverReadBlind,true);equal(p.browserErrors,[],'browser errors');
 assert.equal(p.safety.noPlayerRewards,true);assert.equal(p.safety.noGameplayChanges,true);
 assert.equal(p.safety.noDemonstrationTraining,true);
 if(verifyGit){
  const hash=createHash('sha256');
  for(const file of p.sourceFiles){
   assert(/^(tools\/lab\/|src\/)/.test(file)&&!file.includes('..'));
   hash.update(file+'\n');hash.update(execFileSync('git',
    ['show',p.sourceHead+':'+file],{cwd:root,maxBuffer:8*1024*1024}));
  }
  assert.equal(hash.digest('hex'),p.sourceSha256);
  const locked=execFileSync('git',['show',p.sourceHead+':tools/lab/spike/phase0-risk543-plan.json'],{cwd:root});
  equal(JSON.parse(locked.toString()),PLAN,'original preregistration');
 }
 let episodes=0,ticks=0;
 assert.equal(p.starts.length,PLAN.pilotStarts);
 for(let i=0;i<PLAN.pilotStarts;i++){
  const s=p.starts[i];assert.equal(s.index,i);
  for(const arm of PLAN.arms){
   let prior=null;
   for(let g=0;g<2;g++){
    const gen=s.arms[arm].generations[g];
    const expected=candidates(i,g,prior);
    const seeds=Array.from({length:4},(_,j)=>courseSeed(i,'train',g,j));
    equal(gen.seeds,seeds,'training seed drift');
    const rows=[];
    for(let c=0;c<8;c++){
     const cand=gen.candidates[c];
     equal(cand.weights,expected[c],'genome drift');
     assert.equal(cand.index,c);
     assert.equal(cand.runs.length,4);
     for(let k=0;k<4;k++){
      const r=cand.runs[k];
      assert.equal(r.seed,seeds[k]);
      assert(Number.isSafeInteger(r.tick)&&r.tick>0&&r.tick<=1200);
      assert(Number.isFinite(r.distance)&&r.distance>=0&&Number.isFinite(r.score));
      assert.equal(typeof r.crashed,'boolean');
      assert(Math.abs(r.fitnessStock-fitness(r))<1e-7);
      assert(r.witness===null&&r.tick<120||/^xxh32x2:[a-f0-9]{16}$/.test(r.witness));
      episodes++;ticks+=r.tick;
     }
     rows.push(cand.runs);
    }
    const chosen=select(expected,rows,arm);
    assert.equal(gen.selectedIndex,chosen.index);
    equal(gen.selectedStats,chosen.stats,'selected candidate stat drift');
    assert.equal(gen.selectedFitness,chosen.fitness);
    assert.equal(gen.selectedFallback,chosen.fallback);
    assert.equal(gen.eligibleCount,chosen.eligibleCount);
    assert.equal(gen.minMean,chosen.minMean);assert.equal(gen.minWorst,chosen.minWorst);
    prior=chosen.weights;
   }
   equal(s.arms[arm].frozenFinal,prior,'final frozen genome');
  }
  equal(s.arms.stock.generations[0].candidates,
   s.arms.risk.generations[0].candidates,'gen0 actual physics paired');
 }
 assert.equal(episodes,p.episodes);assert.equal(ticks,p.actualTrainingTicks);
 const first=p.starts.map(s=>({stock:s.arms.stock.generations[0],risk:s.arms.risk.generations[0]}));
 const all=p.starts.flatMap(s=>s.arms.risk.generations);
 const computed={
  changedGen0:first.filter(s=>s.stock.selectedIndex!==s.risk.selectedIndex).length,
  gen0StockCrashes:first.reduce((sum,s)=>sum+s.stock.selectedStats.crashes,0),
  gen0RiskCrashes:first.reduce((sum,s)=>sum+s.risk.selectedStats.crashes,0),
  progressGuardBroken:all.some(g=>g.selectedStats.meanDistance<g.minMean||g.selectedStats.worstDistance<g.minWorst),
  zeroProgressSelected:all.some(g=>g.selectedStats.meanDistance<30||g.selectedStats.worstDistance<30),
  fallbackCount:all.filter(g=>g.selectedFallback).length};
 computed.pilotGo=computed.changedGen0>0&&computed.gen0RiskCrashes<=computed.gen0StockCrashes&&
  !computed.progressGuardBroken&&!computed.zeroProgressSelected&&computed.fallbackCount===0;
 equal(p.summary,computed,'pilot stop-rule misreported');
 return {source:p.sourceHead,sourceSha256:p.sourceSha256,episodes,ticks,summary:computed};
}
if(process.argv[1]?.endsWith('/phase0-risk543-pilot-audit.mjs')){
 const path=process.argv[2];if(!path)throw Error('RISK543_MISSING_REPORT');
 const bytes=readFileSync(resolve(path));const result=JSON.parse(path.endsWith('.gz')?gunzipSync(bytes):bytes.toString());
 console.log('RISK543_PILOT_INDEPENDENT_AUDIT_PASS',JSON.stringify(auditRisk543Pilot(result)));
}
