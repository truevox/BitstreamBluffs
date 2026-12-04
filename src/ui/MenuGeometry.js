/**
 * OWNER: UI engineer. NO Phaser imports.
 * Pure geometry of MenuList (MenuList.js): the scrolling window of a windowed list, its scroll bar, and the
 * scale a phone row can afford for its words. Tests import this directly.
 */
import { measureText } from './PixelFont.js';

/** Width of a slider bar in a menu row (MenuList draws it right of the label, left of the % readout). */
export const SLIDER_W = 70;
/** Native px a press must travel before it becomes a scroll instead of a tap (windowed lists). */
export const MENU_DRAG_SLOP = 6;
/** Width of the scroll bar gutter at the right edge of a windowed list. */
export const MENU_SCROLLBAR_W = 3;

/**
 * Pure: the first visible row of a window of `vis` rows over `n` rows that keeps row `sel` in view, moving as
 * little as possible from `top`. When the selection sits at the top and the row above it is a heading
 * (`isStatic(sel - 1)`), the heading is pulled into view with it.
 * @param {number} top @param {number} sel @param {number} n @param {number} vis @param {(i:number)=>boolean} [isStatic]
 * @returns {number}
 */
export function menuWindowTop(top, sel, n, vis, isStatic) {
  const max = Math.max(0, n - vis);
  let t = Math.min(Math.max(0, top | 0), max);
  if (sel >= 0 && sel < n) {
    if (sel < t) t = sel;
    else if (sel >= t + vis) t = sel - vis + 1;
    if (t === sel && sel > 0 && vis > 1 && isStatic && isStatic(sel - 1)) t = sel - 1;
  }
  return Math.min(Math.max(0, t), max);
}

/**
 * Pure: the scroll bar of a window (list-local px): the track at the right edge and the thumb over it.
 * @param {{w:number,rowH:number,n:number,vis:number,top:number}} o
 * @returns {{track:{x:number,y:number,w:number,h:number}, thumb:{x:number,y:number,w:number,h:number}}}
 */
export function menuScrollbar({ w, rowH, n, vis, top }) {
  const h = vis * rowH;
  const track = { x: w - MENU_SCROLLBAR_W, y: 1, w: MENU_SCROLLBAR_W, h: h - 2 };
  const th = Math.max(8, Math.round(track.h * Math.min(1, vis / Math.max(1, n))));
  const span = Math.max(1, n - vis);
  const ty = track.y + Math.round((track.h - th) * Math.min(1, Math.max(0, top / span)));
  return { track, thumb: { x: track.x, y: ty, w: MENU_SCROLLBAR_W, h: th } };
}


/**
 * Pure: the label / value scales a row can afford in a list `w` px wide, trying 2/2, then 2/1, then 1/1 (largest
 * first, DESIGN.md: decision text at scale 2 on phones when it fits). The right-hand text is the widest thing the row
 * can show there: every `← OPTION →` of a choice, a slider and its readout, or the sub-label. A sub-label that does
 * not fit even at 1/1 is dropped (`sub: undefined`), never overlapped.
 * @param {{label:string, kind?:string, options?:{label:string}[], sub?:string}} item
 * @param {number} w list (column) width @param {{gutter?:number, max?:number}} [o]
 * @returns {{scale:number, valueScale:number, sub?:string, fits:boolean}}
 */
export function fitMenuRow(item, w, o = {}) {
  const gutter = o.gutter || 0;
  const max = o.max || 2;
  const lw = measureText(item.label || '');
  const right = (vs) => {
    if (item.kind === 'choice') return Math.max(0, ...(item.options || []).map((op) => measureText(`← ${op.label} →`))) * vs;
    if (item.kind === 'slider') return SLIDER_W + 26 * vs;
    return item.sub ? measureText(item.sub) * vs : 0;
  };
  const tries = max >= 2 ? [[2, 2], [2, 1], [1, 1]] : [[1, 1]];
  for (const [ls, vs] of tries) {
    const r = right(vs);
    if (14 + lw * ls + (r ? 6 + r : 0) + 8 + gutter <= w) return { scale: ls, valueScale: vs, sub: item.sub, fits: true };
  }
  // Nothing fits with the sub: keep the label (at 2 when it alone fits) and drop the sub. Choice / slider values cannot drop.
  if (item.sub && item.kind !== 'choice' && item.kind !== 'slider') {
    const ls = max >= 2 && 14 + lw * 2 + 8 + gutter <= w ? 2 : 1;
    return { scale: ls, valueScale: 1, sub: undefined, fits: true };
  }
  return { scale: 1, valueScale: 1, sub: item.sub, fits: false };
}
