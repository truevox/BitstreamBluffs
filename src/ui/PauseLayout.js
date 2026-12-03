/**
 * OWNER: UI engineer.
 * Geometry for the Pause scene ("RUN MENU") and its RESTART / QUIT confirm dialog. Pure numbers, no Phaser, so tests can
 * prove that every band is disjoint and on screen for every menu variant (Gym / Suspend / Rollback change the row count
 * and the panel height). Coordinates are PANEL-LOCAL (the panel container's top-left is 0,0) except `panel` and `hint`,
 * which are screen coordinates. A compact touch variant (P9) goes here too, next to `touch` in confirmLayout.
 */
import { GAME_WIDTH } from '../constants.js';

export const PAUSE_PANEL = Object.freeze({ x: 30, w: 420 });
const MENU = Object.freeze({ x: 6, y: 22, w: 214, rowH: 20 });
const COL_X = 236; // run-info column
const COL_W = 172;
const LINE_H = 9;
const HAIRLINE = 4; // the panel's inner border keeps this much clear at the bottom

/**
 * Rows in the Pause menu: RESUME RESTART SETTINGS QUIT, plus LEADERBOARD / EXPORT / IMPORT outside practice,
 * SUSPEND RUN and ROLLBACK PATCH when available.
 * @param {{gym?:boolean, canSuspend?:boolean, canRollback?:boolean}} [o]
 */
export function pauseMenuCount({ gym = false, canSuspend = false, canRollback = false } = {}) {
  return 4 + (gym ? 0 : 3) + (canSuspend ? 1 : 0) + (canRollback ? 1 : 0);
}

/**
 * @typedef {{x:number,y:number,w:number,h:number}} Rect
 * @param {{gym?:boolean, canSuspend?:boolean, canRollback?:boolean}} [o] gym = any practice / sandbox run
 * @returns {{panel:Rect, menu:Rect&{rowH:number,count:number}, info:Rect, notice:Rect, suspendStatus:Rect|null,
 *   rollbackStatus:Rect|null, hint:{cx:number,y:number}, bands:Rect[]}}
 */
export function pauseLayout({ gym = false, canSuspend = false, canRollback = false } = {}) {
  const py = canRollback ? 30 : 36;
  const h = canSuspend ? (canRollback ? 221 : 200) : (canRollback ? 201 : 180);
  const count = pauseMenuCount({ gym, canSuspend, canRollback });
  const menu = { x: MENU.x, y: MENU.y, w: MENU.w, h: count * MENU.rowH, rowH: MENU.rowH, count };
  const notice = { x: 10, y: canRollback ? (canSuspend ? 207 : 186) : (canSuspend ? 186 : 165), w: MENU.w, h: LINE_H };
  // SAVING... / failure text sits under the missions list (which ends at y 171) and above the ROLLBACK line.
  const suspendStatus = canSuspend ? { x: COL_X, y: 172, w: COL_W, h: LINE_H } : null;
  const rollbackStatus = canRollback ? { x: COL_X, y: h - 18, w: COL_W, h: LINE_H } : null;
  const infoBottom = (suspendStatus || rollbackStatus || { y: h - HAIRLINE }).y;
  const info = { x: COL_X, y: 24, w: COL_W, h: infoBottom - 24 };
  const bands = [menu, notice, info, ...(suspendStatus ? [suspendStatus] : []), ...(rollbackStatus ? [rollbackStatus] : [])];
  return {
    panel: { x: PAUSE_PANEL.x, y: py, w: PAUSE_PANEL.w, h },
    menu, info, notice, suspendStatus, rollbackStatus,
    hint: { cx: GAME_WIDTH / 2, y: py + h + 4 },
    bands,
  };
}

/**
 * The RESTART / QUIT confirm, centred in the Pause panel. Same shape as SettingsLayout.dialogLayout (so SettingsDialog
 * can draw it): title, wrapped body, two buttons (touch: 26 px tall for a finger).
 * @param {{panelW:number, panelH:number, touch?:boolean, buttons?:number}} o
 */
export function confirmLayout({ panelW, panelH, touch = false, buttons = 2 }) {
  const w = 316;
  const h = touch ? 108 : 92; // title, up to 4 body lines (5 touch), buttons
  const x = Math.round((panelW - w) / 2);
  const y = Math.max(22, Math.round((panelH - HAIRLINE - h) / 2));
  const bh = touch ? 26 : 18;
  const gap = 6;
  const bw = Math.floor((w - 16 - gap * (buttons - 1)) / buttons);
  const by = y + h - 8 - bh;
  const btns = Array.from({ length: buttons }, (_, i) => ({ x: x + 8 + i * (bw + gap), y: by, w: bw, h: bh }));
  const title = { x: x + 8, y: y + 8, w: w - 16, h: 9 };
  const body = { x: x + 8, y: y + 22, w: w - 16, h: by - 6 - (y + 22) };
  return { frame: { x, y, w, h }, title, body, buttons: btns, bodyLines: Math.max(1, Math.floor(body.h / LINE_H)), bands: [title, body, ...btns] };
}
