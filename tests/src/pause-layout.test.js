// P3 (#635): Pause geometry lives in PauseLayout; every band is disjoint and on screen for every menu variant,
// and the restart / quit confirm dialog fits inside the panel with disjoint bands.
import { describe, expect, test } from '@jest/globals';
import { pauseLayout, confirmLayout, pauseMenuCount, PAUSE_PANEL } from '../../src/ui/PauseLayout.js';
import { rectsOverlap } from '../../src/ui/SettingsLayout.js';
import { GAME_WIDTH, GAME_HEIGHT } from '../../src/constants.js';

const inside = (r, w, h) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
const disjoint = (rects) => { for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (rectsOverlap(rects[i], rects[j])) return [i, j]; return null; };
const variants = [];
for (const gym of [false, true]) for (const canSuspend of [false, true]) for (const canRollback of [false, true]) variants.push({ gym, canSuspend, canRollback });

describe('pauseLayout', () => {
  test.each(variants)('bands are pairwise disjoint and inside the panel %j', (v) => {
    const L = pauseLayout(v);
    expect(disjoint(L.bands)).toBeNull();
    for (const b of L.bands) expect(inside(b, L.panel.w, L.panel.h - 4)).toBe(true); // 4 px inner border hairline
  });
  test.each(variants)('panel and the hint row are on screen %j', (v) => {
    const L = pauseLayout(v);
    expect(L.panel.x).toBe(PAUSE_PANEL.x);
    expect(L.panel.x + L.panel.w).toBeLessThanOrEqual(GAME_WIDTH);
    expect(L.panel.y).toBeGreaterThanOrEqual(24); // clear of the PAUSED header
    expect(L.hint.y + 9).toBeLessThanOrEqual(GAME_HEIGHT);
    expect(L.hint.y).toBeGreaterThanOrEqual(L.panel.y + L.panel.h);
  });
  test('menu row counts match the real menu', () => {
    expect(pauseMenuCount({ gym: true })).toBe(4); // RESUME RESTART SETTINGS QUIT
    expect(pauseMenuCount({})).toBe(7); // + LEADERBOARD EXPORT IMPORT
    expect(pauseMenuCount({ canSuspend: true, canRollback: true })).toBe(9);
  });
  test('the worst case menu (9 rows) still ends above the notice strip', () => {
    const L = pauseLayout({ canSuspend: true, canRollback: true });
    expect(L.menu.y + L.menu.h).toBeLessThanOrEqual(L.notice.y);
  });
  test('status strips are present only for their feature', () => {
    expect(pauseLayout({}).suspendStatus).toBeNull();
    expect(pauseLayout({}).rollbackStatus).toBeNull();
    expect(pauseLayout({ canSuspend: true }).suspendStatus).not.toBeNull();
    expect(pauseLayout({ canRollback: true }).rollbackStatus).not.toBeNull();
  });
});

describe('confirmLayout', () => {
  test.each(variants.flatMap((v) => [false, true].map((touch) => ({ ...v, touch }))))('fits inside the panel with disjoint bands %j', (v) => {
    const P = pauseLayout(v);
    const D = confirmLayout({ panelW: P.panel.w, panelH: P.panel.h, touch: v.touch });
    expect(disjoint(D.bands)).toBeNull();
    expect(inside(D.frame, P.panel.w, P.panel.h - 4)).toBe(true);
    expect(D.frame.y).toBeGreaterThanOrEqual(20); // below the panel's title tab
    for (const b of D.bands) expect(inside(b, P.panel.w, P.panel.h)).toBe(true);
    for (const b of D.bands) expect(b.x >= D.frame.x && b.x + b.w <= D.frame.x + D.frame.w && b.y >= D.frame.y && b.y + b.h <= D.frame.y + D.frame.h).toBe(true);
    expect(D.bodyLines).toBeGreaterThanOrEqual(4);
  });
  test('touch buttons are at least 24 px tall, desktop 16', () => {
    const P = pauseLayout({});
    expect(confirmLayout({ panelW: P.panel.w, panelH: P.panel.h, touch: true }).buttons[0].h).toBeGreaterThanOrEqual(24);
    expect(confirmLayout({ panelW: P.panel.w, panelH: P.panel.h }).buttons[0].h).toBeGreaterThanOrEqual(16);
  });
  test('two buttons share the row without overlapping', () => {
    const D = confirmLayout({ panelW: 420, panelH: 180 });
    expect(D.buttons).toHaveLength(2);
    expect(rectsOverlap(D.buttons[0], D.buttons[1])).toBe(false);
  });
});
