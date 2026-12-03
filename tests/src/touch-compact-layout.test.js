/**
 * #496 P9: the COMPACT touch layouts (phone landscape, about 667x375 CSS px, 1.39 CSS px per native px).
 * Rules (DESIGN.md section 9): every tappable rect is at least 32 native px wide AND tall (about 44 CSS px), tappable
 * rects are pairwise disjoint, everything is on screen, and the desktop / default geometry did not move at all
 * (compared with tests/src/fixtures/desktop-layout-baseline.json, dumped from the pre-change modules).
 */
import fs from 'fs';
import { desktopLayoutSnapshot } from '../../tools/dump-layout-baseline.mjs';
import { settingsLayout, settingsTabs, dialogLayout, remapLayout, aboutLayout, privacyLayout, settingsCompactTargets, rectsOverlap } from '../../src/ui/SettingsLayout.js';
import { GAME_HEIGHT } from '../../src/constants.js';

export const MIN_TARGET = 32;
const big = (r) => r.w >= MIN_TARGET && r.h >= MIN_TARGET;
const inside = (r, w, h) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
function disjoint(named) {
  const bad = [];
  for (let i = 0; i < named.length; i++) for (let j = i + 1; j < named.length; j++) if (rectsOverlap(named[i].rect, named[j].rect)) bad.push(`${named[i].name} x ${named[j].name}`);
  return bad;
}
/** @param {Array<{name:string,rect:object}>} targets @param {{w:number,h:number}} bounds */
export function expectTargets(targets, bounds, skip = []) {
  const small = targets.filter((t) => !skip.includes(t.name) && !big(t.rect)).map((t) => `${t.name} ${t.rect.w}x${t.rect.h}`);
  expect(small).toEqual([]);
  expect(disjoint(targets)).toEqual([]);
  expect(targets.filter((t) => !inside(t.rect, bounds.w, bounds.h)).map((t) => t.name)).toEqual([]);
}

describe('desktop / default geometry is byte-identical to the pre-change baseline', () => {
  test('Title, MORE, Game Over, Settings (desktop + roomy touch) did not move', () => {
    const baseline = JSON.parse(fs.readFileSync(new URL('./fixtures/desktop-layout-baseline.json', import.meta.url), 'utf8'));
    const now = JSON.parse(JSON.stringify(desktopLayoutSnapshot()));
    expect(now).toEqual(baseline);
  });
});

describe('Settings compact profile', () => {
  for (const dev of [false, true]) {
    test(`tabs, rows, DONE and the version zone are >= 32 native px, disjoint, in the panel (dev=${dev})`, () => {
      const L = settingsLayout({ compact: true, tabs: settingsTabs(dev) });
      expect(L.compact).toBe(true);
      expect(L.panel.h).toBeLessThanOrEqual(GAME_HEIGHT);
      expect(L.panel.y + L.panel.h).toBeLessThanOrEqual(GAME_HEIGHT);
      expectTargets(settingsCompactTargets(L), L.panel);
    });
  }
  test('row capacity is at least the desktop 8 and the list is two columns', () => {
    const L = settingsLayout({ compact: true });
    expect(L.capacity).toBeGreaterThanOrEqual(8);
    expect(L.columns).toBe(2);
    expect(L.rowsPerColumn * L.rowH).toBe(L.list.h);
    expect(L.rowH).toBeGreaterThanOrEqual(MIN_TARGET);
    expect(L.list.y + L.list.h).toBeLessThanOrEqual(L.rule.y);
  });
  test('the bands stay pairwise disjoint', () => {
    const L = settingsLayout({ compact: true, tabs: settingsTabs(true) });
    for (let i = 0; i < L.bands.length; i++) for (let j = i + 1; j < L.bands.length; j++) expect([i, j, rectsOverlap(L.bands[i], L.bands[j])]).toEqual([i, j, false]);
  });
  test('confirm dialog buttons are >= 32 px and the frame fits the compact panel', () => {
    const S = settingsLayout({ compact: true });
    for (const n of [2, 3]) {
      const D = dialogLayout({ compact: true, buttons: n });
      expectTargets(D.buttons.map((rect, i) => ({ name: `btn${i}`, rect })), S.panel);
      expect(inside(D.frame, S.panel.w, S.panel.h)).toBe(true);
      expect(D.body.h).toBeGreaterThan(40);
      for (let i = 0; i < D.bands.length; i++) for (let j = i + 1; j < D.bands.length; j++) expect(rectsOverlap(D.bands[i], D.bands[j])).toBe(false);
    }
  });
  test('remap, about and privacy sub-screens: buttons >= 32 px, bands disjoint, on screen', () => {
    const R = remapLayout({ compact: true });
    expectTargets([{ name: 'back', rect: R.back }, { name: 'reset', rect: R.reset }, { name: 'list', rect: R.list }], R.panel);
    expect(R.rowH).toBeGreaterThanOrEqual(MIN_TARGET);
    expect(R.columns * R.rowsPerColumn).toBeGreaterThanOrEqual(11);
    const A = aboutLayout({ compact: true });
    expectTargets([{ name: 'back', rect: A.back }, { name: 'privacy', rect: A.privacyBtn }, { name: 'link', rect: A.link }], A.panel);
    const P = privacyLayout({ compact: true });
    expectTargets([{ name: 'back', rect: P.back }], P.panel);
    for (const l of [R, A, P]) {
      expect(l.panel.y + l.panel.h).toBeLessThanOrEqual(GAME_HEIGHT);
      for (let i = 0; i < l.bands.length; i++) for (let j = i + 1; j < l.bands.length; j++) expect(rectsOverlap(l.bands[i], l.bands[j])).toBe(false);
    }
  });
});
