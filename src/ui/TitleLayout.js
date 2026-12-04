/**
 * OWNER: UI engineer. NO Phaser imports.
 * #494 final Title hierarchy: every rectangle of the Title screen, in screen px (480x270). Spec:
 * docs/ui/issue-494-title-hierarchy-final.md. Overlap/row-count tests: tests/src/title-layout.test.js.
 * The logo, jukebox and hint bands still come from MissionsLayout.TITLE_BANDS (they did not move).
 */
import { measureText, ellipsize } from './PixelFont.js';
import { TITLE_BANDS, rect, GLYPH_H } from './MissionsLayout.js';

export const TITLE_TAGLINE = 'RIDE IT. TEACH IT. LET IT RIDE FOR YOU.';
export const MAX_MENU_ROWS = 5;

const MENU_X = 8;
const MENU_Y = 170;
const MENU_W = 208;
const ROW_H = 16;
const INSET = 2;
const SCALE = 2;

export const TITLE_BAND = Object.freeze({
  logo: TITLE_BANDS.logo,
  jukebox: TITLE_BANDS.jukebox,
  hint: TITLE_BANDS.hint,
  tagline: rect(100, 96, 280, GLYPH_H),
  player: rect(90, 108, 300, GLYPH_H),
  /** PRESS START (2x, 16 px) plus the PLAY DEMO button (14 px) below it. Idle attract mode only. */
  attract: rect(170, 118, 140, 30),
  saveSpot: rect(MENU_X, 152, MENU_W, 16),
  card: rect(316, 120, 156, 130),
});

/** The empty column the rider, sun and grid read through: nothing but the attract overlay may enter it. */
export const CENTRE_COLUMN = Object.freeze(rect(216, 118, 100, 140));

/** Row ids in order. AI LAB only once unlocked. @param {{lab?:boolean}} [o] @returns {string[]} */
export function titleRowIds(o = {}) {
  return ['start', 'daily', ...(o.lab ? ['lab'] : []), 'shop', 'more'];
}

/** AI LAB shows after the first manual run, and only when the Lab scene exists in this build. */
export function labRowVisible({ runs = 0, labAvailable = false } = {}) {
  return !!labAvailable && Number(runs) >= 1;
}

/** Menu panel geometry for n rows (2x labels, 16 px pitch). */
export function titleMenuGeometry(count) {
  const rows = Math.max(0, Math.floor(count) || 0);
  const h = INSET * 2 + rows * ROW_H;
  return {
    x: MENU_X, y: MENU_Y, w: MENU_W, h, rowH: ROW_H, scale: SCALE, rows, inset: INSET,
    lastRowBottom: MENU_Y + INSET + rows * ROW_H,
    fits: rows <= MAX_MENU_ROWS && MENU_Y + h <= TITLE_BAND.hint.y - 4,
  };
}

/**
 * COMPACT Title (#496, phone landscape; chosen by useCompactLayout): the same rows in a TWO-column grid of 32 px cells
 * (column-major: START RUN / DAILY RUN [/ AI LAB] | SHOP / MORE), bottom-anchored above the hint line, with the save chips
 * (32 px) directly above it and the TODAY card untouched on the right. The status line under the logo stays as text but is
 * no longer a tap target (PROFILE is in MORE), and PLAY DEMO grows to 32 px. Spec: docs/ui/issue-496-phone-touch.md.
 * @param {{rows?:number, save?:'none'|'full'|'split'}} [o]
 */
export function compactTitleLayout({ rows = 4, save = 'none' } = {}) {
  const n = Math.max(1, Math.floor(rows) || 1);
  const rowsPerColumn = Math.ceil(n / 2);
  const colW = 128;
  const rowH = 32;
  const w = 2 * colW + 8;
  const h = INSET * 2 + rowsPerColumn * rowH;
  const bottom = TITLE_BAND.hint.y - 4;
  const y = bottom - h;
  const menu = { x: MENU_X, y, w, h, rowH, scale: SCALE, columns: 2, rowsPerColumn, colW, rows: n, inset: INSET, lastRowBottom: y + h };
  const chipY = y - 4 - 32;
  const full = rect(MENU_X, chipY, w, 32);
  const half = (w - 4) / 2;
  const chips = {
    full,
    left: save === 'split' ? rect(MENU_X, chipY, half, 32) : full,
    right: save === 'split' ? rect(MENU_X + half + 4, chipY, half, 32) : full,
    visible: save,
  };
  const A = TITLE_BAND.attract;
  return {
    menu, chips,
    // In compact attract mode the menu and the save chips are hidden (they would sit under PRESS START / PLAY DEMO).
    attract: { start: rect(A.x, A.y, A.w, 16), demo: rect(A.x, A.y + 20, A.w, 32), hides: ['menu', 'chips'] },
  };
}

/** Phone jukebox strip: the compact strip's x / w, 32 px tall, one tap target (JukeboxHUD touch mode). */
export const COMPACT_TITLE_JUKEBOX = Object.freeze({ x: TITLE_BAND.jukebox.x, y: TITLE_BAND.jukebox.y, w: TITLE_BAND.jukebox.w, h: 32 });

/**
 * Every tappable rect of the compact Title, screen px, for the >= 32 px / disjoint tests. The jukebox is one 32 px strip
 * that opens its player panel (JukeboxHUD touch mode, keys in JukeboxLayout.jukeboxTouchPanelLayout).
 * @param {ReturnType<typeof compactTitleLayout>} L @param {{attract?:boolean}} [o] @returns {Array<{name:string,rect:object}>}
 */
export function compactTitleTargets(L, { attract = false } = {}) {
  const out = [];
  out.push({ name: 'jukebox', rect: rect(COMPACT_TITLE_JUKEBOX.x, COMPACT_TITLE_JUKEBOX.y, COMPACT_TITLE_JUKEBOX.w, COMPACT_TITLE_JUKEBOX.h) });
  const m = L.menu;
  for (let i = 0; i < m.rows; i++) {
    out.push({ name: `row-${i}`, rect: rect(m.x + 4 + Math.floor(i / m.rowsPerColumn) * m.colW, m.y + m.inset + (i % m.rowsPerColumn) * m.rowH, m.colW, m.rowH) });
  }
  if (L.chips.visible === 'full') out.push({ name: 'save-chip', rect: L.chips.full });
  if (L.chips.visible === 'split') { out.push({ name: 'save-backup', rect: L.chips.left }); out.push({ name: 'save-clear', rect: L.chips.right }); }
  const card = todayCardLayout();
  out.push({ name: 'daily-zone', rect: card.dailyZone }, { name: 'missions-zone', rect: card.missionsZone });
  if (attract) out.push({ name: 'play-demo', rect: L.attract.demo });
  return out;
}

/** Text rects of each row's label (2x) and optional right-anchored 1x tag, mirroring MenuList offsets. */
export function titleMenuTextRects(items) {
  const g = titleMenuGeometry(items.length);
  const x = g.x + 4;
  const listW = g.w - 8;
  return items.map((it, i) => {
    const cy = g.y + g.inset + i * g.rowH + g.rowH / 2;
    const label = rect(x + 14, cy - (GLYPH_H * SCALE) / 2, measureText(it.label) * SCALE, GLYPH_H * SCALE);
    const sub = it.sub ? rect(x + listW - 8 - measureText(it.sub), cy - GLYPH_H / 2, measureText(it.sub), GLYPH_H) : null;
    return { label, sub, row: rect(g.x, g.y + g.inset + i * g.rowH, g.w, g.rowH) };
  });
}

/**
 * The save spot above START RUN: one full chip, or (incompatible old save) BACKUP SAVE + CLEAR OLD SAVE side by side.
 * @param {boolean} split @returns {{full:object,left:object,right:object}}
 */
export function titleSaveChips(split) {
  const s = TITLE_BAND.saveSpot;
  const half = (s.w - 4) / 2;
  return {
    full: s,
    left: split ? rect(s.x, s.y, half, s.h) : s,
    right: split ? rect(s.x + half + 4, s.y, half, s.h) : s,
  };
}

/** TODAY card line positions (card-local y) and rects (screen). */
export const TODAY = Object.freeze({
  pad: 8,
  head: 6, ruleName: 17, desc1: 37, desc2: 46, rule1: 57, next: 61, chase: 71, rule2: 83,
  missionsHead: 88, pips: 100, missionLine: 113,
  pipW: 14, pipH: 8, pipGap: 4,
});
export const TODAY_INNER_W = TITLE_BAND.card.w - TODAY.pad * 2;

/**
 * Card-length wording for the daily rules whose full DailyPatch description runs past the TODAY card's two lines at
 * TODAY_INNER_W (it was cut off mid-sentence). Presentation only: DailyPatch.js (a ruleset tripwire file) keeps the
 * full text, which the DAILY RUN screen still shows.
 */
export const TODAY_SHORT_DESC = Object.freeze({
  featherweight: 'GRAVITY -20%: FLOATY JUMPS, LOOSE GRIP.',
  airDancer: 'AIR CONTROL +50%, TUCK STEERING -25%.',
  turboTuck: 'TUCK +30% SPEED, FRICTION -20%, GRAVITY +10%.',
});
/** The TODAY card's description for a rule: the short form when there is one, else the rule's own description. */
export function todayCardDesc(rule) {
  if (!rule) return '';
  return TODAY_SHORT_DESC[rule.id] || String(rule.description || '');
}

/** Every drawn rect of the card in screen px. @returns {Object<string,{x:number,y:number,w:number,h:number}>} */
export function todayCardLayout() {
  const C = TITLE_BAND.card;
  const x = C.x + TODAY.pad;
  const w = TODAY_INNER_W;
  const line = (y, h = GLYPH_H) => rect(x, C.y + y, w, h);
  return {
    card: C,
    head: line(TODAY.head),
    ruleName: line(TODAY.ruleName, 16),
    desc1: line(TODAY.desc1),
    desc2: line(TODAY.desc2),
    rule1: line(TODAY.rule1, 1),
    next: line(TODAY.next),
    chase: line(TODAY.chase),
    rule2: line(TODAY.rule2, 1),
    missionsHead: line(TODAY.missionsHead),
    pips: rect(x, C.y + TODAY.pips, 3 * TODAY.pipW + 2 * TODAY.pipGap, TODAY.pipH),
    missionLine: line(TODAY.missionLine),
    /** Tap target for the mission reroll: head through mission line. */
    missionsZone: rect(C.x, C.y + TODAY.missionsHead - 2, C.w, TODAY.missionLine + GLYPH_H - TODAY.missionsHead + 4),
    /** Tap target for Daily: the card above the missions zone. */
    dailyZone: rect(C.x, C.y, C.w, TODAY.missionsHead - 2),
  };
}

/** One status line under the logo: `LV 7 TITLE  BEST 12,345 M`, ellipsized in real font px. */
export function playerLineText(level, title, bestM) {
  const bits = [`LV ${level}`];
  if (title) bits.push(String(title).toUpperCase());
  const left = bits.join(' ');
  const full = bestM ? `${left}  BEST ${bestM} M` : left;
  return ellipsize(full, TITLE_BAND.player.w);
}

/** Pip fill state per mission slot. @param {Array<{done?:boolean}>} rows @returns {boolean[]} always 3 long */
export function missionPips(rows) {
  const r = Array.isArray(rows) ? rows : [];
  return [0, 1, 2].map((i) => !!(r[i] && r[i].done));
}

export { measureText };
