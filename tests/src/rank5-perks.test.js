import { jest } from '@jest/globals';
import { SCORING } from '../../src/constants.js';
import { PhysicsTuner } from '../../src/systems/PhysicsTuner.js';
import { ScoreManager } from '../../src/systems/ScoreManager.js';
import { resolveLanding } from '../../src/systems/BiomeEffects.js';
import { upgradeEffects } from '../../src/systems/PermanentUpgrades.js';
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
  scene._zoneScoreMulAt = () => 1;
  scene.applySpringRebound = jest.fn();
  return { scene, events };
}
const fsAt = () => ({ x: 0, y: 0, timeMs: 1000, vx: 300, vy: 0 });
const perfect = { quality: 'perfect', angleDeg: 0, impactSpeedPxS: 100, airtimeMs: 700 };

describe('THERMAL (canopy R5): a PERFECT landing refunds 30% canopy fuel exactly once', () => {
  test('direct landing path (handleTricksAndLanding) refunds once', () => {
    const { scene } = landingScene({ fx: upgradeEffects({ canopy: 5 }) });
    scene.handleTricksAndLanding({ tricks: [], landing: perfect }, fsAt());
    expect(scene.sled.parachuteFuelMs).toBe(300);
    expect(scene._landings).toBe(1);
  });
  test('physical-touchdown ledger path refunds once, and its commit does not refund again', () => {
    const { scene } = landingScene({ fx: upgradeEffects({ canopy: 5 }) });
    scene.tricks = { update: () => ({ tricks: [], landing: perfect, airtimeMs: 700 }) };
    const ledger = { entries: [], combo: null, airTricks: 0 };
    scene.settlePhysicalTouchdown(fsAt(), ledger);
    expect(scene.sled.parachuteFuelMs).toBe(300);
    scene.commitTouchdownLedger(ledger, true);
    expect(scene.sled.parachuteFuelMs).toBe(300);
    expect(scene._landings).toBe(1);
  });
  test('never above full, never on good / sloppy / short-AirBrake touchdowns, never below R5', () => {
    const near = landingScene({ fx: upgradeEffects({ canopy: 5 }), fuel: 900 });
    near.scene.handleTricksAndLanding({ tricks: [], landing: perfect }, fsAt());
    expect(near.scene.sled.parachuteFuelMs).toBe(1000);
    for (const l of [{ ...perfect, quality: 'good' }, { ...perfect, quality: 'sloppy' }, { ...perfect, shortAirBrakeTouchdown: true }]) {
      const { scene } = landingScene({ fx: upgradeEffects({ canopy: 5 }) });
      scene.handleTricksAndLanding({ tricks: [], landing: l }, fsAt());
      expect(scene.sled.parachuteFuelMs).toBe(0);
    }
    const r4 = landingScene({ fx: upgradeEffects({ canopy: 4 }) });
    r4.scene.handleTricksAndLanding({ tricks: [], landing: perfect }, fsAt());
    expect(r4.scene.sled.parachuteFuelMs).toBe(0);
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
