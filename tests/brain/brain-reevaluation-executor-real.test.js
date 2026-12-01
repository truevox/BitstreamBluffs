/** Real authoritative RunScene via production SimWorld; short tick budget (smoke set). */
import {jest} from '@jest/globals';
import {TextEncoder,TextDecoder} from 'node:util';
globalThis.TextEncoder=TextEncoder;globalThis.TextDecoder=TextDecoder;
const {installPhaserStub,createRun}=await import('../replay/headlessRun.js');
installPhaserStub(jest);
const {RunScene}=await import('../../src/scenes/RunScene.js');
const {REG}=await import('../../src/constants.js');
const {runReevaluation,inspectReevaluationExecution,EVALUATION_SETS}=
 await import('../../src/systems/brain/brainReevaluationExecutor.js');
const {makeLinear27SimWorldRunner}=await import('../../tools/lab/preview/linear27-reevaluation-runner.mjs');
const {STARTERS}=await import('../../tools/lab/spike/linear27-controller.mjs');
const {makeEnv}=await import('./reevalTestKit.js');

const runner=makeLinear27SimWorldRunner({createScene:({seed,biomeMask,level})=>
 createRun(RunScene,REG,{seed,biomeMask,level,stubRender:true})});
const args={expectedCampaignId:'alpha-01',currentSimRevision:9,evaluationSetId:'phase0-smoke2-t120-v1'};

test('real SimWorld re-execution is deterministic and preview-labelled',async()=>{
 const digests=[];
 for(let i=0;i<2;i++){
  const env=await makeEnv({brain:{weights:[...STARTERS[4]]}});
  const out=await runReevaluation({...args,checkpoints:env.checkpoints,runEpisode:runner});
  expect(out).toMatchObject({ok:true,status:'done',admission:'preview-non-production',
   productionTrusted:false,stats:'preview-evaluated-non-production',simRevision:9});
  expect(out.episodes.map(e=>e.seed)).toEqual(EVALUATION_SETS['phase0-smoke2-t120-v1'].seeds);
  for(const e of out.episodes){
   expect(e.tick).toBeGreaterThan(0);expect(e.tick).toBeLessThanOrEqual(120);
   expect(Number.isFinite(e.distance)).toBe(true);
  }
  expect((await inspectReevaluationExecution(env.checkpoints)).state).toBe('done');
  digests.push(out.digest);
 }
 expect(digests[0]).toBe(digests[1]);
});
