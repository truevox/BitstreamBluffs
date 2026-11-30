/** #122: production SimWorld façade must advance the SAME RunScene, no copy of physics. */
import {jest} from '@jest/globals';
const {installPhaserStub,createRun}=await import('./headlessRun.js');
installPhaserStub(jest);
const {RunScene}=await import('../../src/scenes/RunScene.js');
const {REG}=await import('../../src/constants.js');
const {createSimWorld,validateSimWorldPad}=await import('../../src/systems/lab/SimWorld.js');
const {physicsQaPad}=await import('../../tools/lab/qa-real-physics-policy.mjs');
const {captureCausalState}=await import('../../src/systems/replay/fingerprintCapture.js');
const {fingerprintState}=await import('../../src/systems/replay/fingerprint.js');
const {withQaDailyRule,GOLDEN_QA_UTC_DAY}=await import('../../tools/lab/qa-real-physics-clock.mjs');
const fresh=(seed,biomeMask,stubRender)=>withQaDailyRule(GOLDEN_QA_UTC_DAY,()=>
 createRun(RunScene,REG,{seed,biomeMask,stubRender}));
const witness=s=>({tick:s.simClock.tick,crashed:!!s.crashed,
 score:s.score.getTotal(),distance:s.score.distanceM,
 recorder:s.ghostRecorder?.fingerprints?.map(f=>[f.tick,f.combined])??null});

test.each([
 ['base neutral',0,'neutral',false],
 ['all-biome tricks',2047,'tricks',true],
 ['all-biome neutral',2047,'neutral',false],
 ['pinned real fatal Vertigo',1024,'tricks',true],
])('SimWorld source parity: %s',(_label,biomeMask,policy,stubRender)=>{
 const seed=biomeMask===1024?'PHYSICS-WORKER-VERTIGO':
  'SIMWORLD-SOURCE-'+policy+'-'+biomeMask;
 const control=fresh(seed,biomeMask,stubRender),candidate=fresh(seed,biomeMask,stubRender);
 const sim=createSimWorld(candidate);
 const input=tick=>physicsQaPad(policy,tick);
 const raw=tick=>{const {variableHop,noAutoNudge,...pad}=input(tick);return pad;};
 control.inputRouter={poll:()=>input(control.simClock.tick+1),setEnabled(){}};
 let checks=0;
 for(let i=0;i<1600;i++){
  if(control.crashed)break;
  control.update(0,control.simClock.tickMs);
  const got=sim.step(raw(candidate.simClock.tick+1));
  expect(got.advanced).toBe(true);
  expect(witness(candidate)).toEqual(witness(control));
  if(control.simClock.tick%120===0){
   checks++;
   const fp=fingerprintState(captureCausalState(control,{chunkMemo:false}));
   expect(sim.fingerprint()).toEqual({tick:control.simClock.tick,combined:fp.combined,subsystems:fp.subsystems});
  }
 }
 expect(checks).toBeGreaterThanOrEqual(2);
 expect(sim.status().crashed).toBe(control.crashed);
 if(biomeMask===1024){expect(control.crashed).toBe(true);expect(control.simClock.tick).toBe(618);}
 if(control.crashed){
  const at=witness(candidate);
  expect(sim.step(raw(candidate.simClock.tick+1))).toMatchObject({advanced:false,terminal:true});
  expect(witness(candidate)).toEqual(at);
 }
});

test('SimWorld rejects malformed pads before consuming a real physics tick',()=>{
 const s=fresh('SIMWORLD-STRICT',0,true),sim=createSimWorld(s);
 for(const pad of [null,{}, {push:1}, {tilt:1.5}, {pressed:{hop:1}},
  {pressed:{pause:true}}, {pressed:{reset:true}}, {bogus:true},
  {pressed:{__proto__:{poisoned:true}}}, []]){
  if(pad&&Object.keys(pad).length===0)continue;
  expect(()=>sim.step(pad)).toThrow();
  expect(s.simClock.tick).toBe(0);
 }
 expect(()=>validateSimWorldPad({pressed:{hop:true},push:true})).not.toThrow();
 const getter={};Object.defineProperty(getter,'push',{get(){throw Error('GETTER EXECUTED');},enumerable:true});
 expect(()=>sim.step(getter)).toThrow('Invalid SimWorld input keys');
 expect(s.simClock.tick).toBe(0);
 expect(()=>sim.run(0,()=>({}))).toThrow();
 expect(()=>sim.run(1201,()=>({}))).toThrow();
 expect(s.simClock.tick).toBe(0);
 const out=sim.run(3,t=>({push:t<300,tilt:0,pressed:{hop:t===1}}));
 expect(out).toMatchObject({requested:3,advanced:3,terminal:false,tick:3});
});


test('SimWorld rejects reentrant batch inputs without extra tick or leaked router',()=>{
 const scene=fresh('SIMWORLD-REENTRY',0,true),sim=createSimWorld(scene);
 const oldRouter=scene.inputRouter;
 expect(()=>sim.run(1,t=>{
  expect(()=>sim.step({push:true})).toThrow('SimWorld reentrant step refused');
  return {push:true,tilt:0,pressed:{hop:t===1}};
 })).not.toThrow();
 expect(scene.simClock.tick).toBe(1);
 expect(scene.inputRouter).toBe(oldRouter);
 expect(()=>sim.run(2,()=>{throw Error('policy failure');})).toThrow('policy failure');
 expect(scene.simClock.tick).toBe(1);
 expect(scene.inputRouter).toBe(oldRouter);
 expect(()=>sim.run(1,()=>({push:true}))).toThrow('SimWorld invalidated');
});


test('SimWorld rejects queued reset edges rather than consuming a different input',()=>{
 const scene=fresh('SIMWORLD-CARRIED-RESET',0,true);
 scene.simClock.padsFor({pressed:{reset:true}},0);
 const sim=createSimWorld(scene);
 expect(()=>sim.step({push:false})).toThrow('SimWorld refuses nonexclusive');
 expect(scene.simClock.tick).toBe(0);
});

test('SimWorld refuses replay, Gym, and multiple ownership',()=>{
 const scene=fresh('SIMWORLD-MODES',0,true);
 const sim=createSimWorld(scene);
 expect(()=>createSimWorld(scene)).toThrow('unowned');
 scene.tapePlayer={padAt:()=>({push:false})};
 expect(()=>sim.step({push:true})).toThrow('nonexclusive');
 scene.tapePlayer=null;
 scene.bsodGym=true;
 expect(()=>sim.step({push:true})).toThrow('nonexclusive');
 expect(scene.simClock.tick).toBe(0);
});

test('SimWorld rejects nonenumerable unknown keys and paused/reset controls',()=>{
 const bad={push:true};Object.defineProperty(bad,'sneaky',{value:true});
 expect(()=>validateSimWorldPad(bad)).toThrow('Invalid SimWorld input keys');
 const hidden={};Object.defineProperty(hidden,'push',{value:5});
 expect(()=>validateSimWorldPad(hidden)).toThrow('Invalid SimWorld button');
 expect(validateSimWorldPad({tilt:.35,brake:true,hop:true,corkscrew:true,divebomb:true}) ).toMatchObject({
  tilt:.35,brake:true,hop:true,corkscrew:true,divebomb:true});
 expect(()=>validateSimWorldPad({pressed:{reset:true}})).toThrow();
});

test('SimWorld invalidates a scene on thrown native physics update',()=>{
 const scene=fresh('SIMWORLD-EXCEPTION',0,true),sim=createSimWorld(scene);
 const old=scene.inputRouter,original=scene.update;
 scene.update=()=>{scene.simClock.tick++;throw Error('native partial failure');};
 expect(()=>sim.step({push:true})).toThrow('native partial failure');
 expect(scene.inputRouter).toBe(old);
 scene.update=original;
 expect(()=>sim.step({push:true})).toThrow('SimWorld invalidated');
});


test('SimWorld cannot advance a Phaser-paused scene',()=>{
 const scene=fresh('SIMWORLD-PAUSE',0,true),sim=createSimWorld(scene);
 scene.sys.isActive=()=>false;
 expect(()=>sim.step({push:true})).toThrow('SimWorld refuses nonexclusive');
 expect(scene.simClock.tick).toBe(0);
 scene.sys.isActive=()=>true;
 scene.sys.isPaused=()=>true;
 expect(()=>sim.step({push:true})).toThrow('SimWorld refuses nonexclusive');
 expect(scene.simClock.tick).toBe(0);
 scene.sys.isPaused=()=>false;
 expect(sim.step({push:true}).tick).toBe(1);
});

test('SimWorld old wrapper loses ownership on genuine RunScene restart',()=>{
 const scene=fresh('SIMWORLD-RESTART',0,true),old=createSimWorld(scene);
 expect(old.step({push:true}).tick).toBe(1);
 withQaDailyRule(GOLDEN_QA_UTC_DAY,()=>scene.create());
 expect(scene.simClock.tick).toBe(0);
 const freshWorld=createSimWorld(scene);
 expect(()=>old.step({push:true})).toThrow('SimWorld refuses nonexclusive');
 expect(freshWorld.step({push:true}).tick).toBe(1);
 expect(()=>createSimWorld(scene)).toThrow('unowned');
});


test('SimWorld refuses the real queued manual-pause transition before Phaser processes it',()=>{
 const scene=fresh('SIMWORLD-PAUSE-QUEUED',0,true),sim=createSimWorld(scene);
 scene._manualPausePending=true;
 expect(scene.sys.isActive()).toBe(true);
 expect(()=>sim.step({push:true})).toThrow('SimWorld refuses nonexclusive');
 expect(scene.simClock.tick).toBe(0);
 scene._manualPausePending=false;
 expect(sim.step({push:true}).tick).toBe(1);
});
