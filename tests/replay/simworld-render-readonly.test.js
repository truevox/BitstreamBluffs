/**
 * #122 owner gate: the render path (RunScene.renderFrame) must be READ-ONLY with respect to simulation state.
 *
 * Independent of (and complementary to) the property-lock guard in src/systems/replay/renderGuard.js: this test hashes the
 * full 13-subsystem causal fingerprint plus score/tick/crash before and after N renderFrame calls on a scene that has been
 * advanced through the production SimWorld facade, and asserts the hash never changes. A negative control proves the
 * hash guard has teeth: stubbed renderFrame variants that deliberately mutate sim state are each caught. The mutations
 * live in this test only (the stub REPLACES the instance renderFrame); no production code is edited.
 */
import {jest} from '@jest/globals';
const {installPhaserStub,createRun}=await import('./headlessRun.js');
installPhaserStub(jest);
const {RunScene}=await import('../../src/scenes/RunScene.js');
const {REG}=await import('../../src/constants.js');
const {createSimWorld}=await import('../../src/systems/lab/SimWorld.js');
const {captureCausalState}=await import('../../src/systems/replay/fingerprintCapture.js');
const {fingerprintState}=await import('../../src/systems/replay/fingerprint.js');
const {withQaDailyRule,GOLDEN_QA_UTC_DAY}=await import('../../tools/lab/qa-real-physics-clock.mjs');

const mk=(seed,biomeMask)=>withQaDailyRule(GOLDEN_QA_UTC_DAY,()=>
 createRun(RunScene,REG,{seed,biomeMask,level:12})); // REAL renderFrame / refreshPalette / camera, inert scene graph
const pad=t=>({push:t<1500,tilt:t%90<45?0.5:-0.5,heli:t%80<40?1:0,
 pressed:{hop:t%135===1,airBrake:t%120===40},airBrake:t%120===40});

/** Everything the simulation owns that a render could corrupt, reduced to one comparable string. */
const simHash=s=>{
 const f=fingerprintState(captureCausalState(s,{chunkMemo:false}));
 const b=s.sled.body;
 return JSON.stringify([f.combined,f.subsystems,s.simClock.tick,s.crashed,s.score.getTotal(),s.score.distanceM,
  s.shieldCharges,s.sled.x,s.sled.y,s.sled.vx,s.sled.vy,b.angle,b.angularVelocity,s.sled.invulnerableMs,
  s.sled.msSinceContact]);
};

/** The guard under test: render N times, the sim hash must not move on any call. */
function assertRenderReadOnly(scene,renders,dts=[0,8.3,16.7,33.4]){
 const before=simHash(scene);
 for(let i=0;i<renders;i++){
  scene.renderFrame(dts[i%dts.length]);
  const after=simHash(scene);
  if(after!==before)throw new Error(`renderFrame mutated simulation state on call ${i+1}`);
 }
 return before;
}
const advance=(scene,sim,ticks)=>{for(let i=0;i<ticks&&!scene.crashed;i++)sim.step(pad(scene.simClock.tick+1));};

describe('#122 renderFrame is read-only with respect to simulation state',()=>{
 test.each([[0,'base'],[3,'two biomes'],[2047,'all biomes']])(
  'hash unchanged across repeated real renderFrame calls (mask %i, %s)',(mask)=>{
   const scene=mk('RENDER-RO-'+mask,mask),sim=createSimWorld(scene);
   for(const stopTick of [1,120,360,700]){
    advance(scene,sim,stopTick-scene.simClock.tick);
    assertRenderReadOnly(scene,25);
   }
   expect(scene.simClock.tick).toBeGreaterThan(300);
  },120000);

 test('rendering between SimWorld steps does not change the trajectory (render-interleaved == never rendered)',()=>{
  const shown=mk('RENDER-RO-TRAJ',3),hidden=mk('RENDER-RO-TRAJ',3);
  hidden.renderFrame=()=>{};hidden.refreshPalette=()=>{};hidden.updateCamera=()=>{};hidden.snapCamera=()=>{};
  const a=createSimWorld(shown),b=createSimWorld(hidden);
  for(let i=0;i<600&&!shown.crashed;i++){
   a.step(pad(shown.simClock.tick+1));
   shown.renderFrame(16.7);shown.renderFrame(0);
   b.step(pad(hidden.simClock.tick+1));
   if(i%60===0)expect(simHash(shown)).toBe(simHash(hidden));
  }
  expect(simHash(shown)).toBe(simHash(hidden));
 },120000);

 describe('negative control: the hash guard catches a deliberate render-time mutation (stub only)',()=>{
  const mutations={
   'shield charge':s=>{s.shieldCharges+=1;},
   'score distance':s=>{s.score.distanceM+=1;},
   'sled velocity':s=>{s.sled.vx+=1;},
   'sim tick counter':s=>{s.simClock.tick+=1;},
  };
  test.each(Object.keys(mutations))('detects mutation of %s',(name)=>{
   const scene=mk('RENDER-RO-NEG',3),sim=createSimWorld(scene);
   advance(scene,sim,240);
   // control: the unmodified real render passes the same guard
   expect(()=>assertRenderReadOnly(scene,5)).not.toThrow();
   const realRender=scene.renderFrame;
   scene.renderFrame=function(dt){realRender.call(this,dt);mutations[name](this);}; // stub REPLACES the instance method
   expect(()=>assertRenderReadOnly(scene,3)).toThrow('renderFrame mutated simulation state on call 1');
  },120000);
 });
});
