import { jest } from '@jest/globals';
import { OVERCLOCK } from '../../src/constants.js';
import { ScoreManager } from '../../src/systems/ScoreManager.js';
import { createOverclock } from '../../src/systems/Overclock.js';
import { EVT } from '../../src/events.js';
import { TUNING } from '../../src/systems/PhysicsTuner.js';

const FakePhaser = {
  Scene: class {},
  Physics: { Matter: { Matter: { Bodies: { rectangle: () => ({}), circle: () => ({}) }, Body: {} } } },
  Renderer: { WebGL: { Pipelines: { PostFXPipeline: class {} } } },
  GameObjects: { Container: class {}, Graphics: class {}, BitmapText: class {}, Zone: class {}, Image: class {}, Rectangle: class {}, Text: class {} },
  BlendModes: { ADD: 1 },
  Scenes: { Events: { UPDATE: 'update', SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
  Math: { Between: (a) => a, Clamp: (v, a, b) => Math.min(b, Math.max(a, v)) },
};
jest.unstable_mockModule('phaser', () => ({ default: FakePhaser }));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} } }));
const { RunScene } = await import('../../src/scenes/RunScene.js');

const PAL = { amber: 1, lime: 2, cyan: 3, magenta: 4, text: 5, danger: 6 };

function hazard(hid, id, cx, placement = 'ground', extra = {}) {
  return { hid, cx, cy: 100, h: 20, w: 20, color: 6, hit: false, destroyed: false, def: { id, placement }, ...extra };
}

function stubScene(hazards) {
  const scene = Object.create(RunScene.prototype);
  scene.sled = {
    x: 1000, y: 100, speed: 400, vx: 400, vy: 0, boostMs: 0, invulnerableMs: 0, squash: 0,
    addForwardSpeed: jest.fn(), wobble: jest.fn(),
  };
  const calls = { fx: [] };
  scene.fx = {
    ring() {}, sparks() {}, shards: (...a) => calls.fx.push(['shards', a]), wave: (...a) => calls.fx.push(['wave', a]),
  };
  scene.calls = calls;
  scene.palette = PAL;
  scene.upgradeFx = null;
  scene.runTimeMs = 0;
  scene._zoomKick = 0;
  scene.shake = () => {};
  scene.events = [];
  scene.game = { events: { emit: (n, p) => scene.events.push([n, p]) } };
  scene.emitIf = (n, p) => { if (n) scene.events.push([n, p]); };
  scene.score = new ScoreManager();
  scene.overclock = createOverclock();
  scene.hazards = new Map([[1, hazards]]);
  scene.shardCount = 0;
  scene.shardTotal = 0;
  scene.crashed = false;
  scene.pendingCrash = null;
  scene.wards = { wards: [] };
  scene.emitScore = jest.fn();
  return scene;
}
const fs = { x: 1000, y: 100 };
const perfect = { quality: 'perfect' };

describe('Landing Shockwave in RunScene', () => {
  test('a perfect new-family landing shatters a spike ahead: +75 points, +2 shards, a speed kick; a later collision does not crash', () => {
    const spike = hazard('1:0', 'packetSpike', 1120);
    const scene = stubScene([spike]);
    scene.applyLandingPhysics(perfect, 1.25, 1, fs, false, 1, ['backflip']);
    expect(scene.overclock.tier).toBe(1);
    expect(spike.shattered).toBe(true);
    expect(spike.hit).toBe(true);
    expect(scene.score.getSnapshot().bonusPoints).toBe(OVERCLOCK.shatterPoints);
    expect(scene.score.bonusByKind.shatter).toBe(75);
    expect(scene.shardCount).toBe(2);
    expect(scene.sled.addForwardSpeed).toHaveBeenCalledWith(30); // wave kick (the landing boost is the other call)
    const shock = scene.events.find(([n]) => n === EVT.SHOCKWAVE)[1];
    expect(shock).toMatchObject({ reach: 200, tier: 1, shattered: ['1:0'], points: 75, shards: 2, kickPxS: 30 });
    expect(scene.events.some(([n, p]) => n === EVT.OVERCLOCK_CHANGED && p.tier === 1 && p.reason === 'family' && p.overclockTier === 1)).toBe(true);
    expect(scene.calls.fx.some(([k]) => k === 'wave')).toBe(true);
    // the sensor overlap afterwards is a no-op: no crash, no hit event
    scene.onHazard(spike);
    expect(scene.pendingCrash).toBeNull();
    expect(scene.events.some(([n]) => n === EVT.HAZARD_HIT)).toBe(false);
  });

  test('a hazard outside the reach, an air hazard and a chasm survive and still crash', () => {
    const far = hazard('1:0', 'packetSpike', 1000 + 201);
    const chasm = hazard('1:1', 'glitchChasm', 1050);
    const meteor = hazard('1:2', 'meteor', 1060, 'air');
    const scene = stubScene([far, chasm, meteor]);
    scene.applyLandingPhysics(perfect, 1, 1, fs, false, 1, ['backflip']);
    for (const h of [far, chasm, meteor]) expect(h.shattered).toBeUndefined();
    expect(scene.score.getSnapshot().bonusPoints).toBe(0);
    scene.onHazard(far);
    expect(scene.pendingCrash).toMatchObject({ cause: 'hazard', hazardId: 'packetSpike' });
  });

  test('a good landing or a repeated family at tier 0 fires nothing; the wave kick is capped at 90 for four hazards', () => {
    const scene = stubScene([hazard('1:0', 'packetSpike', 1100)]);
    scene.applyLandingPhysics({ quality: 'good' }, 1, 1, fs, false, 0, ['backflip']);
    expect(scene.hazards.get(1)[0].shattered).toBeUndefined();
    const four = ['packetSpike', 'rollingBoulder', 'dewDrop', 'groomerCat'].map((id, i) => hazard(`1:${i}`, id, 1050 + i * 20));
    const s2 = stubScene(four);
    s2.applyLandingPhysics(perfect, 1, 1, fs, false, 1, ['corkscrew']);
    expect(four.every((h) => h.shattered)).toBe(true);
    expect(s2.score.getSnapshot().bonusPoints).toBe(300);
    expect(s2.shardCount).toBe(8);
    expect(s2.sled.addForwardSpeed).toHaveBeenCalledWith(90);
  });

  test('landing boost scales with the tier after the landing (amount x(1+0.12 t), cap x(1+0.15 t))', () => {
    const amt = (tier) => {
      const s = stubScene([]);
      s.overclock.tier = tier;
      s.applyLandingBoost({ quality: 'good' }, 1.25, 1, fs, false, 0);
      return s.sled.addForwardSpeed.mock.calls[0][0];
    };
    const base = TUNING.boostBasePxS * 1.25;
    expect(amt(0)).toBeCloseTo(base, 9);
    expect(amt(2)).toBeCloseTo(Math.min(TUNING.boostCapPxS * 1.3, base * 1.24), 9);
    expect(amt(3)).toBeCloseTo(Math.min(TUNING.boostCapPxS * 1.45, base * 1.36), 9);
  });

  test('a crash path resets the tier and publishes it; HUD fields carry overclockTier; the physics context carries drag relief', () => {
    const scene = stubScene([]);
    scene.overclock.tier = 3;
    scene.resetOverclock();
    expect(scene.overclock.tier).toBe(0);
    const ev = scene.events.find(([n]) => n === EVT.OVERCLOCK_CHANGED)[1];
    expect(ev).toMatchObject({ tier: 0, previousTier: 3, reason: 'crash', overclockTier: 0 });
    scene.overclock.tier = 2;
    expect(scene.lineHudFields().overclockTier).toBe(2);
    scene.tickOverclock(6000);
    expect(scene.overclock.tier).toBe(1);
    expect(scene.events.filter(([n]) => n === EVT.OVERCLOCK_CHANGED).pop()[1]).toMatchObject({ tier: 1, reason: 'decay' });
  });

  test('a scene without Overclock state (bare stub) behaves as tier 0', () => {
    const scene = stubScene([]);
    delete scene.overclock;
    expect(() => scene.applyLandingPhysics(perfect, 1, 1, fs, false, 1, ['backflip'])).not.toThrow();
    expect(scene.overclockTier()).toBe(0);
  });
});
