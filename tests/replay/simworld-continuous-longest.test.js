/**
 * #122 owner gate: ONE continuous long run (no restarts) compared tick-by-tick, SimWorld vs the real game path.
 *
 * HONEST SCOPE: the owner target is 300 s = 36 000 ticks at the 120 Hz fixed step (SIM_TICK_HZ). No input tape found
 * survives that long under default game rules (the BSOD wall accelerates 4 px/s^2 from 300 px/s, so a ~550 px/s sled is
 * overtaken well before 300 s). The recorded tape below is the longest continuous run found that also crosses >= 2 biomes
 * (SIM11: 156.4 s on mask 7; SIM10 had 175.6 s on mask 3): it survives to its fatal
 * tick and the test requires BOTH sides to die on that same tick with the same score, then refuses continuation.
 *
 *  - control   = the real game path: RunScene.update() driven by an input router, with the REAL renderFrame/refreshPalette
 *                running against inert Phaser scene objects (render-on).
 *  - candidate = the production SimWorld facade over a second RunScene with rendering suppressed (headless).
 *
 * Both consume the SAME recorded input tape. Every tick the compact physics/score state of both must be identical, every
 * 120 ticks the full 13-subsystem causal fingerprint must be identical, and the final score/tick must match the pinned
 * golden. The harness also records shield uses, palette repaints and biome transitions per tick on both sides and
 * requires the two event logs to be identical and non-empty.
 *
 * The tape is a recording of a deterministic reactive policy (hop shortly before a crashy hazard) on a seed that
 * genuinely survives 18 000 ticks. Regenerate (only after an intentional ruleset change) with
 *   BB_REGEN_CONTINUOUS_TAPE=1 npm test -- tests/replay/simworld-continuous-longest.test.js
 * No production code is touched; the Daily rule is pinned exactly like the other real-Matter goldens.
 */
import {jest} from '@jest/globals';
import fs from 'node:fs';
import crypto from 'node:crypto';
const {installPhaserStub,createRun}=await import('./headlessRun.js');
installPhaserStub(jest);
const {RunScene}=await import('../../src/scenes/RunScene.js');
const {REG}=await import('../../src/constants.js');
const {EVT}=await import('../../src/events.js');
const {createSimWorld}=await import('../../src/systems/lab/SimWorld.js');
const {captureCausalState}=await import('../../src/systems/replay/fingerprintCapture.js');
const {fingerprintState}=await import('../../src/systems/replay/fingerprint.js');
const {withQaDailyRule,GOLDEN_QA_UTC_DAY}=await import('../../tools/lab/qa-real-physics-clock.mjs');

const FIXTURE=new URL('./fixtures/continuous-longest-p122.tape.json',import.meta.url);
const TICK_HZ=120;
const TARGET_TICKS=300*TICK_HZ; // 36 000: the owner's goal, used as the generator cap

const fresh=(cfg,stubRender)=>withQaDailyRule(GOLDEN_QA_UTC_DAY,()=>
 createRun(RunScene,REG,{seed:cfg.seed,biomeMask:cfg.biomeMask,level:cfg.level,stubRender}));

/** Reactive generator policy (used only to RECORD the tape; the test replays the recorded tape). */
function reactiveHopTape(cfg){
 const s=fresh(cfg,true);
 let last=-999;const hops=[];
 s.inputRouter={poll:()=>{
  const t=s.simClock.tick+1,sl=s.sled;let near=null,id=null;
  for(const list of s.hazards.values())for(const h of list){
   if(h.hit||h.destroyed||!h._crashy)continue;
   const dx=h.cx-sl.x;
   if(dx>-20&&(near===null||dx<near)){near=dx;id=h.def.id;}
  }
  let hop=false;
  if(near!==null&&near<Math.max(60,Math.abs(sl.vx)*(id==='glitchChasm'?cfg.chasmLookaheadS:cfg.spikeLookaheadS))&&
   t-last>cfg.cooldownTicks&&sl.grounded){hop=true;last=t;hops.push(t);}
  return {push:true,tilt:0,variableHop:true,noAutoNudge:true,pressed:{hop}};
 },setEnabled(){}};
 while(s.simClock.tick<TARGET_TICKS&&!s.crashed)s.update(0,s.simClock.tickMs);
 return {hops,ticks:s.simClock.tick,crashed:s.crashed};
}

if(process.env.BB_REGEN_CONTINUOUS_TAPE){
 test('regenerate continuous 300 s tape fixture',()=>{
  const cfg={seed:'P122-CONT-5',biomeMask:7,level:12,dailyRuleDay:GOLDEN_QA_UTC_DAY,
   spikeLookaheadS:0.25,chasmLookaheadS:0.4,cooldownTicks:30}; // SIM11 (2026-12-01): mask 3 -> 7, spike 0.3 -> 0.25. With 1500 m regions mask 3 enters only one biome before dying, and at 0.3 P122-CONT-1..72 all die before 18 000 ticks; searched seeds 1-24 x {0.25, 0.3} x masks {3, 7, 11}
  const r=reactiveHopTape(cfg);
  expect(r.ticks).toBeGreaterThan(18000);
  fs.writeFileSync(FIXTURE,JSON.stringify({format:'bb-p122-continuous-input-tape',version:1,tickHz:TICK_HZ,
   ticks:r.ticks,endsInCrash:r.crashed,...cfg,policy:'push every tick, tilt 0, hop edge at hopTicks',hopTicks:r.hops})+'\n');
 },900000);
}

const fixture=JSON.parse(fs.readFileSync(FIXTURE,'utf8'));
const RUN_TICKS=fixture.ticks;
const hopSet=new Set(fixture.hopTicks);
const rawPad=t=>({push:true,tilt:0,pressed:{hop:hopSet.has(t)}});
const gamePad=t=>({...rawPad(t),variableHop:true,noAutoNudge:true});

/** Compact physics/score state, every tick. Strings so any 1-ulp difference is visible. */
const compact=s=>{
 const sl=s.sled,b=sl.body;
 return [s.simClock.tick,s.crashed?1:0,s.score.getTotal(),s.score.distanceM,sl.x,sl.y,sl.vx,sl.vy,
  b.angle,b.angularVelocity,s.shieldCharges,sl.invulnerableMs,s.bsod?.state?.(0,0,1)?.gapPx??'',
  s.simClock.tick].join(',');
};
const fpOf=s=>fingerprintState(captureCausalState(s,{chunkMemo:false}));

/** Records shield uses, palette repaints and biome transitions as [tick,kind] on one scene. */
function observe(s){
 const log=[];
 const emit=s.game.events.emit.bind(s.game.events);
 s.game.events.emit=(e,p,...r)=>{
  if(e===EVT.CRASH&&p&&p.negated===true)log.push([s.simClock.tick,'shield-use']);
  if(e===EVT.BIOME_ENTER)log.push([s.simClock.tick,'biome:'+p.id]);
  return emit(e,p,...r);
 };
 const rp=s.refreshPalette;
 s.refreshPalette=function(...a){log.push([s.simClock.tick,'palette']);return rp.apply(this,a);};
 let charges=s.shieldCharges;
 return {log,afterTick(){
  if(s.shieldCharges<charges)log.push([s.simClock.tick,'shield-charge-spent']);
  charges=s.shieldCharges;
 }};
}
const count=(log,pre)=>log.filter(([,k])=>k.startsWith(pre)).length;

// Pinned observed golden for the recorded tape (Node 22, Matter 0.20, pinned Daily rule).
// SIM12 re-record (2026-12-01, biome regions/feel): was 21071 ticks, score 13453, 5368.505 m, mask 3, biomeEnters 5,
// perTick 3f17a394..., checkpoints fbd67fda..., final xxh32x2:ad5cc5757d3e2f1c. Merged with main's SIM11 (air-only flips):
// checkpoint chain a6feb046... -> 3673ec43...; per-tick chain, score and final tick unchanged.
// SIM13 re-record (2026-12-02, fun pass): checkpoint chain 3673ec43... -> f620506f..., finalCombined 4386b596... -> 9a382b92...;
// per-tick chain, score, distance, final tick and coverage unchanged (the new causal state enters the fingerprint only).
const EXPECTED={ticks:18771,simulatedSeconds:18771/120,crashed:true,finalScore:8179,
 finalDistanceM:3599.5774883585304,checkpoints:156,
 coverage:{shieldUses:4,shieldChargesSpent:4,paletteRepaints:5,biomeEnters:3},
 perTickChainSha256:'d4a3c149a96270579d722461d51c191390ae38aa22ee6739aac45c751045878f',
 checkpointChainSha256:'f620506f092d6203c298df5f9dca03ee926f30da532cc82ccfd13f913a010bf3',
 finalCombined:'xxh32x2:9a382b92e03623a4'};

describe('#122 one continuous run: SimWorld headless vs real game path, per tick',()=>{
 test('fixture is one uninterrupted tape at the real 120 Hz fixed step, longer than 150 s',()=>{
  expect(fixture.tickHz).toBe(TICK_HZ);
  expect(RUN_TICKS).toBeGreaterThan(150*TICK_HZ);
  expect(fixture.hopTicks.length).toBeGreaterThanOrEqual(20);
  expect(Math.max(...fixture.hopTicks)).toBeLessThanOrEqual(RUN_TICKS);
  const probe=fresh(fixture,true);
  expect(probe.simClock.tickMs).toBeCloseTo(1000/TICK_HZ,9);
 });

 test('every tick of the whole run matches; both die on the same final tick; SimWorld then refuses to continue',()=>{
  const control=fresh(fixture,false),candidate=fresh(fixture,true);
  const sim=createSimWorld(candidate);
  control.inputRouter={poll:()=>gamePad(control.simClock.tick+1),setEnabled(){}};
  const a=observe(control),b=observe(candidate);
  const chain=crypto.createHash('sha256'),fpChain=crypto.createHash('sha256');
  let checkpoints=0,renderedControl=0;
  const realRender=control.renderFrame;
  control.renderFrame=function(...args){renderedControl++;return realRender.apply(this,args);};
  for(let i=0;i<RUN_TICKS;i++){
   const before=control.simClock.tick;
   control.update(0,control.simClock.tickMs);
   expect(control.simClock.tick).toBe(before+1);
   const got=sim.step(rawPad(candidate.simClock.tick+1));
   a.afterTick();b.afterTick();
   const last=i===RUN_TICKS-1;
   if(!got.advanced||(!last&&(control.crashed||candidate.crashed)))
    throw new Error(`run ended early at tick ${control.simClock.tick}: control.crashed=${control.crashed} candidate.crashed=${candidate.crashed}`);
   const sc=compact(control),sk=compact(candidate);
   if(sc!==sk)throw new Error(`per-tick state divergence at tick ${control.simClock.tick}\n control  ${sc}\n sim      ${sk}`);
   chain.update(sc+'\n');
   if(control.simClock.tick%TICK_HZ===0){
    const fc=fpOf(control),fs_=sim.fingerprint();
    if(fs_.combined!==fc.combined)throw new Error(`fingerprint divergence at tick ${control.simClock.tick}`);
    expect(fs_.subsystems).toEqual(fc.subsystems);
    fpChain.update(fc.combined+'\n');checkpoints++;
   }
  }
  expect(control.simClock.tick).toBe(RUN_TICKS);
  expect(candidate.simClock.tick).toBe(RUN_TICKS);
  expect(control.crashed).toBe(fixture.endsInCrash);
  expect(candidate.crashed).toBe(fixture.endsInCrash);
  expect(sim.status()).toMatchObject({tick:RUN_TICKS,crashed:fixture.endsInCrash,
   score:control.score.getTotal(),distanceM:control.score.distanceM});
  expect(renderedControl).toBe(RUN_TICKS); // the game path really rendered every tick
  expect(checkpoints).toBe(Math.floor(RUN_TICKS/TICK_HZ));
  // native GhostRecorder checkpoints identical on both sides
  const rec=s=>s.ghostRecorder?.fingerprints?.map(f=>[f.tick,f.combined])??null;
  expect(rec(candidate)).toEqual(rec(control));
  // shield / palette / biome coverage: identical on both sides and actually exercised
  expect(b.log).toEqual(a.log);
  const cov={shieldUses:count(a.log,'shield-use'),shieldChargesSpent:count(a.log,'shield-charge-spent'),
   paletteRepaints:count(a.log,'palette'),biomeEnters:count(a.log,'biome:')};
  expect(cov.shieldUses).toBeGreaterThanOrEqual(1);
  expect(cov.shieldChargesSpent).toBeGreaterThanOrEqual(1);
  expect(cov.paletteRepaints).toBeGreaterThanOrEqual(1);
  expect(cov.biomeEnters).toBeGreaterThanOrEqual(2);
  const result={ticks:RUN_TICKS,simulatedSeconds:RUN_TICKS/TICK_HZ,crashed:control.crashed,
   finalScore:control.score.getTotal(),finalDistanceM:control.score.distanceM,checkpoints,coverage:cov,
   perTickChainSha256:chain.digest('hex'),checkpointChainSha256:fpChain.digest('hex'),
   finalCombined:fpOf(control).combined};
  console.log('P122_CONTINUOUS_RUN',JSON.stringify({...result,coverageLog:a.log}));
  if(EXPECTED)expect(result).toEqual(EXPECTED);
  // terminal: no continuation after the fatal tick, state frozen
  if(fixture.endsInCrash){
   const frozen=compact(candidate);
   expect(sim.step(rawPad(RUN_TICKS+1))).toMatchObject({advanced:false,terminal:true,tick:RUN_TICKS});
   expect(compact(candidate)).toBe(frozen);
  }
 },900000);
});
