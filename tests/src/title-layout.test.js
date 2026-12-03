/** #494 final Title hierarchy: pairwise-disjoint bands, worst-case rows, MORE overlay. Spec: docs/ui/issue-494-title-hierarchy-final.md */
import { measureText, ellipsize } from '../../src/ui/PixelFont.js';
import { DailyPatch } from '../../src/systems/DailyPatch.js';
import { SCREEN, insideScreen, overlaps } from '../../src/ui/MissionsLayout.js';
import { TITLE_BAND, CENTRE_COLUMN, TITLE_TAGLINE, TODAY, TODAY_INNER_W, MAX_MENU_ROWS, titleRowIds, labRowVisible,
  titleMenuGeometry, titleMenuTextRects, titleSaveChips, todayCardLayout, playerLineText, missionPips } from '../../src/ui/TitleLayout.js';
import { moreLayout, moreItemIds, MORE_MAX_ROWS } from '../../src/ui/TitleMoreLayout.js';

const ROWS = { start: 'START RUN', daily: 'DAILY RUN', lab: 'AI LAB', shop: 'SHOP', more: 'MORE' };
const items = (ids) => ids.map((id) => ({ label: ROWS[id], sub: id === 'lab' ? 'NEW' : undefined }));

function pairwiseDisjoint(map) {
  const keys = Object.keys(map);
  const bad = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (overlaps(map[keys[i]], map[keys[j]])) bad.push([keys[i], keys[j]]);
  return bad;
}

describe('Title bands', () => {
  test('worst case: save present + Lab unlocked + split save chips; every band is on screen and pairwise disjoint', () => {
    const ids = titleRowIds({ lab: true });
    expect(ids).toEqual(['start', 'daily', 'lab', 'shop', 'more']);
    const geo = titleMenuGeometry(ids.length);
    expect(geo.fits).toBe(true);
    const chips = titleSaveChips(true);
    const bands = {
      logo: TITLE_BAND.logo, tagline: TITLE_BAND.tagline, player: TITLE_BAND.player, jukebox: TITLE_BAND.jukebox,
      backup: chips.left, clear: chips.right,
      menu: { x: geo.x, y: geo.y, w: geo.w, h: geo.h }, card: TITLE_BAND.card, hint: TITLE_BAND.hint,
    };
    for (const [k, b] of Object.entries(bands)) expect([k, insideScreen(b, SCREEN)]).toEqual([k, true]);
    expect(pairwiseDisjoint(bands)).toEqual([]);
    expect(geo.y).toBeGreaterThanOrEqual(chips.full.y + chips.full.h); // RESUME / BACKUP sit directly above START RUN
    expect(geo.y - (chips.full.y + chips.full.h)).toBeLessThanOrEqual(4);
  });
  test('the attract overlay is disjoint from every resident band and the card', () => {
    const geo = titleMenuGeometry(5);
    for (const b of [TITLE_BAND.logo, TITLE_BAND.tagline, TITLE_BAND.player, TITLE_BAND.saveSpot, TITLE_BAND.card, TITLE_BAND.hint, { x: geo.x, y: geo.y, w: geo.w, h: geo.h }]) {
      expect(overlaps(TITLE_BAND.attract, b)).toBe(false);
    }
  });
  test('the centre column is clear of everything but the attract overlay', () => {
    const geo = titleMenuGeometry(5);
    for (const b of [TITLE_BAND.logo, TITLE_BAND.tagline, TITLE_BAND.player, TITLE_BAND.saveSpot, TITLE_BAND.card, TITLE_BAND.hint, TITLE_BAND.jukebox,
      { x: geo.x, y: geo.y, w: geo.w, h: geo.h }]) expect(overlaps(CENTRE_COLUMN, b)).toBe(false);
    for (const r of Object.values(todayCardLayout())) expect(overlaps(CENTRE_COLUMN, r)).toBe(false);
  });
  test('row counts are computed: 4 and 5 rows fit, 6 does not', () => {
    expect(titleMenuGeometry(4).fits).toBe(true);
    expect(titleMenuGeometry(5).fits).toBe(true);
    expect(titleMenuGeometry(5).lastRowBottom).toBeLessThanOrEqual(TITLE_BAND.hint.y);
    expect(titleMenuGeometry(MAX_MENU_ROWS + 1).fits).toBe(false);
    expect(titleRowIds()).toEqual(['start', 'daily', 'shop', 'more']);
  });
  test('every row label stays clear of its NEW tag at 2x', () => {
    for (const r of titleMenuTextRects(items(titleRowIds({ lab: true })))) {
      expect(insideScreen(r.label)).toBe(true);
      if (r.sub) expect(overlaps(r.label, r.sub, 5)).toBe(false);
    }
  });
  test('save chips: halves are disjoint and fill the spot', () => {
    const c = titleSaveChips(true);
    expect(overlaps(c.left, c.right)).toBe(false);
    expect(c.left.x).toBe(TITLE_BAND.saveSpot.x);
    expect(c.right.x + c.right.w).toBe(TITLE_BAND.saveSpot.x + TITLE_BAND.saveSpot.w);
    for (const label of ['BACKUP SAVE', 'CLEAR OLD SAVE', 'CONFIRM ERASE', 'CHECK HELD SAVE', 'DOWNLOAD SAVE', 'R RESUME SAVE']) {
      expect(measureText(label) + 8).toBeLessThanOrEqual(c.left.w);
    }
  });
  test('the Lab row needs a first manual run and a Lab scene', () => {
    expect(labRowVisible({ runs: 0, labAvailable: true })).toBe(false);
    expect(labRowVisible({ runs: 1, labAvailable: false })).toBe(false);
    expect(labRowVisible({ runs: 1, labAvailable: true })).toBe(true);
  });
});

describe('TODAY card', () => {
  test('lines are pairwise disjoint (zones excluded) and inside the card, with the longest daily names', () => {
    const L = todayCardLayout();
    const { missionsZone, dailyZone, card, ...lines } = L;
    expect(pairwiseDisjoint(lines)).toEqual([]);
    for (const [k, r] of Object.entries(lines)) {
      expect(overlaps(r, card)).toBe(true);
      expect(r.x).toBeGreaterThanOrEqual(card.x);
      expect(r.x + r.w).toBeLessThanOrEqual(card.x + card.w);
      expect([k, r.y + r.h <= card.y + card.h]).toEqual([k, true]);
    }
    expect(overlaps(missionsZone, dailyZone)).toBe(false);
    for (const rule of DailyPatch.RULES) {
      const name = rule.name.toUpperCase();
      const w = measureText(name) * 2 <= TODAY_INNER_W ? measureText(name) * 2 : measureText(ellipsize(name, TODAY_INNER_W));
      expect(w).toBeLessThanOrEqual(TODAY_INNER_W);
    }
    expect(measureText('NEXT PATCH IN 23H 59M')).toBeLessThanOrEqual(TODAY_INNER_W);
    expect(TODAY.pipW * 3 + TODAY.pipGap * 2).toBeLessThanOrEqual(TODAY_INNER_W);
  });
  test('mission pips are always three', () => {
    expect(missionPips([])).toEqual([false, false, false]);
    expect(missionPips([{ done: true }, { done: false }])).toEqual([true, false, false]);
  });
});

describe('status line and tagline', () => {
  test('tagline and the longest player line fit their bands in real font px', () => {
    expect(measureText(TITLE_TAGLINE)).toBeLessThanOrEqual(TITLE_BAND.tagline.w);
    expect(TITLE_TAGLINE.length).toBeLessThanOrEqual(44);
    const long = playerLineText(99, 'A VERY LONG EQUIPPED PROFILE TITLE INDEED', '9,999,999');
    expect(measureText(long)).toBeLessThanOrEqual(TITLE_BAND.player.w);
  });
});

describe('MORE overlay', () => {
  test('worst case (7 rows) fits the screen with menu and BACK disjoint', () => {
    expect(moreItemIds().length).toBe(MORE_MAX_ROWS);
    const g = moreLayout(MORE_MAX_ROWS);
    expect(insideScreen(g.panel)).toBe(true);
    expect(overlaps(g.menu, g.back)).toBe(false);
    expect(g.menu.y + g.menu.h).toBeLessThanOrEqual(g.back.y);
    expect(g.menu.x + g.menu.w).toBeLessThanOrEqual(g.panel.w);
  });
  test('the widest MORE label plus its tag fit a 2x row', () => {
    const rowW = moreLayout(7).menu.w;
    for (const [label, sub] of [['ENTER SEED', 'GHOST LINK'], ['BAD PHYSICS', 'MUSEUM  NEW TAB'], ['LEADERBOARD', ''], ['HOW TO PLAY', 'H']]) {
      expect(14 + measureText(label) * 2 + 5 + measureText(sub) + 8).toBeLessThanOrEqual(rowW);
    }
  });
});
