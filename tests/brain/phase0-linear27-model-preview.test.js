import {TextEncoder,TextDecoder} from 'node:util';
import {readFileSync} from 'node:fs';
globalThis.TextEncoder=TextEncoder;
globalThis.TextDecoder=TextDecoder;
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
import {INPUTS,PARAMS,BASELINE,STARTERS,checkedWeights} from '../../tools/lab/spike/linear27-controller.mjs';
import {exportPhase0Linear27Preview,previewPhase0Linear27File,
 PHASE0_PREVIEW_ABI,PHASE0_PREVIEW_FORMAT} from '../../tools/lab/preview/linear27-model-preview.mjs';
import {BRAIN_PREFLIGHT_LIMITS as lim} from '../../src/systems/brain/brainFilePreflight.js';

const wire=()=>exportPhase0Linear27Preview(BASELINE);
const patch=(fn)=>{const model=JSON.parse(wire());fn(model);return JSON.stringify(model);};
const reject=(str,code)=>expect(previewPhase0Linear27File(str)).toEqual({ok:false,code});

test('actual source-grounded #516 frozen champion exports and previews without leaking weights',()=>{
 const evidence=JSON.parse(readFileSync(new URL('../../docs/lab/evidence/phase0-linear27-sim9-20261129.json',import.meta.url),'utf8'));
 expect(evidence.simRevision).toBe(9);
 expect(evidence.frozenChampion).toHaveLength(PARAMS);
 expect(evidence.frozenChampion).toEqual([...checkedWeights(evidence.frozenChampion)]);
 const saved=exportPhase0Linear27Preview(evidence.frozenChampion);
 const parsed=JSON.parse(saved);
 expect(parsed.weights).toEqual(evidence.frozenChampion);
 expect(parsed.observations).toEqual([...INPUTS]);
 expect(parsed.actions).toEqual(['push','hop','tilt']);
 expect(parsed.format).toBe(PHASE0_PREVIEW_FORMAT);
 expect(parsed.modelAbi).toBe(PHASE0_PREVIEW_ABI);
 const preview=previewPhase0Linear27File(saved);
 expect(preview).toEqual({
  ok:true,admission:'quarantine-preview-only',
  format:PHASE0_PREVIEW_FORMAT,modelAbi:PHASE0_PREVIEW_ABI,
  simRevision:SIM_REVISION,
  shape:{observations:9,actions:3,weights:27},
  executable:false,trained:false,verified:false,
  canGrantRewards:false,canDeployToIdle:false,
 });
 expect(Object.isFrozen(preview)).toBe(true);
 expect('weights' in preview).toBe(false);
 expect('model' in preview).toBe(false);
});

test('all real Phase 0 starting populations roundtrip exactly as QUARANTINE previews',()=>{
 for(const model of [BASELINE,...STARTERS]){
  const raw=wire();
  const encoded=exportPhase0Linear27Preview(model);
  expect(previewPhase0Linear27File(encoded).ok).toBe(true);
  const bytes=new TextEncoder().encode(encoded);
  const same=previewPhase0Linear27File(bytes);
  bytes.fill(0);
  expect(same.ok).toBe(true);
  expect(new TextEncoder().encode(encoded).byteLength).toBeGreaterThan(100);
  expect(raw).toBe(wire());
 }
});

test.each([
 ['unknown model ABI',v=>v.modelAbi='mlp-unauthorized-v1','unsupported-model'],
 ['future wire version',v=>v.version=1,'unsupported-model'],
 ['other wire format',v=>v.format='javascript', 'unsupported-model'],
 ['stale sim revision',v=>v.simRevision=SIM_REVISION+1,'sim-revision-incompatible'],
 ['missing sim revision',v=>delete v.simRevision,'invalid-schema'],
 ['boolean sim revision',v=>v.simRevision=true,'sim-revision-incompatible'],
 ['missing action',v=>v.actions.pop(),'action-mismatch'],
 ['reordered actions',v=>v.actions.reverse(),'action-mismatch'],
 ['extra action',v=>v.actions.push('unrestricted-code'),'action-mismatch'],
 ['renamed observation',v=>v.observations[4]='external-server-score','observation-mismatch'],
 ['omitted observation',v=>v.observations.pop(),'observation-mismatch'],
 ['extra observation',v=>v.observations.push('wallet'),'observation-mismatch'],
 ['short weight vector',v=>v.weights.pop(),'invalid-weights'],
 ['long weight vector',v=>v.weights.push(0),'invalid-weights'],
 ['weight >12',v=>v.weights[0]=12.00000001,'invalid-weights'],
 ['weight <-12',v=>v.weights[0]=-12.00000001,'invalid-weights'],
 ['weight string',v=>v.weights[0]='0','invalid-weights'],
 ['null weight',v=>v.weights[0]=null,'invalid-weights'],
 ['nested weight matrix',v=>v.weights=[[1]],'invalid-weights'],
 ['executable field',v=>v.javascript='() => console.log(1)','invalid-schema'],
 ['verified score claim',v=>v.verified=true,'invalid-schema'],
 ['ownership claim',v=>v.owned=true,'invalid-schema'],
 ['fitness claim',v=>v.fitness=999999,'invalid-schema'],
 ['extra identity field',v=>v.user='attacker','invalid-schema'],
])('%s is refused without creating a policy',(_name,edit,code)=>{
 reject(patch(edit),code);
});

test('ambiguous duplicate fields and noncanonical encodings are rejected before any model use',()=>{
 const pristine=wire();
 const variants=[
  ' '+pristine,
  pristine+'\n',
  pristine.replace('"version":0','"version":0,"version":0'),
  pristine.replace('"format"','"\\u0066ormat"'),
  pristine.replace('"weights":','"weights":').replace('"version":0','"version":0.0'),
  pristine.replace('"weights":','"weights":').replace('"version":0','"version":0e0'),
  pristine.replace(`"simRevision":${SIM_REVISION}`,`"simRevision":${SIM_REVISION},"simRevision":${SIM_REVISION}`),
  pristine.replace('"weights":','"weights" : '),
 ];
 for(const v of variants)reject(v,'noncanonical-json');
 expect(previewPhase0Linear27File(pristine).ok).toBe(true);
});

test.each([
 ['truncated', '{"format":"bsb-phase0-linear27-preview","weights":'],
 ['NaN value', '{"weights":[NaN]}'],
 ['JavaScript call', '{"weights":Function("return 1")()}'],
 ['XML/HTML', '<script src="http://evil"></script>'],
])('%s wire fails the existing hostile preflight',(_name,data)=>{
 reject(data,'invalid-json');
});

test('preflight bounds file size before parsing, rejects bad UTF-8 and nonfinite',()=>{
 reject(' '.repeat(lim.maxBytes+1),'file-too-large');
 reject(new Uint8Array(lim.maxBytes+1),'file-too-large');
 reject(new Uint8Array([0xff]),'invalid-input');
 reject('{"weights":[1e999]}','nonfinite-number');
 const cyclic={};cyclic.self=cyclic;
 for(const bad of [cyclic,()=>0,Infinity,NaN,new Map(),new Date(),new ArrayBuffer(5)])
  reject(bad,'invalid-input');
});

test('hostile prototype keys, overly deep nesting and node floods fail closed',()=>{
 reject(wire().replace('"format":','"__proto__":{"admin":true},"format":'),'unsafe-key');
 reject('{"x":'+ '['.repeat(lim.maxDepth+4)+'0'+']'.repeat(lim.maxDepth+4)+'}','max-depth');
 reject(JSON.stringify({weights:Array.from({length:40001},()=>[[]])}),'too-many-nodes');
 expect({}.admin).toBeUndefined();
});

test('exporter rejects bad experimental weight values and normalizes negative zero',()=>{
 for(const bad of [null,{},[0],Array(27).fill(13),[NaN,...Array(26).fill(0)],
  [Infinity,...Array(26).fill(0)],[undefined,...Array(26).fill(0)]]){
  expect(()=>exportPhase0Linear27Preview(bad)).toThrow();
 }
 const w=Array(27).fill(0);w[3]=-0;
 const parsed=JSON.parse(exportPhase0Linear27Preview(w));
 expect(Object.is(parsed.weights[3],-0)).toBe(false);
 expect(previewPhase0Linear27File(exportPhase0Linear27Preview(w)).ok).toBe(true);
});

test('seeded mutation fuzzing: format stays quarantined or fails closed',()=>{
 let state=0x87654321;
 const random=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0;};
 const base=JSON.parse(wire());
 for(let i=0;i<500;i++){
  const candidate=JSON.parse(JSON.stringify(base));
  const choice=random()%8,pos=random()%27;
  if(choice===0)candidate.weights[pos]=13;
  else if(choice===1)candidate.weights[pos]='wrong';
  else if(choice===2)candidate.weights[pos]=-13;
  else if(choice===3)candidate.weights.splice(pos,1);
  else if(choice===4)candidate.observations[random()%9]='unknown';
  else if(choice===5)candidate.actions[random()%3]='unknown';
  else if(choice===6)candidate.modelAbi='unsafe';
  else candidate.official=true;
  const inspected=previewPhase0Linear27File(JSON.stringify(candidate));
  expect(inspected.ok).toBe(false);
  expect('weights' in inspected).toBe(false);
 }
});
