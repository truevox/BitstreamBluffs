/**
 * Cosmetic pass #636 integration: a crash clears the landing grade stamp (PERFECT! / CLEAN / SLOPPY). The stamp's HUD slot
 * (y 44) sits inside CrashFx's "SIGNAL LOST" stamp band, so a crash right after a landing left CLEAN drawn over it.
 */
import { jest } from '@jest/globals';

const FakePhaser = {
  Scene: class {},
  Renderer: { WebGL: { Pipelines: { PostFXPipeline: class {} } } },
  GameObjects: { Container: class {}, Graphics: class {}, BitmapText: class {}, Zone: class {}, Image: class {}, Rectangle: class {}, Text: class {} },
  BlendModes: { ADD: 1 },
  Scenes: { Events: { UPDATE: 'update', SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
  Math: { Between: (a) => a, Clamp: (v, a, b) => Math.min(b, Math.max(a, v)) },
};
jest.unstable_mockModule('phaser', () => ({ default: FakePhaser }));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} } }));

const { UIScene } = await import('../../src/scenes/UIScene.js');

function hud() {
  const s = Object.create(UIScene.prototype);
  const stampC = { visible: true, setVisible(v) { this.visible = v; return this; } };
  Object.assign(s, {
    stampC, stampLay: { w: 40, h: 20 }, stampAt: 0,
    airText: { setAlpha() { return this; }, setText() { return this; } },
    comboInfo: { setText() {} },
    registry: { get: () => ({}) },
    _banner() {},
  });
  return s;
}

test('a crash hides the landing stamp', () => {
  const s = hud();
  s.onCrash({ cause: 'crash' });
  expect(s.stampC.visible).toBe(false);
  expect(s.stampLay).toBeNull();
});
