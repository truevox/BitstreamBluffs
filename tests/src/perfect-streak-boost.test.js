import { jest } from '@jest/globals';
import { TUNING } from '../../src/systems/PhysicsTuner.js';
import { ScoreManager } from '../../src/systems/ScoreManager.js';
import { EVT } from '../../src/events.js';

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

function stubScene() {
  const scene = Object.create(RunScene.prototype);
  scene.sled = { speed: 300, vx: 300, vy: 0, addForwardSpeed: jest.fn(), wobble: jest.fn(), boostMs: 0 };
  scene.fx = { ring() {}, sparks() {} };
  scene.palette = { amber: 1, lime: 2, cyan: 3 };
  scene.upgradeFx = null;
  scene.runTimeMs = 0;
  scene._zoomKick = 0;
  scene.shake = () => {};
  scene.emitIf = () => {};
  return scene;
}
const fs = { x: 0, y: 0 };

describe('perfect streak landing boost', () => {
  test('the perfect multiplier grows 0.1 per extra streak link and caps at 2.0', () => {
    const amt = (streak) => {
      const s = stubScene();
      s.applyLandingBoost({ quality: 'perfect' }, 1.25, 1, fs, false, streak);
      return s.sled.addForwardSpeed.mock.calls[0][0];
    };
    const base = TUNING.boostBasePxS * 1.25;
    expect(amt(1)).toBeCloseTo(base * TUNING.boostPerfectMul, 6);
    expect(amt(3)).toBeCloseTo(base * (TUNING.boostPerfectMul + 0.2), 6);
    expect(amt(99)).toBeCloseTo(base * 2, 6);
    expect(amt(0)).toBeCloseTo(base * TUNING.boostPerfectMul, 6);
  });

  test('good landings ignore the streak', () => {
    const s = stubScene();
    s.applyLandingBoost({ quality: 'good' }, 1.25, 1, fs, false, 5);
    expect(s.sled.addForwardSpeed.mock.calls[0][0]).toBeCloseTo(TUNING.boostBasePxS * 1.25, 6);
  });

  test('perfect landings hold the hit-stop at 80 ms from streak 3', () => {
    expect(TUNING.hitStopStreakMs).toBe(80);
    expect(TUNING.hitStopLandingMs).toBe(45);
  });

  test('_nextPerfectStreak mirrors ScoreManager.onLanding', () => {
    const scene = stubScene();
    scene.score = new ScoreManager();
    expect(scene._nextPerfectStreak(2, 'perfect', ['backflip'])).toBe(3);
    expect(scene._nextPerfectStreak(2, 'perfect', [])).toBe(2);
    expect(scene._nextPerfectStreak(2, 'perfect', ['airBrake'])).toBe(2);
    expect(scene._nextPerfectStreak(2, 'good', ['backflip'])).toBe(0);
  });
});

describe('STYLE SHIELD grant', () => {
  const mk = () => {
    const scene = stubScene();
    scene.shieldCharges = 0;
    scene.shieldSources = [];
    scene.game = { events: { emit: jest.fn() } };
    return scene;
  };

  test('grants one charge from source styleShield, never stacks, emits the chip event', () => {
    const scene = mk();
    scene.grantStyleShield(fs);
    expect(scene.shieldCharges).toBe(1);
    expect(scene.shieldSources).toEqual(['styleShield']);
    expect(scene.game.events.emit).toHaveBeenCalledWith(EVT.POWERUP_COLLECTED, { id: 'styleShield', durationMs: 0, charges: 1 });
    expect(scene.game.events.emit).toHaveBeenCalledWith(EVT.STYLE_SHIELD, expect.objectContaining({ charges: 1 }));
    scene.grantStyleShield(fs);
    expect(scene.shieldCharges).toBe(1);
  });

  test('a held Hashed Backup does not block the style shield, and a spent one can be re-earned', () => {
    const scene = mk();
    scene.shieldCharges = 1;
    scene.shieldSources = ['hashedBackup'];
    scene.grantStyleShield(fs);
    expect(scene.shieldCharges).toBe(2);
    scene.shieldCharges = 1;
    scene.shieldSources = ['hashedBackup'];
    scene.grantStyleShield(fs);
    expect(scene.shieldSources).toEqual(['hashedBackup', 'styleShield']);
  });
});
