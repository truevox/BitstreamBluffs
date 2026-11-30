/** #122: retain the real GhostRecorder across RunScene's crash-time clear. */
import {jest} from '@jest/globals';
import {installPhaserStub,makeContent} from './headlessRun.js';
installPhaserStub(jest);
jest.unstable_mockModule('../../src/data/index.js',()=>({loadContent:()=>makeContent()}));
const {RunScene}=await import('../../src/scenes/RunScene.js');
const {PHYSICS_QA_CASES}=await import('../../tools/lab/qa-real-physics-policy.mjs');
const {runPhysicsEpisodeWithRecorderEvidence}=await import('../../tools/lab/qa-real-physics-evidence-runner.mjs');

test('crash-ending production RunScene returns its real recorder fingerprints and finalized GhostTape',()=>{
 const result=runPhysicsEpisodeWithRecorderEvidence({...PHYSICS_QA_CASES[2],stubRender:true});
 expect(result.crashed).toBe(true);
 expect(result.recorderObserved).toBe(true);
 expect(result.recorderFinalized).toBe(true);
 expect(result.recorderFailures).toBe(0);
 expect(result.recorderFingerprints.length).toBeGreaterThan(0);
 expect(result.recorderLastTick).toBe(result.tapeEvidence.endTick);
 expect(result.tapeEvidence.seed).toBe(result.seed);
 expect(result.tapeEvidence.cause).toBe('crash');
 expect(result.tapeEvidence.inputs.length).toBeGreaterThan(0);
 expect(result.tapeEvidence.trace.length).toBeGreaterThan(0);
 expect(result.tapeEvidence.checkpoints.length).toBe(result.recorderFingerprints.length);
 expect(result.tapeEvidence.checkpoints.map(row=>row[0])).toEqual(result.recorderFingerprints.map(row=>row.tick));
 expect(result.recorderFingerprints.every(row=>typeof row.combined==='string')).toBe(true);
});

test('surviving episode keeps live recorder evidence without pretending a tape was finalized',()=>{
 const result=runPhysicsEpisodeWithRecorderEvidence({...PHYSICS_QA_CASES[0],stubRender:true});
 expect(result.crashed).toBe(false);
 expect(result.recorderObserved).toBe(true);
 expect(result.recorderFinalized).toBe(false);
 expect(result.tapeEvidence).toBeNull();
 expect(result.recorderFailures).toBe(0);
 expect(result.recorderFingerprints.length).toBe(result.checkpoints.length);
});

test('a missing production finished tape fails closed and restores the original RunScene method',()=>{
 const original=RunScene.prototype._saveGhostTape;
 RunScene.prototype._saveGhostTape=function(){this.ghostRecorder=null;};
 try {
  expect(()=>runPhysicsEpisodeWithRecorderEvidence({...PHYSICS_QA_CASES[2],stubRender:true}))
   .toThrow('Crash ended but production _saveGhostTape did not publish a finished tape');
 } finally {
  RunScene.prototype._saveGhostTape=original;
 }
 expect(RunScene.prototype._saveGhostTape).toBe(original);
});

test('invalid episode restores the original RunScene method after the adapter throws',()=>{
 const original=RunScene.prototype._saveGhostTape;
 expect(()=>runPhysicsEpisodeWithRecorderEvidence({seed:'',ticks:1})).toThrow('Invalid real physics QA episode');
 expect(RunScene.prototype._saveGhostTape).toBe(original);
});
