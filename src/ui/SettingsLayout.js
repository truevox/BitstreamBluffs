/**
 * OWNER: UI engineer. NO Phaser imports.
 *
 * Every rectangle of the Settings screen and its sub-screens (tab bar, row list, description strip, footer, the
 * confirm dialog, KEYBOARD REMAP, ABOUT, PRIVACY). SettingsView and friends only draw what this returns, so a Jest
 * test can prove the bands are pairwise disjoint and that the worst-case tab still fits (tests/src/settings-layout.test.js).
 *
 * Two profiles, chosen by input (never by canvas size, DESIGN.md section 9):
 *   desktop: 16 px row pitch, 8 rows of capacity, three-line description.
 *   touch:   26 px row pitch (about 36 CSS px on the 667x375 phone reference), 6 rows, two-line description,
 *            taller tabs and buttons. The row count per tab is capped so the touch list never scrolls.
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
});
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
  const touch = o.touch === true;
  const p = PROFILE[touch ? 'touch' : 'desktop'];
  const tabs = o.tabs || settingsTabs(false);
  const markW = 16;
  const tabBar = { x: 8 + markW + 2, y: TAB_Y, w: SETTINGS_W - 2 * (8 + markW + 2), h: p.tabH };
  const prev = { x: 8, y: TAB_Y, w: markW, h: p.tabH };
  const next = { x: SETTINGS_W - 8 - markW, y: TAB_Y, w: markW, h: p.tabH };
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
  const list = { x: 8, y: listY, w: SETTINGS_W - 16, h: p.cap * p.rowH };
  const rule = { x: 8, y: list.y + list.h + 3, w: SETTINGS_W - 16 };
  const desc = { x: 8, y: rule.y + 3, w: SETTINGS_W - 16, h: p.descLines * LINE_H + 2 };
  const footY = desc.y + desc.h + 4;
  const back = { x: SETTINGS_W - 8 - p.backW, y: footY, w: p.backW, h: p.backH };
  const version = { x: 8, y: footY, w: 150, h: p.backH };
  const h = footY + p.backH + 6;
  const bands = [prev, next, ...tabRects, list, { x: rule.x, y: rule.y, w: rule.w, h: 1 }, desc, version, back];
  return {
    touch, panel: { w: SETTINGS_W, h, y: Math.max(2, Math.round((GAME_HEIGHT - h) / 2)) },
    rowH: p.rowH, capacity: p.cap, tabBar, prev, next, tabs: tabRects, list, rule, desc, descLines: p.descLines,
    version, back, bands,
  };
}

/** Confirm dialog drawn over the Settings panel: title, wrapped message, up to three buttons, an optional hold bar. */
export function dialogLayout({ touch = false, buttons = 2 } = {}) {
  const w = 316;
  const h = touch ? 124 : 112;
  const x = Math.round((SETTINGS_W - w) / 2);
  const y = touch ? 40 : 36;
  const bh = touch ? 26 : 18;
  const gap = 6;
  const bw = Math.floor((w - 16 - gap * (buttons - 1)) / buttons);
  const by = y + h - 8 - bh;
  const btns = Array.from({ length: buttons }, (_, i) => ({ x: x + 8 + i * (bw + gap), y: by, w: bw, h: bh }));
  const title = { x: x + 8, y: y + 8, w: w - 16, h: 9 };
  const body = { x: x + 8, y: y + 22, w: w - 16, h: by - 6 - (y + 22) };
  return { frame: { x, y, w, h }, title, body, buttons: btns, bodyLines: Math.max(1, Math.floor(body.h / LINE_H)), bands: [title, body, ...btns] };
}

/** KEYBOARD REMAP sub-screen: two columns of actions, a status strip and a footer. */
export function remapLayout({ touch = false } = {}) {
  const w = SETTINGS_W;
  const rowH = touch ? 26 : 20;
  const rows = 6; // 10 actions + RESET ALL, column-major
  const list = { x: 8, y: 20, w: w - 16, h: rows * rowH };
  const status = { x: 8, y: list.y + list.h + 4, w: w - 16, h: touch ? 22 : 30 };
  const footY = status.y + status.h + 4;
  const bh = touch ? 24 : 16;
  const back = { x: w - 8 - (touch ? 84 : 68), y: footY, w: touch ? 84 : 68, h: bh };
  const reset = { x: 8, y: footY, w: touch ? 120 : 112, h: bh };
  const h = footY + bh + 6;
  return { panel: { w, h, y: Math.max(2, Math.round((GAME_HEIGHT - h) / 2)) }, rowH, rowsPerColumn: rows, list, status, reset, back, bands: [list, status, reset, back] };
}

/** ABOUT / CREDITS and PRIVACY panels. */
export function aboutLayout({ touch = false } = {}) {
  const w = SETTINGS_W;
  const heading = { x: 12, y: 22, w: w - 24, h: 16 }; // game name at scale 2
  const tagline = { x: 12, y: 40, w: w - 24, h: 9 };
  const credits = { x: 12, y: 56, w: w - 24, h: 38 }; // three credit rows of 12 px
  const privacy = { x: 12, y: 100, w: w - 24, h: 38 }; // wrapped summary, up to four lines
  const license = { x: 12, y: 144, w: w - 24, h: 20 };
  const bh = touch ? 24 : 16;
  const by = license.y + license.h + 8;
  const back = { x: w - 8 - (touch ? 84 : 68), y: by, w: touch ? 84 : 68, h: bh };
  const privacyBtn = { x: 8, y: by, w: touch ? 108 : 96, h: bh };
  const link = { x: privacyBtn.x + privacyBtn.w + 6, y: by, w: touch ? 210 : 196, h: bh };
  const h = by + bh + 6;
  return { panel: { w, h, y: Math.max(2, Math.round((GAME_HEIGHT - h) / 2)) }, heading, tagline, credits, privacy, license, link, privacyBtn, back,
    bands: [heading, tagline, credits, privacy, license, link, privacyBtn, back] };
}

export function privacyLayout({ touch = false } = {}) {
  const w = SETTINGS_W;
  const body = { x: 12, y: 22, w: w - 24, h: 172 };
  const bh = touch ? 24 : 16;
  const back = { x: w - 8 - (touch ? 84 : 68), y: body.y + body.h + 6, w: touch ? 84 : 68, h: bh };
  const h = back.y + bh + 6;
  return { panel: { w, h, y: Math.max(2, Math.round((GAME_HEIGHT - h) / 2)) }, body, bodyLines: Math.floor(body.h / 10), back, bands: [body, back] };
}

/** @returns {boolean} true when two rects overlap (touching edges do not). */
export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
