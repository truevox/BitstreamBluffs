import {TextEncoder,TextDecoder} from 'node:util';
globalThis.TextEncoder=TextEncoder;globalThis.TextDecoder=TextDecoder;
import {webcrypto} from 'node:crypto';
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
import {runReevaluation,inspectReevaluationExecution,EVALUATION_SETS,
 RUNNABLE_PREVIEW_ABI,PREVIEW_WEIGHT_COUNT,DEFAULT_EVALUATION_SET_ID,PREVIEW_ADMISSION}
 from '../../src/systems/brain/brainReevaluationExecutor.js';
import {PHASE0_PREVIEW_ABI} from '../../tools/lab/preview/linear27-model-preview.mjs';
import {PARAMS} from '../../tools/lab/spike/linear27-controller.mjs';
import {LocalBrainCheckpoints} from '../../src/systems/brain/localBrainCheckpoints.js';
import {makeEnv,stubRunner,stubClock,brainWeights,checkpointJson} from './reevalTestKit.js';

const base={expectedCampaignId:'alpha-01',currentSimRevision:9,evaluationSetId:'phase0-smoke2-t120-v1'};
const gate=()=>{let open;const p=new Promise(r=>{open=r;});return {p,open};};
const rows=env=>env.idb._data;

test('pins: runnable ABI and weight count match the quarantined preview; revision is current',()=>{
 expect(RUNNABLE_PREVIEW_ABI).toBe(PHASE0_PREVIEW_ABI);
 expect(PREVIEW_WEIGHT_COUNT).toBe(PARAMS);
 // SIM11 changes grounded tilt; the preview-only evaluation remains non-production.
 // Any promotion requires independent full revalidation under the current SIM_REVISION.
 expect(SIM_REVISION).toBe(13); // canary: bumped for SIM13 (fun pass); NOT independently reviewed that the biomeMask 0 / level 1 set is causally unchanged: needs reviewer
 expect(EVALUATION_SETS[DEFAULT_EVALUATION_SET_ID]).toMatchObject({ticks:1200,dailyRuleUtcDate:'2026-11-29',biomeMask:0,level:1});
 expect(Object.isFrozen(EVALUATION_SETS)).toBe(true);
});

test('stale revision brain is re-executed under the current revision and labelled preview/non-production',async()=>{
 const env=await makeEnv();const calls=[];
 expect(await inspectReevaluationExecution(env.checkpoints)).toMatchObject({state:'pending'});
 expect(await runReevaluation({...base,checkpoints:env,runEpisode:stubRunner(calls)}))
  .toMatchObject({ok:false,code:'invalid-executor-arguments'}); // not a store: fails closed
 const out=await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(calls)});
 expect(out).toMatchObject({ok:true,status:'done',admission:PREVIEW_ADMISSION,productionTrusted:false,
  stats:'preview-evaluated-non-production',idle:'baseline',simRevision:9,modelAbi:RUNNABLE_PREVIEW_ABI,
  evaluationSetId:'phase0-smoke2-t120-v1'});
 expect(out.digest).toMatch(/^[a-f0-9]{64}$/);
 expect(calls).toEqual(EVALUATION_SETS['phase0-smoke2-t120-v1'].seeds);
 const state=await inspectReevaluationExecution(env.checkpoints);
 expect(state).toMatchObject({state:'done',idle:'baseline',stats:'stale'});
 expect(state.result).toMatchObject({status:'done',simRevision:9,storedSimRevision:8,targetSimRevision:9,
  modelAbi:RUNNABLE_PREVIEW_ABI,evaluationSetId:'phase0-smoke2-t120-v1',digest:out.digest,
  admission:PREVIEW_ADMISSION,productionTrusted:false});
 expect(rows(env).has('reevaluation-lease')).toBe(false);
 // The player-facing answer is untouched: stats stay stale, Idle stays baseline.
 expect(await env.checkpoints.inspectCompatibility({currentSimRevision:9,
  currentModelAbi:RUNNABLE_PREVIEW_ABI,expectedCampaignId:'alpha-01'}))
  .toMatchObject({idle:'baseline',stats:'stale'});
 // Terminal: a second run does not re-execute.
 expect(await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(calls)}))
  .toMatchObject({ok:false,code:'already-done'});
 expect(calls).toHaveLength(2);
 expect(rows(env).get('reevaluation')).toMatchObject({status:'pending'}); // ticket itself immutable
});

test('same brain + SIM_REVISION + evaluation set gives an identical digest; any input change differs',async()=>{
 const run=async(opts={},envOpts={})=>{
  const env=await makeEnv(envOpts);
  return (await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(),...opts})).digest;
 };
 const a=await run(),b=await run();
 expect(a).toBe(b);
 expect(await run({},{generation:9})).toBe(a); // optimizer/generation are not part of the brain
 expect(await run({},{brain:{weights:brainWeights(2)}})).not.toBe(a);
 expect(await run({evaluationSetId:'phase0-heldout4-t1200-v1'})).not.toBe(a);
 expect(await run({currentSimRevision:10},{currentSimRevision:10})).not.toBe(a);
});

test('two concurrent executors cannot both run the same request',async()=>{
 const env=await makeEnv(),calls=[],g=gate();
 const slow=async spec=>{calls.push(spec.seed);await g.p;return stubRunner()(spec);};
 const a=runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:slow,owner:'a'});
 const b=runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:slow,owner:'b'});
 const second=await Promise.race([a,b]);
 expect(second).toMatchObject({ok:false,code:'lease-held'});
 expect(calls).toHaveLength(1);
 g.open();
 const all=await Promise.all([a,b]);
 expect(all.filter(r=>r.ok)).toHaveLength(1);
 expect(calls).toHaveLength(2); // one executor x two seeds
});

test('many racers: exactly one executes',async()=>{
 const env=await makeEnv(),calls=[];
 const res=await Promise.all(Array.from({length:5},(_,i)=>runReevaluation({...base,
  checkpoints:env.checkpoints,runEpisode:stubRunner(calls),owner:'o'+i})));
 expect(res.filter(r=>r.ok)).toHaveLength(1);
 expect(calls).toHaveLength(2);
});

test('a crashed executor leaves the request reclaimable after lease expiry and a zombie cannot overwrite',async()=>{
 const env=await makeEnv(),clock=stubClock(),g=gate(),leaseMs=5000;
 const hung=async spec=>{await g.p;return stubRunner()(spec);};
 const zombie=runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:hung,now:clock,leaseMs,owner:'zombie'});
 await new Promise(r=>setTimeout(r,60));
 expect(await inspectReevaluationExecution(env.checkpoints,{now:clock()})).toMatchObject({state:'leased'});
 expect(rows(env).has('reevaluation-result')).toBe(false); // no partial result
 expect(await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(),now:clock,leaseMs}))
  .toMatchObject({ok:false,code:'lease-held'});
 clock.advance(leaseMs+1);
 expect(await inspectReevaluationExecution(env.checkpoints,{now:clock()})).toMatchObject({state:'pending'});
 const rescue=await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(),now:clock,leaseMs,owner:'rescue'});
 expect(rescue).toMatchObject({ok:true,attempt:2});
 g.open();
 expect(await zombie).toMatchObject({ok:false,code:'lease-lost'});
 expect(rows(env).get('reevaluation-result')).toMatchObject({digest:rescue.digest,attempt:2});
});

test('abort mid-run writes no result and the lease later expires',async()=>{
 const env=await makeEnv(),clock=stubClock(),ctl=new AbortController(),leaseMs=5000;
 const runner=async spec=>{ctl.abort();return stubRunner()(spec);};
 const out=await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:runner,
  signal:ctl.signal,now:clock,leaseMs});
 expect(out).toMatchObject({ok:false,code:'aborted',stats:'stale',idle:'baseline'});
 expect(rows(env).has('reevaluation-result')).toBe(false);
 clock.advance(leaseMs+1);
 expect(await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(),now:clock,leaseMs}))
  .toMatchObject({ok:true,attempt:2});
});

test('runner exception records a terminal failed result without metrics',async()=>{
 const env=await makeEnv();
 const out=await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:async()=>{throw Error('boom');}});
 expect(out).toMatchObject({ok:false,code:'episode-failed',recorded:'failed',stats:'stale'});
 const s=await inspectReevaluationExecution(env.checkpoints);
 expect(s).toMatchObject({state:'failed',stats:'stale'});
 expect(s.result).not.toHaveProperty('digest');
 expect(s.result).not.toHaveProperty('episodes');
 expect(await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner()}))
  .toMatchObject({ok:false,code:'already-failed'});
});

test.each([['draft-test-1'],['brain-abi-1'],['phase0-linear27-preview-v1']])(
 'unknown or production-unapproved ABI %s is refused fail-closed before any execution',async abi=>{
 const env=await makeEnv({modelAbi:abi}),calls=[];
 const out=await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(calls)});
 expect(out).toMatchObject({ok:false,code:'abi-not-approved-for-execution',idle:'baseline',stats:'stale'});
 expect(calls).toHaveLength(0);
 expect(rows(env).has('reevaluation-lease')).toBe(false);
 expect(rows(env).has('reevaluation-result')).toBe(false);
});

test('malformed brain under the preview ABI is recorded failed and never executed',async()=>{
 for(const brain of [{weights:[1,2,3]},{weights:brainWeights().map((x,i)=>i?x:99)},
  {weights:brainWeights(),extra:1},{weights:brainWeights().map((x,i)=>i?x:'1')}]){
  const env=await makeEnv({brain}),calls=[];
  const out=await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(calls)});
  expect(out).toMatchObject({ok:false,code:'invalid-brain',recorded:'failed'});
  expect(calls).toHaveLength(0);
 }
});

test('a checkpoint superseded during execution writes no result',async()=>{
 const env=await makeEnv(),g=gate();
 const runner=async spec=>{await g.p;return stubRunner()(spec);};
 const p=runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:runner});
 await new Promise(r=>setTimeout(r,60));
 const adv=await env.checkpoints.save(checkpointJson({generation:4,brain:{weights:brainWeights(3)}}),
  {expectedSha256:env.saved.sha256});
 expect(adv.ok).toBe(true);
 g.open();
 expect(await p).toMatchObject({ok:false,code:'checkpoint-changed',stats:'stale'});
 expect(rows(env).has('reevaluation-result')).toBe(false);
 expect(rows(env).has('reevaluation-lease')).toBe(false);
});

test('bad inputs, unknown evaluation set, no request and malformed episode reports fail closed',async()=>{
 const env=await makeEnv();
 expect(await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(),
  evaluationSetId:'made-up'})).toMatchObject({ok:false,code:'unknown-evaluation-set'});
 expect(await runReevaluation({...base,checkpoints:env.checkpoints})).toMatchObject({code:'invalid-executor-arguments'});
 expect(await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(),
  currentSimRevision:10})).toMatchObject({ok:false,code:'stale-reevaluation-request'});
 expect(await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:stubRunner(),
  expectedCampaignId:'other'})).toMatchObject({ok:false,code:'campaign-mismatch'});
 const bad=async spec=>({...await stubRunner()(spec),tick:spec.ticks+1});
 expect(await runReevaluation({...base,checkpoints:env.checkpoints,runEpisode:bad}))
  .toMatchObject({ok:false,code:'invalid-episode-report',recorded:'failed'});
 expect(await runReevaluation({...base,checkpoints:new LocalBrainCheckpoints({idb:null,storage:null}),
  runEpisode:stubRunner()})).toMatchObject({ok:false,idle:'baseline'});
});
