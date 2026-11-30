/** #122: production SimWorld façade must advance the SAME RunScene, no copy of physics. */
import {jest} from '@jest/globals';
const {installPhaserStub,createRun}=await import('./headlessRun.js');
installPhaserStub(jest);
const {RunScene}=await import('../../src/scenes/RunScene.js');
const {REG}=await import('../../src/constants.js');
const {createSimWorld,validateSimWorldPad}=await import('../../src/systems/lab/SimWorld.js');
const {physicsQaPad}=await import('../../tools/lab/qa-real-physics-policy.mjs');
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
 control.inputRouter={poll:()=>input(control.simClock.tick+1),setEnabled(){}};
 let checks=0;
 for(let i=0;i<1600;i++){
  if(control.crashed)break;
  control.update(0,control.simClock.tickMs);
  const got=sim.step(input(candidate.simClock.tick+1));
  expect(got.advanced).toBe(true);
  expect(witness(candidate)).toEqual(witness(control));
  if(control.simClock.tick%120===0){
   checks++;
   const a=createSimWorld(control).fingerprint();
   expect(sim.fingerprint()).toEqual(a);
  }
 }
 expect(checks).toBeGreaterThanOrEqual(2);
 expect(sim.status().crashed).toBe(control.crashed);
 if(biomeMask===1024){expect(control.crashed).toBe(true);expect(control.simClock.tick).toBe(618);}
 if(control.crashed){
  const at=witness(candidate);
  expect(sim.step(input(candidate.simClock.tick+1))).toMatchObject({advanced:false,terminal:true});
  expect(witness(candidate)).toEqual(at);
 }
});

test('SimWorld rejects malformed pads before consuming a real physics tick',()=>{
 const s=fresh('SIMWORLD-STRICT',0,true),sim=createSimWorld(s);
 for(const pad of [null,{}, {push:1}, {tilt:0.5}, {pressed:{hop:1}},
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
 expect(sim.run(1,()=>({push:true})).advanced).toBe(1);
});
