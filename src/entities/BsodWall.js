/**
 * OWNER: presentation (cosmetic pass #636 C1). The BSOD pursuer wall, drawn only: nothing here reads back into the
 * simulation, moves a collider, or touches a sim random stream.
 *
 * Look: a dark corrupted-data field that gets denser (ordered Bayer dither) toward a jagged, block-stepped leading edge;
 * scrolling rows of hex dump / stop-code text and a big ":(" inside; occasional "data tear" slabs that reach ahead of
 * the edge; and a draw-only static overlay on the terrain just ahead of the wall. Intensity rises as the gap closes.
 *
 * Fidelity tiers (see effectsTier in CrashFx.js): 'full'; 'reduced' (reduce-motion, or effects 'reduced'): the same
 * textured field but frozen (no scroll, no jitter, no slabs, no terrain static); 'off': a clean flat wall with a straight
 * danger edge. The lethal leading edge is always `danger`, never recoloured.
 *
 * Performance: the text is baked once per run into a DynamicTexture and shown through a few TileSprites; the dither is one
 * tiny texture; everything else is two reused Graphics. No per-frame objects are created.
 */
import Phaser from 'phaser';
import { FONT_KEY, FONT_LINE_H } from '../ui/PixelFont.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { effectsTier } from './CrashFx.js';

const DITHER_KEY = 'bb-bsod-dither';
const DATA_KEY = 'bb-bsod-data';
const SAD_KEY = 'bb-bsod-sad';
const DITHER_W = 96; // px of density ramp behind the edge
const DITHER_H = 256; // tall so a stack of plain Images tiles it (TileSprite cannot sample a DynamicTexture)
const DATA_W = 64;
const DATA_H = FONT_LINE_H * 28;
const CELL = 4; // block unit of the corruption look
const EDGE_ROW = 6; // vertical step of the jagged edge
const STEP_MS = 110; // the corruption "ticks" at ~9 fps on purpose: stepped, not smooth
const MAX_STRIP_IMAGES = 24; // hard cap on a pooled strip: a 270 px view needs 3, so this only matters for a degenerate view
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const clamp01 = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);

/** Cheap deterministic hash -> [0,1). Pure, so a frozen (reduced) wall is perfectly repeatable. */
function hash(a, b, c) {
  let x = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2246822519)) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

const HEX = '0123456789ABCDEF';
function hexByte(rng) { return HEX[rng.int(0, 15)] + HEX[rng.int(0, 15)]; }

const STOP_LINES = [':(', 'STOP', 'FAULT', 'E_LOST', '0xBB', 'DUMP', 'ERASE', 'NO RUN', 'PAGE_FLT', 'IRQL', 'HALT'];

function ensureTexture(scene, key, w, h) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  return scene.textures.addDynamicTexture(key, w, h);
}

function makeText(scene, str, scale) {
  const t = scene.make.bitmapText({ x: 0, y: 0, font: FONT_KEY, text: str }, false);
  t.setScale(scale);
  return t;
}

export class BsodWall {
  /** @param {Phaser.Scene} scene RunScene (reads scene.runRandom, scene.palette, scene.sled, scene.heightFn) */
  constructor(scene) {
    this.scene = scene;
    this.rng = (scene.runRandom?.visualFx?.fork?.('bsodWall')) || cosmeticRandom('visual/bsodWall');
    this.seedA = this.rng.int(1, 0x7fffff);
    this.slabs = [];
    this.slabStep = -1;
    this.ownedTextures = [];
    this._buildTextures();

    this.gfx = scene.add.graphics().setDepth(16);
    // dither ramps and data columns sit between the base fill and the edge strokes
    this.dithA = this._strip(DITHER_KEY, DITHER_H, 16.02);
    this.dithB = this._strip(DITHER_KEY, DITHER_H, 16.03);
    this.cols = [];
    for (let i = 0; i < 3; i++) this.cols.push(this._strip(DATA_KEY, DATA_H, 16.01));
    this.sad = scene.add.image(0, 0, SAD_KEY).setOrigin(0, 0).setDepth(16.04);
    this.edge = scene.add.graphics().setDepth(16.1);
    this.corrupt = scene.add.graphics().setDepth(17);
    this.parts = [this.gfx, this.dithA, this.dithB, ...this.cols, this.sad, this.edge, this.corrupt];
    this.strips = [this.dithA, this.dithB, ...this.cols];
    this.hide();
  }

  _buildTextures() {
    const scene = this.scene;
    // 1) 2px-cell Bayer ramp: density 0 at the left to 1 at the right (the leading edge side)
    if (!scene.textures.exists(DITHER_KEY)) {
      const dt = scene.textures.addDynamicTexture(DITHER_KEY, DITHER_W, DITHER_H);
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1);
      for (let cx = 0; cx < DITHER_W / 2; cx++) {
        const d = Math.pow((cx + 0.5) / (DITHER_W / 2), 1.6);
        for (let cy = 0; cy < DITHER_H / 2; cy++) {
          if ((BAYER[(cy & 3) * 4 + (cx & 3)] + 0.5) / 16 < d) g.fillRect(cx * 2, cy * 2, 2, 2);
        }
      }
      dt.draw(g, 0, 0);
      g.destroy();
    }
    // 2) per-run baked hex dump / stop code rows (white; tinted at display time; per-row alpha baked in)
    const data = ensureTexture(scene, DATA_KEY, DATA_W, DATA_H);
    this.ownedTextures.push(DATA_KEY);
    const rows = DATA_H / FONT_LINE_H;
    const rng = this.rng.fork('rows');
    for (let r = 0; r < rows; r++) {
      let str;
      const k = rng.int(0, 9);
      if (k < 5) str = hexByte(rng) + ' ' + hexByte(rng) + ' ' + hexByte(rng) + ' ' + hexByte(rng);
      else if (k < 8) str = '0x' + hexByte(rng) + hexByte(rng) + hexByte(rng);
      else str = STOP_LINES[rng.int(0, STOP_LINES.length - 1)];
      const t = makeText(scene, str, 1);
      data.draw(t, rng.int(0, 1) * 2, r * FONT_LINE_H, 0.35 + rng.next() * 0.65);
      t.destroy();
    }
    // 3) the big face and stop code, baked once
    const sad = ensureTexture(scene, SAD_KEY, 76, 46);
    this.ownedTextures.push(SAD_KEY);
    const face = makeText(scene, ':(', 6);
    sad.draw(face, 2, 2, 1);
    face.destroy();
  }

  /** A vertical stack of plain Images that tiles one texture; sized on demand, pooled afterwards. */
  _strip(key, th, depth) {
    return { key, th, depth, imgs: [], visible: false, setVisible(v) { this.visible = v; if (!v) for (const i of this.imgs) i.setVisible(false); }, destroy() { for (const i of this.imgs) i.destroy(); this.imgs = []; } };
  }

  hide() { for (const p of this.parts) p.setVisible(false); this.gfx.clear(); this.edge.clear(); this.corrupt.clear(); }

  /**
   * @param {number} dtMs real frame ms (visual clock)
   * @param {{view:{left:number,right:number,top:number,bottom:number}, wallX:number, sledX:number, tMs:number,
   *   reduced:boolean, palette:Object<string,number>, heightFn:(x:number)=>number, caught?:boolean}} o
   */
  update(dtMs, o) {
    const { view, wallX, palette: p } = o;
    const level = effectsTier(this.scene);
    const frozen = o.reduced || level === 'reduced';
    const off = level === 'off';
    const gap = Math.max(0, o.sledX - wallX);
    const near = o.caught ? 1 : clamp01(1 - gap / 420);
    const power = 0.3 + 0.7 * near; // overall intensity
    const g = this.gfx, e = this.edge, c = this.corrupt;
    g.clear(); e.clear(); c.clear();
    // A degenerate view (zoom 0 camera, headless stub: +-Infinity or NaN) draws nothing; it must never reach the loops below.
    if (!view || !Number.isFinite(view.left) || !Number.isFinite(view.right) || !Number.isFinite(view.top) || !Number.isFinite(view.bottom)) { this.hide(); return; }
    if (!(wallX > view.left - 8)) { this.hide(); return; }
    const top = Math.floor(view.top) - 16, bottom = Math.ceil(view.bottom) + 16, h = bottom - top;
    const left = Math.floor(view.left) - 16;
    const ex = Math.round(Math.min(wallX, view.right + 40));
    const t = frozen ? 0 : o.tMs;
    const step = Math.floor(t / STEP_MS);

    if (off) {
      // clean fallback: flat body, straight danger edge. Still unmistakable and readable.
      for (const part of this.parts) part.setVisible(false);
      g.setVisible(true); e.setVisible(true);
      g.fillStyle(p.bg, 0.5); g.fillRect(left, top, ex - left, h);
      g.fillStyle(p.magenta, 0.24); g.fillRect(left, top, ex - left, h);
      e.fillStyle(p.danger, 0.95); e.fillRect(ex - 3, top, 3, h);
      return;
    }

    // ---- body: deep dark field + stepped magenta bands thickening toward the edge
    g.setVisible(true); e.setVisible(true); c.setVisible(true);
    g.fillStyle(p.bg, 0.46 + 0.2 * power);
    g.fillRect(left, top, ex - left, h);
    g.fillStyle(p.bgAlt, 0.5);
    g.fillRect(Math.max(left, ex - 260), top, Math.min(ex - left, 260), h);
    for (let i = 0; i < 8; i++) { // 16 px bands, alpha stepping up toward the edge (no smooth gradient)
      const w = 16, bx = ex - (i + 1) * w;
      if (bx + w < left) break;
      g.fillStyle(p.magenta, (0.05 + 0.03 * (8 - i)) * power);
      g.fillRect(Math.max(left, bx), top, bx < left ? w - (left - bx) : w, h);
    }
    // horizontal scan bar rolling through the wall (stepped to 3 px)
    if (!frozen) {
      const by = top + Math.floor((((o.tMs * 0.09) % (h + 40)) - 20) / 3) * 3;
      g.fillStyle(p.cyan, 0.1 * power);
      g.fillRect(left, by, ex - left, 6);
    }

    // ---- dither ramps
    this._place(this.dithA, ex - DITHER_W, top, DITHER_W, h, 0, p.magenta, 0.75 * power, left, ex);
    this._place(this.dithB, ex - DITHER_W * 0.6 - 2, top, DITHER_W * 0.6, h, 2, p.cyan, 0.5 * power, left, ex);

    // ---- data columns (stepped row scroll), the closer column brighter
    const colDefs = [
      { off: 4, tint: p.text, a: 0.55, v: 34, dir: -1 },
      { off: 70, tint: p.cyan, a: 0.38, v: 20, dir: 1 },
      { off: 136, tint: p.magenta, a: 0.3, v: 12, dir: -1 },
    ];
    for (let i = 0; i < 3; i++) {
      const d = colDefs[i];
      const sy = Math.floor(((t * d.v) / 1000) / FONT_LINE_H) * FONT_LINE_H * d.dir + i * 3 * FONT_LINE_H;
      this._place(this.cols[i], ex - d.off - DATA_W, top, DATA_W, h, sy, d.tint, d.a * power, left, ex - 8);
    }
    // big sad face, vertically centred in the view
    const sx = ex - 22 - 76;
    this.sad.setVisible(sx + 76 > left && near > 0.05);
    this.sad.setPosition(sx, Math.round((view.top + view.bottom) / 2 - 90));
    this.sad.setTint(p.text).setAlpha(0.18 + 0.4 * near);

    // ---- jagged leading edge: block displacement, stepped
    const amp = frozen ? 0.5 : 0.5 + 0.9 * power;
    const rows = Math.ceil(h / EDGE_ROW);
    const offs = this._offs || (this._offs = new Int16Array(400));
    const n = Math.min(rows, 400);
    for (let r = 0; r < n; r++) {
      const j = hash(this.seedA + r, step, 7), j2 = hash(this.seedA + (r >> 2), step >> 1, 3);
      let o4 = Math.floor((j * 0.55 + j2 * 0.45) * 4.99); // 0..4 blocks
      o4 = Math.floor(o4 * amp);
      offs[r] = o4 * CELL - 2 * CELL;
      const y = top + r * EDGE_ROW, bx = ex + offs[r];
      // trailing glow (magenta), danger stroke, hot text-coloured core
      e.fillStyle(p.magenta, 0.55); e.fillRect(bx - 14, y, 14, EDGE_ROW);
      e.fillStyle(p.danger, 0.95); e.fillRect(bx - 4, y, 4, EDGE_ROW);
      e.fillStyle(p.text, 0.9); e.fillRect(bx - 4, y, 1, EDGE_ROW);
      // stray pixel blocks dripping ahead of the edge
      if (j2 > 0.82 - 0.1 * power) {
        const bw = CELL * (1 + ((j * 7) | 0) % 3);
        e.fillStyle(hash(r, step, 5) > 0.5 ? p.danger : p.magenta, 0.9);
        e.fillRect(bx, y, bw, EDGE_ROW - 2);
      }
    }

    // ---- data tear slabs reaching ahead of the edge
    if (!frozen) {
      if (step !== this.slabStep) {
        this.slabStep = step;
        const chance = 0.18 + 0.4 * power;
        if (this.slabs.length < 4 && this.rng.chance(chance)) {
          this.slabs.push({
            y: top + this.rng.int(0, Math.max(1, rows - 2)) * EDGE_ROW, th: EDGE_ROW * this.rng.int(1, 3),
            len: this.rng.int(18, 72 + Math.floor(40 * power)), life: this.rng.int(2, 4), hot: this.rng.chance(0.5),
          });
        }
        for (const s of this.slabs) s.life--;
        this.slabs = this.slabs.filter((s) => s.life > 0);
      }
      for (const s of this.slabs) {
        const bx = ex;
        e.fillStyle(p.cyan, 0.7); e.fillRect(bx - 2, s.y - 2, s.len, s.th); // RGB-split ghost, shifted
        e.fillStyle(s.hot ? p.danger : p.magenta, 0.95); e.fillRect(bx, s.y, s.len, s.th);
        e.fillStyle(p.text, 0.8); e.fillRect(bx + s.len - 4, s.y, 4, s.th);
        if (s.th >= EDGE_ROW * 2) { e.fillStyle(p.bg, 0.9); e.fillRect(bx + 8, s.y + 2, s.len >> 1, 2); }
      }
    }

    // ---- terrain corruption: draw-only blocks over the terrain just ahead of the wall
    if (!frozen && o.heightFn) {
      const reach = Math.floor(70 + 150 * power);
      const x0 = Math.max(Math.floor(ex / CELL) * CELL, Math.floor(view.left / CELL) * CELL);
      const x1 = Math.min(ex + reach, view.right + 8);
      const palette = [p.magenta, p.cyan, p.text, p.bg, p.magenta];
      for (let x = x0; x < x1; x += CELL) {
        const dist = (x - ex) / reach; // 0 at the edge .. 1 at the reach
        const dens = (1 - dist) * (0.35 + 0.55 * power);
        const hh = o.heightFn(x);
        if (!Number.isFinite(hh)) continue;
        for (let k = 0; k < 3; k++) {
          if (hash(x >> 2, step + k * 17, this.seedA + k) > dens * (k === 0 ? 1 : 0.55)) continue;
          const dy = Math.floor((hash(x >> 2, step, k + 9) * 20 - 14) / CELL) * CELL;
          const w = CELL * (1 + ((hash(x, step, k) * 4) | 0) % 3);
          const col = palette[((hash(x, k, step) * 5) | 0) % 5];
          c.fillStyle(col, 0.5 + 0.45 * (1 - dist));
          c.fillRect(x, Math.round(hh / CELL) * CELL + dy, w, CELL - (k === 2 ? 2 : 0));
        }
      }
    }
  }

  _place(strip, x, y, w, h, scrollY, tint, alpha, minX, maxX) {
    let x0 = Math.round(x), w0 = w, cropX = 0;
    if (x0 < minX) { cropX = minX - x0; w0 -= cropX; }
    if (x0 + cropX + w0 > maxX) w0 = maxX - (x0 + cropX);
    if (w0 <= 0) { strip.setVisible(false); return; }
    strip.visible = true;
    const th = strip.th;
    const rawN = Math.ceil(h / th) + 1;
    const n = Number.isFinite(rawN) ? Math.max(0, Math.min(rawN, MAX_STRIP_IMAGES)) : 0; // never an unbounded pool, whatever h is
    const off = ((scrollY % th) + th) % th;
    while (strip.imgs.length < n) {
      const im = this.scene.add.image(0, 0, strip.key).setOrigin(0, 0).setDepth(strip.depth);
      strip.imgs.push(im);
    }
    for (let i = 0; i < strip.imgs.length; i++) {
      const im = strip.imgs[i];
      if (i >= n) { im.setVisible(false); continue; }
      im.setVisible(true);
      im.setPosition(x0, Math.round(y) - off + i * th);
      im.setCrop(cropX, 0, w0, th);
      im.setTint(tint).setAlpha(alpha);
    }
  }

  destroy() {
    for (const p of this.parts) { try { p.destroy(); } catch (e) { /* already gone */ } }
    this.parts = [];
    for (const k of this.ownedTextures) { try { this.scene.textures.remove(k); } catch (e) { /* ignore */ } }
    this.ownedTextures = [];
  }
}
