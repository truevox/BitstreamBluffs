/**
 * OWNER: UI engineer. NO Phaser imports.
 * Geometry of the Title's MORE overlay (#494). Spec: docs/ui/issue-494-title-hierarchy-final.md.
 */
import { SCREEN, rect } from './MissionsLayout.js';
import { measureText } from './PixelFont.js';

export const MORE_PANEL_W = 300;
export const MORE_ROW_H = 16;
export const MORE_SCALE = 2;
export const MORE_MAX_ROWS = 7;
const TOP = 22;
const MENU_Y = 24;
const FOOT = 30;

/** Ids in display order (the Museum of Bad Physics is public, so always present). */
export function moreItemIds() {
  return ['seed', 'leaderboard', 'profile', 'postcard', 'help', 'settings', 'museum'];
}

export const MORE_COMPACT_PANEL_W = 440;
export const MORE_COMPACT_ROW_H = 32;
/** Left inset of a MenuList label (matches MenuList: the chevron column). */
const LABEL_INSET = 14;
const SUB_PAD = 8;

/**
 * Compact MORE: sub-labels that cannot share a column cell with their label at scale 2 are shortened to their last words,
 * and single-letter hotkey hints (O, H) are dropped (a touch player has no key to press).
 * @param {string} label @param {string|undefined} sub @param {number} colW @returns {string|undefined}
 */
export function fitMoreSub(label, sub, colW, scale = MORE_SCALE) {
  if (!sub || sub.length < 2) return undefined;
  const room = colW - LABEL_INSET - measureText(label) * scale - SUB_PAD - SUB_PAD - 6;
  const words = String(sub).split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const cand = words.slice(i).join(' ');
    if (measureText(cand) <= room) return cand;
  }
  return undefined;
}

/**
 * Panel rect (screen), menu rect and BACK rect (both panel-local) for n rows.
 * `{compact:true}` (#496): two columns of 32 px rows (column-major), a wider panel and a 96x32 BACK.
 */
export function moreLayout(count, o = {}) {
  if (o && o.compact === true) return moreCompactLayout(count);
  const n = Math.max(0, Math.min(MORE_MAX_ROWS, Math.floor(count) || 0));
  const h = TOP + 4 + n * MORE_ROW_H + FOOT;
  const x = Math.round((SCREEN.w - MORE_PANEL_W) / 2);
  const y = Math.round((SCREEN.h - h) / 2);
  return {
    panel: rect(x, y, MORE_PANEL_W, h),
    menu: rect(10, MENU_Y, MORE_PANEL_W - 20, n * MORE_ROW_H),
    back: rect(MORE_PANEL_W - 76, h - 22, 68, 16),
    rowH: MORE_ROW_H,
    scale: MORE_SCALE,
    rows: n,
  };
}

function moreCompactLayout(count) {
  const n = Math.max(0, Math.min(MORE_MAX_ROWS, Math.floor(count) || 0));
  const rowsPerColumn = Math.max(1, Math.ceil(n / 2));
  const menu = rect(10, MENU_Y, MORE_COMPACT_PANEL_W - 20, rowsPerColumn * MORE_COMPACT_ROW_H);
  const backY = MENU_Y + menu.h + 4;
  const h = backY + 32 + 6;
  const x = Math.round((SCREEN.w - MORE_COMPACT_PANEL_W) / 2);
  const y = Math.round((SCREEN.h - h) / 2);
  return {
    panel: rect(x, y, MORE_COMPACT_PANEL_W, h),
    menu,
    back: rect(MORE_COMPACT_PANEL_W - 8 - 96, backY, 96, 32),
    rowH: MORE_COMPACT_ROW_H,
    scale: MORE_SCALE,
    rows: n,
    columns: 2,
    rowsPerColumn,
    compact: true,
  };
}
