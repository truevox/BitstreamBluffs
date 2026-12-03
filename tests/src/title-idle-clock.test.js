/**
 * A slow cold boot must not drop the Title into attract (or skip its logo intro) on the first frame. In create() the scene
 * clock has not ticked yet (time.now is 0, or a stale value after a restart) while update() is handed page time, so a boot
 * slower than ATTRACT_MS used to look idle at once: the first key only woke the cabinet. The idle clock and the logo timers
 * now start from the game loop's clock, the same clock update() runs on.
 */
import { jest } from '@jest/globals';

jest.unstable_mockModule('phaser', () => ({ default: { Scene: class {}, GameObjects: new Proxy({}, { get: () => class {} }) } }));
jest.unstable_mockModule('../../src/data/index.js', () => ({ content: {}, loadContent: () => ({}) }));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} }, GLITCH_PIPELINE_KEY: 'g', patternFromId: () => 0 }));

const { TitleScene, ATTRACT_MS } = await import('../../src/scenes/TitleScene.js');

const BOOT_MS = ATTRACT_MS + 5000; // page time when the Title first runs on a slow boot
const slowBootTitle = () => Object.assign(Object.create(TitleScene.prototype), {
  time: { now: 0 }, game: { loop: { time: BOOT_MS }, registry: { get: () => null } }, registry: { get: () => null },
  attract: false, view: null, starting: false, _enterAttract: jest.fn(),
  input: { once() {}, keyboard: null, gamepad: null }, logoWords: [{}],
});

test('the idle clock starts at page time, so a slow boot is not idle on its first frame', () => {
  const t = slowBootTitle();
  t._resetIdleClock();
  t._updateAttract(BOOT_MS + 16, false);
  expect(t._enterAttract).not.toHaveBeenCalled();
  t._updateAttract(BOOT_MS + ATTRACT_MS + 17, false);
  expect(t._enterAttract).toHaveBeenCalledTimes(1);
});

test('the logo intro and first reboot are scheduled from page time', () => {
  const t = slowBootTitle();
  t._initLogoFx();
  expect(t.rebootAt).toBeGreaterThanOrEqual(BOOT_MS + 14000);
  if (t.logoIntro.on) expect(t.logoIntro.startAt).toBe(BOOT_MS + 260);
});
