/** #496 P9: compact phone layout selection (coarse pointer AND small viewport) and the portrait rotate gate. */
import { isCompactTouch, isPortraitTouch, useCompactLayout, COMPACT_MAX_SHORT_SIDE } from '../../src/ui/TouchProfile.js';
import { REG } from '../../src/constants.js';

const scene = (settings) => ({ game: { registry: { get: (k) => (k === REG.SETTINGS ? settings : undefined) } } });
const setWin = (o) => {
  Object.defineProperty(window, 'innerWidth', { value: o.w, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: o.h, configurable: true });
  window.matchMedia = (q) => ({ matches: q.includes('coarse') ? !!o.coarse : false });
};

describe('isCompactTouch (pure)', () => {
  test('phone landscape references are compact', () => {
    expect(isCompactTouch({ coarse: true, w: 667, h: 375 })).toBe(true);
    expect(isCompactTouch({ coarse: true, w: 932, h: 430 })).toBe(true);
    expect(isCompactTouch({ coarse: true, w: 844, h: 390 })).toBe(true);
  });
  test('a fine pointer is never compact, however small the window', () => {
    expect(isCompactTouch({ coarse: false, w: 667, h: 375 })).toBe(false);
    expect(isCompactTouch({ coarse: false, w: 400, h: 300 })).toBe(false);
  });
  test('tablets and Chromebooks are not compact even with touch', () => {
    expect(isCompactTouch({ coarse: true, w: 1024, h: 768 })).toBe(false);
    expect(isCompactTouch({ coarse: true, w: 1366, h: 768 })).toBe(false);
    expect(isCompactTouch({ coarse: true, w: 1280, h: 800 })).toBe(false);
  });
  test('the TOUCH BUTTONS = ON override counts as touch input but still needs a small viewport', () => {
    expect(isCompactTouch({ coarse: false, override: 'on', w: 667, h: 375 })).toBe(true);
    expect(isCompactTouch({ coarse: false, override: 'on', w: 1366, h: 768 })).toBe(false);
  });
  test('TOUCH BUTTONS = OFF beats a coarse pointer', () => {
    expect(isCompactTouch({ coarse: true, override: 'off', w: 667, h: 375 })).toBe(false);
  });
  test('the threshold is on the short CSS side so rotating does not change the answer', () => {
    expect(isCompactTouch({ coarse: true, w: 375, h: 667 })).toBe(true);
    expect(COMPACT_MAX_SHORT_SIDE).toBeLessThan(768);
  });
  test('unknown viewport (no window size) is not compact', () => {
    expect(isCompactTouch({ coarse: true, w: 0, h: 0 })).toBe(false);
  });
});

describe('isPortraitTouch (rotate gate)', () => {
  test('portrait phone shows the rotate screen; landscape and desktops do not', () => {
    expect(isPortraitTouch({ coarse: true, w: 375, h: 667 })).toBe(true);
    expect(isPortraitTouch({ coarse: true, w: 667, h: 375 })).toBe(false);
    expect(isPortraitTouch({ coarse: false, w: 375, h: 667 })).toBe(false);
    expect(isPortraitTouch({ coarse: false, w: 600, h: 900 })).toBe(false);
  });
  test('a portrait tablet is not squashed to a phone: it gets the rotate screen only when the short side is phone sized', () => {
    expect(isPortraitTouch({ coarse: true, w: 768, h: 1024 })).toBe(false);
  });
  test('the override ON does not conjure a rotate screen on a mouse desktop window', () => {
    expect(isPortraitTouch({ coarse: false, override: 'on', w: 400, h: 800 })).toBe(false);
  });
});

describe('useCompactLayout(scene)', () => {
  const real = { w: window.innerWidth, h: window.innerHeight, mm: window.matchMedia };
  afterEach(() => { setWin({ w: real.w, h: real.h }); window.matchMedia = real.mm; });
  test('reads the pointer media query, the window size and the TOUCH BUTTONS setting', () => {
    setWin({ coarse: true, w: 667, h: 375 });
    expect(useCompactLayout(scene({}))).toBe(true);
    expect(useCompactLayout(scene({ touchOverlay: 'off' }))).toBe(false);
    setWin({ coarse: false, w: 667, h: 375 });
    expect(useCompactLayout(scene({}))).toBe(false);
    expect(useCompactLayout(scene({ touchOverlay: 'on' }))).toBe(true);
  });
  test('a broken scene means not compact', () => {
    expect(useCompactLayout({})).toBe(false);
  });
});
