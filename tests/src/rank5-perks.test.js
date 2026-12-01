import { jest } from '@jest/globals';
import { SCORING } from '../../src/constants.js';
import { PhysicsTuner } from '../../src/systems/PhysicsTuner.js';
import { ScoreManager } from '../../src/systems/ScoreManager.js';
import { resolveLanding } from '../../src/systems/BiomeEffects.js';
import { upgradeEffects, FLOW_FEED_MS, AFTERGLOW_MS, LODESTONE_MS } from '../../src/systems/PermanentUpgrades.js';
import fs from 'node:fs';
import { BSOD_DEFAULTS, BsodPursuit } from '../../src/systems/BsodPursuit.js';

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
const { TUNING } = await import('../../src/systems/PhysicsTuner.js');

const R5 = { speed: 5, flip: 5, airbrake: 5, canopy: 5, divebomb: 5, bsodGrace: 5 };
const BLAZING = SCORING.speedStyle[1].minPxS;

describe('SLIPSTREAM (speed R5): linear drag x0.85 at BLAZING speed or faster', () => {
  const eff = (ranks, ctx) => new PhysicsTuner().getEffective({ upgradeEffects: upgradeEffects(ranks), zones: [], ...ctx });
  test('active at R5 only while |vx| >= BLAZING minPxS, either direction; quadDrag untouched', () => {
    const slow = eff(R5, { sledVx: BLAZING - 1 }), fast = eff(R5, { sledVx: BLAZING }), back = eff(R5, { sledVx: -BLAZING - 50 });
    expect(fast.frictionAir / slow.frictionAir).toBeCloseTo(0.85, 10);
    expect(back.frictionAir).toBe(fast.frictionAir);
    expect(fast.quadDrag).toBe(slow.quadDrag);
    expect(fast.speedMul).toBe(slow.speedMul);
  });
  test('neutral below R5 and when the context has no sledVx', () => {
    const r4 = { ...R5, speed: 4 };
    expect(eff(r4, { sledVx: 5000 }).frictionAir).toBe(eff(r4, { sledVx: 0 }).frictionAir);
    expect(eff(R5, {}).frictionAir).toBe(eff(R5, { sledVx: 0 }).frictionAir);
  });
});

describe('ADRENALINE (bsodGrace R5): +10% speedMul while the BSOD wall is in danger range', () => {
  const eff = (ranks, ctx) => new PhysicsTuner().getEffective({ upgradeEffects: upgradeEffects(ranks), zones: [], ...ctx });
  test('active at R5 with bsodDanger, neutral otherwise', () => {
    expect(eff(R5, { bsodDanger: true }).speedMul / eff(R5, { bsodDanger: false }).speedMul).toBeCloseTo(1.1, 10);
    expect(eff({ ...R5, bsodGrace: 4 }, { bsodDanger: true }).speedMul).toBe(eff({ ...R5, bsodGrace: 4 }, { bsodDanger: false }).speedMul);
  });
  test('RunScene.physicsContext derives bsodDanger from the existing BsodPursuit danger range (proximity01 > 0)', () => {
    const scene = Object.create(RunScene.prototype);
    scene.sled = { x: 0, vx: 123, grounded: true };
    scene.upgradeFx = upgradeEffects(R5);
    scene.scrambleMs = 0; scene.slowMs = 0; scene.boostMs = 0; scene.wards = {}; scene.glideMs = 0; scene.stabilizeMs = 0;
    scene.opening = null; scene.runTimeMs = 0; scene.bsodAtmosphere = () => 1;
    scene.bsodState = { active: true, proximity01: 0 };
    const ctx = (state) => { scene.bsodState = state; return scene.physicsContext({}, []); };
    const far = ctx({ active: true, proximity01: 0 });
    {
      expect(far.sledVx).toBe(123);
      expect(far.bsodDanger).toBe(false);
      expect(ctx({ active: true, proximity01: 0.2 }).bsodDanger).toBe(true);
      expect(ctx({ active: false, proximity01: 0 }).bsodDanger).toBe(false);
    }
    // the predicate is the one BsodPursuit publishes: inside dangerRangePx proximity01 is > 0
    const p = new BsodPursuit({ sledLeftEdgeX: 0 });
    expect(p.state(p.wallX + BSOD_DEFAULTS.dangerRangePx + 1, 0).proximity01).toBe(0);
    expect(p.state(p.wallX + BSOD_DEFAULTS.dangerRangePx - 1, 0).proximity01).toBeGreaterThan(0);
  });
});

describe('KICKFLIP (airbrake R5): the AirBrake kick is a combo-step trick', () => {
  const kick = { type: 'airBrake', count: 1, rotationDeg: 0, airtimeMs: 600 };
  test('default ScoreManager: air brake is no step; with the option it is, in addTrick, getMultiplier and flow', () => {
    const off = new ScoreManager(), on = new ScoreManager({ extraComboStepTypes: ['airBrake'] });
    expect(off.addTrick(kick).isNew).toBe(false);
    expect(off.getMultiplier()).toBe(1);
    expect(on.addTrick(kick)).toMatchObject({ isNew: true, multiplier: 1.25 });
    expect(on.getMultiplier(['airBrake'])).toBe(1.25);
    expect(off.getMultiplier(['airBrake'])).toBe(1);
    const flowOff = off.onLanding({ quality: 'perfect' }).flowChange, flowOn = on.onLanding({ quality: 'perfect' }).flowChange;
    expect(flowOff?.reason).not.toBe('gain');
    expect(flowOn.reason).toBe('gain');
    expect(on.flow).toBeGreaterThan(off.flow);
  });
  test('a micro-touch (short AirBrake touchdown) never farms flow from the extra step', () => {
    const on = new ScoreManager({ extraComboStepTypes: ['airBrake'] });
    on.addTrick(kick);
    on.onLanding({ quality: 'good', shortAirBrakeTouchdown: true });
    expect(on.flow).toBe(SCORING.flowStart);
  });
  test('option is sanitized, defaults to none and lives in options (savestate schema field)', () => {
    expect(new ScoreManager().options.extraComboStepTypes).toEqual([]);
    expect(new ScoreManager({ extraComboStepTypes: ['airBrake', 'airBrake', 7, null] }).options.extraComboStepTypes).toEqual(['airBrake']);
    expect(new ScoreManager({ extraComboStepTypes: 'airBrake' }).options.extraComboStepTypes).toEqual([]);
  });
});

describe('STICK IT (flip R5): +8 deg landing tolerance, additive with the stabilizer, clamped', () => {
  const crashy = { quality: 'crash', angleDeg: 82, impactSpeedPxS: 100 };
  const grade = (fx, stabilizeMs = 0, stabilizeDeg = 0) => {
    const scene = Object.create(RunScene.prototype);
    scene.upgradeFx = fx; scene.stabilizeMs = stabilizeMs; scene.stabilizeDeg = stabilizeDeg;
    return scene.gradeLanding(crashy);
  };
  test('without a stabilizer: crash below R5, forgiven at R5', () => {
    expect(grade(upgradeEffects({ flip: 4 })).quality).toBe('crash');
    expect(grade(upgradeEffects({ flip: 5 })).quality).toBe('sloppy');
  });
  test('adds to an active stabilizer and resolveLanding clamps the sum', () => {
    expect(grade(upgradeEffects({ flip: 5 }), 1000, 12).quality).toBe('sloppy');
    const wide = { quality: 'crash', angleDeg: 95, impactSpeedPxS: 100 };
    expect(resolveLanding(wide, 12).quality).toBe('crash');
    expect(resolveLanding(wide, 12 + 8).quality).toBe('sloppy');
    const clamped = { quality: 'crash', angleDeg: TUNING.forgiveAngleDeg + 31, impactSpeedPxS: 100 };
    expect(resolveLanding(clamped, 30 + 8).quality).toBe('crash');
  });
});

function landingScene({ fx, fuel = 0, full = 1000, pad = null }) {
  const scene = Object.create(RunScene.prototype), events = [];
  scene.game = { events: { emit: (key, payload) => events.push({ key, payload }) } };
  scene.upgradeFx = fx;
  scene.score = new ScoreManager();
  scene.trickCounts = {}; scene._airTricks = 0; scene._landings = 0; scene.maxAirtimeMs = 0; scene.hitStopMs = 0;
  scene.stabilizeMs = 0; scene.pendingCrash = null; scene.runTimeMs = 0; scene._zoomKick = 0;
  scene.palette = { amber: 1, cyan: 2, lime: 3 };
  scene.fx = { sparks() {}, ring() {} };
  scene.sled = { x: 0, y: 0, vx: 300, vy: 0, speed: 300, squash: 0, parachuteFuelMs: fuel, canopyFuelFullMs: full, _lastPad: pad,
    addForwardSpeed: jest.fn(), wobble: jest.fn() };
  scene.emitCombo = () => {}; scene.emitFlow = () => {}; scene.emitScore = () => {}; scene.emitIf = () => {}; scene.shake = () => {};
  scene._zoneScoreMulAt = () => 1; scene.tutDoneId = () => {};
  scene.applySpringRebound = jest.fn();
  return { scene, events };
}
const fsAt = () => ({ x: 0, y: 0, timeMs: 1000, vx: 300, vy: 0 });
const perfect = { quality: 'perfect', angleDeg: 0, impactSpeedPxS: 100, airtimeMs: 700 };

describe('THERMAL (canopy R5): each in-air rotation event refunds 25% canopy fuel, chute closed', () => {
  const air = (extra = {}) => ({ x: 0, y: 0, timeMs: 1000, vx: 300, vy: 0, grounded: false, input: { parachute: false }, ...extra });
  const ev = (type, count = 1) => ({ type, count, rotationDeg: 360 * count, airtimeMs: 600 });
  const run = (ranks, tricks, fs, fuel = 0) => {
    const { scene } = landingScene({ fx: upgradeEffects(ranks), fuel });
    scene.handleTricksAndLanding({ tricks }, fs);
    return scene.sled.parachuteFuelMs;
  };
  test('one refund per rotation TrickEvent (a double flip is two events), all five rotation types', () => {
    expect(run({ canopy: 5 }, [ev('backflip')], air())).toBe(250);
    expect(run({ canopy: 5 }, [ev('backflip', 1), ev('backflip', 2)], air())).toBe(500);
    for (const t of ['frontflip', 'helicopterCCW', 'helicopterCW', 'corkscrew']) expect(run({ canopy: 5 }, [ev(t)], air())).toBe(250);
  });
  test('clamps at full', () => {
    expect(run({ canopy: 5 }, [ev('backflip')], air(), 900)).toBe(1000);
    expect(run({ canopy: 5 }, [ev('backflip'), ev('frontflip'), ev('backflip'), ev('frontflip'), ev('backflip')], air())).toBe(1000);
  });
  test('nothing while the chute is deployed, when grounded, or for airBrake / parachute events', () => {
    expect(run({ canopy: 5 }, [ev('backflip')], air({ input: { parachute: true } }))).toBe(0);
    expect(run({ canopy: 5 }, [ev('backflip')], air({ grounded: true }))).toBe(0);
    expect(run({ canopy: 5 }, [ev('airBrake'), ev('parachute')], air())).toBe(0);
  });
  test('nothing below R5', () => {
    expect(run({ canopy: 4 }, [ev('backflip')], air())).toBe(0);
  });
  test('fires once per event on the ledger/touchdown path too (contact frame is grounded: no refund, no double count)', () => {
    const { scene } = landingScene({ fx: upgradeEffects({ canopy: 5 }) });
    scene.tricks = { update: () => ({ tricks: [ev('backflip')], landing: perfect, airtimeMs: 700 }) };
    const ledger = { entries: [], combo: null, airTricks: 0 };
    scene.settlePhysicalTouchdown(air({ grounded: true }), ledger);
    scene.commitTouchdownLedger(ledger, true);
    expect(scene.sled.parachuteFuelMs).toBe(0);
    expect(scene.trickCounts.backflip).toBe(1);
  });
  test('a PERFECT landing itself refunds nothing', () => {
    const { scene } = landingScene({ fx: upgradeEffects({ canopy: 5 }) });
    scene.handleTricksAndLanding({ tricks: [], landing: perfect }, fsAt());
    expect(scene.sled.parachuteFuelMs).toBe(0);
  });
});

describe('METEOR (divebomb R5): a clean landing with divebomb held boosts as if 1 trick landed', () => {
  const boost = (ranks, l, nTricks, pad) => {
    const { scene } = landingScene({ fx: upgradeEffects(ranks), pad });
    const ev = scene.applyLandingBoost(l, 1, nTricks, fsAt(), false);
    return ev ? ev.amountPxS : 0;
  };
  const good = { ...perfect, quality: 'good' };
  test('good landing, no tricks: boost only with R5 AND divebomb held at touchdown', () => {
    expect(boost({ divebomb: 5 }, good, 0, { divebomb: true })).toBe(TUNING.boostBasePxS);
    expect(boost({ divebomb: 5 }, good, 0, { divebomb: false })).toBe(0);
    expect(boost({ divebomb: 5 }, good, 0, null)).toBe(0);
    expect(boost({ divebomb: 4 }, good, 0, { divebomb: true })).toBe(0);
  });
  test('perfect landing uses the 1-trick perfect boost; earned tricks are never reduced; sloppy gets nothing', () => {
    expect(boost({ divebomb: 5 }, perfect, 0, { divebomb: true })).toBe(Math.round(TUNING.boostBasePxS * TUNING.boostPerfectMul));
    expect(boost({ divebomb: 5 }, perfect, 3, { divebomb: true })).toBe(boost({ divebomb: 0 }, perfect, 3, { divebomb: true }));
    expect(boost({ divebomb: 5 }, { ...good, quality: 'sloppy' }, 0, { divebomb: true })).toBe(0);
  });
});

describe('DOUBLE HOP (hop R5): tuner exposes the impulse fraction only at R5', () => {
  test('doubleHopFrac is 0.65 at R5, 0 below', () => {
    const f = (hop) => new PhysicsTuner().getEffective({ upgradeEffects: upgradeEffects({ hop }), zones: [] }).doubleHopFrac;
    expect(f(5)).toBe(0.65);
    expect(f(4)).toBe(0);
  });
});

describe('Shard Magnet perks (rev 10): FLOW FEED, AFTERGLOW, LODESTONE', () => {
  const MAG = { kind: 'magnet', durationMs: 6000, pullRadiusPx: 96, pullPxS: 360 };
  const scene = (fx, extra = {}) => {
    const s = Object.create(RunScene.prototype);
    s.upgradeFx = fx; s.magnetMs = 0; s.magnetEff = null; s.magnetId = null; s.magnetsDrop = true;
    s.score = new ScoreManager(); s.collectedPowerups = new Set(); s.crashed = false; s._despawn = [];
    s.fx = { ring() {}, sparks() {} }; s.game = { events: { emit: jest.fn() } };
    s.content = { powerups: { shardMagnet: { id: 'shardMagnet', effect: MAG } } };
    return Object.assign(s, extra);
  };
  const flowing = () => { const sm = new ScoreManager(); sm.addTrick({ type: 'backflip', count: 1, rotationDeg: 360, airtimeMs: 600 }); sm.onLanding({ quality: 'perfect' }); return sm; };

  test('effect keys are neutral below R5 and set at R5', () => {
    expect(upgradeEffects({})).toMatchObject({ flowFeedMs: 0, afterglowMs: 0, lodestoneMs: 0 });
    expect(upgradeEffects({ magnetMagnitude: 4, magnetMeasure: 4, magnetMyriad: 4 })).toMatchObject({ flowFeedMs: 0, afterglowMs: 0, lodestoneMs: 0 });
    expect(upgradeEffects({ magnetMagnitude: 5 })).toMatchObject({ flowFeedMs: FLOW_FEED_MS, afterglowMs: 0, lodestoneMs: 0 });
    expect(upgradeEffects({ magnetMeasure: 5 })).toMatchObject({ flowFeedMs: 0, afterglowMs: AFTERGLOW_MS, lodestoneMs: 0 });
    expect(upgradeEffects({ magnetMyriad: 5 })).toMatchObject({ flowFeedMs: 0, afterglowMs: 0, lodestoneMs: LODESTONE_MS });
    expect([FLOW_FEED_MS, AFTERGLOW_MS, LODESTONE_MS]).toEqual([500, 150, 5000]);
  });

  test('FLOW FEED: a magnet shard adds 500 ms to a running flow timer; nothing at flow 1 or below R5', () => {
    const fx = upgradeEffects({ magnetMagnitude: 5 });
    const s = scene(fx, { magnetMs: 3000, magnetEff: MAG, score: flowing() });
    s.score.tick(3000);
    const before = s.score.flowRemainingMs;
    s.onMagnetShardCollected();
    expect(s.score.flowRemainingMs).toBe(before + 500);
    expect(s.score.getFlow()).toBeGreaterThan(1);
    const idle = scene(upgradeEffects({ magnetMagnitude: 4 }), { magnetMs: 3000, magnetEff: MAG, score: flowing() });
    idle.score.tick(3000);
    const idleBefore = idle.score.flowRemainingMs;
    idle.onMagnetShardCollected();
    expect(idle.score.flowRemainingMs).toBe(idleBefore);
    const flat = scene(fx, { magnetMs: 3000, magnetEff: MAG });
    flat.onMagnetShardCollected();
    expect(flat.score.flowRemainingMs).toBe(0);
  });

  test('AFTERGLOW: a magnet shard adds 150 ms, capped at the magnet full duration; neutral below R5', () => {
    const fx = upgradeEffects({ magnetMeasure: 5 });
    const full = scene(fx).magnetDurationFor(MAG);
    expect(full).toBe(8000);
    const s = scene(fx, { magnetMs: 1000, magnetEff: MAG });
    s.onMagnetShardCollected();
    expect(s.magnetMs).toBe(1150);
    const near = scene(fx, { magnetMs: full - 50, magnetEff: MAG });
    near.onMagnetShardCollected();
    expect(near.magnetMs).toBe(full);
    near.onMagnetShardCollected();
    expect(near.magnetMs).toBe(full);
    const r4 = scene(upgradeEffects({ magnetMeasure: 4 }), { magnetMs: 1000, magnetEff: MAG });
    r4.onMagnetShardCollected();
    expect(r4.magnetMs).toBe(1000);
  });

  test('the full-duration helper is exactly the timer onPowerUp sets, and onPowerUp grants it', () => {
    for (const ranks of [{}, { magnetMeasure: 3 }, { magnetMeasure: 5 }, { magnetMeasure: 40 }]) {
      const s = scene(upgradeEffects(ranks));
      s.onPowerUp({ def: { id: 'shardMagnet', effect: MAG }, spawn: { x: 0, y: 0 }, color: 1, key: '0:magnet' });
      expect(s.magnetMs).toBe(s.magnetDurationFor(MAG));
      expect(s.magnetMs).toBe(Math.round(6000 * upgradeEffects(ranks).magnetDurationMul));
      expect(s.magnetEff).toBe(MAG);
      expect(s.magnetId).toBe('shardMagnet');
    }
  });

  test('LODESTONE: grants a 5 s magnet with the Shard Magnet effect, only at R5 and only where magnets drop', () => {
    const on = scene(upgradeEffects({ magnetMyriad: 5 }));
    expect(on.grantLodestone()).toEqual({ id: 'shardMagnet', durationMs: LODESTONE_MS, charges: 0, granted: true });
    expect(on.magnetMs).toBe(5000);
    expect(on.magnetEff).toBe(MAG);
    expect(on.magnetId).toBe('shardMagnet');

    const below = scene(upgradeEffects({ magnetMyriad: 4 }));
    expect(below.grantLodestone()).toBeNull();
    expect(below.magnetMs).toBe(0);
    expect(below.magnetId).toBeNull();

    const noMagnets = scene(upgradeEffects({ magnetMyriad: 5 }), { magnetsDrop: false });
    expect(noMagnets.grantLodestone()).toBeNull();
    expect(noMagnets.magnetMs).toBe(0);
    expect(noMagnets.magnetEff).toBeNull();
  });

  test('LODESTONE is granted from exactly one place: run start in _create (never on a Gym/practice retry or restore)', () => {
    const src = fs.readFileSync(new URL('../../src/scenes/RunScene.js', import.meta.url), 'utf8');
    expect(src.split('this.grantLodestone(').length - 1).toBe(1);
    // the single call sits inside _create(): the last method header above it is _create
    const at = src.indexOf('this.grantLodestone(');
    const headers = [...src.slice(0, at).matchAll(/^  [A-Za-z_]+\(.*\) \{$/gm)].map((m) => m[0]);
    expect(headers[headers.length - 1]).toBe('  _create() {');
  });
});

