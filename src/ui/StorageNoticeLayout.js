/**
 * Pure layout for the Title storage notices (top-left, left of the logo band). Rects never overlap and stay
 * clear of TITLE_BANDS.logo. Text is wrapped with PixelFont metrics at integer scale 1.
 */
import { wrapText } from './PixelFont.js';
import { TITLE_BANDS } from './MissionsLayout.js';

export const NOTICE_TEXT = Object.freeze({
  memory: "PROGRESS WON'T BE SAVED - STORAGE BLOCKED",
  corrupt: 'SAVE DATA COULD NOT BE READ - A BACKUP WAS KEPT',
  newer: 'SAVE FROM A NEWER VERSION - PROGRESS NOT SAVED',
});
const PAD = 3, LINE = 9, GAP = 3, X = 3, Y = 3;

/**
 * @param {Array<'memory'|'corrupt'|'newer'>} kinds
 * @returns {Array<{kind:string,x:number,y:number,w:number,h:number,text:string,tx:number,ty:number}>}
 */
export function storageNoticeLayout(kinds) {
  const w = TITLE_BANDS.logo.x - X - 4;
  const out = [];
  let y = Y;
  for (const kind of kinds) {
    const text = wrapText(NOTICE_TEXT[kind], w - PAD * 2 - 2, 4);
    const lines = text.split('\n').length;
    const h = lines * LINE - 2 + PAD * 2;
    out.push({ kind, x: X, y, w, h, text, tx: X + PAD + 1, ty: y + PAD });
    y += h + GAP;
  }
  return out;
}
