/**
 * OWNER: presentation (cosmetic pass #636 C5). The crash moment: concentric pixel rings in `danger`, a radial burst of
 * sled-coloured shards with 3-frame ghost trails, and a big "SIGNAL LOST" pixel-type stamp whose RGB-split slices snap
 * together. Draw only: it never delays the Game Over hand-off (CrashReport timings are untouched), never feeds the sim,
 * and its randomness is a fork of the run's visual stream.
 *
 * Tiers: effects 'full' = everything; 'reduced' (or reduce-motion) = one slow ring, no trails, the stamp fades in already
 * snapped together; 'off' = the static stamp only. flashes 'reduced' removes the full-screen white (see crashFlash).
 */
import { GAME_WIDTH, GAME_HEIGHT, REG } from '../constants.js';
import { FONT_KEY } from '../ui/PixelFont.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { isReducedMotion } from '../ui/Motion.js';

const STAMP_KEY = 'bb-signal-lost';
const STAMP_SCALE = 4;
const STAMP_TEXT = 'SIGNAL LOST';
const SLICES = 6;
const SHARDS = 36;
const RING_COUNT = 3;
const STAMP_IN_MS = 90; // after the existing hit-stop
const STAMP_SNAP_MS = 330;

/**
 * Local read of the effects preference. The orchestrator swaps this for src/systems/EffectsLevel.js later; until then it
 * reads the setting defensively and folds reduce-motion into 'reduced'.
 * @returns {'full'|'reduced'|'off'}
 */
export function effectsLevel(scene) {
  let eff = 'full';
  try { eff = scene?.settings?.effects ?? scene?.registry?.get?.(REG.SETTINGS)?.effects ?? 'full'; } catch (e) { eff = 'full'; }
  if (eff === 'off') return 'off';
  if (eff === 'reduced') return 'reduced';
  return isReducedMotion(scene) ? 'reduced' : 'full';
}

/** @returns {'on'|'reduced'} whether full-screen flashes are allowed. */
export function flashesLevel(scene) {
  let f = 'on';
  try { f = scene?.settings?.flashes ?? scene?.registry?.get?.(REG.SETTINGS)?.flashes ?? 'on'; } catch (e) { f = 'on'; }
  return f === 'reduced' || f === 'off' ? 'reduced' : 'on';
}

/** Full-screen crash flash as {color, alpha}: palette `text` normally, a soft `danger` wash when flashes are reduced. */
export function crashFlash(scene, palette) {
  return flashesLevel(scene) === 'reduced' ? { color: palette.danger, alpha: 0.16 } : { color: palette.text, alpha: 0.55 };
}

const snap = (n, k) => Math.round(n / k) * k;

export class CrashFx {
  /** @param {Phaser.Scene} scene RunScene */
  constructor(scene) {
    this.scene = scene;
    this.rng = (scene.runRandom?.visualFx?.fork?.('crashFx')) || cosmeticRandom('visual/crashFx');
    this.gfx = scene.add.graphics().setDepth(31);
    this.on = false;
    this.t = 0; // real ms since start()
    this.fxT = 0; // slowed ms (rings/shards)
    this.level = 'full';
    this.shards = [];
    for (let i = 0; i < SHARDS; i++) {
      this.shards.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, size: 3, col: 0, hx: [0, 0, 0], hy: [0, 0, 0], ph: 0 });
    }
    this.cx = 0; this.cy = 0;
    this.stampBuilt = false;
    this.stamp = null; // screen-space container, built on start()
    this.layers = [];
    this.band = null;
    this.sub = null;
    this.subText = '';
  }

  /** One DynamicTexture per horizontal slice (crop on a render-target frame is unreliable), built once per run. */
  _buildStampTexture() {
    const scene = this.scene;
    if (scene.textures.exists(STAMP_KEY + '0')) return;
    const w = STAMP_TEXT.length * 6 * STAMP_SCALE + 8, h = 7 * STAMP_SCALE + 6, sh = Math.ceil(h / SLICES);
    const t = scene.make.bitmapText({ x: 0, y: 0, font: FONT_KEY, text: STAMP_TEXT }, false);
    t.setScale(STAMP_SCALE);
    for (let i = 0; i < SLICES; i++) {
      const dt = scene.textures.addDynamicTexture(STAMP_KEY + i, w, sh);
      dt.draw(t, 2, 2 - i * sh);
    }
    t.destroy();
  }

  /**
   * @param {number} x world x of the crash @param {number} y world y
   * @param {{vx?:number, vy?:number}} vel inherited velocity (px/s)
   * @param {string} [subtitle] short cause line under the stamp, printable ASCII
   */
  start(x, y, vel, subtitle) {
    const scene = this.scene;
    this.level = effectsLevel(scene);
    this.on = true; this.t = 0; this.fxT = 0;
    this.cx = Math.round(x); this.cy = Math.round(y);
    this.vel = vel || { vx: 0, vy: 0 };
    const pal = scene.palette;
    // shard colours follow the sled's own cosmetic colours, with a text-coloured spark in the mix
    let cols = [pal.magenta, pal.cyan, pal.text];
    try {
      const s = scene.sled;
      if (s && typeof s._cosmetic === 'function') cols = [s._cosmetic('rider', pal.magenta), s._cosmetic('glow', pal.cyan), pal.text];
    } catch (e) { /* palette fallback */ }
    this.cols = cols;
    if (this.level !== 'off') {
      const rich = this.level === 'full';
      const n = rich ? SHARDS : 16;
      for (let i = 0; i < SHARDS; i++) {
        const s = this.shards[i];
        s.on = i < n;
        if (!s.on) continue;
        const a = (i / n) * Math.PI * 2 + this.rng.range(-0.18, 0.18);
        const sp = this.rng.range(90, 300);
        s.x = this.cx; s.y = this.cy;
        s.vx = Math.cos(a) * sp + (this.vel.vx || 0) * 0.25;
        s.vy = Math.sin(a) * sp * 0.9 - 70 + (this.vel.vy || 0) * 0.15;
        s.size = this.rng.chance(0.3) ? 4 : 3;
        s.col = cols[i % cols.length];
        s.ph = 0;
        for (let k = 0; k < 3; k++) { s.hx[k] = s.x; s.hy[k] = s.y; }
      }
    }
    this._buildStamp(subtitle);
  }

  _buildStamp(subtitle) {
    this._destroyStamp();
    this._buildStampTexture();
    const scene = this.scene;
    const pal = scene.palette;
    const tw = STAMP_TEXT.length * 6 * STAMP_SCALE + 8, th = 7 * STAMP_SCALE + 6;
    const cx = GAME_WIDTH / 2, cy = 46;
    const c = scene.add.container(0, 0).setScrollFactor(0).setDepth(101);
    this.band = scene.add.graphics();
    c.add(this.band);
    this.layers = [];
    const defs = [{ col: pal.cyan, dx: -1, a: 0.85 }, { col: pal.magenta, dx: 1, a: 0.85 }, { col: pal.text, dx: 0, a: 1 }];
    for (const d of defs) {
      const slices = [];
      for (let i = 0; i < SLICES; i++) {
        const sh = Math.ceil(th / SLICES), sy = i * sh;
        const im = scene.add.image(cx - tw / 2, cy - th / 2 + sy, STAMP_KEY + i).setOrigin(0, 0);
        im.setTint(d.col).setAlpha(0);
        c.add(im);
        slices.push(im);
      }
      this.layers.push({ ...d, slices });
    }
    this.stamp = c;
    this.geo = { cx, cy, tw, th, sh: Math.ceil(th / SLICES) };
    this.subText = subtitle ? String(subtitle).toUpperCase().replace(/[^ -~]/g, '') : '';
    if (this.subText) {
      this.sub = scene.add.bitmapText(Math.round(cx - (this.subText.length * 6) / 2), cy + th / 2 + 6, FONT_KEY, this.subText);
      this.sub.setTint(pal.text).setAlpha(0);
      c.add(this.sub);
    }
    this.applyZoomCompensation(scene.cameras.main.zoom ? 1 / scene.cameras.main.zoom : 1,
      (GAME_WIDTH * (scene.cameras.main.zoom - 1)) / (2 * scene.cameras.main.zoom),
      (GAME_HEIGHT * (scene.cameras.main.zoom - 1)) / (2 * scene.cameras.main.zoom));
  }

  applyZoomCompensation(k, px, py) {
    if (this.stamp && this.stamp.scene) this.stamp.setScale(k).setPosition(px, py);
  }

  _destroyStamp() {
    if (this.stamp) { try { this.stamp.destroy(); } catch (e) { /* gone */ } }
    this.stamp = null; this.layers = []; this.band = null; this.sub = null;
  }

  /** @param {number} dtMs real frame ms @param {number} fxDtMs the slowed FX clock (CrashReport.crashBeat) */
  update(dtMs, fxDtMs) {
    if (!this.on) return;
    this.t += dtMs;
    this.fxT += fxDtMs;
    const g = this.gfx;
    g.clear();
    const pal = this.scene.palette;
    if (this.level !== 'off') this._drawWorld(g, pal, fxDtMs);
    this._drawStamp(pal);
  }

  _drawWorld(g, pal, fxDtMs) {
    const rich = this.level === 'full';
    const dt = fxDtMs / 1000;
    // concentric pixel rings, radius in 4px steps, stamped as 3px squares on a 2px grid
    const rings = rich ? RING_COUNT : 1;
    for (let r = 0; r < rings; r++) {
      const u = (this.fxT - r * 110) / (rich ? 640 : 900);
      if (u <= 0 || u >= 1) continue;
      const radius = snap(6 + 104 * (1 - (1 - u) * (1 - u)), 4);
      const n = Math.max(8, Math.floor((Math.PI * 2 * radius) / 5));
      const sz = u < 0.5 ? 3 : 2;
      g.fillStyle(pal.danger, 0.95 * (1 - u));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        g.fillRect(snap(this.cx + Math.cos(a) * radius, 2), snap(this.cy + Math.sin(a) * radius * 0.82, 2), sz, sz);
      }
    }
    // shards with three ghost trail frames, stepped so the trail reads as frames not a smear
    for (const s of this.shards) {
      if (!s.on) continue;
      s.ph += fxDtMs;
      if (rich && s.ph >= 38) {
        s.ph -= 38;
        s.hx[2] = s.hx[1]; s.hy[2] = s.hy[1]; s.hx[1] = s.hx[0]; s.hy[1] = s.hy[0]; s.hx[0] = s.x; s.hy[0] = s.y;
      }
      s.vy += 420 * dt;
      s.vx *= 1 - 1.4 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      const life = 1 - this.fxT / 1400;
      if (life <= 0) { s.on = false; continue; }
      if (rich) {
        for (let k = 2; k >= 0; k--) {
          g.fillStyle(s.col, (0.15 + 0.12 * (3 - k)) * life);
          g.fillRect(Math.round(s.hx[k]), Math.round(s.hy[k]), s.size, s.size);
        }
      }
      g.fillStyle(s.col, Math.min(1, life * 1.4));
      g.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
    }
  }

  _drawStamp(pal) {
    if (!this.stamp || !this.stamp.scene) return;
    const { cx, cy, tw, th, sh } = this.geo;
    const frozen = this.level !== 'full';
    const tt = this.t - STAMP_IN_MS;
    const vis = tt > 0;
    const u = Math.min(1, Math.max(0, tt / (STAMP_SNAP_MS - STAMP_IN_MS)));
    // dark band + danger rules behind the stamp (crisp pixel rects), growing in two stepped beats
    const band = this.band;
    band.clear();
    if (vis) {
      const hh = frozen || u > 0.25 ? th + 12 : th - 6;
      band.fillStyle(pal.bg, 0.78); band.fillRect(0, cy - hh / 2, GAME_WIDTH, hh);
      band.fillStyle(pal.danger, 0.95);
      band.fillRect(0, cy - hh / 2 - 2, GAME_WIDTH, 2); band.fillRect(0, cy + hh / 2, GAME_WIDTH, 2);
    }
    const step = Math.floor(this.t / 40);
    const hashf = (a, b) => { let x = Math.imul(a + 17, 374761393) ^ Math.imul(b + 5, 668265263); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
    for (const L of this.layers) {
      for (let i = 0; i < SLICES; i++) {
        const im = L.slices[i];
        if (!vis) { im.setAlpha(0); continue; }
        let dx = 0;
        if (!frozen) {
          const mag = Math.floor((1 - u) * 44) * (u < 1 ? 1 : 0);
          dx = Math.round((hashf(step, i) * 2 - 1) * mag);
          // after the snap, an occasional 1-frame glitch keeps it alive
          if (u >= 1 && hashf(step >> 2, i + 9) > 0.965) dx = Math.round((hashf(step, i + 3) * 2 - 1) * 6);
        }
        const split = frozen ? 0 : (u < 1 ? Math.round((1 - u) * 12) : 2);
        im.setPosition(Math.round(cx - tw / 2 + dx + L.dx * split), Math.round(cy - th / 2 + i * sh));
        im.setAlpha(frozen ? Math.min(1, tt / 120) * (L.dx === 0 ? 1 : 0.0) : L.a * (L.dx === 0 && u < 0.2 ? 0.6 : 1));
      }
    }
    if (this.sub) this.sub.setAlpha(vis && u > 0.6 ? 1 : 0);
  }

  destroy() {
    this.on = false;
    this._destroyStamp();
    try { this.gfx.destroy(); } catch (e) { /* gone */ }
    this.gfx = null;
    for (let i = 0; i < SLICES; i++) {
      try { if (this.scene?.textures?.exists?.(STAMP_KEY + i)) this.scene.textures.remove(STAMP_KEY + i); } catch (e) { /* ignore */ }
    }
  }
}
