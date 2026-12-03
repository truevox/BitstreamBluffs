/**
 * OWNER: UI engineer. NO Phaser imports.
 *
 * Every rectangle of the Settings screen and its sub-screens (tab bar, row list, description strip, footer, the
 * confirm dialog, KEYBOARD REMAP, ABOUT, PRIVACY). SettingsView and friends only draw what this returns, so a Jest
 * test can prove the bands are pairwise disjoint and that the worst-case tab still fits (tests/src/settings-layout.test.js).
 *
 * Three profiles, chosen by input (never by canvas size, DESIGN.md section 9):
 *   desktop: 16 px row pitch, 8 rows of capacity, three-line description.
 *   touch:   26 px row pitch (about 36 CSS px on the 667x375 phone reference), 6 rows, two-line description,
 *            taller tabs and buttons. The row count per tab is capped so the touch list never scrolls.
 *   compact: (#496) phone landscape: every tappable rect is at least 32 native px (about 44 CSS px). Tabs and DONE
 *            are 32 tall, the list is TWO columns of 4 rows at a 32 px pitch (8 rows of capacity, no scrolling),
 *            the prev/next tab marks are dropped (the tabs span the bar), and DONE is a scale-2 decision button.
 *
 * Coordinates are panel-local (the panel's top-left is 0,0 and its title tab fills y 0..15, see Panel.js).
 */
import { measureText } from './PixelFont.js';
import { GAME_HEIGHT } from '../constants.js';

/** Tabs in order. DEVELOPER is appended only in developer mode (see settingsTabs). */
export const SETTINGS_TABS = Object.freeze([
  { id: 'game', label: 'GAME' },
  { id: 'video', label: 'VIDEO' },
  { id: 'audio', label: 'AUDIO' },
  { id: 'controls', label: 'CONTROLS' },
  { id: 'access', label: 'ACCESSIBILITY' },
  { id: 'data', label: 'DATA' },
]);
export const DEVELOPER_TAB = Object.freeze({ id: 'dev', label: 'DEVELOPER' });

/** @param {boolean} dev @returns {Array<{id:string,label:string}>} */
export function settingsTabs(dev) {
  return dev ? [...SETTINGS_TABS, DEVELOPER_TAB] : [...SETTINGS_TABS];
}

export const SETTINGS_W = 448;
/** The most rows any tab may hold (desktop / touch). Tests assert every tab stays within the profile's capacity. */
export const ROW_CAPACITY = Object.freeze({ desktop: 8, touch: 6 });

const PROFILE = Object.freeze({
  desktop: { rowH: 16, cap: ROW_CAPACITY.desktop, tabH: 14, descLines: 3, backH: 16, backW: 68, tabPad: 6 },
  touch: { rowH: 26, cap: ROW_CAPACITY.touch, tabH: 20, descLines: 2, backH: 24, backW: 84, tabPad: 6 },
  compact: { rowH: 32, cap: 8, tabH: 32, descLines: 2, backH: 32, backW: 96, tabPad: 6, columns: 2, rowsPerColumn: 4 },
});
/** The smallest tappable rect (native px) the compact profile allows: 32 native is about 44 CSS px on a 667x375 phone. */
export const COMPACT_MIN_TARGET = 32;
const TITLE_TAB_H = 15;
const TAB_Y = 18;
const GAP = 2;
const LINE_H = 9;

/** @typedef {{x:number,y:number,w:number,h:number}} Rect */

/**
 * @param {{touch?:boolean, tabs?:Array<{id:string,label:string}>}} [o]
 * @returns {{touch:boolean, panel:{w:number,h:number,y:number}, rowH:number, capacity:number,
 *   tabBar:Rect, prev:Rect, next:Rect, tabs:Array<{id:string,label:string}&Rect>,
 *   list:Rect, rule:{x:number,y:number,w:number}, desc:Rect, descLines:number, version:Rect, back:Rect,
 *   bands:Rect[]}}
 */
export function settingsLayout(o = {}) {
  const compact = o.compact === true;
  const touch = o.touch === true || compact;
  const p = PROFILE[compact ? 'compact' : touch ? 'touch' : 'desktop'];
  const tabs = o.tabs || settingsTabs(false);
  const markW = compact ? 0 : 16;
  const edge = compact ? 8 : 8 + markW + 2;
  const tabBar = { x: edge, y: TAB_Y, w: SETTINGS_W - 2 * edge, h: p.tabH };
  const prev = compact ? null : { x: 8, y: TAB_Y, w: markW, h: p.tabH };
  const next = compact ? null : { x: SETTINGS_W - 8 - markW, y: TAB_Y, w: markW, h: p.tabH };
  // Tabs keep their natural width; spare room is shared evenly so the bar always spans the same run.
  const natural = tabs.map((t) => measureText(t.label) + 2 * p.tabPad);
  const spare = Math.max(0, tabBar.w - natural.reduce((a, b) => a + b, 0) - GAP * (tabs.length - 1));
  const extra = Math.floor(spare / tabs.length);
  let cx = tabBar.x;
  const tabRects = tabs.map((t, i) => {
    const w = natural[i] + extra;
    const r = { id: t.id, label: t.label, x: cx, y: TAB_Y, w, h: p.tabH };
    cx += w + GAP;
    return r;
  });
  const listY = TAB_Y + p.tabH + 4;
  const list = { x: 8, y: listY, w: SETTINGS_W - 16, h: (p.rowsPerColumn || p.cap) * p.rowH };
  const rule = { x: 8, y: list.y + list.h + 3, w: SETTINGS_W - 16 };
  const desc = { x: 8, y: rule.y + 3, w: SETTINGS_W - 16, h: p.descLines * LINE_H + 2 };
  const footY = desc.y + desc.h + 4;
  const back = { x: SETTINGS_W - 8 - p.backW, y: footY, w: p.backW, h: p.backH };
  const version = { x: 8, y: footY, w: 150, h: p.backH };
  const h = footY + p.backH + 6;
  const bands = [prev, next, ...tabRects, list, { x: rule.x, y: rule.y, w: rule.w, h: 1 }, desc, version, back].filter(Boolean);
  return {
    touch, panel: { w: SETTINGS_W, h, y: Math.max(2, Math.round((GAME_HEIGHT - h) / 2)) },
    rowH: p.rowH, capacity: p.cap, tabBar, prev, next, tabs: tabRects, list, rule, desc, descLines: p.descLines,
    version, back, bands,
    ...(compact ? { compact: true, columns: p.columns, rowsPerColumn: p.rowsPerColumn } : {}),
  };
}

/**
 * Every tappable rect of the main Settings screen in a layout (panel-local), for the >= 32 px and disjoint tests:
 * each tab, each list cell (one per row slot), DONE, and the hidden developer-unlock zone over the version label.
 * @param {ReturnType<typeof settingsLayout>} L @returns {Array<{name:string,rect:Rect}>}
 */
export function settingsCompactTargets(L) {
  const out = [];
  if (L.prev) out.push({ name: 'prev', rect: L.prev });
  if (L.next) out.push({ name: 'next', rect: L.next });
  L.tabs.forEach((t) => out.push({ name: `tab-${t.id}`, rect: { x: t.x, y: t.y, w: t.w, h: t.h } }));
  const cols = L.columns || 1;
  const per = L.rowsPerColumn || L.capacity;
  const colW = L.list.w / cols;
  for (let i = 0; i < L.capacity; i++) {
    const col = Math.floor(i / per);
    out.push({ name: `row-${i}`, rect: { x: L.list.x + col * colW, y: L.list.y + (i % per) * L.rowH, w: colW, h: L.rowH } });
  }
  out.push({ name: 'done', rect: L.back });
  out.push({ name: 'version-zone', rect: { x: L.version.x, y: L.version.y, w: Math.min(56, L.version.w), h: L.version.h } });
  return out;
}

/** Confirm dialog drawn over the Settings panel: title, wrapped message, up to three buttons, an optional hold bar. */
export function dialogLayout({ touch = false, buttons = 2, compact = false } = {}) {
  const w = compact ? 360 : 316;
  const h = compact ? 136 : touch ? 124 : 112;
  const x = Math.round((SETTINGS_W - w) / 2);
  const y = compact ? 32 : touch ? 40 : 36;
  const bh = compact ? 32 : touch ? 26 : 18;
  const gap = 6;
  const bw = Math.floor((w - 16 - gap * (buttons - 1)) / buttons);
  const by = y + h - 8 - bh;
  const btns = Array.from({ length: buttons }, (_, i) => ({ x: x + 8 + i * (bw + gap), y: by, w: bw, h: bh }));
  const title = { x: x + 8, y: y + 8, w: w - 16, h: 9 };
  const body = { x: x + 8, y: y + 22, w: w - 16, h: by - 6 - (y + 22) };
  return { frame: { x, y, w, h }, title, body, buttons: btns, bodyLines: Math.max(1, Math.floor(body.h / LINE_H)), bands: [title, body, ...btns] };
}

/** KEYBOARD REMAP sub-screen: columns of actions (column-major), a status strip and a footer. Compact: 3 columns x 4 rows of 32 px. */
export function remapLayout({ touch = false, compact = false } = {}) {
  const w = SETTINGS_W;
  const rowH = compact ? 32 : touch ? 26 : 20;
  const rows = compact ? 4 : 6; // 10 actions + RESET ALL, column-major
  const list = { x: 8, y: 20, w: w - 16, h: rows * rowH };
  const status = { x: 8, y: list.y + list.h + 4, w: w - 16, h: touch || compact ? 22 : 30 };
  const footY = status.y + status.h + 4;
  const bh = compact ? 32 : touch ? 24 : 16;
  const bw = compact ? 96 : touch ? 84 : 68;
  const back = { x: w - 8 - bw, y: footY, w: bw, h: bh };
  const reset = { x: 8, y: footY, w: compact ? 136 : touch ? 120 : 112, h: bh };
  const h = footY + bh + 6;
  return { panel: { w, h, y: Math.max(2, Math.round((GAME_HEIGHT - h) / 2)) }, rowH, rowsPerColumn: rows, list, status, reset, back, bands: [list, status, reset, back],
    ...(compact ? { compact: true, columns: 3 } : {}) };
}

/** ABOUT / CREDITS and PRIVACY panels. */
export function aboutLayout({ touch = false, compact = false } = {}) {
  const w = SETTINGS_W;
  const heading = { x: 12, y: 22, w: w - 24, h: 16 }; // game name at scale 2
  const tagline = { x: 12, y: 40, w: w - 24, h: 9 };
  const credits = { x: 12, y: 56, w: w - 24, h: 38 }; // three credit rows of 12 px
  const privacy = { x: 12, y: 100, w: w - 24, h: 38 }; // wrapped summary, up to four lines
  const license = { x: 12, y: 144, w: w - 24, h: 20 };
  const bh = compact ? 32 : touch ? 24 : 16;
  const bw = compact ? 96 : touch ? 84 : 68;
  const by = license.y + license.h + 8;
  const back = { x: w - 8 - bw, y: by, w: bw, h: bh };
  const privacyBtn = { x: 8, y: by, w: compact ? 108 : touch ? 108 : 96, h: bh };
  const link = { x: privacyBtn.x + privacyBtn.w + 6, y: by, w: touch || compact ? 210 : 196, h: bh };
  const h = by + bh + 6;
  return { panel: { w, h, y: Math.max(2, Math.round((GAME_HEIGHT - h) / 2)) }, heading, tagline, credits, privacy, license, link, privacyBtn, back,
    bands: [heading, tagline, credits, privacy, license, link, privacyBtn, back] };
}

export function privacyLayout({ touch = false, compact = false } = {}) {
  const w = SETTINGS_W;
  const body = { x: 12, y: 22, w: w - 24, h: 172 };
  const bh = compact ? 32 : touch ? 24 : 16;
  const bw = compact ? 96 : touch ? 84 : 68;
  const back = { x: w - 8 - bw, y: body.y + body.h + 6, w: bw, h: bh };
  const h = back.y + bh + 6;
  return { panel: { w, h, y: Math.max(2, Math.round((GAME_HEIGHT - h) / 2)) }, body, bodyLines: Math.floor(body.h / 10), back, bands: [body, back] };
}

/**
 * Compact two-column list: a row's right-hand `sub` text is kept only when it fits beside the label inside the column
 * (14 px chevron inset, 8 px right pad, 6 px gap); otherwise it is dropped (the description strip carries the meaning).
 * @param {string} label @param {string|undefined} sub @param {number} colW @returns {string|undefined}
 */
export function fitRowSub(label, sub, colW) {
  if (!sub) return sub;
  return 14 + measureText(label) + 6 + measureText(sub) + 8 <= colW ? sub : undefined;
}

/** @returns {boolean} true when two rects overlap (touching edges do not). */
export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
