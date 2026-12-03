/**
 * OWNER: gameplay engineer.
 * #636 cosmetic pass: the in-run SKY, SPEED TUNNEL and AMBIENT PARTICLES. Draw-only: it reads the camera scroll, the run
 * clock, the rider speed and the beat strength, and writes pixels. Nothing here touches physics, terrain, hazards,
 * scoring, replay or any gameplay RNG. Layout randomness comes once, in the constructor, from the run's own visual
 * stream (`runRandom.visualFx.fork('atmosphere')`), never Math.random; every frame is then a pure function of
 * (scrollX, timeMs, speed) so nothing accumulates and a palette toggle repaints identically.
 *
 * Colour comes from palette keys only (never `danger`), so colour-blind mode and biome tints apply for free.
 * Alpha is stepped (a few fixed levels) and edges are crisp: this is a CRT arcade poster, not a smooth gradient.
 * Backdrop values stay darker than terrain edges and telegraphs; ambient motes are small and low alpha.
 */
import { GAME_WIDTH, GAME_HEIGHT, REG, SCORING } from '../constants.js';
import { mixColor } from '../ui/MenuArt.js';
import { effectsLevel } from '../systems/EffectsLevel.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';

const W = GAME_WIDTH;
const H = GAME_HEIGHT;
/** Screen y of the horizon: the sun sits on it, the grid floor and the speed tunnel vanish into it. */
export const HORIZON_Y = Math.round(H * 0.5);
export const SPEED_TIER_KEYS = Object.freeze(['lime', 'amber', 'magenta']);

// ------------------------------------------------------------------ effects level (local, swapped for EffectsLevel later)

/** 'full' | 'reduced' | 'off' from the live settings (systems/EffectsLevel.js; reduce motion caps full at reduced). */
export function effectsLevelOf(scene, reducedMotion = false) {
  let st;
  try { st = scene?.game?.registry?.get?.(REG.SETTINGS); } catch { st = undefined; }
  return effectsLevel(st, reducedMotion);
}

// ------------------------------------------------------------------ per-biome look (SKY_LOOKS)

/**
 * Extra look per motif, beside Background's SKY_PRESETS (bands/stars/sun).
 *  sunTop/sunBot  palette keys the sun gradient runs between
 *  grid           palette key of the perspective floor, null = none
 *  hero           a biome-only backdrop element: 'shafts' | 'crystal' | 'heat' | null
 *  ambient        key into AMBIENT_SPECS
 */
export const SKY_LOOK_DEFAULT = Object.freeze({ sunTop: 'amber', sunBot: 'magenta', grid: 'cyan', gridA: 1, hero: null, ambient: null, shoot: 1 });
export const SKY_LOOKS = Object.freeze({
  drift: Object.freeze({ sunTop: 'amber', sunBot: 'cyan', grid: 'lime', gridA: 0.8, hero: null, ambient: null, shoot: 1 }),
  terraces: Object.freeze({ sunDy: -34, sunTop: 'amber', sunBot: 'amber', grid: 'amber', gridA: 0.8, hero: 'heat', ambient: 'sand', shoot: 0 }),
  currents: Object.freeze({ skyKey: 'cyan', sunTop: 'cyan', sunBot: 'cyan', grid: null, gridA: 0, hero: 'shafts', ambient: 'bubbles', shoot: 0 }),
  facets: Object.freeze({ sunTop: 'cyan', sunBot: 'magenta', grid: null, gridA: 0, hero: 'crystal', ambient: 'glints', shoot: 0 }),
  stars: Object.freeze({ sunTop: 'text', sunBot: 'cyan', grid: 'cyan', gridA: 0.55, hero: null, ambient: 'dust', shoot: 3 }),
  'candy-stripes': Object.freeze({ sunTop: 'amber', sunBot: 'magenta', grid: 'lime', gridA: 0.8, hero: null, ambient: 'sprinkles', shoot: 1 }),
  jellyfish: Object.freeze({ sunTop: 'lime', sunBot: 'magenta', grid: 'cyan', gridA: 0.7, hero: null, ambient: 'spores', shoot: 1 }),
  'brass-pipes': Object.freeze({ sunTop: 'amber', sunBot: 'amber', grid: 'amber', gridA: 0.7, hero: null, ambient: 'steam', shoot: 0 }),
  'dew-drops': Object.freeze({ sunTop: 'lime', sunBot: 'amber', grid: 'lime', gridA: 0.7, hero: null, ambient: 'pollen', shoot: 1 }),
  vents: Object.freeze({ sunTop: 'amber', sunBot: 'magenta', grid: null, gridA: 0, hero: 'heat', ambient: 'embers', shoot: 0 }),
});
export function skyLookFor(motif) {
  return (typeof motif === 'string' && Object.prototype.hasOwnProperty.call(SKY_LOOKS, motif) && SKY_LOOKS[motif]) || SKY_LOOK_DEFAULT;
}

/**
 * Ambient particle kinds. `n` is the full-effects count PER LAYER (far, near); the table is capped at AMBIENT_MAX.
 * `vx/vy` px per second at the near layer (far layer is 0.5x), `size` px, `keys` palette keys it cycles through.
 */
export const AMBIENT_MAX = 28;
export const AMBIENT_SPECS = Object.freeze({
  sand: Object.freeze({ n: 14, vx: -150, vy: 4, size: 1, keys: ['amber', 'text'], shape: 'dash', alpha: 0.5 }),
  bubbles: Object.freeze({ n: 12, vx: -6, vy: -34, size: 2, keys: ['cyan', 'text'], shape: 'ring', alpha: 0.6 }),
  glints: Object.freeze({ n: 10, vx: -4, vy: 0, size: 3, keys: ['cyan', 'text', 'magenta'], shape: 'glint', alpha: 0.85 }),
  dust: Object.freeze({ n: 12, vx: -10, vy: 3, size: 1, keys: ['text', 'cyan'], shape: 'dot', alpha: 0.55 }),
  sprinkles: Object.freeze({ n: 14, vx: -10, vy: 26, size: 3, keys: ['amber', 'lime', 'cyan', 'magenta'], shape: 'sprinkle', alpha: 0.7 }),
  spores: Object.freeze({ n: 10, vx: -5, vy: -12, size: 3, keys: ['lime', 'cyan'], shape: 'spore', alpha: 0.65 }),
  steam: Object.freeze({ n: 8, vx: -12, vy: -30, size: 4, keys: ['text'], shape: 'puff', alpha: 0.3 }),
  pollen: Object.freeze({ n: 12, vx: -8, vy: -5, size: 2, keys: ['lime', 'amber'], shape: 'pollen', alpha: 0.7 }),
  embers: Object.freeze({ n: 14, vx: -22, vy: -48, size: 2, keys: ['amber', 'magenta', 'text'], shape: 'ember', alpha: 0.8 }),
});

/** Integer hash of (n, seed) to [0, 1). Pure. */
export function h01(n, seed) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((seed | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const wrap = (v, n) => ((v % n) + n) % n;
const step4 = (v) => Math.round(v * 4) / 4;

/** Speed tier index 0..2 for a speed (-1 below FAST). Same thresholds as the HUD (SCORING.speedStyle). */
export function tunnelTier(speedPxS) {
  const tiers = SCORING.speedStyle;
  let idx = -1;
  for (let i = 0; i < tiers.length; i++) if (speedPxS >= tiers[i].minPxS) idx = i;
  return idx;
}

/** How many tunnel lines, how long and how bright, per tier. Pure and stepped. */
export const TUNNEL_TIERS = Object.freeze([
  Object.freeze({ lines: 10, inner: 0.62, len: 0.12, alpha: 0.32 }),
  Object.freeze({ lines: 18, inner: 0.52, len: 0.2, alpha: 0.45 }),
  Object.freeze({ lines: 30, inner: 0.42, len: 0.3, alpha: 0.62 }),
]);

export class Atmosphere {
  constructor(scene) {
    this.scene = scene;
    const rng = scene?.runRandom?.visualFx?.fork?.('atmosphere') || cosmeticRandom('visual/atmosphere');
    this.seed = (rng.next() * 0x7fffffff) | 0;
    this._rng = rng;
    this.nextShoot = 2500 + rng.next() * 4000;
    this.shoot = null;
    this.gridPhase = 0;
    this._lastT = null;
    this.level = 'full';
    this._palRef = null;
    this.pal = null;
    this.kind = null;
    this.tab = null; // ambient layout table
    this.tabCount = 0;
  }

  /** Re-resolve the effects level (cheap; called on palette/motif change and every second). */
  refreshLevel(reducedMotion = false) { this.level = effectsLevelOf(this.scene, reducedMotion); }

  /** Derived stepped colours for a palette + look. Cached on the palette object identity and the look. */
  derive(p, look, bandK = 1) {
    if (this._palRef === p && this._look === look && this._bandK === bandK && this.pal) return this.pal;
    this._bandK = bandK;
    const top = p[look.sunTop] ?? p.amber;
    const bot = p[look.sunBot] ?? p.magenta;
    const sun = [];
    for (let i = 0; i < 6; i++) sun.push(mixColor(mixColor(p.bg, top, 0.82), mixColor(p.bg, bot, 0.82), i / 5));
    const sky = [];
    for (let i = 0; i < 10; i++) sky.push(mixColor(p.bg, p[look.skyKey || 'magenta'] ?? p.magenta, Math.min(0.6, (0.05 + 0.3 * (i / 9) * (i / 9)) * Math.max(0.3, bandK))));
    this._palRef = p; this._look = look;
    this.pal = { sun, sky, halo: mixColor(p.bg, bot, 0.5), grid: look.grid ? p[look.grid] : null };
    return this.pal;
  }

  // ------------------------------------------------------------------ ambient layout table

  setAmbient(kindId) {
    if (kindId === this.kind && this.tab) return;
    this.kind = kindId;
    const spec = kindId && AMBIENT_SPECS[kindId];
    this.tab = null; this.tabCount = 0;
    if (!spec) return;
    const per = Math.min(spec.n, AMBIENT_MAX / 2);
    const n = per * 2;
    const t = { x: new Float32Array(n), y: new Float32Array(n), ph: new Float32Array(n), sp: new Float32Array(n), k: new Uint8Array(n), z: new Uint8Array(n) };
    const r = this._rng.fork('amb/' + kindId);
    for (let i = 0; i < n; i++) {
      t.x[i] = r.next() * W; t.y[i] = r.next() * H; t.ph[i] = r.next() * 6.283; t.sp[i] = 0.7 + r.next() * 0.6;
      t.k[i] = (r.next() * spec.keys.length) | 0; t.z[i] = i < per ? 0 : 1; // first half far, second near
    }
    this.tab = t; this.tabCount = n; this.spec = spec;
  }

  /**
   * Draw one ambient layer (0 far, 1 near). `reduced` = reduced motion (time frozen), `p` the palette.
   * Count scales with the effects level: full all, reduced half, off none.
   */
  drawAmbient(g, layer, p, scrollX, timeMs, reduced) {
    const tab = this.tab; const spec = this.spec;
    if (!tab || !spec || this.level === 'off') return;
    const per = tab.x.length >> 1;
    const cnt = this.level === 'reduced' ? per >> 1 : per;
    const t = reduced ? 0 : timeMs / 1000 * (this.level === 'reduced' ? 0.5 : 1);
    const zf = layer === 0 ? 0.5 : 1;
    const par = layer === 0 ? 0.06 : 0.16; // camera parallax: near drifts more
    const base = layer * per;
    const shape = spec.shape;
    const sz = spec.size + layer;
    const a0 = spec.alpha * (layer === 0 ? 0.6 : 1);
    for (let j = 0; j < cnt; j++) {
      const i = base + j;
      const sp = tab.sp[i];
      const ph = tab.ph[i];
      let x = wrap(tab.x[i] + spec.vx * zf * sp * t - scrollX * par, W + 8) - 4;
      let y = wrap(tab.y[i] + spec.vy * zf * sp * t, H);
      const col = p[spec.keys[tab.k[i]]] ?? p.text;
      // stepped alpha twinkle, never smooth
      const tw = Math.floor((Math.sin(t * 2.2 * sp + ph) + 1) * 1.5); // 0..2 (3 for the very top)
      const a = a0 * (0.55 + 0.225 * Math.min(2, tw));
      const xi = Math.floor(x); const yi = Math.floor(y);
      if (shape === 'dot') {
        g.fillStyle(col, a); g.fillRect(xi, yi, sz, sz);
      } else if (shape === 'dash') {
        // wind-blown streak: long thin dash, wavy in y
        const wob = Math.floor(Math.sin(t * 1.3 + ph) * 3);
        g.fillStyle(col, a); g.fillRect(xi, yi + wob, 4 + layer * 5, 1);
      } else if (shape === 'ring') {
        // bubble: hollow ring rising with a sideways wobble
        x += Math.sin(t * 1.4 + ph) * 4;
        g.lineStyle(1, col, a); g.strokeCircle(Math.floor(x), yi, 1 + ((ph * 1.7) | 0) % 3 + layer);
      } else if (shape === 'glint') {
        // four-point sparkle that blinks in place
        const f = Math.floor(wrap(t * 1.1 * sp + ph, 3)); // 0,1,2: off-ish, small, big
        if (f === 0) continue;
        const r = f === 2 ? 3 : 2;
        g.fillStyle(col, a);
        g.fillRect(xi - r, yi, r * 2 + 1, 1); g.fillRect(xi, yi - r, 1, r * 2 + 1);
        if (f === 2) { g.fillStyle(p.text, a * 0.8); g.fillRect(xi, yi, 1, 1); }
      } else if (shape === 'sprinkle') {
        // sugar sprinkle: 3x1 bar that tumbles between horizontal and vertical
        const flip = Math.floor(t * 3 * sp + ph) & 1;
        g.fillStyle(col, a);
        if (flip) g.fillRect(xi, yi, 1, 3); else g.fillRect(xi, yi, 3, 1);
      } else if (shape === 'spore') {
        // jelly spore: bright core with a 4-neighbour halo that pulses in three steps
        x += Math.sin(t * 0.8 + ph) * 6;
        const xs = Math.floor(x);
        const pulse = Math.floor(wrap(t * 1.2 * sp + ph, 3));
        g.fillStyle(col, a); g.fillRect(xs, yi, 1, 1);
        if (pulse >= 1) { g.fillStyle(col, a * 0.5); g.fillRect(xs - 1, yi, 1, 1); g.fillRect(xs + 1, yi, 1, 1); g.fillRect(xs, yi - 1, 1, 1); g.fillRect(xs, yi + 1, 1, 1); }
        if (pulse === 2) { g.fillStyle(col, a * 0.25); g.fillRect(xs - 2, yi, 1, 1); g.fillRect(xs + 2, yi, 1, 1); g.fillRect(xs, yi - 2, 1, 1); g.fillRect(xs, yi + 2, 1, 1); }
      } else if (shape === 'puff') {
        // steam puff: grows as it rises, fades in steps (life from the y wrap)
        const life = 1 - yi / H;
        const r = 2 + Math.floor(life * 4) + layer;
        const fade = life < 0.25 ? 0.4 : life < 0.5 ? 0.7 : 1;
        g.fillStyle(col, a * fade); g.fillRect(xi - r, yi - r, r * 2, r * 2);
        g.fillStyle(col, a * fade * 0.6); g.fillRect(xi - r + 1, yi - r - 1, r * 2 - 2, 1);
      } else if (shape === 'pollen') {
        // lazy lissajous loop with a tiny cross
        x += Math.sin(t * 0.7 + ph) * 8; y += Math.cos(t * 0.9 + ph) * 5;
        const xs = Math.floor(x); const ys = Math.floor(y);
        g.fillStyle(col, a); g.fillRect(xs, ys, 1, 1);
        if (layer === 1) { g.fillStyle(col, a * 0.5); g.fillRect(xs - 1, ys, 1, 1); g.fillRect(xs + 1, ys, 1, 1); g.fillRect(xs, ys - 1, 1, 1); g.fillRect(xs, ys + 1, 1, 1); }
      } else if (shape === 'ember') {
        // rising ember with a pixel trail; flickers between two brightness steps
        const fl = Math.floor(t * 9 * sp + ph) & 1;
        g.fillStyle(col, fl ? a : a * 0.6); g.fillRect(xi, yi, sz, sz);
        g.fillStyle(col, a * 0.3); g.fillRect(xi + 1, yi + sz + 1, 1, 2);
      }
    }
  }

  // ------------------------------------------------------------------ speed tunnel

  /** Radial lines from the vanishing point, tiered by speed. Returns nothing; draws crisp 1px lines. */
  drawTunnel(g, p, speedPxS, timeMs, reduced, vx, vy) {
    if (this.level === 'off' || reduced) return; // fast radial motion: not under reduce motion
    const tier = tunnelTier(speedPxS);
    if (tier < 0) return;
    const T = TUNNEL_TIERS[tier];
    const n = this.level === 'reduced' ? T.lines >> 1 : T.lines;
    const col = p[SPEED_TIER_KEYS[tier]] ?? p.text;
    const maxR = Math.sqrt(W * W + H * H) * 0.5 + 20;
    const t = reduced ? 0 : timeMs / 1000;
    const flow = this.level === 'reduced' ? 0.5 : 1;
    g.lineStyle(1, col, step4(T.alpha));
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const ang = (i + h01(i, this.seed) * 0.8) / n * 6.2832;
      // each line streams outward in a loop; the head runs ahead of the tail
      const f = wrap(h01(i, this.seed + 7) + t * (0.7 + h01(i, 3) * 0.6 + tier * 0.35) * flow, 1);
      const r0 = maxR * (T.inner + (1 - T.inner) * f * f);
      const r1 = r0 + maxR * T.len * (0.3 + f);
      const c = Math.cos(ang); const s = Math.sin(ang);
      g.moveTo(Math.floor(vx + c * r0), Math.floor(vy + s * r0));
      g.lineTo(Math.floor(vx + c * r1), Math.floor(vy + s * r1));
    }
    g.strokePath();
  }

  // ------------------------------------------------------------------ shooting star

  drawShootingStar(g, p, timeMs, reduced, allowed) {
    if (!allowed || reduced || this.level === 'off') { this.shoot = null; return; }
    if (this._lastT != null && timeMs < this._lastT - 1000) { this.nextShoot = timeMs + 2000; this.shoot = null; }
    this._lastT = timeMs;
    if (!this.shoot && timeMs >= this.nextShoot) {
      const r = this._rng;
      this.shoot = { t0: timeMs, x: 80 + r.next() * (W - 120), y: 8 + r.next() * (HORIZON_Y * 0.5), dx: -(1.2 + r.next() * 0.6), dy: 0.5 + r.next() * 0.3 };
      this.nextShoot = timeMs + 6000 + r.next() * 9000;
    }
    const s = this.shoot;
    if (!s) return;
    const age = (timeMs - s.t0) / 520;
    if (age >= 1) { this.shoot = null; return; }
    const d = age * 150;
    const hx = s.x + s.dx * d; const hy = s.y + s.dy * d;
    // head + 3 stepped tail segments
    for (let k = 0; k < 4; k++) {
      g.fillStyle(k === 0 ? p.text : p.cyan, [1, 0.6, 0.35, 0.18][k] * (age > 0.7 ? (1 - age) / 0.3 : 1));
      g.fillRect(Math.floor(hx - s.dx * k * 5), Math.floor(hy - s.dy * k * 5), 2, 1);
      g.fillRect(Math.floor(hx - s.dx * (k * 5 + 2.5)), Math.floor(hy - s.dy * (k * 5 + 2.5)), 2, 1);
    }
  }
}

// ------------------------------------------------------------------ sky poster pieces (all draw into one Graphics)

const SUN_R = 42;

/** Stepped sky gradient from the top of the screen to the horizon. @param {number} k preset band strength (0 = none) */
export function drawSkyBands(g, p, pal, k, pad = 0) {
  if (!(k > 0)) return;
  const n = pal.sky.length;
  const bh = HORIZON_Y / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle(pal.sky[i], Math.min(1, 0.55 + 0.45 * k));
    g.fillRect(-pad, Math.floor(i * bh), W + 2 * pad, Math.ceil(bh) + 1);
  }
}

/** Stepped, banded (not smooth) glow rings behind the sun. */
function haloRings(g, pal, cx, cy, r, rings, pulse) {
  const n = rings + (pulse >= 2 ? 1 : 0);
  for (let k = n; k >= 1; k--) {
    g.fillStyle(pal.halo, 0.07);
    g.fillCircle(cx, cy, r + k * 7);
  }
}

/**
 * Striped synthwave sun: the lower part is sliced by horizontal gaps that thicken downward and scroll.
 * Stripes are 2px rows with whole-pixel edges; the disc is clipped at the horizon (the sun sets into the grid).
 */
export function drawStripedSun(g, pal, cx, cy, rx, ry, timeMs, reduced, pulse) {
  haloRings(g, pal, cx, cy, Math.max(rx, ry), 4, pulse);
  const top = Math.floor(cy - ry);
  const bot = Math.min(HORIZON_Y, Math.ceil(cy + ry));
  const phase = reduced ? 0 : Math.floor(timeMs / 1000 * 6);
  const P = 10;
  const a = Math.min(1, 0.82 + 0.05 * pulse);
  for (let y = top; y < bot; y += 2) {
    const dy = y + 1 - cy;
    const e = 1 - (dy * dy) / (ry * ry);
    if (e <= 0) continue;
    const u = (y - top) / (2 * ry);
    if (u > 0.4) {
      const gap = 1 + Math.floor((u - 0.4) / 0.6 * 6); // 1..7 px of 10
      if (wrap(y - phase, P) < gap) continue;
    }
    const hw = Math.round(rx * Math.sqrt(e));
    g.fillStyle(pal.sun[Math.min(5, Math.floor(u * 6))], a);
    g.fillRect(Math.floor(cx) - hw, y, hw * 2, Math.min(2, bot - y));
  }
}

/** Plain stepped glow disc (volcano). */
export function drawGlowSun(g, pal, cx, cy, rx, ry, pulse) {
  haloRings(g, pal, cx, cy, Math.max(rx, ry), 5, pulse);
  const top = Math.floor(cy - ry);
  const bot = Math.min(HORIZON_Y, Math.ceil(cy + ry));
  for (let y = top; y < bot; y += 2) {
    const dy = y + 1 - cy;
    const e = 1 - (dy * dy) / (ry * ry);
    if (e <= 0) continue;
    const hw = Math.round(rx * Math.sqrt(e));
    g.fillStyle(pal.sun[Math.min(5, Math.floor((y - top) / (2 * ry) * 6))], 0.9);
    g.fillRect(Math.floor(cx) - hw, y, hw * 2, Math.min(2, bot - y));
  }
}

/** A moon: pale disc, craters, stepped halo. */
export function drawMoon(g, p, pal, cx, cy, pulse) {
  const r = SUN_R * 0.62;
  haloRings(g, pal, cx, cy, r, 3, pulse);
  g.fillStyle(mixColor(p.bg, p.text, 0.7), 1);
  g.fillCircle(cx, cy, r);
  g.fillStyle(mixColor(p.bg, p.text, 0.45), 1);
  g.fillCircle(cx - 8, cy - 6, 5); g.fillCircle(cx + 7, cy + 7, 3.5); g.fillCircle(cx - 2, cy + 12, 2.5);
  g.fillStyle(mixColor(p.bg, p.text, 0.9), 1);
  g.fillRect(Math.floor(cx - r * 0.7), Math.floor(cy - r * 0.55), 6, 1); // limb light
}

/** Dandelion burst: a small disc with stepped radial rays that turn slowly. */
export function drawRaySun(g, p, pal, cx, cy, timeMs, reduced, pulse) {
  haloRings(g, pal, cx, cy, 26, 3, pulse);
  g.fillStyle(pal.sun[1], 0.95);
  g.fillCircle(cx, cy, 24);
  g.fillStyle(pal.sun[3], 1);
  g.fillCircle(cx, cy, 14);
  const rot = reduced ? 0 : Math.floor(timeMs / 1000 * 2) / 2 * 0.12;
  g.lineStyle(1, pal.sun[0], 0.85);
  g.beginPath();
  for (let i = 0; i < 20; i++) {
    const a = rot + i * 0.31416;
    const r0 = 28; const r1 = i & 1 ? 42 : 36;
    g.moveTo(Math.floor(cx + Math.cos(a) * r0), Math.floor(cy + Math.sin(a) * r0));
    g.lineTo(Math.floor(cx + Math.cos(a) * r1), Math.floor(cy + Math.sin(a) * r1));
  }
  g.strokePath();
}

/** Horizon glow: stepped bands above the line, a bright line, a faint reflection below. */
export function drawHorizonGlow(g, p, pal, pulse) {
  const c = pal.sun[4];
  const al = [0.34, 0.22, 0.13, 0.07];
  for (let i = 0; i < 4; i++) { g.fillStyle(c, al[i]); g.fillRect(0, HORIZON_Y - 2 - i * 3, W, 3); }
  g.fillStyle(mixColor(c, p.text, 0.3), Math.min(1, 0.8 + 0.06 * pulse));
  g.fillRect(0, HORIZON_Y, W, 1);
}

/** Perspective grid floor: lines converge on (vx, horizon); verticals slide with the camera, rows creep toward the viewer. */
export function drawGridFloor(g, p, pal, vx, scrollX, phase, gridA, pulse, opaque) {
  const gh = H - HORIZON_Y;
  if (opaque) {
    g.fillStyle(p.bg, 1); g.fillRect(0, HORIZON_Y, W, gh);
    g.fillStyle(mixColor(p.bg, pal.grid, 0.08), 1); g.fillRect(0, HORIZON_Y, W, gh);
  }
  const k = gridA * (1 + 0.16 * pulse);
  const LANE = 56;
  const slide = wrap(scrollX * 0.5, LANE);
  g.lineStyle(1, pal.grid, Math.min(1, 0.4 * k));
  g.beginPath();
  for (let i = -12; i <= 12; i++) {
    const xb = vx + i * LANE - slide;
    g.moveTo(Math.floor(vx + (xb - vx) * 0.04), HORIZON_Y + 1);
    g.lineTo(Math.floor(xb), H);
  }
  g.strokePath();
  // rows: perspective spacing, three alpha steps by distance
  for (let band = 0; band < 3; band++) {
    g.lineStyle(1, pal.grid, Math.min(1, (0.16 + band * 0.16) * k));
    g.beginPath();
    for (let r = 0; r < 9; r++) {
      const d = ((r + phase) / 9);
      const dd = d * d;
      if ((dd < 0.12 ? 0 : dd < 0.4 ? 1 : 2) !== band) continue;
      const y = Math.floor(HORIZON_Y + 1 + dd * gh);
      g.moveTo(0, y); g.lineTo(W, y);
    }
    g.strokePath();
  }
}

/** Underwater: stepped surface shimmer and slanted light shafts (three nested widths each, so the core is brighter). */
export function drawLightShafts(g, p, scrollX, timeMs, reduced, pulse) {
  const t = reduced ? 0 : timeMs / 1000;
  // surface
  const sw = [0.2, 0.12, 0.06];
  for (let i = 0; i < 3; i++) { g.fillStyle(p.cyan, sw[i]); g.fillRect(0, i * 4, W, 4); }
  g.lineStyle(1, p.cyan, 0.55);
  g.beginPath();
  for (let x = 0; x <= W; x += 4) {
    const y = 12 + Math.floor(Math.sin(x * 0.07 + t * 1.4) * 2);
    if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.strokePath();
  const off = wrap(scrollX * 0.04, 120);
  const slant = 80;
  const bottom = H * 0.9;
  for (let i = -1; i < 5; i++) {
    const sway = reduced ? 0 : Math.floor(Math.sin(t * 0.35 + i * 1.7) * 8);
    const x = i * 120 + 30 - off + sway;
    const w = 30 + ((i + 8) % 3) * 10;
    for (let s = 0; s < 3; s++) {
      const ww = w * (1 - s * 0.32);
      const cx = x + w / 2;
      g.fillStyle(p.cyan, 0.045 + 0.004 * pulse);
      g.fillPoints([{ x: cx - ww / 2, y: 14 }, { x: cx + ww / 2, y: 14 }, { x: cx + ww / 2 - slant * 0.9, y: bottom }, { x: cx - ww / 2 - slant * 0.9, y: bottom }], true);
    }
  }
  // caustic dapples: short bright dashes that blink in steps
  for (let i = 0; i < 14; i++) {
    const f = Math.floor(wrap(t * 1.3 + i * 0.37, 3));
    if (f === 0) continue;
    const x = wrap(h01(i, 11) * W - scrollX * 0.05, W);
    const y = 20 + h01(i, 12) * (H * 0.5);
    g.fillStyle(p.cyan, f === 2 ? 0.28 : 0.14);
    g.fillRect(Math.floor(x), Math.floor(y), 4 + (i % 3) * 2, 1);
  }
}

/** Crystal cavern: glowing prisms rising behind the ridges, with stepped glow pools that breathe in three steps. */
export function drawCrystalGlow(g, p, scrollX, timeMs, reduced, pulse) {
  const t = reduced ? 0 : timeMs / 1000;
  for (let i = 0; i < 6; i++) {
    const f = 0.04 + 0.03 * (i % 3);
    const x = wrap(i * 96 + h01(i, 5) * 40 - scrollX * f, W + 120) - 60;
    const hgt = 70 + h01(i, 6) * 60;
    const base = H * 0.64;
    const w = 14 + h01(i, 7) * 12;
    const key = i % 2 ? p.magenta : p.cyan;
    const br = Math.floor(wrap(t * 0.8 + i * 0.9, 3)); // 0..2 glow step
    for (let s = 3; s >= 1; s--) { g.fillStyle(key, 0.025 * (s + (s <= br ? 1 : 0))); g.fillEllipse(x, base - hgt * 0.5, w * (1.2 + s * 1.1), hgt * (0.6 + s * 0.35)); }
    const pts = [{ x: x - w / 2, y: base }, { x: x - w / 2, y: base - hgt * 0.7 }, { x, y: base - hgt }, { x: x + w / 2, y: base - hgt * 0.7 }, { x: x + w / 2, y: base }];
    g.fillStyle(key, 0.11 + 0.02 * pulse); g.fillPoints(pts, true);
    g.lineStyle(1, key, 0.55); g.strokePoints(pts, true, true);
    g.lineStyle(1, p.text, 0.3); g.lineBetween(Math.floor(x), base - hgt + 3, Math.floor(x), base - 4);
    g.lineBetween(Math.floor(x - w / 2), base - hgt * 0.7, Math.floor(x), base - 4);
  }
}

/** Heat shimmer: stepped strips above the horizon whose segments jog sideways in whole pixels. */
export function drawHeatShimmer(g, pal, timeMs, reduced) {
  const t = reduced ? 0 : timeMs / 1000;
  for (let row = 0; row < 3; row++) {
    const y = HORIZON_Y - 4 - row * 5;
    for (let s = 0; s < 8; s++) {
      const jog = Math.floor(Math.sin(t * 2 + s * 1.3 + row * 2) * 3);
      g.fillStyle(pal.sun[3], 0.2 - row * 0.05);
      g.fillRect(s * 64 + jog, y, 44, 1);
    }
  }
}
