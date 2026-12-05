import { settingsLayout, settingsTabs, dialogLayout, remapLayout, aboutLayout, privacyLayout, rectsOverlap, ROW_CAPACITY } from '../../src/ui/SettingsLayout.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../../src/constants.js';
import { privacyLines, PRIVACY_BLOCKS, createUnlockCounter, PRIVACY_SUMMARY, TAGLINE } from '../../src/ui/AboutText.js';
import { measureText, hasGlyph } from '../../src/ui/PixelFont.js';

const inside = (r, w, h) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
const disjoint = (rects) => { for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (rectsOverlap(rects[i], rects[j])) return [i, j]; return null; };

describe.each([[false], [true]])('settings layout (touch=%s)', (touch) => {
  for (const dev of [false, true]) {
    test(`bands are pairwise disjoint and inside the panel (dev=${dev})`, () => {
      const L = settingsLayout({ touch, tabs: settingsTabs(dev) });
      expect(disjoint(L.bands)).toBeNull();
      for (const b of L.bands) expect(inside(b, L.panel.w, L.panel.h)).toBe(true);
      expect(L.panel.y).toBeGreaterThanOrEqual(0);
      expect(L.panel.y + L.panel.h).toBeLessThanOrEqual(GAME_HEIGHT);
      expect(L.panel.w).toBeLessThanOrEqual(GAME_WIDTH);
    });
    test(`tab labels fit their tabs (dev=${dev})`, () => {
      const L = settingsLayout({ touch, tabs: settingsTabs(dev) });
      for (const t of L.tabs) expect(measureText(t.label)).toBeLessThanOrEqual(t.w - 8);
      expect(L.tabs.at(-1).x + L.tabs.at(-1).w).toBeLessThanOrEqual(L.tabBar.x + L.tabBar.w);
    });
  }
  test('worst-case row count: capacity rows fit above the rule, one more would not', () => {
    const L = settingsLayout({ touch });
    expect(L.capacity).toBe(touch ? ROW_CAPACITY.touch : ROW_CAPACITY.desktop);
    expect(L.list.y + L.capacity * L.rowH).toBeLessThanOrEqual(L.rule.y);
    expect(L.list.y + (L.capacity + 1) * L.rowH).toBeGreaterThan(L.rule.y);
  });
  test('desktop pitch is 16 and touch rows are at least 24 native px', () => {
    const L = settingsLayout({ touch });
    expect(L.rowH).toBe(touch ? 26 : 16);
  });
  test('dialog, remap, about and privacy bands are disjoint and on screen', () => {
    for (const n of [2, 3]) { const D = dialogLayout({ touch, buttons: n }); expect(disjoint(D.bands)).toBeNull(); expect(D.body.h).toBeGreaterThan(20); }
    for (const l of [remapLayout({ touch }), aboutLayout({ touch }), privacyLayout({ touch })]) {
      expect(disjoint(l.bands)).toBeNull();
      for (const b of l.bands) expect(inside(b, l.panel.w, l.panel.h)).toBe(true);
      expect(l.panel.y + l.panel.h).toBeLessThanOrEqual(GAME_HEIGHT);
    }
  });
});

test('dialog fits inside the settings panel', () => {
  for (const touch of [false, true]) {
    const S = settingsLayout({ touch });
    const D = dialogLayout({ touch, buttons: 3 });
    expect(inside(D.frame, S.panel.w, S.panel.h)).toBe(true);
  }
});

describe('About and privacy text', () => {
  test('privacy page fits its body in both profiles and uses supported glyphs', () => {
    for (const touch of [false, true]) {
      const P = privacyLayout({ touch });
      expect(privacyLines(P.body.w)).toHaveLength(privacyLines(P.body.w).length);
      expect(privacyLines(P.body.w).length * 10).toBeLessThanOrEqual(P.body.h);
    }
    for (const b of PRIVACY_BLOCKS) for (const ch of b.h + b.t + PRIVACY_SUMMARY + TAGLINE) expect([ch, ch === ' ' || hasGlyph(ch)]).toEqual([ch, true]);
  });
  test('seven quick presses unlock; a slow gap restarts the count', () => {
    let t = 0; let fired = 0;
    const c = createUnlockCounter({ now: () => t, onUnlock: () => { fired++; } });
    for (let i = 0; i < 6; i++) { t += 100; c.press(); }
    expect(fired).toBe(0);
    t += 5000; c.press(); // too slow: restarts at 1
    for (let i = 0; i < 5; i++) { t += 100; c.press(); }
    expect(fired).toBe(0);
    t += 100; expect(c.press()).toBe(true);
    expect(fired).toBe(1);
  });
});
