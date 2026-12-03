/**
 * #424 Suspend/Resume of UPGRADED and Run Glitch Mod runs. The suspended run's ranks and mod travel in the SAVED recorder header
 * (`upgradeRanks`, optional `glitchMod`); Resume rebuilds the fresh scene from them (REG.RESUME_LOADOUT), so a profile change between
 * Suspend and Resume cannot alter the resumed run, and the strict recorder/CONFIG compare still holds. Real-Matter RunScene.
 */
import {jest} from '@jest/globals';
import {canonicalBytes,parseCanonical} from '../../src/systems/replay/canonicalJson.js';
import {captureRecorderState,decodeRecorderState,restoreRecorderState} from '../../src/systems/savestate/recorderState.js';
import {resumeLoadoutFromCandidate} from '../../src/systems/savestate/manualSuspendController.js';
import {GhostRecorder} from '../../src/systems/ghost/GhostTape.js';
import {installPhaserStub,createRun,stepRun} from '../replay/headlessRun.js';

installPhaserStub(jest);
const {RunScene}=await import('../../src/scenes/RunScene.js');
const {REG}=await import('../../src/constants.js');
const {CURRENT_RULESET_ID}=await import('../../src/systems/replay/currentRulesetId.js');
const {SIM_REVISION}=await import('../../src/systems/replay/ruleset.js');
const {BUILD_ID_KEY}=await import('../../src/systems/replay/evidenceCapture.js');
const buildId='sha256:'+'a'.repeat(64);
const pad=t=>({push:t<300,tilt:0,variableHop:true,noAutoNudge:true,pressed:{hop:t===119||t===120}});
const ctx=(run,tick=run.simClock.tick)=>({runId:run.runId,tick,buildId,rulesetId:CURRENT_RULESET_ID,simRevision:SIM_REVISION});
const UP={upgradesEnabled:true,upgrades:{hop:4,speed:2}};
const OFF={upgradesEnabled:false,upgrades:{}};
function fresh(profile,registry={}){
 const run=createRun(RunScene,REG,{seed:'RPLAY118',level:1,profile,registry});
 run.registry.set(BUILD_ID_KEY,buildId);
 run.ghostRecorder=new GhostRecorder(run._ghostHeader());
 return run;
}
const headerOf=bytes=>parseCanonical(bytes).recorder.header;
const candidateOf=bytes=>({sections:{recorder:{recorder:{header:headerOf(bytes)}}}});

const MODS=['moonBoots','heavyMetal','overclocked','lineLord','lodestone','slowWall','glassCannon','doubleHop'];
describe.each([
 ['upgraded + mod',UP,'lineLord'],
 ['upgraded only',UP,null],
 ['mod only (no ranks)',{upgradesEnabled:true,upgrades:{}},'glassCannon'],
])('%s',(_,profile,mod)=>{
 let source,saved;
 beforeAll(()=>{
  source=fresh(profile,mod?{[REG.GLITCH_MOD]:mod}:{});
  stepRun(source,241,pad);
  saved=captureRecorderState(source.ghostRecorder,ctx(source));
 });
 test('the saved header carries the ranks and the mod',()=>{
  const h=headerOf(saved);
  expect(h.upgradeRanks).toEqual(source.upgradeRun.enabled?source.upgradeRun.ranks:null);
  if(mod)expect(h.glitchMod).toBe(mod);else expect(h).not.toHaveProperty('glitchMod');
  expect(decodeRecorderState(saved,ctx(source)).header.glitchMod).toBe(mod??undefined);
  expect(resumeLoadoutFromCandidate(candidateOf(saved))).toEqual({upgradeRanks:h.upgradeRanks,glitchMod:mod});
 });
 test.each([['upgrades OFF',OFF],['different ranks',{upgradesEnabled:true,upgrades:{hop:9,flip:3}}],['no profile ranks',{upgradesEnabled:true,upgrades:{}}]])(
  'resumes from the SAVE even when the live profile is now %s (and a stale draft pick is ignored)',(__,changed)=>{
   const target=fresh(changed,{[REG.RESUME_LOADOUT]:resumeLoadoutFromCandidate(candidateOf(saved)),[REG.GLITCH_MOD]:'moonBoots'});
   expect(JSON.stringify(target.upgradeRun)).toBe(JSON.stringify(source.upgradeRun)); // the CONFIG digest hashes JSON text: key order matters
   expect(JSON.stringify(target.upgradeFx)).toBe(JSON.stringify(source.upgradeFx));
   expect(target.upgradeFx).toEqual(source.upgradeFx);
   expect(target.glitchModId).toBe(source.glitchModId);
   expect(target.modded).toBe(source.modded);
   expect(target.score.options).toEqual(source.score.options);
   expect(target.overclock).toEqual(source.overclock);
   expect(target.magnetMs).toBe(source.magnetMs);
   expect(target.bsod.accelerationPxS2).toBe(source.bsod.accelerationPxS2);
   expect(target.registry.get(REG.RESUME_LOADOUT)).toBeUndefined();
   // the strict recorder compare (header digest vs the fresh scene's header) passes and restores the full recorder
   const restored=restoreRecorderState(saved,target.ghostRecorder,ctx(source));
   expect(captureRecorderState(restored,ctx(source))).toEqual(saved);
  });
 test('WITHOUT the saved loadout a changed profile fails closed at the recorder header compare (never a silent mismatch)',()=>{
  const target=fresh(OFF);
  expect(()=>restoreRecorderState(saved,target.ghostRecorder,ctx(source))).toThrow('fresh-header-mismatch');
 });
});

test('every mod round-trips through the saved header and rebuilds identically under a profile with upgrades OFF',()=>{
 for(const id of MODS){
  const source=fresh(UP,{[REG.GLITCH_MOD]:id});
  const bytes=captureRecorderState(source.ghostRecorder,{...ctx(source),tick:0});
  const target=fresh(OFF,{[REG.RESUME_LOADOUT]:resumeLoadoutFromCandidate(candidateOf(bytes))});
  expect(target.glitchModId).toBe(id);
  expect(target.upgradeFx).toEqual(source.upgradeFx);
  expect(target.bsod.accelerationPxS2).toBe(source.bsod.accelerationPxS2);
  expect(restoreRecorderState(bytes,target.ghostRecorder,{...ctx(source),tick:0})).toBeInstanceOf(GhostRecorder);
 }
});

test('a forged glitchMod header value, or an unknown extra header key, is refused',()=>{
 const source=fresh(UP,{[REG.GLITCH_MOD]:'lineLord'});
 stepRun(source,121,pad);
 const bytes=captureRecorderState(source.ghostRecorder,ctx(source));
 const mutate=fn=>{const d=parseCanonical(bytes);fn(d.recorder.header);return canonicalBytes(d);};
 for(const bad of [x=>{x.glitchMod='bogus';},x=>{x.glitchMod='none';},x=>{x.glitchMod=7;},x=>{x.extraKey=1;}])
  expect(()=>decodeRecorderState(mutate(bad),ctx(source))).toThrow(/recorder-state/);
});

test('a stock run still has no glitchMod key, and a stock header with a stray mod is a different run than the fresh stock scene',()=>{
 const stock=fresh(OFF);
 stepRun(stock,121,pad);
 const bytes=captureRecorderState(stock.ghostRecorder,ctx(stock));
 expect(headerOf(bytes)).not.toHaveProperty('glitchMod');
 const d=parseCanonical(bytes);d.recorder.header.glitchMod='moonBoots';
 const forged=canonicalBytes(d);
 expect(()=>restoreRecorderState(forged,fresh(OFF).ghostRecorder,ctx(stock))).toThrow('fresh-header-mismatch');
});

test('resumeLoadoutFromCandidate: stock / missing header reads as stock',()=>{
 expect(resumeLoadoutFromCandidate({sections:{recorder:{recorder:{header:{upgradeRanks:null}}}}})).toEqual({upgradeRanks:null,glitchMod:null});
 expect(resumeLoadoutFromCandidate(null)).toEqual({upgradeRanks:null,glitchMod:null});
});
