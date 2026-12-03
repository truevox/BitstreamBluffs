/**
 * OWNER: UI engineer. #496 (P9): the on-brand "rotate your device" screen, shown on a phone held upright
 * (DESIGN.md section 9, "an on-brand rotate-your-device screen, not a squashed game").
 *
 * A DOM overlay, not a Phaser scene: it never starts, stops, pauses or resizes anything in the game, so the sim
 * and every scene stay exactly as they are (auto-pause on hide/orientation is owned elsewhere). It mounts once from
 * main.js and shows only while `isPortraitTouch` (coarse pointer, phone-sized, taller than wide) is true.
 *
 * Look: the cabinet's synthwave night (bg, striped sun, perspective grid, CRT scanlines in CSS) behind one small
 * PixelFont canvas: a portrait phone, an arrow and a landscape phone, then the headline at scale 2 and a short
 * body at scale 1. The text is drawn from PixelFont's own glyph columns (glyphColumns), so only game glyphs can
 * appear and the pixels stay square at an integer scale. Colours come from the active palette (colour-blind aware,
 * via themedPalette / the saved palette choice), never raw hex. Reduce motion (setting or OS): one static frame
 * with every part lit and no timers; otherwise the three parts light up one after another (a step, not a tween).
 * The layout is pure and tested (tests/src/rotate-screen.test.js).
 */
import { glyphColumns, measureText, wrapText } from './PixelFont.js';
import { themedPalette } from './Theme.js';
import { isReducedMotion } from './Motion.js';
import { bootPalette } from '../platform/crashGuard.js';
import { EVT } from '../events.js';
import { isPortraitTouch, coarsePointer } from './TouchProfile.js';

export const ROTATE_TITLE = Object.freeze(['ROTATE YOUR', 'DEVICE']);
export const ROTATE_BODY = 'BITSTREAM BLUFFS PLAYS IN LANDSCAPE. TURN YOUR PHONE SIDEWAYS TO RIDE.';
/** Logical canvas size in screen-art pixels; the DOM scales it by an integer. */
export const ROTATE_W = 144;
export const ROTATE_H = 148;
const OVERLAY_ID = 'bb-rotate-screen';
const STEP_MS = 700;
const TITLE_SCALE = 2;
const GLYPH_H = 8;

/** @returns {{rects:Object<string,{x:number,y:number,w:number,h:number}>, texts:Array<{role:string,text:string,x:number,y:number,scale:number}>}} */
export function rotateLayout() {
  const rects = {
    portrait: { x: 14, y: 8, w: 22, h: 36 },
    arrow: { x: 60, y: 20, w: 15, h: 15 },
    landscape: { x: 98, y: 16, w: 36, h: 22 },
  };
  const texts = [];
  const centred = (text, scale) => Math.round((ROTATE_W - measureText(text) * scale) / 2);
  let y = 56;
  ROTATE_TITLE.forEach((text, i) => {
    texts.push({ role: 'title', text, x: centred(text, TITLE_SCALE), y, scale: TITLE_SCALE });
    rects[`title${i}`] = { x: centred(text, TITLE_SCALE), y, w: measureText(text) * TITLE_SCALE, h: GLYPH_H * TITLE_SCALE };
    y += GLYPH_H * TITLE_SCALE + 3;
  });
  y += 6;
  wrapText(ROTATE_BODY, ROTATE_W - 8, 9).split('\n').forEach((text, i) => {
    texts.push({ role: 'body', text, x: centred(text, 1), y, scale: 1 });
    rects[`body${i}`] = { x: centred(text, 1), y, w: measureText(text), h: GLYPH_H };
    y += 10;
  });
  return { rects, texts };
}

/** Integer CSS scale of the logical canvas for a viewport (at least 1). */
export function rotateScale(cssW, cssH) {
  return Math.max(1, Math.floor(Math.min((cssW - 24) / ROTATE_W, (cssH - 24) / ROTATE_H)));
}

/** Which parts are lit at time t. Reduce motion: everything, always. */
export function rotateFrame(t, reduced) {
  if (reduced) return { portrait: true, arrow: true, landscape: true };
  const phase = Math.floor(Math.max(0, t) / STEP_MS) % 3;
  return { portrait: true, arrow: phase >= 1, landscape: phase >= 2 };
}

/** Paint the logical canvas. @param {CanvasRenderingContext2D} ctx @param {Object<string,string>} css palette hex strings */
export function drawRotate(ctx, css, frame) {
  const L = rotateLayout();
  ctx.clearRect(0, 0, ROTATE_W, ROTATE_H);
  const rect = (r, color, a = 1) => { ctx.globalAlpha = a; ctx.fillStyle = color; ctx.fillRect(r.x, r.y, r.w, r.h); ctx.globalAlpha = 1; };
  const phone = (r, color, lit, landscape) => {
    const a = lit ? 1 : 0.28;
    rect(r, color, a);
    rect({ x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4 }, css.bgAlt, 1);
    rect({ x: r.x + 3, y: r.y + 3, w: r.w - 6, h: r.h - 6 }, color, lit ? 0.16 : 0.05);
    rect(landscape ? { x: r.x + 3, y: r.y + Math.floor(r.h / 2) - 2, w: 1, h: 4 } : { x: r.x + Math.floor(r.w / 2) - 2, y: r.y + 3, w: 4, h: 1 }, color, a);
  };
  phone(L.rects.portrait, css.cyan, frame.portrait, false);
  phone(L.rects.landscape, css.lime, frame.landscape, true);
  const glyphs = (text, x, y, scale, color, a = 1) => {
    ctx.globalAlpha = a;
    ctx.fillStyle = color;
    let cx = x;
    for (const ch of text) {
      const g = glyphColumns(ch);
      for (let c = 0; c < g.width; c++) {
        const bits = g.cols[g.first + c];
        for (let r = 0; r < 8; r++) if ((bits >> r) & 1) ctx.fillRect(cx + c * scale, y + r * scale, scale, scale);
      }
      cx += ((g.width === 0 ? 2 : g.width) + 1) * scale;
    }
    ctx.globalAlpha = 1;
  };
  glyphs('→', L.rects.arrow.x, L.rects.arrow.y, 3, css.magenta, frame.arrow ? 1 : 0.28);
  for (const t of L.texts) {
    // a dark outline (the bg colour, one art pixel out) keeps the text readable over the striped sun
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) glyphs(t.text, t.x + dx * t.scale, t.y + dy * t.scale, t.scale, css.bg);
    glyphs(t.text, t.x, t.y, t.scale, t.role === 'title' ? css.magenta : css.text, 1);
  }
}

function styleFor(css) {
  return `#${OVERLAY_ID}{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;`
    + `background:${css.bg};overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none}`
    + `#${OVERLAY_ID}[hidden]{display:none}`
    + `#${OVERLAY_ID} .sun{position:absolute;left:50%;bottom:26%;width:62vmin;height:62vmin;transform:translateX(-50%);border-radius:50%;opacity:.4;`
    + `background:linear-gradient(${css.amber},${css.magenta});-webkit-mask-image:repeating-linear-gradient(#000 0 7px,transparent 7px 10px);mask-image:repeating-linear-gradient(#000 0 7px,transparent 7px 10px)}`
    + `#${OVERLAY_ID} .floor{position:absolute;left:0;right:0;bottom:0;height:26%;background:${css.bg};border-top:2px solid ${css.cyan};`
    + `background-image:linear-gradient(${css.cyan} 1px,transparent 1px),linear-gradient(90deg,${css.cyan} 1px,transparent 1px);background-size:100% 24%,14% 100%;opacity:.5}`
    + `#${OVERLAY_ID} .scan{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(rgba(0,0,0,.28) 0 1px,transparent 1px 3px)}`
    + `#${OVERLAY_ID} canvas{position:relative;image-rendering:pixelated;image-rendering:crisp-edges}`;
}

/**
 * Mount the overlay and keep it in step with the viewport.
 * @param {Phaser.Game} game @param {{win?:Window, doc?:Document}} [o]
 * @returns {{update:function():void, destroy:function():void}}
 */
export function installRotateScreen(game, o = {}) {
  const win = o.win || (typeof window !== 'undefined' ? window : null);
  const doc = o.doc || (typeof document !== 'undefined' ? document : null);
  if (!win || !doc || !doc.body) return { update() {}, destroy() {} };
  const el = doc.createElement('div');
  el.id = OVERLAY_ID;
  el.hidden = true;
  el.setAttribute('role', 'alert');
  el.setAttribute('aria-label', `${ROTATE_TITLE.join(' ')}. ${ROTATE_BODY}`);
  const style = doc.createElement('style');
  const canvas = doc.createElement('canvas');
  canvas.width = ROTATE_W;
  canvas.height = ROTATE_H;
  canvas.setAttribute('aria-hidden', 'true');
  for (const cls of ['sun', 'floor']) { const d = doc.createElement('div'); d.className = cls; el.appendChild(d); }
  el.appendChild(canvas);
  const scan = doc.createElement('div');
  scan.className = 'scan';
  el.appendChild(scan);
  el.appendChild(style);
  doc.body.appendChild(el);

  let timer = null;
  let t0 = 0;
  const palette = () => {
    try { return themedPalette(game).css; } catch { return bootPalette(win); }
  };
  const reduced = () => { try { return isReducedMotion(game, win); } catch { return false; } };
  const paint = () => {
    // willReadFrequently keeps this tiny canvas on the CPU. A GPU-backed 2D canvas repainted every 350 ms forced a
    // blocking GL sync per paint, which dropped a software-GL (SwiftShader) portrait page from ~15 to ~2 frames/s.
    const ctx = canvas.getContext && canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    drawRotate(ctx, palette(), rotateFrame((win.performance ? win.performance.now() : 0) - t0, reduced()));
  };
  const stopTimer = () => { if (timer !== null) { win.clearInterval(timer); timer = null; } };
  const update = () => {
    const portrait = isPortraitTouch({ coarse: coarsePointer(win), w: win.innerWidth, h: win.innerHeight });
    if (!portrait) { el.hidden = true; stopTimer(); return; }
    const s = rotateScale(win.innerWidth, win.innerHeight);
    canvas.style.width = `${ROTATE_W * s}px`;
    canvas.style.height = `${ROTATE_H * s}px`;
    style.textContent = styleFor(palette());
    if (el.hidden) t0 = win.performance ? win.performance.now() : 0;
    el.hidden = false;
    paint();
    if (!reduced() && timer === null) timer = win.setInterval(paint, STEP_MS / 2);
    if (reduced()) stopTimer();
  };
  const onChange = () => update();
  for (const ev of ['resize', 'orientationchange']) win.addEventListener(ev, onChange);
  const onSettings = () => { if (!el.hidden) update(); };
  try { game.events.on(EVT.SETTINGS_CHANGED, onSettings); } catch { /* no event bus (tests) */ }
  update();
  return {
    update,
    destroy() {
      stopTimer();
      for (const ev of ['resize', 'orientationchange']) win.removeEventListener(ev, onChange);
      try { game.events.off(EVT.SETTINGS_CHANGED, onSettings); } catch { /* ignore */ }
      el.remove();
    },
  };
}
