/** #100: real RunScene/Matter source -> rollback prefix -> independent replay
 * equivalence and no ranked save, plus Pause two-press irreversible gate.
 */
import { readFileSync } from 'node:fs';
const H=await import('./takeoverHarness.js');
const { rollbackPatchAvailable, rollbackPatchTarget, prepareRollbackPatch,
  ROLLBACK_MIN_LIVE_TICKS, ROLLBACK_MAX_LIVE_TICKS }=await import('../../src/systems/replay/RollbackPatch.js');
const {commitRollbackPatch}=await import('../../src/ui/RollbackPatchLauncher.js');
const {CURRENT_RULESET_ID}=await import('../../src/systems/replay/currentRulesetId.js');
const {validateTakeoverDescriptor}=await import('../../src/systems/replay/Takeover.js');
const {GhostLibrary}=await import('../../src/systems/ghost/GhostLibrary.js');

const tickMs=1000/120;
const manualPad=t=>H.livePad({push:t<400,variableHop:true,noAutoNudge:true,
  hop:t>=300&&t<=303,tuck:t>500&&t<540,tilt:t>420&&t<460?-1:0,
  pressed:{hop:t===300||t===700},});
function originalRun(ticks=850) {
  class Booted extends H.RunScene {
    create(){this.registry.set(H.RULESET_KEY,H.RULESET);this.registry.set(H.BUILD_ID_KEY,H.BUILD_ID);super.create();}
  }
  const s=H.createRun(Booted,H.REG,{seed:'A'});
  const fprints=new Map();
  s.inputRouter={poll:()=>manualPad(s.simClock.tick+1),setEnabled(){}};
  for(let i=0;i<ticks;i++){
    if(s.crashed)break;
    s.update(0,tickMs);
    if(s.simClock.tick%120===0)fprints.set(s.simClock.tick,H.fp(s));
  }
  return {s,fprints};
}
function branchAt(descriptor){
  class Replayed extends H.RunScene {
    create(){
      this.__events=[];
      const emit=this.game.events.emit.bind(this.game.events);
      this.game.events.emit=(...args)=>{this.__events.push(args);return emit(...args);};
      this.registry.set(H.RULESET_KEY,H.RULESET);
      this.registry.set(H.BUILD_ID_KEY,H.BUILD_ID);
      this.registry.set(H.REG.TAKEOVER,descriptor);
      super.create();
    }
  }
  const s=H.createRun(Replayed,H.REG,{seed:'not-the-source',level:99});
  s.inputRouter={poll:()=>H.livePad(),setEnabled(){}};
  for(let i=0;i<200&&s.takeover?.phase==='seeking';i++)s.update(0,tickMs);
  return s;
}
function fakePause(run){
 const reg=new Map();const calls=[],events=[];
 const registry={set(k,v){reg.set(k,v);},get(k){return reg.get(k);},remove(k){reg.delete(k);}};
 const pause={leaving:false,manualPauseToken:'pause-100',
  _runId:()=>run.runId,
  scene:{get(id){if(id===H.SCENES.RUN)return run;return null;},stop(id){calls.push(['stop',id]);},start(id){calls.push(['start',id]);}},
  registry,game:{events:{emit:(e,x)=>{events.push([e,x]);}}},
 };
 return {pause,calls,events,reg};
}

describe('Rollback Patch #100, same original real Matter source',()=>{
 test('target is at an actual 1s checkpoint, at least a full second behind; bounded for low-end device',()=>{
  expect(rollbackPatchTarget(239)).toBeNull();
  expect(rollbackPatchTarget(240)).toBe(120);
  expect(rollbackPatchTarget(600)).toBe(240);
  expect(rollbackPatchTarget(840)).toBe(480);
  expect(rollbackPatchTarget(841)).toBe(480);
  expect(rollbackPatchTarget(ROLLBACK_MAX_LIVE_TICKS+1)).toBeNull();
  expect(ROLLBACK_MIN_LIVE_TICKS).toBe(240);
 });
 test('a paused original run has source-trace/checkpoint validity, no file save or mutation during prepare',()=>{
  const {s}=originalRun();
  expect(s.crashed).toBe(false);
  expect(s.ghostRecorder?.lastTick).toBe(850);
  const before={tick:s.simClock.tick,inputs:s.ghostRecorder.inputs.length,
   trace:s.ghostRecorder.trace.length,cp:s.ghostRecorder.checkpoints.length};
  const prepared=prepareRollbackPatch(s);
  expect(prepared).toMatchObject({ok:true,targetTick:480,abandonedTick:850});
  expect(prepared.descriptor).toMatchObject({kind:'bb-takeover',source:'rollback-patch',tick:480,
   rulesetId:CURRENT_RULESET_ID});
  expect(validateTakeoverDescriptor(prepared.descriptor,{rulesetId:CURRENT_RULESET_ID})).toEqual({ok:true});
  expect({tick:s.simClock.tick,inputs:s.ghostRecorder.inputs.length,
   trace:s.ghostRecorder.trace.length,cp:s.ghostRecorder.checkpoints.length}).toEqual(before);
  expect(s.registry.get(H.REG.LAST_GHOST_TAPE)).toBeUndefined();
  expect(s.registry.get(H.REG.LAST_RECORD)).toBeUndefined();
 });
 test('replayed prefix reproduces canonical full fingerprint: contact, time, hazard, RNG, BSOD and effects',()=>{
  const {s,fprints}=originalRun(850);
  const p=prepareRollbackPatch(s);
  expect(p.ok).toBe(true);
  const b=branchAt(p.descriptor);
  expect(b.takeover.phase).toBe('ready');
  expect(b.simClock.tick).toBe(p.targetTick);
  expect(H.fp(b)).toBe(fprints.get(p.targetTick));
  expect(b.tapePlayer.desync).toBeNull();
  expect(b.crashed).toBe(false);
  expect(b.unrankedPractice).toBe(true);
  expect(b.dailyOfficial).toBe(false);
  b._takeoverGo();
  expect(b.takeover.phase).toBe('live');
  expect(b.tapePlayer).toBeNull();
  expect(rollbackPatchAvailable(b)).toMatchObject({ok:false});
  expect(b.ghostRecorder.header.mode).toBe('takeover');
 });
 test('independent branch suffix can diverge without ranked award/ghost/record',async()=>{
  const original=originalRun(850);
  const p=prepareRollbackPatch(original.s);
  const b=branchAt(p.descriptor);
  expect(b.takeover.phase).toBe('ready');
  b._takeoverGo();
  b.inputRouter={poll:()=>H.livePad({push:false,tilt:1}),setEnabled(){}};
  for(let n=0;n<3000&&!b.crashed;n++)b.update(0,tickMs);
  expect(b.crashed).toBe(true);
  // Real RunScene holds the crash frame on screen for up to 950ms before
  // emitting RUN_ABORT and opening TakeoverEnd; no ranked write can happen.
  for(let frame=0;frame<22;frame++)b.update(0,50);
  expect(b.registry.get(H.REG.LAST_RECORD)).toBeUndefined();
  expect(b.registry.get(H.REG.LAST_GHOST_TAPE)).toBeUndefined();
  expect(b.__events.some(e=>e[0]===H.EVT.RUN_END)).toBe(false);
  expect(b.__events.some(e=>e[0]===H.EVT.RUN_ABORT&&e[1]?.practice&&e[1]?.takeover)).toBe(true);
  expect(b.registry.get(H.REG.LAST_TAKEOVER_TAPE)).toMatchObject({mode:'takeover',takeoverTick:p.targetTick});
  const lib=new GhostLibrary();
  expect(await lib.saveRun(b.registry.get(H.REG.LAST_TAKEOVER_TAPE))).toBeNull();
  expect(lib.courses.size).toBe(0);
 });
 test('every unsafe mode, inexact tick, source clock and missing checkpoint refuses without player save',()=>{
  const {s}=originalRun();
  const original=s.ghostRecorder;
  for(const flag of ['dailyOfficial','bsodGym','guestPractice','unrankedPractice','takeover','tapePlayer','_replayTape','_suspendStageActive','crashed','_leaving']){
   s[flag]=true;
   expect(rollbackPatchAvailable(s)).toMatchObject({ok:false});
   s[flag]=false;
  }
  s.ghostRecorder={...original,lastTick:original.lastTick-1};
  expect(prepareRollbackPatch(s)).toMatchObject({ok:false,reason:'not-at-committed-tick'});
  s.ghostRecorder=original;
  const cp=original.checkpoints;
  original.checkpoints=cp.slice(1);
  expect(prepareRollbackPatch(s)).toMatchObject({ok:false,reason:'takeover-prefix-uncovered'});
  original.checkpoints=cp;
  expect(prepareRollbackPatch(s).ok).toBe(true);
 });
 test('plausible-looking altered hop input passes static schema but fails real Matter replay -> TITLE, never ranked',()=>{
  const {s}=originalRun();
  const input=s.ghostRecorder.inputs.find(row=>(row[1]&(1<<12))!==0);
  expect(input).toBeDefined();
  input[1]^=(1<<12); // invalidate the physical source; leave old checkpoint and poses unchanged
  const p=prepareRollbackPatch(s);
  expect(p.ok).toBe(true); // a self-hash and valid input schema do NOT prove physical fidelity
  const b=branchAt(p.descriptor);
  expect(b.takeover.phase).toBe('aborted');
  expect(b.takeover.abort.reason).toBe('desync');
  expect(b.registry.get(H.REG.TAKEOVER_NOTICE)).toMatchObject({reason:'desync'});
  expect(b.registry.get(H.REG.LAST_RECORD)).toBeUndefined();
  expect(b.registry.get(H.REG.LAST_GHOST_TAPE)).toBeUndefined();
  expect(b.__events.some(e=>e[0]===H.EVT.RUN_END)).toBe(false);
 });
 test('atomic launch contract: validate again, abandon ranked source, prime unranked replay one-shot flags',()=>{
  const {s}=originalRun();
  const prep=prepareRollbackPatch(s);
  const {pause,calls,events,reg}=fakePause(s);
  expect(commitRollbackPatch(pause,{...prep,abandonedTick:prep.abandonedTick-1})).toMatchObject({ok:false});
  expect(calls).toEqual([]);
  expect(pause.leaving).toBe(false);
  const malicious={...prep,descriptor:{...prep.descriptor,parentDigest:'sha256:'+('0'.repeat(64))}};
  expect(commitRollbackPatch(pause,malicious)).toMatchObject({ok:false});
  expect(calls).toEqual([]);
  const success=commitRollbackPatch(pause,prep);
  expect(success.ok).toBe(true);
  expect(pause.leaving).toBe(true);
  expect(events).toContainEqual([H.EVT.RUN_ABORT,expect.objectContaining({
   reason:'rollback-patch-unranked',practice:true,takeover:true,rollback:true,
   pauseToken:'pause-100',
  })]);
  expect(calls).toEqual([['stop',H.SCENES.RUN],['stop',H.SCENES.UI],['stop',H.SCENES.UI],['start',H.SCENES.RUN]]);
  expect(reg.get(H.REG.TAKEOVER)).toMatchObject({source:'rollback-patch',tick:prep.targetTick});
  expect(reg.get(H.REG.DAILY_OFFICIAL)).toBe(false);
  expect(reg.get(H.REG.BSOD_GYM)).toBe(false);
  expect(reg.get(H.REG.GUEST_PRACTICE)).toBeUndefined();
  expect(reg.get(H.REG.GHOST_REPLAY)).toBeUndefined();
 });
 test('actual PauseScene entrypoint exposes only eligible normal source and demands double confirmation before commit',()=>{
  const src=readFileSync('src/scenes/PauseScene.js','utf8');
  expect(src).toContain("this.canRollback = rollbackPatchAvailable(run).ok");
  expect(src).toContain("...(this.canRollback?[{kind:'action',label:'ROLLBACK PATCH'");
  expect(src).toMatch(/if \(!this\.rollbackArmed\) \{[\s\S]+?this\.rollbackArmed = true;[\s\S]+?return;[\s\S]+?const original = this\.scene\.get\(SCENES\.RUN\)/);
  expect(src).toContain('const prepared = prepareRollbackPatch(original);');
  expect(src).toContain('const result = commitRollbackPatch(this,prepared);');
 });
});
