/**
 * Which layout profile a touch player gets (DESIGN.md section 9; #496). Input-driven, never canvas-size-driven.
 *  - `useTouchLayout`   the roomy Settings profile: coarse pointer or TOUCH BUTTONS = ON.
 *  - `useCompactLayout` the phone profile (Title, MORE, Game Over, Settings): touch input AND a small viewport
 *                       (phone landscape, about 667x375 CSS px), where every target is >= 32 native px.
 *  - `isPortraitTouch`  the rotate-your-device gate (RotateScreen.js): a coarse pointer on a phone held upright.
 * The pure predicates take plain numbers so Jest can pin every threshold without a browser.
 */
import { REG } from '../constants.js';

/** A viewport whose SHORT CSS side is at most this is "small" (phones: 375..430; tablets 768+; Chromebook 768+). */
export const COMPACT_MAX_SHORT_SIDE = 540;

/** Which Settings layout profile to use: the roomy touch one for coarse pointers or TOUCH BUTTONS = ON. Input-driven, never canvas-size-driven. */
export function useTouchLayout(scene) {
  try {
    const s = scene.game.registry.get(REG.SETTINGS) || {};
    if (s.touchOverlay === 'on') return true;
    if (s.touchOverlay === 'off') return false;
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  } catch { return false; }
}

/**
 * Compact phone layout: touch input (coarse pointer, or TOUCH BUTTONS = ON) on a small viewport.
 * @param {{coarse:boolean, override?:string, w:number, h:number}} o override = the touchOverlay setting ('on'|'off'|'auto')
 * @returns {boolean}
 */
export function isCompactTouch({ coarse, override, w, h }) {
  const short = Math.min(Number(w) || 0, Number(h) || 0);
  if (!(short > 0) || short > COMPACT_MAX_SHORT_SIDE) return false;
  if (override === 'off') return false;
  return override === 'on' || coarse === true;
}

/**
 * Rotate-your-device gate: a real touch screen (coarse pointer; the TOUCH BUTTONS setting does not count, a mouse
 * desktop window dragged narrow must not be blocked) that is phone-sized and taller than wide.
 * @param {{coarse:boolean, w:number, h:number}} o @returns {boolean}
 */
export function isPortraitTouch({ coarse, w, h }) {
  const W = Number(w) || 0;
  const H = Number(h) || 0;
  return coarse === true && H > W && W > 0 && W <= COMPACT_MAX_SHORT_SIDE;
}

/** @param {Window} [win] @returns {boolean} true when the primary pointer is coarse */
export function coarsePointer(win = typeof window !== 'undefined' ? window : undefined) {
  try { return !!(win && win.matchMedia && win.matchMedia('(pointer: coarse)').matches); } catch { return false; }
}

/** @param {{game?:{registry?:{get:function}}}} scene @returns {boolean} */
export function useCompactLayout(scene) {
  try {
    if (typeof window === 'undefined' || !window) return false;
    const s = (scene.game.registry.get(REG.SETTINGS)) || {};
    return isCompactTouch({ coarse: coarsePointer(window), override: s.touchOverlay, w: window.innerWidth, h: window.innerHeight });
  } catch { return false; }
}
