/**
 * OWNER: UI engineer. NO Phaser imports.
 * Geometry of the Title's MORE overlay (#494). Spec: docs/ui/issue-494-title-hierarchy-final.md.
 */
import { SCREEN, rect } from './MissionsLayout.js';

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

/** Panel rect (screen), menu rect and BACK rect (both panel-local) for n rows. */
export function moreLayout(count) {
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
