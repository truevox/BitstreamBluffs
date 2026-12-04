/**
 * #494 MORE: every row opens its screen. POSTCARD, HOW TO PLAY and BAD PHYSICS reused openers that refuse while a view
 * is open, and MORE itself is that view when a row fires, so the three rows did nothing.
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
jest.unstable_mockModule('../../src/data/index.js', () => ({ content: {}, loadContent: () => ({}) }));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} }, GLITCH_PIPELINE_KEY: 'g', patternFromId: () => 0 }));
// The screens themselves are out of scope here: a stub records that the opener got past its guard.
const opened = [];
jest.unstable_mockModule('../../src/ui/HowToPlayView.js', () => ({ HowToPlayView: class { constructor() { opened.push('help'); } } }));
jest.unstable_mockModule('../../src/ui/PostcardOpenView.js', () => ({
  POSTCARD_CHIP: Object.freeze({ x: 226, y: 222, w: 80, h: 14 }),
  PostcardOpenView: class { constructor() { opened.push('postcard'); } },
}));

const { TitleScene } = await import('../../src/scenes/TitleScene.js');

/** A Title with MORE open and a MORE row just selected (sel() sets _pendingFromMore before calling the opener). */
const fromMore = () => (opened.length = 0, Object.assign(Object.create(TitleScene.prototype), {
  starting: false, attract: false, view: { more: true }, _pendingFromMore: true,
  _openView: jest.fn(), sound: null, registry: { get: () => null },
}));

test.each(['_openHelp', '_openPostcard'])('%s opens its screen from a MORE row', (fn) => {
  const t = fromMore();
  t[fn](true);
  expect(t._openView).toHaveBeenCalledTimes(1);
});

test('BAD PHYSICS opens the Museum tab from a MORE row and leaves no stale MORE origin', () => {
  const t = fromMore();
  const open = jest.spyOn(window, 'open').mockImplementation(() => ({}));
  try { t._openMuseum(true); expect(open).toHaveBeenCalledTimes(1); } finally { open.mockRestore(); }
  expect(t._pendingFromMore).toBe(false);
});

test.each(['_openHelp', '_openPostcard', '_openMuseum'])('%s still refuses over another view (no MORE row)', (fn) => {
  const t = fromMore();
  t._pendingFromMore = false;
  const open = jest.spyOn(window, 'open').mockImplementation(() => ({}));
  try { t[fn](false); expect(open).not.toHaveBeenCalled(); } finally { open.mockRestore(); }
  expect(t._openView).not.toHaveBeenCalled();
  expect(opened).toEqual([]);
});

test('BAD PHYSICS never navigates the game tab, even when window.open returns null (noopener)', () => {
  const t = fromMore();
  const open = jest.spyOn(window, 'open').mockImplementation(() => null);
  const href = window.location.href;
  try { t._openMuseum(true); expect(open).toHaveBeenCalledTimes(1); } finally { open.mockRestore(); }
  expect(window.location.href).toBe(href);
  // jsdom cannot really navigate, so also pin the source: no location fallback in the opener.
  expect(t._openMuseum.toString()).not.toMatch(/location\.(assign|replace|href\s*=)/);
});
