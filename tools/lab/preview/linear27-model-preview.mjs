/**
 * P0 #450: QUARANTINE-ONLY preview of the 27-weight Phase-0 experimental model.
 * There is NO production brain ABI, player import, executable returned policy,
 * verified fitness, rank, reward, or entitlement conferred by this module.
 * Never import this from src/ or the released game.
 *
 * Only strictly canonical wire JSON produced by exportPhase0Linear27Preview
 * is accepted; this rejects duplicate-key ambiguity before a model loader.
 */
import {BRAIN_PREFLIGHT_LIMITS,preflightBrainJson} from '../../../src/systems/brain/brainFilePreflight.js';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {INPUTS,PARAMS,checkedWeights} from '../spike/linear27-controller.mjs';

export const PHASE0_PREVIEW_ABI='phase0-linear27-preview-v0';
export const PHASE0_PREVIEW_FORMAT='bsb-phase0-linear27-preview';
export const PHASE0_PREVIEW_ACTIONS=Object.freeze(['push','hop','tilt']);
const ERR=code=>Object.freeze({ok:false,code});
const exact=(value,keys)=>value!==null&&!Array.isArray(value)&&typeof value==='object'&&
  Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const FIELD_ORDER=Object.freeze(['format','version','simRevision','modelAbi','observations','actions','weights']);
const OBSERVATIONS=Object.freeze([...INPUTS]);

/**
 * Export is only for *trusted developer-controlled* experimental weights, not
 * raw uploaded objects. This does not validate provenance of the weights.
 */
export function exportPhase0Linear27Preview(weights) {
 const safe=checkedWeights(weights);
 return JSON.stringify({
  format:PHASE0_PREVIEW_FORMAT,
  version:0,
  simRevision:SIM_REVISION,
  modelAbi:PHASE0_PREVIEW_ABI,
  observations:[...OBSERVATIONS],
  actions:[...PHASE0_PREVIEW_ACTIONS],
  weights:[...safe],
 });
}

/**
 * Fail-closed *preview*, never an executable loader. The raw file is copied
 * before #450 preflight to avoid shared-memory mutation between checks.
 * Output excludes all weights and never returns the parsed model object.
 */
export function previewPhase0Linear27File(input) {
 let snapshot;
 try {
  if(typeof input==='string')snapshot=input;
  else if(ArrayBuffer.isView(input)&&
    Object.prototype.toString.call(input)==='[object Uint8Array]'){
   if(input.byteLength>BRAIN_PREFLIGHT_LIMITS.maxBytes)return ERR('file-too-large');
   snapshot=Uint8Array.from(input);
  }else return ERR('invalid-input');
 }catch{return ERR('invalid-input');}
 const preflight=preflightBrainJson(snapshot);
 if(!preflight.ok)return ERR(preflight.code);
 const tree=preflight.tree;
 // JSON.parse would otherwise quietly accept duplicate fields, escaped
 // alternate keys and other noncanonical forms. This experimental wire form
 // requires exactly the deterministic export bytes; reject instead of guessing.
 let raw;
 try {raw=typeof snapshot==='string'?snapshot:new TextDecoder('utf-8',{fatal:true}).decode(snapshot);}
 catch {return ERR('invalid-input');}
 if(raw!==JSON.stringify(tree))return ERR('noncanonical-json');
 if(!exact(tree,FIELD_ORDER))return ERR('invalid-schema');
 if(tree.format!==PHASE0_PREVIEW_FORMAT||tree.version!==0||
  tree.modelAbi!==PHASE0_PREVIEW_ABI)return ERR('unsupported-model');
 if(tree.simRevision!==SIM_REVISION)return ERR('sim-revision-incompatible');
 if(!Array.isArray(tree.observations)||
  tree.observations.length!==OBSERVATIONS.length||
  tree.observations.some((v,i)=>v!==OBSERVATIONS[i]))return ERR('observation-mismatch');
 if(!Array.isArray(tree.actions)||
  tree.actions.length!==PHASE0_PREVIEW_ACTIONS.length||
  tree.actions.some((v,i)=>v!==PHASE0_PREVIEW_ACTIONS[i]))return ERR('action-mismatch');
 if(!Array.isArray(tree.weights)||tree.weights.length!==PARAMS||
  tree.weights.some(v=>typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>12))
  return ERR('invalid-weights');
 // Avoid handing a runnable model or even a weight array to the caller.
 return Object.freeze({
  ok:true,admission:'quarantine-preview-only',
  format:PHASE0_PREVIEW_FORMAT,modelAbi:PHASE0_PREVIEW_ABI,
  simRevision:SIM_REVISION,
  shape:Object.freeze({observations:OBSERVATIONS.length,
   actions:PHASE0_PREVIEW_ACTIONS.length,weights:PARAMS}),
  executable:false,trained:false,verified:false,
  canGrantRewards:false,canDeployToIdle:false,
 });
}
