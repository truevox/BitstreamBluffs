/** #496 P9: the "rotate your device" screen. Layout is pure (logical canvas px); the DOM mount is checked in jsdom. */
import { rotateLayout, ROTATE_TITLE, ROTATE_BODY, ROTATE_W, ROTATE_H, rotateFrame, rotateScale, installRotateScreen } from '../../src/ui/RotateScreen.js';
import { measureText, hasGlyph, wrapText } from '../../src/ui/PixelFont.js';
import { overlaps } from '../../src/ui/MissionsLayout.js';

const inside = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= ROTATE_W && r.y + r.h <= ROTATE_H;

describe('rotate screen layout', () => {
  const L = rotateLayout();
  test('every rect is inside the logical canvas and they are pairwise disjoint', () => {
    const rects = Object.entries(L.rects);
    for (const [k, r] of rects) expect([k, inside(r)]).toEqual([k, true]);
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect([rects[i][0], rects[j][0], overlaps(rects[i][1], rects[j][1])]).toEqual([rects[i][0], rects[j][0], false]);
  });
  test('all text uses PixelFont glyphs, upper case, and fits its rect at its integer scale', () => {
    for (const t of L.texts) {
      expect(Number.isInteger(t.scale) && t.scale >= 1).toBe(true);
      for (const ch of t.text) expect([ch, ch === ' ' || hasGlyph(ch)]).toEqual([ch, true]);
      expect(t.text).toBe(t.text.toUpperCase());
      expect(measureText(t.text) * t.scale).toBeLessThanOrEqual(ROTATE_W);
      expect(inside({ x: t.x, y: t.y, w: measureText(t.text) * t.scale, h: 8 * t.scale })).toBe(true);
    }
    expect(ROTATE_TITLE.join(' ')).toMatch(/ROTATE/);
    expect(wrapText(ROTATE_BODY, ROTATE_W, 9).split('\n').length).toBe(L.texts.filter((t) => t.role === 'body').length);
  });
  test('the headline is decision text: scale 2 or more', () => {
    for (const t of L.texts.filter((x) => x.role === 'title')) expect(t.scale).toBeGreaterThanOrEqual(2);
  });
  test('the whole logical canvas fits a 375x667 portrait phone at an integer scale', () => {
    const s = rotateScale(375, 667);
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBeGreaterThanOrEqual(2);
    expect(ROTATE_W * s).toBeLessThanOrEqual(375);
    expect(ROTATE_H * s).toBeLessThanOrEqual(667);
    expect(rotateScale(320, 480)).toBeGreaterThanOrEqual(1);
  });
});

describe('rotate frames', () => {
  test('reduce motion is one static frame with every part lit; otherwise it steps through the three parts', () => {
    expect(rotateFrame(0, true)).toEqual(rotateFrame(5000, true));
    expect(rotateFrame(0, true)).toEqual({ portrait: true, arrow: true, landscape: true });
    const seen = new Set([0, 700, 1400, 2100].map((t) => JSON.stringify(rotateFrame(t, false))));
    expect(seen.size).toBeGreaterThanOrEqual(3);
  });
});

describe('installRotateScreen', () => {
  const mm = window.matchMedia;
  const setWin = (w, h, coarse) => {
    Object.defineProperty(window, 'innerWidth', { value: w, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });
    window.matchMedia = (q) => ({ matches: q.includes('coarse') ? coarse : false, addEventListener() {}, removeEventListener() {} });
  };
  const fakeGame = () => ({ registry: { get: () => ({ palette: 'default', reduceMotion: 'off' }) }, events: { on() {}, off() {}, once() {} } });
  afterEach(() => { document.body.innerHTML = ''; window.matchMedia = mm; });
  test('shows over a portrait phone and hides in landscape; a mouse window is never blocked', () => {
    setWin(375, 667, true);
    const h = installRotateScreen(fakeGame(), { win: window, doc: document });
    const el = document.getElementById('bb-rotate-screen');
    expect(el).not.toBeNull();
    expect(el.hidden).toBe(false);
    expect(el.getAttribute('role')).toBe('alert');
    setWin(667, 375, true); h.update();
    expect(el.hidden).toBe(true);
    setWin(375, 667, false); h.update();
    expect(el.hidden).toBe(true);
    h.destroy();
    expect(document.getElementById('bb-rotate-screen')).toBeNull();
  });
});
