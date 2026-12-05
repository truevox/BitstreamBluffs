/**
 * Read-only rider-relative terrain minimap (bottom-left, HudLayout.BOTTOM_LEFT_BANDS.minimap, 152 x 68).
 * Presentation only: it reads RunScene's live state and never writes to the sim, uses no sim RNG and no clock of its own.
 *
 * What it shows (native px, inside the frame):
 *  - Header row (y+3, scale 1): `BSOD 412M` on the left, coloured by how close the wall is (cyan, amber under the wall's
 *    danger range, danger and `!!` under BSOD_GAUGE.criticalPx); `AIR 3.5M` on the right (lime) while the sled is airborne.
 *  - BSOD gauge (y+12, 2 px): fills from the left as the wall closes in (empty at BSOD_GAUGE.rangePx, full at contact).
 *  - Chart (y+17 to y+h-4): the SAME deterministic terrain the sled rides, ~160 px behind to 800-1400 px ahead. On it:
 *    gaps (cut, danger ticks), launch lips (lime `^`), crash hazards (danger triangles, 9 x 7), brace hazards (amber 4 px squares),
 *    air hazards (diamonds at their height), Kodiak bears (amber dots, danger while lunging), the BSOD wall once it is
 *    inside the chart (danger block from the left), the rider (white dot) and, airborne, the jump: a faint trail of where
 *    the rider has been, a dotted ballistic arc to the forecast touchdown and an `x` there (lime, danger over a hazard or gap).
 * Shape, not colour alone, tells the marks apart, and the BSOD state is a word and a number.
 */
import { GAME_WIDTH, GAME_HEIGHT, SCENES, PIXELS_PER_METER } from '../constants.js';
import { rectsHit } from './HudLayout.js';
import { BSOD_DEFAULTS } from '../systems/BsodPursuit.js';
import { kodiakThreatening } from '../systems/Kodiaks.js';
import { isWarded } from '../systems/Wards.js';
import { isReducedMotion } from './Motion.js';

/** Alpha while the rider, a centre banner / strip, the song billboard or another HUD row paints over the map. */
export const MINIMAP_OCCLUDED_ALPHA = 0.28;
/** Redraw period (ms). 25 Hz keeps the airborne rider and arc smooth for a few dozen line segments. */
export const MINIMAP_REDRAW_MS = 40;
/** World px of terrain behind the rider. */
export const MINIMAP_BEHIND_PX = 160;
/**
 * BSOD gauge: empty at `rangePx` (or further), full at contact. `dangerPx` is the wall's own danger range (its wind and
 * sound start there): amber. Under `criticalPx` it turns danger and blinks (steady with reduced motion).
 */
export const BSOD_GAUGE = Object.freeze({ rangePx: 6000, dangerPx: BSOD_DEFAULTS.dangerRangePx, criticalPx: 1200 });
/** Rider trail (airborne jump arc behind the rider): positions kept, one per redraw. */
export const MINIMAP_TRAIL_MAX = 40;

/** Screen box the rider occupies (game px), padded so the map never crowds them. */
export function minimapRiderRect(riderScreenX, riderScreenY) {
  if (!Number.isFinite(riderScreenX) || !Number.isFinite(riderScreenY)) return null;
  return { x: riderScreenX - 16, y: riderScreenY - 24, w: 32, h: 34 };
}

/**
 * The map never moves for the rider or banners: it fades instead. Its slot comes from
 * HudLayout.bottomLeftStack (bottom-left; lifted only for touch buttons).
 */
export function minimapAlpha(rect, rider, dimmers = []) {
  if (!rect) return 1;
  if (rider && rectsHit(rect, rider, 2)) return MINIMAP_OCCLUDED_ALPHA;
  return dimmers.some((o) => rectsHit(rect, o)) ? MINIMAP_OCCLUDED_ALPHA : 1;
}

/**
 * Sample the SAME deterministic terrain as the physical sled, over a local span. Never display speculative POIs or fake
 * map coordinates. Returns points {u, x, y, v}: u is 0..1 across the span, v 0.18..0.82 down the terrain's own height
 * range. Sampling stops at the first non-finite height past the first point (terrain not generated yet); a span with
 * fewer than two good points is null.
 */
export function minimapTerrainProfile(heightAt, playerX, { behind = 150, ahead = 550, steps = 26 } = {}) {
  if (typeof heightAt !== 'function' || !Number.isFinite(playerX)) return null;
  const lo = Math.max(0, playerX - behind);
  const hi = Math.max(lo + 1, playerX + ahead);
  const points = [];
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i <= steps; i++) {
    const x = lo + ((hi - lo) * i) / steps;
    let y = NaN;
    try { y = heightAt(x); } catch { y = NaN; }
    if (!Number.isFinite(y)) break;
    min = Math.min(min, y);
    max = Math.max(max, y);
    points.push({ u: i / steps, x, y });
  }
  if (points.length < 2) return null;
  const height = Math.max(44, max - min);
  for (const p of points) p.v = 0.18 + (0.64 * (p.y - min)) / height;
  return { points, lo, hi, riderU: Math.max(0, Math.min(1, (playerX - lo) / (hi - lo))), minY: min, maxY: max };
}

/** World px of terrain to show ahead: about 2.5 screens of what is in front of the rider at this zoom (800 to 1400). */
export function minimapAheadPx(riderScreenX, zoom) {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const visible = (GAME_WIDTH - (Number.isFinite(riderScreenX) ? riderScreenX : GAME_WIDTH * 0.38)) / z;
  return Math.round(Math.max(800, Math.min(1400, visible * 2.5)));
}

/**
 * The BSOD gauge for a BsodPursuit snapshot ({active, gapPx}).
 * @returns {{active:boolean, meters:number, frac:number, level:'calm'|'near'|'critical', label:string}}
 */
export function bsodGauge(state, g = BSOD_GAUGE) {
  if (!state || !state.active || !Number.isFinite(state.gapPx)) return { active: false, meters: 0, frac: 0, level: 'calm', label: '' };
  const gap = Math.max(0, state.gapPx);
  const meters = Math.round(gap / PIXELS_PER_METER);
  const frac = Math.max(0, Math.min(1, 1 - gap / g.rangePx));
  const level = gap < g.criticalPx ? 'critical' : gap < g.dangerPx ? 'near' : 'calm';
  return { active: true, meters, frac, level, label: `${level === 'critical' ? '!! ' : ''}BSOD ${meters}M` };
}

/**
 * Everything worth marking between world x `lo` and `hi`, from plain run data. Hazards already hit / shattered / destroyed
 * and hazards a ward has switched off are left out.
 * @param {{hazards?:Iterable<object>, chunks?:object[], bears?:object[], isMuted?:(h:object)=>boolean}} src
 * @returns {{hazards:{x:number,y:number,air:boolean,kind:'crash'|'brace',w:number}[], gaps:{x0:number,x1:number}[],
 *   lips:{x:number}[], bears:{x:number,threat:boolean}[]}}
 */
export function minimapMarks({ hazards = [], chunks = [], bears = [], isMuted = null } = {}, lo, hi) {
  const out = { hazards: [], gaps: [], lips: [], bears: [] };
  for (const h of hazards) {
    if (!h || h.hit || h.shattered || h.destroyed || !h.def) continue;
    const x = Number.isFinite(h.cx) ? h.cx : h.spawn && h.spawn.x;
    if (!Number.isFinite(x) || x < lo || x > hi) continue;
    if (isMuted && isMuted(h)) continue;
    const crash = !h.def.onHit || h.def.onHit.effect === 'crash';
    out.hazards.push({ x, y: Number.isFinite(h.cy) ? h.cy : NaN, air: h.def.placement === 'air', kind: crash ? 'crash' : 'brace', w: h.w || 24 });
  }
  for (const ch of chunks) {
    if (!ch || ch.endX < lo || ch.startX > hi) continue;
    for (const g of ch.gaps || []) if (g.x1 >= lo && g.x0 <= hi) out.gaps.push({ x0: g.x0, x1: g.x1 });
    for (const l of ch.launches || []) if (l.x >= lo && l.x <= hi) out.lips.push({ x: l.x });
  }
  for (const k of bears) {
    if (!k || k.done || k.hit || !Number.isFinite(k.x) || k.x < lo || k.x > hi) continue;
    out.bears.push({ x: k.x, threat: kodiakThreatening(k) });
  }
  return out;
}

/**
 * Airborne jump forecast: the ballistic arc from the sled to the ground (the same rule as RunScene.airForecast) and its
 * touchdown x. Null on the ground.
 * @param {{x:number,y:number,vx:number,vy:number,grounded:boolean}} sled
 * @param {(x:number)=>number} heightAt
 * @param {number} [gravityPxS2]
 * @returns {{points:{x:number,y:number}[], landX:number|null, heightPx:number}|null}
 */
export function minimapJump(sled, heightAt, gravityPxS2 = 900, { stepMs = 40, maxMs = 2500 } = {}) {
  if (!sled || sled.grounded || typeof heightAt !== 'function') return null;
  const { x, y, vx, vy } = sled;
  if (![x, y, vx, vy].every(Number.isFinite)) return null;
  let ground = NaN;
  try { ground = heightAt(x); } catch { ground = NaN; }
  const g = Number.isFinite(gravityPxS2) && gravityPxS2 > 0 ? gravityPxS2 : 900;
  const points = [{ x, y }];
  let landX = null;
  for (let ms = stepMs; ms <= maxMs; ms += stepMs) {
    const t = ms / 1000;
    const px = x + vx * t;
    const py = y + vy * t + 0.5 * g * t * t;
    let gy = NaN;
    try { gy = heightAt(px); } catch { gy = NaN; }
    if (!Number.isFinite(gy)) break;
    if (py + 14 >= gy) { landX = px; points.push({ x: px, y: gy - 14 }); break; }
    points.push({ x: px, y: py });
  }
  return { points, landX, heightPx: Number.isFinite(ground) ? Math.max(0, ground - y) : 0 };
}

/** True when a touchdown at `landX` falls on a crash hazard (half its width plus 16 px) or into a gap. */
export function landingRisk(landX, marks) {
  if (!Number.isFinite(landX) || !marks) return false;
  if (marks.gaps.some((g) => landX >= g.x0 && landX <= g.x1)) return true;
  return marks.hazards.some((h) => h.kind === 'crash' && !h.air && Math.abs(h.x - landX) <= h.w / 2 + 16);
}

/**
 * Vertical range (world y) the chart maps, eased so the terrain does not jump while the rider rises and falls: it grows at
 * once to fit everything (never clips the rider or the arc) and shrinks back at `ease` per redraw.
 */
export function minimapRange(target, prev, ease = 0.25) {
  const min = target.min;
  const max = Math.max(target.max, target.min + 44);
  if (!prev || !Number.isFinite(prev.min) || !Number.isFinite(prev.max)) return { min, max };
  return {
    min: min < prev.min ? min : prev.min + (min - prev.min) * ease,
    max: max > prev.max ? max : prev.max + (max - prev.max) * ease,
  };
}

const FALLBACK_PAL = { bg: 0x05060f, bgAlt: 0x0c1024, cyan: 0x00f0ff, magenta: 0xff2bd6, lime: 0x9dff3a, amber: 0xffb000, text: 0xd8f6ff, danger: 0xff3b3b };
const LEVEL_KEY = { calm: 'cyan', near: 'amber', critical: 'danger' };

export class RunMinimap {
  constructor(scene) {
    this.scene = scene;
    this.g = scene.add.graphics();
    scene.hud.add(this.g);
    const mk = (anchor, color) => (typeof scene._t === 'function' ? scene._t(0, 0, '', { color, anchor, outline: 'dark' }) : null);
    this.bsodText = mk('left', 'cyan');
    this.airText = mk('right', 'lime');
    this.elapsed = Infinity;
    this.rect = null;
    this.rider = null;
    this.range = null;
    this.trail = [];
    this.alpha = 1;
    this.blinkMs = 0;
  }

  _pal() {
    return (this.scene.theme && this.scene.theme.pal) || FALLBACK_PAL;
  }

  _setAlpha(a) {
    this.alpha = a;
    this.g.setAlpha(a);
    this.bsodText?.setAlpha(a);
    this.airText?.setAlpha(a);
  }

  _hideTexts() {
    this.bsodText?.setVisible(false);
    this.airText?.setVisible(false);
  }

  /**
   * @param {number} dt
   * @param {{slot?:object,occluders?:object[]}} [hud] slot: where the map sits (HudLayout.bottomLeftStack);
   *   occluders: centre banners, the strip, the song billboard and HUD rows it dims under (never moves for).
   */
  update(dt, { slot = null, occluders = [] } = {}) {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 16.7;
    this.elapsed += step;
    this.blinkMs += step;
    if (slot && (!this.rect || this.rect.x !== slot.x || this.rect.y !== slot.y)) {
      this.rect = { ...slot };
      this.elapsed = Infinity;
    }
    this._setAlpha(minimapAlpha(this.rect, this.rider, occluders));
    if (this.elapsed < MINIMAP_REDRAW_MS) return;
    this.elapsed = 0;
    let run;
    try { run = this.scene.scene.get(SCENES.RUN); } catch { run = null; }
    const sled = run?.sled;
    const terrain = run?.terrain;
    const cam = run?.cameras?.main;
    if (!sled || !terrain || !cam || run.crashed) {
      this.g.clear();
      this._hideTexts();
      this.rider = null;
      this.trail.length = 0;
      return;
    }
    const sx = (sled.x - cam.scrollX - GAME_WIDTH / 2) * cam.zoom + GAME_WIDTH / 2;
    const sy = (sled.y - cam.scrollY - GAME_HEIGHT / 2) * cam.zoom + GAME_HEIGHT / 2;
    this.rider = minimapRiderRect(sx, sy);
    const rect = this.rect;
    if (!rect) return;
    this._setAlpha(minimapAlpha(rect, this.rider, occluders));
    const heightAt = (x) => terrain.heightAt(x);
    const profile = minimapTerrainProfile(heightAt, sled.x, { behind: MINIMAP_BEHIND_PX, ahead: minimapAheadPx(sx, cam.zoom), steps: 48 });
    this.g.clear();
    if (!profile) { this._hideTexts(); return; }
    this._draw(run, sled, profile, heightAt);
  }

  _draw(run, sled, profile, heightAt) {
    const g = this.g;
    const pal = this._pal();
    const { x, y, w, h } = this.rect;
    const { lo, hi } = profile;
    const reduced = (() => { try { return isReducedMotion(this.scene); } catch { return false; } })();
    const blinkOn = reduced || Math.floor(this.blinkMs / 160) % 2 === 0;

    // --- data
    let hazards = [];
    if (run.hazards && typeof run.hazards.values === 'function') for (const list of run.hazards.values()) hazards = hazards.concat(list);
    const wards = run.wards;
    const isMuted = wards ? (hz) => isWarded(wards, { hazardId: hz.def.id }) || isWarded(wards, { effect: hz.def.onHit ? hz.def.onHit.effect : 'crash' }) : null;
    const marks = minimapMarks({ hazards, chunks: run.terrain?.activeList || [], bears: run.kodiaks || [], isMuted }, lo, hi);
    const gauge = bsodGauge(run.bsodState);
    const jump = minimapJump(sled, heightAt, run.currentPhys && run.currentPhys.gravityPxS2);
    // trail: reset on a respawn / rewind (a jump back or a big leap forward)
    const last = this.trail[this.trail.length - 1];
    if (last && (sled.x < last.x - 4 || sled.x - last.x > 600)) this.trail.length = 0;
    if (sled.grounded) this.trail.length = 0;
    else {
      this.trail.push({ x: sled.x, y: sled.y });
      if (this.trail.length > MINIMAP_TRAIL_MAX) this.trail.shift();
    }

    // --- vertical range: terrain, plus the rider, the arc and the trail when airborne
    let min = profile.minY;
    let max = profile.maxY;
    if (Number.isFinite(sled.y)) min = Math.min(min, sled.y - 8);
    if (jump) for (const p of jump.points) if (p.x >= lo && p.x <= hi) min = Math.min(min, p.y - 4);
    for (const p of this.trail) if (p.x >= lo) min = Math.min(min, p.y - 4);
    for (const hz of marks.hazards) if (hz.air && Number.isFinite(hz.y)) min = Math.min(min, hz.y - 4);
    this.range = minimapRange({ min, max }, this.range);

    // --- frame, header, gauge
    const levelKey = gauge.active ? LEVEL_KEY[gauge.level] : 'cyan';
    const frameKey = gauge.active && gauge.level !== 'calm' ? levelKey : 'cyan';
    g.fillStyle(pal.bg, 0.8).fillRect(x, y, w, h);
    g.lineStyle(1, pal[frameKey], gauge.level === 'critical' && !blinkOn ? 0.35 : 0.8).strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    const pad = 5;
    const barY = y + 12;
    const barW = w - pad * 2;
    if (gauge.active) {
      g.fillStyle(pal.bgAlt, 1).fillRect(x + pad, barY, barW, 2);
      const fill = Math.round(barW * gauge.frac);
      if (fill > 0) g.fillStyle(pal[levelKey], gauge.level === 'critical' && !blinkOn ? 0.45 : 1).fillRect(x + pad, barY, fill, 2);
      g.fillStyle(pal.text, 0.9).fillRect(x + pad + barW - 1, barY - 1, 1, 4); // the rider's end of the gauge
    }
    if (this.bsodText) {
      this.bsodText.setVisible(gauge.active);
      if (gauge.active) {
        this.bsodText.setText(gauge.label);
        this.bsodText.setColorKey(gauge.level === 'critical' && !blinkOn ? 'text' : levelKey);
        this.bsodText.setPosition(x + pad, y + 3);
      }
    }
    if (this.airText) {
      this.airText.setVisible(!!jump);
      if (jump) {
        this.airText.setText(`AIR ${(jump.heightPx / PIXELS_PER_METER).toFixed(1)}M`);
        this.airText.setPosition(x + w - pad, y + 3);
      }
    }

    // --- chart
    const cx0 = x + pad;
    const cy0 = y + 17;
    const cw = w - pad * 2;
    const ch = h - 17 - 4;
    const span = hi - lo;
    const r = this.range;
    const rh = Math.max(1, r.max - r.min);
    const px = (wx) => cx0 + ((wx - lo) / span) * cw;
    const py = (wy) => Math.max(cy0, Math.min(cy0 + ch, cy0 + ((wy - r.min) / rh) * ch));
    const inChart = (wx) => wx >= lo && wx <= hi;

    // BSOD wall, once it is inside the chart
    const bsod = run.bsod;
    if (gauge.active && bsod && Number.isFinite(bsod.wallX) && bsod.wallX > lo) {
      const wx = Math.min(px(bsod.wallX), cx0 + cw);
      g.fillStyle(pal.danger, 0.35).fillRect(cx0, cy0, wx - cx0, ch);
      g.fillStyle(pal.danger, blinkOn ? 1 : 0.5).fillRect(Math.round(wx) - 1, cy0, 2, ch);
    }

    // terrain
    g.lineStyle(1, pal.cyan, 0.85);
    let prev = null;
    for (const p of profile.points) {
      const next = { x: px(p.x), y: py(p.y) };
      if (prev) g.lineBetween(prev.x, prev.y, next.x, next.y);
      prev = next;
    }
    // gaps: cut the line, danger ticks at both edges
    for (const gp of marks.gaps) {
      const a = Math.max(lo, gp.x0);
      const b = Math.min(hi, gp.x1);
      const ya = py(heightAt(a));
      const yb = py(heightAt(b));
      g.fillStyle(pal.bg, 1).fillRect(px(a), Math.min(ya, yb) - 1, Math.max(1, px(b) - px(a)), Math.abs(yb - ya) + 3);
      g.fillStyle(pal.danger, 1);
      if (gp.x0 >= lo) g.fillRect(Math.round(px(gp.x0)), ya, 1, 4);
      if (gp.x1 <= hi) g.fillRect(Math.round(px(gp.x1)), yb, 1, 4);
    }
    // launch lips: lime ^ above the line
    g.lineStyle(1, pal.lime, 1);
    for (const l of marks.lips) {
      const lx = Math.round(px(l.x));
      const ly = py(heightAt(l.x)) - 3;
      g.lineBetween(lx - 2, ly + 2, lx, ly);
      g.lineBetween(lx, ly, lx + 2, ly + 2);
    }
    // hazards: crash = danger triangle, brace = amber square; air ones float at their height as diamonds
    for (const hz of marks.hazards) {
      const hx = Math.round(px(hz.x));
      const behind = hz.x < sled.x;
      const c = hz.kind === 'crash' ? pal.danger : pal.amber;
      const a = behind ? 0.35 : 1;
      if (hz.air) {
        const hy = Math.round(py(hz.y));
        g.fillStyle(c, a).fillTriangle(hx, hy - 3, hx - 3, hy, hx + 3, hy).fillTriangle(hx - 3, hy, hx + 3, hy, hx, hy + 3);
      } else {
        const gy = Math.round(py(heightAt(hz.x)));
        if (hz.kind === 'crash') g.fillStyle(c, a).fillTriangle(hx, gy - 7, hx - 4, gy, hx + 4, gy);
        else g.fillStyle(c, a).fillRect(hx - 2, gy - 5, 4, 4);
      }
    }
    // Kodiak bears: dots riding above the line
    for (const k of marks.bears) {
      const kx = Math.round(px(k.x));
      const ky = Math.round(py(heightAt(k.x))) - 5;
      g.fillStyle(k.threat ? pal.danger : pal.amber, k.threat && !blinkOn ? 0.4 : 1).fillCircle(kx, ky, 1.5);
    }

    // jump: trail behind, dotted arc ahead, touchdown mark
    if (this.trail.length > 1) {
      g.fillStyle(pal.text, 0.45);
      for (const p of this.trail) if (inChart(p.x)) g.fillRect(Math.round(px(p.x)), Math.round(py(p.y)), 1, 1);
    }
    if (jump) {
      const risky = landingRisk(jump.landX, marks);
      const arcKey = risky ? 'danger' : 'lime';
      g.fillStyle(pal[arcKey], 0.9);
      for (let i = 1; i < jump.points.length - 1; i++) {
        const p = jump.points[i];
        if (inChart(p.x)) g.fillRect(Math.round(px(p.x)), Math.round(py(p.y)), 1, 1);
      }
      if (Number.isFinite(jump.landX) && inChart(jump.landX)) {
        const lx = Math.round(px(jump.landX));
        const ly = Math.round(py(heightAt(jump.landX)));
        g.lineStyle(1, pal[arcKey], 1);
        g.lineBetween(lx - 2, ly - 2, lx + 2, ly + 2);
        g.lineBetween(lx - 2, ly + 2, lx + 2, ly - 2);
      }
      if (this.airText) this.airText.setColorKey(risky && !blinkOn ? 'text' : arcKey);
    }

    // rider
    const rx = Math.round(px(sled.x));
    const ry = Math.round(py(sled.y));
    g.fillStyle(pal.text, 1).fillCircle(rx, ry - 1, 2);
    if (sled.grounded) g.lineStyle(1, pal.text, 0.8).lineBetween(rx, ry - 4, rx, ry - 8);
  }

  destroy() {
    this.g?.destroy();
    this.bsodText?.destroy();
    this.airText?.destroy();
    this.g = this.bsodText = this.airText = null;
  }
}
