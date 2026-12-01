#!/usr/bin/env node
/** Independent, read-only recomputation of every population, episode,
 * champion choice and blind verdict. Never generates or updates goldens.
 * Call with a committed evidence path, or another source-clean local receipt.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {fileURLToPath} from 'node:url';
import {checkedWeights,fitness} from './linear27-controller.mjs';
import {DEFAULT_STUDY,FIRST_MILESTONE,ROBUSTNESS_STUDY,ROBUSTNESS_RULE_UTC,
 validatedStudy,preregisteredSeeds,studyPopulation,selectTrainedWinner,
 independentStartVerdict,percentile} from './phase0-robustness-core.mjs';
const repo=resolve(fileURLToPath(new URL('../../..',import.meta.url)));
const eq=(a,b,msg)=>assert.deepEqual(a,b,msg);
function verifyEpisode(record,seed,ticks){
 assert.equal(record.seed,seed,'Episode seed must agree with registered course');
 assert.ok(Number.isSafeInteger(record.tick)&&record.tick>=1&&record.tick<=ticks,
  'Episode did not run authoritative bounded physics');
 assert.equal(typeof record.crashed,'boolean');
 assert.ok(Number.isFinite(record.score));
 assert.ok(Number.isFinite(record.distance)&&record.distance>=0);
 assert.ok(record.witness===null||/^xxh32x2:[0-9a-f]{16}$/.test(record.witness),
  'Causal fingerprint witness malformed');
 assert.ok(Math.abs(record.fitness-fitness(record))<1e-9,
  'Fitness must be recalculated from actual recorded crash and distance');
}
/** `simRevision`: the revision the receipt must have been recorded under. Fresh receipts default to the CURRENT
 * SIM_REVISION; the committed SIM9 evidence is historical and must pass 9 explicitly (never relabeled). */
export function verifyRobustnessReport(data,{requireFull=false,simRevision=SIM_REVISION}={}){
 assert.equal(data.kind,'DEVELOPER-ONLY-PHASE0-30-INDEPENDENT-STARTS');
 assert.equal(data.study,ROBUSTNESS_STUDY);
 assert.equal(data.qaRuleDateUTC,ROBUSTNESS_RULE_UTC);
 assert.equal(data.simRevision,simRevision);
 assert.equal(data.sourceDirty,false);
 assert.match(data.sourceCommit,/^[0-9a-f]{40}$/);
 const c=validatedStudy(data.config),s=preregisteredSeeds(c);
 if(requireFull)eq(c,DEFAULT_STUDY,'Full receipt must use the preregistered 30-start budget');
 eq(data.seedRegistration,s);
 eq(data.preregisteredAcceptance,FIRST_MILESTONE);
 assert.equal(data.fullyFrozenBeforeHoldout,true);
 assert.ok(data.trainingFinishOffsetMs>0&&data.trainingFinishOffsetMs<data.wallMs);
 assert.ok(Array.isArray(data.sourceFiles)&&data.sourceFiles.length>=5);
 const hash=createHash('sha256');
 for(const filename of data.sourceFiles){
  assert.ok(filename.startsWith('tools/lab/')&&!filename.includes('..'));
  hash.update(filename+'\n');hash.update(readFileSync(resolve(repo,filename)));
 }
 assert.equal(data.sourceSha256,hash.digest('hex'),
  'Evidence derived from a different model, simulator or optimizer source');
 const starts=data.trainingStarts;
 assert.equal(starts.length,c.starts);
 let count=0;
 const frozen=[];
 for(let start=0;start<c.starts;start++){
  const entry=starts[start];assert.equal(entry.start,start);
  assert.ok(entry.trainingElapsedMs>0&&Number.isFinite(entry.trainingElapsedMs));
  assert.equal(entry.generations.length,c.generations);
  let champion=null;
  for(let gen=0;gen<c.generations;gen++){
   const group=entry.generations[gen];assert.equal(group.gen,gen);
   const pool=studyPopulation({start,generation:gen,previousChampion:champion,
    population:c.population});
   assert.equal(group.candidates.length,c.population);
   const measured=[];
   for(let index=0;index<c.population;index++){
    const candidate=group.candidates[index];
    assert.equal(candidate.index,index);
    eq(candidate.weights,pool[index],`Start ${start} generation ${gen} changed its genome`);
    assert.equal(candidate.outcomes.length,c.train);
    for(let i=0;i<c.train;i++){
     verifyEpisode(candidate.outcomes[i],s.training[gen][i],c.ticks);count++;
    }
    measured.push(candidate.outcomes.map(x=>x.fitness));
   }
   const choice=selectTrainedWinner([...pool],measured);
   assert.equal(group.winnerIndex,choice.i);
   assert.ok(Math.abs(group.winningFitness-choice.fit)<1e-9);
   champion=checkedWeights([...choice.w]);
  }
  eq(entry.champion,champion,'Frozen champion not equal to training-only selection');
  frozen.push(champion);
 }
 assert.equal(data.heldoutNeutralBaseline.length,c.holdout);
 for(let j=0;j<c.holdout;j++){
  verifyEpisode(data.heldoutNeutralBaseline[j],s.holdout[j],c.ticks);count++;
 }
 let successes=0;
 const gains=[];
 for(let start=0;start<c.starts;start++){
  const entry=starts[start];assert.equal(entry.heldout.length,c.holdout);
  for(let j=0;j<c.holdout;j++){
   verifyEpisode(entry.heldout[j],s.holdout[j],c.ticks);count++;
  }
  const verdict=independentStartVerdict(data.heldoutNeutralBaseline,entry.heldout);
  eq(entry.blindVerdict,verdict,`Start ${start} blind verdict differs from recorded outcomes`);
  gains.push(verdict.meanGainM);
  successes+=Number(verdict.success);
 }
 assert.equal(count,data.actualMatterEpisodes,
  'Every experimental Matter episode must have its own recorded outcome');
 const summary=data.summary;
 assert.equal(summary.successes,successes);
 assert.equal(summary.failed,c.starts-successes);
 assert.equal(summary.successFraction,successes/c.starts);
 assert.equal(summary.criterionPass,successes/c.starts>=FIRST_MILESTONE.requiredStartSuccessFraction);
 const times=starts.map(x=>x.trainingElapsedMs);
 assert.equal(summary.medianTrainingWallMs,percentile(times,.5));
 assert.equal(summary.p90TrainingWallMs,percentile(times,.9));
 assert.ok(Math.abs(summary.medianHeldoutGainM-(percentile(gains.map(x=>x+100000),.5)-100000))<1e-6);
 assert.equal(summary.minHeldoutGainM,Math.min(...gains));
 assert.equal(summary.maxHeldoutGainM,Math.max(...gains));
 assert.deepEqual(data.errors,[]);
 return Object.freeze({verified:true,realMatterEpisodes:count,starts:c.starts,
  successes,successFraction:summary.successFraction,criterionPass:summary.criterionPass});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const path=process.argv[2],rev=process.argv[3]?.match(/^--sim-revision=(\d+)$/);
 if(!path||process.argv.length>4||(process.argv[3]&&!rev))
  throw Error('Usage: node tools/lab/spike/verify-robustness-evidence.mjs <receipt.json> [--sim-revision=N] (default: current SIM_REVISION)');
 const data=JSON.parse(readFileSync(resolve(path),'utf8'));
 console.log('VERIFIED_REAL_MATTER_ROBUSTNESS_EVIDENCE',JSON.stringify(verifyRobustnessReport(data,
  {requireFull:data.config.starts===30,simRevision:rev?Number(rev[1]):SIM_REVISION})));
}
