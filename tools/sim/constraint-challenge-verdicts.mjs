/** #71 complete, explicitly local/unranked, real-tape challenge verdicts.
 * A complete physical replay is a REQUIRED input; these are not leaderboard
 * records or a user credential, and nothing here can write player state.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {evaluateInputConstraints} from './input-constraints.js';
import {validateAirtimeTape} from './replay-airtime.js';
const file=fileURLToPath(new URL('./constraint-challenges.v1.json',import.meta.url));
export const challengeManifest=JSON.parse(readFileSync(file,'utf8'));
export const challengeManifestSha256=createHash('sha256').update(readFileSync(file)).digest('hex');

export function assertChallengeManifest(m=challengeManifest){
 assert.equal(m.format,'bb-local-input-challenges');
 assert.equal(m.version,1);
 assert.equal(m.ranked,false);
 assert.equal(m.officialDaily,false);
 assert.equal(m.rules?.length,3);
 const expected=[['no-hop-500','no-hop-request','requestedTicks',0],
  ['no-parachute-500','no-parachute-request','requestedTicks',0],
  ['two-hop-500','hop-edge-budget','pressEdges',2]];
 for(let i=0;i<expected.length;i++){
  const rule=m.rules[i], [id,constraint,observedInput,limit]=expected[i];
  assert.deepEqual([rule.id,rule.constraint,rule.observedInput,rule.limit],
   [id,constraint,observedInput,limit]);
  assert.equal(rule.version,1);
  assert.equal(rule.minimumDistanceM,500);
  assert.match(rule.label,/^[a-zA-Z0-9 ]{8,40}$/);
 }
 return m;
}

/** Independent sparse v1 bit-level decoder: doesn't invoke TapePlayer, the
 * implementation used in evaluateInputConstraints. A pressed bit lasts ONE
 * tick; held bits continue through the next sparse row (including fatal tick).
 * Values are requests, never proof a hop successfully occurred in physics. */
export function independentSparseCounts(tape){
 validateAirtimeTape(tape);
 let absolute=0;
 const counts={hop:{heldTicks:0,pressEdges:0,requestedTicks:0},
  parachute:{heldTicks:0,pressEdges:0,requestedTicks:0}};
 for(let i=0;i<tape.inputs.length;i++){
  const [delta,bits]=tape.inputs[i];absolute+=delta;
  const next=absolute+(tape.inputs[i+1]?.[0]??(tape.endTick+2-absolute));
  const span=Math.max(0,Math.min(next,tape.endTick+2)-absolute);
  for(const [name,heldBit,edgeBit] of [['hop',7,12],['parachute',10,16]]){
   const held=Boolean(bits&(1<<heldBit)),edge=Boolean(bits&(1<<edgeBit));
   if(held)counts[name].heldTicks+=span;
   if(edge)counts[name].pressEdges++;
   counts[name].requestedTicks+=held?span:edge?1:0;
  }
 }
 return counts;
}

function isReplayed(replay){return replay?.freshRuns===2&&
 replay?.matchedStateAndFatalEvent===true&&replay?.savedRunsOrTapes===false&&
 Number.isSafeInteger(replay.checkpointsCheckedPerRun)&&replay.checkpointsCheckedPerRun>=1;}

/** Only the externally run actual Browser/Matter replay can supply the
 * physicalDistanceM evidence; this function may not assert it independently.
 * Caller must keep this receipt unranked and local, and never treat it as an
 * authenticated remote submission. Throws without a physical replay. */
export function evaluateCompletedChallenges(tape,{replay,physicalDistanceM,assertedSourceCommit}={}){
 assertChallengeManifest();
 validateAirtimeTape(tape);
 assert.ok(isReplayed(replay),'Two exact physical replays are required');
 assert.ok(Number.isFinite(physicalDistanceM)&&physicalDistanceM>=0,
  'Authoritative native-game measured distance required');
 assert.ok(typeof assertedSourceCommit==='string'&&/^[a-f0-9]{40}$/.test(assertedSourceCommit),
  'Full local Git source identity required');
 const original=evaluateInputConstraints(tape,2),independent=independentSparseCounts(tape);
 assert.deepEqual(independent,original.observed,'Independent raw sparse bit decoder disagreed with TapePlayer');
 // Never use tape.distanceM to qualify a challenge. The original score
 // tracks MAX progress, while a fatal collision x is the final position;
 // those are different measurements, and either can be user-edited in an
 // imported tape. Only real replayed physics supplies the completion metric.
 const rules=challengeManifest.rules.map(r=>{
  const fromTape=original.candidates.find(c=>c.id===r.constraint);
  assert.ok(fromTape&&fromTape.metric===r.observedInput&&fromTape.max===r.limit,
   'Challenge rule differs from verified baseline manifest');
  const observed=original.observed[fromTape.input][r.observedInput];
  return {id:r.id,version:r.version,label:r.label,minimumDistanceM:r.minimumDistanceM,
   inputRule:r.constraint,measuredRequests:observed,limit:r.limit,
   completion:physicalDistanceM>=r.minimumDistanceM && observed<=r.limit,
   category:'LOCAL_UNRANKED_REPLAY_ONLY'};
 });
 return {kind:'local-input-challenge-closure-proof',formatVersion:1,
  provenance:{assertedSourceCommit,manifestSha256:challengeManifestSha256,
   simRevision:9,physicalReplayCount:replay.freshRuns,
   checkpointsPerReplay:replay.checkpointsCheckedPerRun},
  scope:'local real-physics replay QA, NOT official ranking or player identity',
  physicalDistanceM,
  allInputsIndependentlyRecomputed:true,
  storageWrites:0,ranked:false,officialDaily:false,playerReward:false,
  rules};
}
