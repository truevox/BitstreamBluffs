/** #78: strictly local developer intake of player-initiated canonical .bbreplay.
 * These are evidence bytes, NOT a human identity, a verified score or
 * permission to transmit them. All error reasons are fixed allowlisted strings.
 */
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {digestFromLocalReplayFilename} from '../../src/systems/replay/archiveUiPolicy.js';
import {prepareReplayEvidence} from '../../server/trust/replayEvidence.mjs';
import {parseCanonical} from '../../src/systems/replay/canonicalJson.js';
import {crashBriefReport} from '../sim/replay-crash-brief.js';

export const MAX_BUG_REPORT_BYTES=16*1024*1024;
export class BugReportRefusal extends Error{
 constructor(code){super(code);this.name='BugReportRefusal';this.code=code;}
}
const refuse=code=>{throw new BugReportRefusal(code);};
const DIGEST=/^sha256:[0-9a-f]{64}$/;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
/** The replay contract supports extensible harmless fields; a private bug
 * report does NOT. Only actual live GhostRecorder metadata is admissible,
 * even if a third party recomputes a valid bundle and filename digest.
 */
export function bugReportMetadataAllowed(m){
 if(!plain(m)||!plain(m.info)||!plain(m.ext)||Object.keys(m.ext).length||
    !Array.isArray(m.critical)||m.critical.length)return false;
 const info=m.info;
 const fields={
  gameVersion:null,provenance:null,
  lane:['mode','dailyOfficial','dailyMode'],
  inputCapture:['edgeAssignment'],capture:['errorCount'],
  rngVisual:['visualSled','visualFx','visualCamera'],
 };
 for(const k of Object.keys(info)){
  if(!Object.hasOwn(fields,k))return false;
  const allowed=fields[k];
  if(allowed!==null){
   if(!plain(info[k])||Object.keys(info[k]).some(n=>!allowed.includes(n)))return false;
  }
 }
 return info.provenance==='live-recording'&&info.lane?.mode==='normal';
}

/** Admission requires original sha256.bbreplay filename *and* identical bytes. */
export function admitBugReport(filename,bytes,{rulesetId,ruleset}={}){
 const expected=digestFromLocalReplayFilename(filename);
 if(!expected)refuse('filename');
 if(!(bytes instanceof Uint8Array)||bytes.length<10||bytes.length>MAX_BUG_REPORT_BYTES)refuse('file-size');
 const actual='sha256:'+createHash('sha256').update(bytes).digest('hex');
 if(actual!==expected)refuse('sha256');
 if(typeof rulesetId!=='string'||!DIGEST.test(rulesetId)||!ruleset)refuse('ruleset-unavailable');
 let result;
 try{result=prepareReplayEvidence(bytes,{rulesetId,ruleset});}
 catch{refuse('ruleset-unavailable');}
 if(!result?.ok)refuse(result?.reason==='unsupported-evidence'?'unsupported-run':'invalid-or-stale-evidence');
 // prepareReplayEvidence validates all canonical bytes and causal fields,
 // but allows future noncritical metadata. Private v1 intake must NOT.
 let parsed;
 try{parsed=parseCanonical(bytes);}catch{refuse('invalid-or-stale-evidence');}
 if(!bugReportMetadataAllowed(parsed?.manifest))refuse('unexpected-metadata');
 return result;
}

/** Two fresh independent compiled-game comparisons, then only redacted v1 stdout.
 * Never spread untrusted observations; check exact source-state replay agreement.
 */
export function briefFromVerifiedReplays(a,b,expected){
 if(!expected||!Number.isSafeInteger(expected.endTick)||
    !Array.isArray(expected.checkpoints)||!expected.checkpoints.length)refuse('incomplete-evidence');
 if(a?.ok!==true||b?.ok!==true||a.noWrites!==true||b.noWrites!==true||!a.actual||!b.actual)refuse('replay-diverged');
 const one=a.actual,two=b.actual;
 if(!isDeepStrictEqual(one,two)||
    one.seek?.done!==true||one.seek?.crashed!==true||
    one.seek?.tick!==expected.endTick+1||one.checked!==expected.checkpoints.length||
    !Number.isSafeInteger(one.score)||!Number.isSafeInteger(one.distanceM)||
    one.score!==expected.score||one.distanceM!==expected.distanceM)
  refuse('replay-diverged');
 let brief;
 try{brief=crashBriefReport({cause:one.seek.cause,hazardId:one.seek.hazardId},2,one.checked);}
 catch{refuse('unsupported-crash');}
 return Object.freeze(brief);
}
