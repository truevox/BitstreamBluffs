/**
 * #496 P9: the COMPACT touch layouts (phone landscape, about 667x375 CSS px, 1.39 CSS px per native px).
 * Rules (DESIGN.md section 9): every tappable rect is at least 32 native px wide AND tall (about 44 CSS px), tappable
 * rects are pairwise disjoint, everything is on screen, and the desktop / default geometry did not move at all
 * (compared with tests/src/fixtures/desktop-layout-baseline.json, dumped from the pre-change modules).
 */
import fs from 'fs';
import { desktopLayoutSnapshot } from '../../tools/dump-layout-baseline.mjs';
import { fitMenuRow, MENU_SCROLLBAR_W } from '../../src/ui/MenuGeometry.js';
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
  test('row capacity is at least the desktop 8; the list is one full-width column with a 4-row window that scrolls', () => {
    const L = settingsLayout({ compact: true });
    expect(L.capacity).toBeGreaterThanOrEqual(8);
    expect(L.columns).toBeUndefined();
    expect(L.visibleRows).toBe(4);
    expect(L.visibleRows * L.rowH).toBe(L.list.h);
    expect(L.rowH).toBeGreaterThanOrEqual(MIN_TARGET);
    expect(L.scale).toBe(2);
    expect(L.list.y + L.list.h).toBeLessThanOrEqual(L.rule.y);
  });
  test('fitMenuRow: rows read at scale 2 where their words fit, step down to 1, and drop a sub that never fits', async () => {
    const { measureText } = await import('../../src/ui/PixelFont.js');
    const w = settingsLayout({ compact: true }).list.w;
    const gutter = MENU_SCROLLBAR_W + 2;
    expect(fitMenuRow({ label: 'MUSIC VOLUME', kind: 'slider' }, w, { gutter })).toMatchObject({ scale: 2, valueScale: 2, fits: true });
    expect(fitMenuRow({ label: 'SCREEN SHAKE', kind: 'choice', options: [{ label: 'ON' }, { label: 'OFF' }] }, w, { gutter })).toMatchObject({ scale: 2, valueScale: 2 });
    expect(fitMenuRow({ label: 'ABOUT / CREDITS', sub: 'v2.33.0' }, w, { gutter })).toMatchObject({ scale: 2, valueScale: 2, sub: 'v2.33.0' });
    // too long at 2/2: steps down rather than overlapping
    const long = { label: 'COLORBLIND PALETTE', kind: 'choice', options: [{ label: 'DEUTERANOPIA' }, { label: 'OFF' }] };
    const f = fitMenuRow(long, w, { gutter });
    expect(f.fits).toBe(true);
    expect(14 + measureText(long.label) * f.scale + 6 + measureText('← DEUTERANOPIA →') * f.valueScale + 8 + gutter).toBeLessThanOrEqual(w);
    // a sub that cannot fit at all is dropped, the label kept
    const huge = fitMenuRow({ label: 'X', sub: 'W'.repeat(120) }, w, { gutter });
    expect(huge.sub).toBeUndefined();
    expect(huge.scale).toBe(2);
    expect(fitMenuRow({ label: 'X' }, w, { max: 1 })).toMatchObject({ scale: 1, valueScale: 1 });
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

// ------------------------------------------------------------------------------------------------ Title + MORE
const { SCREEN, overlaps } = await import('../../src/ui/MissionsLayout.js');
const TLm = await import('../../src/ui/TitleLayout.js');
const MLm = await import('../../src/ui/TitleMoreLayout.js');
const { measureText } = await import('../../src/ui/PixelFont.js');

describe('Title compact layout', () => {
  const LABELS = { start: 'START RUN', daily: 'DAILY RUN', lab: 'AI LAB', shop: 'SHOP', more: 'MORE' };
  for (const lab of [false, true]) for (const save of ['none', 'full', 'split']) {
    test(`targets >= 32 px, disjoint, on screen, clear of the logo / card / hint (lab=${lab}, save=${save})`, () => {
      const ids = TLm.titleRowIds({ lab });
      const L = TLm.compactTitleLayout({ rows: ids.length, save });
      const targets = TLm.compactTitleTargets(L);
      expect(targets.length).toBeGreaterThanOrEqual(ids.length + 2);
      expectTargets(targets, SCREEN);
      // the menu panel and chips stay clear of everything else that is drawn
      const panel = { x: L.menu.x, y: L.menu.y, w: L.menu.w, h: L.menu.h };
      for (const [name, b] of Object.entries({ logo: TLm.TITLE_BAND.logo, tagline: TLm.TITLE_BAND.tagline, player: TLm.TITLE_BAND.player, jukebox: TLm.TITLE_BAND.jukebox, card: TLm.TITLE_BAND.card, hint: TLm.TITLE_BAND.hint })) {
        expect([name, overlaps(panel, b)]).toEqual([name, false]);
        for (const c of [L.chips.full, L.chips.left, L.chips.right]) if (c && save !== 'none') expect([name, overlaps(c, b)]).toEqual([name, false]);
      }
      if (save !== 'none') {
        expect(overlaps(L.chips.full, panel)).toBe(false);
        expect(L.chips.left.y + L.chips.left.h).toBeLessThanOrEqual(panel.y);
        expect(panel.y - (L.chips.full.y + L.chips.full.h)).toBeLessThanOrEqual(4);
      }
    });
  }
  test('every row label at scale 2 fits its column cell, clear of the NEW tag', () => {
    const ids = TLm.titleRowIds({ lab: true });
    const L = TLm.compactTitleLayout({ rows: ids.length, save: 'none' });
    expect(L.menu.scale).toBe(2);
    ids.forEach((id) => {
      const labelRight = 14 + measureText(LABELS[id]) * 2;
      expect(labelRight + 8).toBeLessThanOrEqual(L.menu.colW);
    });
    expect(14 + measureText('AI LAB') * 2 + 5).toBeLessThanOrEqual(L.menu.colW - 8 - measureText('NEW'));
  });
  test('column-major cells: every row in the list has a cell and the grid holds them all', () => {
    for (const n of [4, 5]) {
      const L = TLm.compactTitleLayout({ rows: n });
      expect(L.menu.columns).toBe(2);
      expect(L.menu.columns * L.menu.rowsPerColumn).toBeGreaterThanOrEqual(n);
      expect(L.menu.h).toBe(L.menu.inset * 2 + L.menu.rowsPerColumn * L.menu.rowH);
      expect(L.menu.rowH).toBeGreaterThanOrEqual(32);
      expect(L.menu.y + L.menu.h).toBeLessThanOrEqual(TLm.TITLE_BAND.hint.y);
    }
  });
  test('the attract overlay has a PLAY DEMO button of >= 32 px, clear of the card and the logo', () => {
    const L = TLm.compactTitleLayout({ rows: 4 });
    expect(L.attract.demo.h).toBeGreaterThanOrEqual(32);
    expect(L.attract.demo.w).toBeGreaterThanOrEqual(32);
    for (const b of [TLm.TITLE_BAND.card, TLm.TITLE_BAND.logo, TLm.TITLE_BAND.tagline, TLm.TITLE_BAND.player, TLm.TITLE_BAND.hint]) expect(overlaps(L.attract.demo, b)).toBe(false);
    expect(overlaps(L.attract.demo, L.attract.start)).toBe(false);
    expect(SCREEN.h).toBeGreaterThan(L.attract.demo.y + L.attract.demo.h);
  });
  test('attract overlay vs the compact menu and save chips: every overlap is covered by the hides list (they vanish in attract)', () => {
    for (const rows of [4, 5]) for (const save of ['none', 'full', 'split']) {
      const L = TLm.compactTitleLayout({ rows, save });
      const panel = { x: L.menu.x, y: L.menu.y, w: L.menu.w, h: L.menu.h };
      for (const part of [L.attract.start, L.attract.demo]) {
        if (overlaps(part, panel)) expect(L.attract.hides).toContain('menu');
        if (save !== 'none' && overlaps(part, L.chips.full)) expect(L.attract.hides).toContain('chips');
      }
    }
    expect(TLm.compactTitleLayout({ rows: 5, save: 'full' }).attract.hides).toEqual(['menu', 'chips']);
  });
  test('the status line is not a tap target in compact (PROFILE lives in MORE); the card zones are the only extra targets', () => {
    const names = TLm.compactTitleTargets(TLm.compactTitleLayout({ rows: 4, save: 'none' })).map((t) => t.name);
    expect(names).not.toContain('player');
    expect(names).toEqual(expect.arrayContaining(['daily-zone', 'missions-zone']));
  });
});

describe('Title MORE compact layout', () => {
  test('two columns of 32 px rows, a 32 px BACK, all disjoint and on screen', () => {
    for (const n of [3, 7]) {
      const g = MLm.moreLayout(n, { compact: true });
      expect(g.columns).toBe(2);
      expect(g.rowH).toBeGreaterThanOrEqual(32);
      expect(g.scale).toBe(2);
      const colW = g.menu.w / g.columns;
      const cells = [];
      for (let i = 0; i < n; i++) cells.push({ name: `row-${i}`, rect: { x: g.menu.x + Math.floor(i / g.rowsPerColumn) * colW, y: g.menu.y + (i % g.rowsPerColumn) * g.rowH, w: colW, h: g.rowH } });
      cells.push({ name: 'back', rect: g.back });
      expectTargets(cells, g.panel.w ? { w: g.panel.w, h: g.panel.h } : SCREEN);
      expect(g.panel.y).toBeGreaterThanOrEqual(0);
      expect(g.panel.y + g.panel.h).toBeLessThanOrEqual(SCREEN.h);
      expect(g.panel.x + g.panel.w).toBeLessThanOrEqual(SCREEN.w);
    }
  });
  test('desktop moreLayout ignores the option object', () => {
    expect(MLm.moreLayout(7)).toEqual(MLm.moreLayout(7, {}));
    expect(MLm.moreLayout(7).columns).toBeUndefined();
  });
  test('sub-labels are fitted: hotkey letters drop, long tags shorten, nothing overruns its cell', () => {
    const g = MLm.moreLayout(7, { compact: true });
    const colW = g.menu.w / g.columns;
    const items = [['ENTER SEED', 'GHOST LINK'], ['LEADERBOARD', undefined], ['PROFILE', undefined], ['POSTCARD', 'O'], ['HOW TO PLAY', 'H'], ['SETTINGS', undefined], ['BAD PHYSICS', 'MUSEUM  NEW TAB']];
    for (const [label, sub] of items) {
      const fitted = MLm.fitMoreSub(label, sub, colW);
      if (sub && sub.length === 1) expect(fitted).toBeUndefined();
      if (fitted) expect(14 + measureText(label) * g.scale + 8 + measureText(fitted) + 8).toBeLessThanOrEqual(colW);
    }
    expect(MLm.fitMoreSub('BAD PHYSICS', 'MUSEUM  NEW TAB', colW)).toBe('NEW TAB');
  });
});

// ------------------------------------------------------------------------------------------------ Game Over
const GOm = await import('../../src/ui/GameOverLayout.js');

describe('Game Over compact layout', () => {
  test('header: the worst-case cause line clears the jukebox, a 3-line toast and the panels (QA: jukebox covered the cause)', () => {
    const C = GOm.compactGameOverLayout();
    const LONG = 'ERASED BY THE BSOD AT 12,345 M ON SKY JELLYFISH MOUNTAIN, AFTER A VERY LONG FALL INTO THE VOID';
    for (const cause of ['ERASED BY THE BSOD AT 75 M', 'SPIKED BY A CACTUS AT 9,999 M', LONG]) {
      const h = GOm.headerLayout({ headline: 'RUN ENDED', cause, context: 'DAILY PRACTICE  RULE NAME  EVENT NAME CLEAR', causeY: C.CAUSE_Y, contextY: C.CONTEXT_Y, headlineY: C.HEADLINE_Y });
      const named = [
        { name: 'headline', rect: h.headline }, { name: 'cause', rect: h.cause }, { name: 'context', rect: h.context },
        { name: 'toast', rect: GOm.toastRect(3) }, { name: 'jukebox', rect: C.JUKEBOX },
        { name: 'left-panel', rect: GOm.rect(C.LEFT_PANEL.x, C.LEFT_PANEL.y, C.LEFT_PANEL.w, C.LEFT_PANEL.h) },
        { name: 'right-panel', rect: GOm.rect(C.RIGHT_PANEL.x, C.RIGHT_PANEL.y, C.RIGHT_PANEL.w, C.RIGHT_PANEL.h) },
        ...Object.entries(C.toggles).map(([k, r]) => ({ name: `toggle-${k}`, rect: r })),
      ];
      const pairs = disjoint(named).filter((p) => p !== 'left-panel x right-panel' && p !== 'toast x jukebox');
      expect(pairs).toEqual([]);
    }
  });

  const states = [
    ['summary', { tab: 'summary' }], ['details', { tab: 'details' }], ['entry', { entry: true }],
    ['no board toggle (daily draft)', { board: false }], ['tools open, all nine', { toolsOpen: true, tools: 9 }], ['tools open, three', { toolsOpen: true, tools: 3 }],
    ['tools open, one', { toolsOpen: true, tools: 1 }], ['jukebox player open', { jukeboxOpen: true }],
  ];
  test.each(states)('every target >= 32 native px, disjoint, on screen (%s)', (name, s) => {
    expectTargets(GOm.compactTargets(s), SCREEN);
  });
  test('the stacked bands (header, panels, toggle row, primary row, XP, hint) do not overlap each other', () => {
    const C = GOm.compactGameOverLayout();
    const H = GOm.headerLayout({ headline: 'RUN ENDED', cause: 'ERASED BY THE BSOD AT 63 M', context: 'DAILY PRACTICE  RULE NAME  EVENT NAME CLEAR' });
    const hl = { x: H.headline.x, y: C.HEADLINE_Y, w: H.headline.w, h: H.headline.h };
    const cause = { x: H.cause.x, y: C.CAUSE_Y, w: H.cause.w, h: H.cause.h };
    const ctx = { x: H.context.x, y: C.CONTEXT_Y, w: H.context.w, h: H.context.h };
    const named = [
      { name: 'headline', rect: hl }, { name: 'cause', rect: cause }, { name: 'context', rect: ctx },
      { name: 'left-panel', rect: C.LEFT_PANEL }, { name: 'right-panel', rect: C.RIGHT_PANEL },
      ...GOm.compactTargets({ tab: 'summary' }), { name: 'xp-band', rect: C.XP.band }, { name: 'hint', rect: C.HINT },
    ];
    expect(disjoint(named)).toEqual([]);
    for (const n of named) expect([n.name, GOm.insideScreen(n.rect)]).toEqual([n.name, true]);
    // reading order: top to bottom
    expect(ctx.y + ctx.h).toBeLessThanOrEqual(C.LEFT_PANEL.y);
    expect(C.LEFT_PANEL.y + C.LEFT_PANEL.h).toBeLessThanOrEqual(C.toggles.report.y);
    expect(C.toggles.report.y + C.toggles.report.h).toBeLessThanOrEqual(C.PRIMARY.retry.y);
    expect(C.PRIMARY.retry.y + C.PRIMARY.retry.h).toBeLessThanOrEqual(C.XP.band.y);
    expect(C.XP.band.y + C.XP.band.h).toBeLessThanOrEqual(C.HINT.y);
  });
  test('RETRY stays dominant (widest) and its scale-2 label fits', () => {
    const C = GOm.compactGameOverLayout();
    expect(C.PRIMARY.retry.w).toBeGreaterThan(C.PRIMARY.newSeed.w);
    expect(C.PRIMARY.retry.w).toBeGreaterThan(C.PRIMARY.title.w);
    expect(measureText('SAVE + RETRY') * GOm.RETRY_LABEL_SCALE + 8).toBeLessThanOrEqual(C.PRIMARY.retry.w);
    expect(C.PRIMARY.retry.h).toBeGreaterThanOrEqual(16 + 8);
  });
  test('panel-local contents keep their default geometry, only the panels moved up', () => {
    const C = GOm.compactGameOverLayout();
    expect(C.LEFT_PANEL.x).toBe(GOm.LEFT_PANEL.x);
    expect(C.LEFT_PANEL.h).toBe(GOm.LEFT_PANEL.h);
    expect(C.LEFT_PANEL.y).toBeLessThan(GOm.LEFT_PANEL.y);
    expect(C.OFFER).toBeNull();
  });
  test('the default profile object is the existing constants, untouched', () => {
    const D = GOm.defaultGameOverLayout();
    expect(D.PRIMARY).toBe(GOm.PRIMARY);
    expect(D.XP).toBe(GOm.XP);
    expect(D.LEFT_PANEL).toBe(GOm.LEFT_PANEL);
    expect(D.HEADLINE_Y).toBe(GOm.HEADLINE_Y);
    expect(GOm.gameOverLayoutFor(false).HINT).toBe(GOm.HINT);
  });
  test('the tools overlay holds up to nine buttons, packed, on screen, with a 32 px BACK', () => {
    for (let n = 1; n <= GOm.COMPACT_TOOLS_MAX; n++) {
      const T = GOm.compactToolsLayout(n);
      expect(T.cells).toHaveLength(n);
      expectTargets([...T.cells.map((rect, i) => ({ name: `c${i}`, rect })), { name: 'back', rect: T.back }], SCREEN);
      for (const c of T.cells) expect(overlaps(c, T.titleBand)).toBe(false);
      expect(T.back.y + T.back.h).toBeLessThanOrEqual(T.panel.y + T.panel.h);
      expect(GOm.insideScreen(T.panel)).toBe(true);
    }
    // every real tool label fits its cell at scale 1
    const T = GOm.compactToolsLayout(9);
    for (const label of ['H POSTCARD', 'M NEW BEST', 'G GHOSTS', 'L LOCAL RANKS', 'C CRASH COACH', 'T TAKEOVER', 'COPY SEED', 'R REPORT', 'B SHOP']) expect(measureText(label) + 8).toBeLessThanOrEqual(T.cellW);
  });
  test('compact initials entry: 32 px slots and +/- buttons, SAVE 96x32, fits the entry body and the panel floor', () => {
    const E = GOm.compactInitialsLayout(3);
    const all = [{ name: 'down', rect: E.down }, ...E.slots.map((rect, i) => ({ name: `slot${i}`, rect })), { name: 'up', rect: E.up }, { name: 'save', rect: E.save }];
    expectTargets(all, { w: GOm.LEDGER.entry.w, h: GOm.LEDGER.entry.h });
    expect(E.height).toBeLessThanOrEqual(GOm.LEDGER.entry.h);
    const C = GOm.compactGameOverLayout();
    expect(C.RIGHT_PANEL.y + GOm.LEDGER.entry.y + E.height).toBeLessThanOrEqual(C.RIGHT_PANEL.y + GOm.PANEL_FLOOR);
  });
});

// ------------------------------------------------------------------------------------------------ Jukebox (phone)
const JLm = await import('../../src/ui/JukeboxLayout.js');

describe('Jukebox phone layout (one 32 px strip, player panel with 52x32 keys)', () => {
  test('the player panel keys are >= 32 px, disjoint, inside the panel and below its title tab', () => {
    const L = JLm.jukeboxTouchPanelLayout();
    expectTargets(L.keys.map((k) => ({ name: k.id, rect: k })), { x: 0, y: 0, w: L.panel.w, h: L.panel.h });
    for (const k of L.keys) expect(k.y).toBeGreaterThanOrEqual(L.next.y + 9 + 4);
  });
  test('every key label fits its key at scale 2 (glyph keys, BACK)', () => {
    const L = JLm.jukeboxTouchPanelLayout();
    for (const label of ['<<', '▶', 'II', '>>', 'BACK']) expect(measureText(label) * 2 + 4).toBeLessThanOrEqual(L.keys[0].w);
  });
  test('the strip is one 32 px target on both screens', () => {
    expect(GOm.COMPACT_JUKEBOX.h).toBe(32);
    expect(TLm.COMPACT_TITLE_JUKEBOX.h).toBe(32);
    expect(GOm.COMPACT_JUKEBOX.y + GOm.COMPACT_JUKEBOX.h).toBeLessThanOrEqual(GOm.compactGameOverLayout().CAUSE_Y);
  });
});

// ------------------------------------------------------------------------------------------------ View phone footer
const Vm = await import('../../src/ui/View.js');

describe('View phone footer (compactBack): 96x32 BACK, panel stays on screen', () => {
  // the opted-in views' desktop sizes: ghosts (compact h), local ranks, montage, coach, takeover, profile, shop, titles, achievements
  const views = [[352, 244, null], [432, 232, null], [464, 258, 6], [456, 248, null], [360, 176, null], [416, 240, 22], [416, 236, 22], [300, 200, 40], [432, 244, 13]];
  test.each(views)('w %i h %i: BACK >= 32 px, inside the panel, panel inside the screen', (w, h, y0) => {
    const y = y0 === null ? undefined : y0;
    const F = Vm.viewFrame({ w, h, y, compact: true });
    expect(F.back.w).toBeGreaterThanOrEqual(32);
    expect(F.back.h).toBeGreaterThanOrEqual(32);
    expect(F.back.x + F.back.w).toBeLessThanOrEqual(w - 4);
    expect(F.back.y + F.back.h).toBeLessThanOrEqual(F.h - 4);
    expect(F.y).toBeGreaterThanOrEqual(2);
    expect(F.y + F.h).toBeLessThanOrEqual(270 - 2);
    expect(F.h).toBeGreaterThanOrEqual(h); // never shrinks the content area
  });
  test('a centred view stays centred on its grown height (the ghost-link smoke waits on this)', () => {
    for (const h of [180, 200, 244, 250]) {
      const F = Vm.viewFrame({ w: 400, h, compact: true });
      expect(F.y).toBe(Math.round((270 - F.h) / 2));
    }
  });
  test('desktop frame is the classic 68x16 BACK at h - 22, unchanged', () => {
    expect(Vm.viewFrame({ w: 400, h: 200, compact: false }).back).toEqual({ x: 324, y: 178, w: 68, h: 16 });
  });
});

describe('#496 phone: archive search box and the Achievements list', () => {
  test('archive search: entry and APPLY / CLEAR / BACK are >= 32 px, disjoint, inside the panel; the panel sits in the top half (clear of the on-screen keyboard)', async () => {
    const { archiveSearchLayout } = await import('../../src/ui/ShopLayout.js');
    const S = archiveSearchLayout({ compact: true });
    const P = S.panel;
    const local = { x: S.entry.x - P.x, y: S.entry.y - P.y, w: S.entry.w, h: S.entry.h };
    expectTargets([{ name: 'entry', rect: local }, ...S.buttons.map((rect, i) => ({ name: `btn${i}`, rect }))], P);
    expect(P.y + P.h).toBeLessThanOrEqual(GAME_HEIGHT / 2 + 4);
    expect(S.scale).toBe(2);
    for (const y of S.hints) expect(y + 8).toBeLessThanOrEqual(local.y);
    // desktop keeps its original geometry
    expect(archiveSearchLayout()).toMatchObject({ panel: { x: 55, y: 75, w: 370, h: 118 }, entry: { x: 72, y: 126, w: 336, h: 20 }, scale: 1 });
  });
  test('Achievements: the phone list (5 x 32 px rows) and its description lines end above the phone footer', async () => {
    const { ACH_COMPACT, ACH_PANEL, achievementsListRows } = await import('../../src/ui/AchievementsLayout.js');
    const Vm = await import('../../src/ui/View.js');
    const F = Vm.viewFrame({ w: ACH_PANEL.w, h: ACH_PANEL.h, y: 13, compact: true });
    const C = ACH_COMPACT;
    expect(C.rowH).toBeGreaterThanOrEqual(MIN_TARGET);
    const listBottom = C.list.y + C.visibleRows * C.rowH;
    expect(listBottom).toBeLessThanOrEqual(C.desc.y);
    expect(C.desc.y + C.desc.lines * 10).toBeLessThanOrEqual(F.back.y);
    expect(C.list.x + C.list.w).toBeLessThanOrEqual(F.w - 4);
    // the whole visible catalogue is in one list: a heading per group, every row with its progress
    const rows = achievementsListRows({ profile: { achievements: {} } });
    expect(rows.filter((r) => r.kind === 'header').length).toBeGreaterThan(0);
    for (const r of rows.filter((x) => x.kind === 'row')) expect(r.sub).toMatch(/^[\d.]+\/[\d.]+$/);
  });
});

describe('TODAY card: every daily rule and event fits its two description lines', () => {
  test('no description is cut off (DailyPatch rules via todayCardDesc, and every event goal)', async () => {
    const { DailyPatch } = await import('../../src/systems/DailyPatch.js');
    const { dailyEventForDateKey } = await import('../../src/systems/DailyEvents.js');
    const { wrapText } = await import('../../src/ui/PixelFont.js');
    const lines = (t) => wrapText(String(t).toUpperCase(), TLm.TODAY_INNER_W, 99).split('\n').length;
    for (const r of DailyPatch.RULES) expect(lines(TLm.todayCardDesc(r))).toBeLessThanOrEqual(2);
    for (let d = 0; d < 400; d++) {
      const e = dailyEventForDateKey(new Date(Date.UTC(2026, 0, 1) + d * 864e5).toISOString().slice(0, 10));
      if (e) expect(lines(e.goal)).toBeLessThanOrEqual(2);
    }
  });
});
