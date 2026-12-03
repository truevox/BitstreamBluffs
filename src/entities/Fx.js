/**
 * OWNER: gameplay engineer.
 * Pooled one-shot effects drawn into a single Graphics: neon shards (crash explosion), sparks (landings, pickups) and
 * expanding rings. A fixed-size pool means no allocation per effect and nothing to leak on restart.
 */
import Phaser from 'phaser';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { auraTier, AURA_TOKENS } from '../systems/JuiceCurves.js';
import { fxTier, tierAtLeast } from '../ui/FxGate.js';

const POOL = 160;
/** Shard pickup colour ladder (palette keys): climbs across a quick chain. Index = min(LADDER.length - 1, step). */
export const SHARD_LADDER = Object.freeze(['cyan', 'lime', 'amber', 'magenta']);
/** Chain length at which each rung starts (chain 1-2 cyan, 3-5 lime, 6-9 amber, 10+ magenta). */
export const SHARD_LADDER_AT = Object.freeze([1, 3, 6, 10]);
const MAX_SUCTION = 28;

/** Pure: ladder rung (0..3) for a shard chain count. */
export function shardRung(chain) {
  let r = 0;
  for (let i = 0; i < SHARD_LADDER_AT.length; i++) if (chain >= SHARD_LADDER_AT[i]) r = i;
  return r;
}

export class Fx {
  /**
   * @param {Phaser.Scene} scene
   * @param {Object<string,number>} palette
   */
  constructor(scene, palette) {
    // Crash shards and sparks: the run's visual/fx stream (repeatable per seed), never a gameplay stream.
    this.random = scene.runRandom?.visualFx || cosmeticRandom('visual/fx');
    this.scene = scene;
    this.palette = palette;
    this.gfx = scene.add.graphics().setDepth(30).setBlendMode(Phaser.BlendModes.ADD);
    // Landing spray draws from its own fork so it never advances the shard/spark stream (fork is independent of consumption).
    this.sprayRandom = this.random.fork ? this.random.fork('fx/spray') : this.random;
    // Speed-tier aura around the sled: its own Graphics, redrawn each frame (no allocation).
    this.auraGfx = scene.add.graphics().setDepth(29).setBlendMode(Phaser.BlendModes.ADD);
    this.auraK = 0; // eased 0..1 visibility
    // Overlays (#636): hazard scanline shimmer (just over the hazards, depth 8) and magnet suction lines (over the shards).
    this.shimGfx = scene.add.graphics().setDepth(8.5).setBlendMode(Phaser.BlendModes.ADD);
    this.suctionGfx = scene.add.graphics().setDepth(9.5).setBlendMode(Phaser.BlendModes.ADD);
    this.tier = fxTier(scene);
    this._tierAt = 0;
    this.auraTier = 0; // last non-zero tier, kept while fading out
    this.items = [];
    for (let i = 0; i < POOL; i++) {
      this.items.push({ on: false, kind: 0, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, life: 0, max: 1, size: 1, color: 0xffffff, grav: 0 });
    }
    this.active = 0;
  }

  _take() {
    for (let i = 0; i < POOL; i++) {
      const it = this.items[i];
      if (!it.on) {
        it.on = true;
        this.active++;
        return it;
      }
    }
    return null;
  }

  /**
   * Explosion of neon triangles.
   * @param {number} x
   * @param {number} y
   * @param {number} vx inherited velocity px/s.
   * @param {number} vy
   * @param {number[]} colors
   * @param {number} [count=44]
   * @returns {void}
   */
  shards(x, y, vx, vy, colors, count = 44) {
    for (let i = 0; i < count; i++) {
      const it = this._take();
      if (!it) return;
      const a = this.random.next() * Math.PI * 2;
      const sp = 60 + this.random.next() * 260;
      it.kind = 1;
      it.x = x + (this.random.next() - 0.5) * 14;
      it.y = y + (this.random.next() - 0.5) * 14;
      it.vx = vx * 0.5 + Math.cos(a) * sp;
      it.vy = vy * 0.5 + Math.sin(a) * sp - 80;
      it.rot = this.random.next() * 6.28;
      it.vr = (this.random.next() - 0.5) * 18;
      it.life = it.max = 900 + this.random.next() * 700;
      it.size = 2.5 + this.random.next() * 5;
      it.color = colors[i % colors.length];
      it.grav = 650;
    }
  }

  /**
   * Radial sparks.
   * @param {number} x
   * @param {number} y
   * @param {number} color
   * @param {number} count
   * @param {number} speed px/s
   * @param {number} [upBias=0] extra upward velocity px/s
   * @returns {void}
   */
  sparks(x, y, color, count, speed, upBias = 0) {
    for (let i = 0; i < count; i++) {
      const it = this._take();
      if (!it) return;
      const a = this.random.next() * Math.PI * 2;
      const sp = speed * (0.3 + this.random.next() * 0.7);
      it.kind = 0;
      it.x = x;
      it.y = y;
      it.vx = Math.cos(a) * sp;
      it.vy = Math.sin(a) * sp - upBias;
      it.life = it.max = 250 + this.random.next() * 350;
      it.size = 1.5 + this.random.next() * 1.5;
      it.color = color;
      it.grav = 300;
    }
  }

  /**
   * Snow spray fan for a landing: a pooled burst of bigger, slower, snow-white flecks that arc up and back. `k` 0..1 (log banked points).
   * Uses a forked cosmetic stream; count is capped by the pool.
   * @param {number} x @param {number} y
   * @param {number} vx sled velocity x px/s (flecks trail behind it)
   * @param {number} k 0..1
   * @param {number} color
   * @param {number} count
   * @returns {void}
   */
  snowSpray(x, y, vx, k, color, count) {
    const r = this.sprayRandom;
    const dir = vx >= 0 ? -1 : 1; // spray flings backwards, against the travel direction
    for (let i = 0; i < count; i++) {
      const it = this._take();
      if (!it) return;
      const sp = 90 + k * 170 + r.next() * 110;
      const a = -Math.PI / 2 + dir * (0.25 + r.next() * 1.0); // up-and-back fan
      it.kind = 0;
      it.x = x + (r.next() - 0.5) * 12;
      it.y = y;
      it.vx = vx * 0.35 + Math.cos(a) * sp;
      it.vy = Math.sin(a) * sp;
      it.life = it.max = 380 + r.next() * 380 + 220 * k;
      it.size = 1.8 + r.next() * 1.8 + 2 * k;
      it.color = color;
      it.grav = 380;
    }
  }

  /**
   * Speed-tier aura: concentric pulsing ellipses around the sled while speed >= FAST (cyan), BLAZING (amber), LUDICROUS (magenta).
   * Tier thresholds come from SCORING.speedStyle. Call once per rendered frame.
   * @param {number} x @param {number} y sled world position
   * @param {number} rot sled angle (rad)
   * @param {number} speedPxS
   * @param {number} dtMs render dt
   * @param {number} timeMs a monotonically increasing clock for the pulse
   * @param {boolean} [still=false] reduced motion: no pulse
   * @returns {void}
   */
  aura(x, y, rot, speedPxS, dtMs, timeMs, still = false) {
    const g = this.auraGfx;
    if (!g) return;
    const tier = auraTier(speedPxS);
    if (tier > 0) this.auraTier = tier;
    const target = tier > 0 ? 1 : 0;
    this.auraK += (target - this.auraK) * (1 - Math.exp(-(dtMs > 0 ? dtMs : 0) / (target ? 160 : 220)));
    g.clear();
    if (this.auraK < 0.02 || !this.auraTier) return;
    const col = this.palette[AURA_TOKENS[this.auraTier]];
    const strength = this.auraK * (0.55 + 0.15 * this.auraTier);
    const pulse = still ? 0 : 0.5 + 0.5 * Math.sin(timeMs * (0.008 + 0.002 * this.auraTier));
    const w = 30 + 3 * this.auraTier + 3 * pulse;
    const h = 15 + 2 * this.auraTier + 2 * pulse;
    g.lineStyle(2, col, 0.5 * strength);
    g.strokeEllipse(x, y - 2, w, h);
    g.lineStyle(1, col, 0.3 * strength);
    g.strokeEllipse(x, y - 2, w * 1.35, h * 1.4);
    if (this.auraTier >= 2) {
      g.lineStyle(1, col, 0.18 * strength);
      g.strokeEllipse(x, y - 2, w * 1.7, h * 1.9);
    }
  }

  /** Effects tier, re-read at most twice a second (settings can change mid-run). */
  _tier(nowMs) {
    if (nowMs - this._tierAt > 500 || nowMs < this._tierAt) {
      this._tierAt = nowMs;
      this.tier = fxTier(this.scene);
    }
    return this.tier;
  }

  /**
   * Shard pickup pop that climbs a colour ladder across a quick chain (cyan, lime, amber, magenta): a stepped bloom diamond
   * burst (pixel-stepped outlines, integer widths) plus a few tick sparks. `off` keeps the classic lime ring and sparks.
   * @param {number} x @param {number} y @param {number} chain 1-based chain count
   * @returns {void}
   */
  shardPop(x, y, chain) {
    if (!tierAtLeast(this.tier, 'reduced')) {
      this.ring(x, y, this.palette.lime, 16 + Math.min(14, chain * 2), 260);
      this.sparks(x, y, this.palette.lime, 6 + Math.min(8, chain), 150);
      return;
    }
    const rung = shardRung(chain);
    const col = this.palette[SHARD_LADDER[rung]];
    const it = this._take();
    if (it) {
      it.kind = 4;
      it.x = Math.round(x);
      it.y = Math.round(y);
      it.vx = it.vy = 0;
      it.life = it.max = 300 + rung * 40;
      it.size = 12 + rung * 4 + Math.min(8, chain); // final half-diagonal
      it.color = col;
      it.rot = rung;
      it.grav = 0;
    }
    this.sparks(x, y, col, 5 + Math.min(8, chain) + rung * 2, 150 + rung * 30);
    if (rung >= 2) this.ring(x, y, col, 20 + rung * 6, 280);
  }

  /**
   * Magnet suction: thin 1 px dashed pixel lines from the shards inside the pull radius to the hole, dashes marching toward the hole.
   * Call every rendered frame; pass `field = null` (or call clear) when the magnet is off.
   * @param {{byChunk?:Map<number,{x:number,y:number}[]>}|null} field the ShardField (read only)
   * @param {{x:number,y:number}|null} hole @param {number} radius px @param {number} nowMs clock
   * @param {boolean} [still=false] reduced motion: no marching
   * @returns {void}
   */
  suction(field, hole, radius, nowMs, still = false) {
    const g = this.suctionGfx;
    if (!g) return;
    g.clear();
    if (!field || !hole || !field.byChunk || !tierAtLeast(this._tier(nowMs), 'reduced')) return;
    const col = this.palette.lime;
    const zoom = this.scene.cameras?.main?.zoom > 0 ? this.scene.cameras.main.zoom : 1;
    const k = Math.max(1, 1 / zoom); // the run camera zooms out: widths and dashes are scaled so they stay about 1 screen px
    const lw = Math.max(1, Math.round(k));
    const period = Math.round(14 * k);
    const dash = Math.round(6 * k);
    const r2 = radius * radius;
    const hx = Math.round(hole.x);
    const hy = Math.round(hole.y);
    let n = 0;
    for (const list of field.byChunk.values()) {
      for (const s of list) {
        const dx = hx - s.x;
        const dy = hy - s.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2 || d2 < 100) continue;
        if (++n > MAX_SUCTION) return;
        const d = Math.sqrt(d2);
        const near = 1 - d / radius; // 0 at the rim, 1 at the hole: lines strengthen as the shard falls in
        const ux = dx / d;
        const uy = dy / d;
        // dashes: 6 px long every 14 px, marching toward the hole
        const march = still ? 0 : ((nowMs * 0.06 * k) % period);
        const span = Math.min(d, 70); // only the first 70 px from the shard, so a big magnet stays readable
        g.lineStyle(lw, col, 0.35 + 0.5 * near);
        for (let q = -period + march; q < span; q += period) {
          const a = Math.max(0, q);
          const b = Math.min(span, q + dash);
          if (b <= a) continue;
          g.lineBetween(Math.round(s.x + ux * a), Math.round(s.y + uy * a), Math.round(s.x + ux * b), Math.round(s.y + uy * b));
        }
        g.fillStyle(col, 0.5 * near + 0.15);
        g.fillRect(Math.round(s.x) - lw, Math.round(s.y) - lw, lw * 2, lw * 2);
      }
    }
  }

  /**
   * Hazard idle shimmer: a 1 px scanline sweeping down each hazard's box (and a faint trailing row), drawn as an overlay in the
   * hazard's own colour. Never changes the hazard, its colour or its telegraph; skips anything already hit or shattered.
   * @param {Map<number, any[]>} hazards RunScene.hazards (read only) @param {number} nowMs @param {number} left @param {number} right
   * @returns {void}
   */
  shimmer(hazards, nowMs, left, right) {
    const g = this.shimGfx;
    if (!g) return;
    g.clear();
    if (!hazards || !tierAtLeast(this._tier(nowMs), 'full')) return;
    const z = this.scene.cameras?.main?.zoom > 0 ? this.scene.cameras.main.zoom : 1;
    const shw = Math.max(1, Math.round(1 / z));
    let n = 0;
    for (const list of hazards.values()) {
      for (const h of list) {
        if (!h || h.hit || h.shattered || h.destroyed || !h.gfx) continue;
        if (h.cx < left - 40 || h.cx > right + 40) continue;
        if (++n > 24) return;
        const w = Math.round(h.w);
        const hh = Math.round(h.h);
        if (w < 6 || hh < 6) continue;
        const rot = h.gfx.rotation || 0;
        const c = Math.cos(rot);
        const sn = Math.sin(rot);
        const period = 1700 + (Math.round(h.seed * 97) % 5) * 130;
        const u = ((nowMs + Math.round(h.seed * 1000)) % period) / period; // 0..1 down the box
        // the sweep rests for the last 35% of the cycle so it reads as an occasional glint, not a strobe
        if (u > 0.65) continue;
        const f = u / 0.65;
        const ly = Math.round(-hh / 2 + f * hh);
        const fade = Math.sin(f * Math.PI); // 0 at the edges, 1 mid-box
        const x0 = -w / 2;
        const x1 = w / 2;
        const P = (lx, ly2) => [Math.round(h.cx + lx * c - ly2 * sn), Math.round(h.cy + lx * sn + ly2 * c)];
        g.lineStyle(shw, h.color, 0.5 * fade);
        let a = P(x0, ly);
        let b = P(x1, ly);
        g.lineBetween(a[0], a[1], b[0], b[1]);
        g.lineStyle(shw, h.color, 0.2 * fade);
        a = P(x0, ly - 2 * shw);
        b = P(x1, ly - 2);
        g.lineBetween(a[0], a[1], b[0], b[1]);
      }
    }
  }

  /**
   * Expanding ring.
   * @param {number} x
   * @param {number} y
   * @param {number} color
   * @param {number} r1 final radius
   * @param {number} [lifeMs=380]
   * @returns {void}
   */
  ring(x, y, color, r1, lifeMs = 380) {
    const it = this._take();
    if (!it) return;
    it.kind = 2;
    it.x = x;
    it.y = y;
    it.vx = it.vy = 0;
    it.life = it.max = lifeMs;
    it.size = r1;
    it.color = color;
    it.grav = 0;
  }

  /**
   * Landing Shockwave: a bright front racing from x to x + reach along the terrain (ground-hugging), with a fading tail.
   * Drawn in update() by sampling `groundY` (RunScene.heightFn). Presentation only.
   * @param {number} x landing x @param {number} y landing y (fallback when there is no terrain sampler)
   * @param {number} reach px @param {number} color @param {number} [lifeMs]
   * @returns {void}
   */
  wave(x, y, reach, color, lifeMs = 560) {
    const it = this._take();
    if (!it) return;
    it.kind = 3;
    it.x = x;
    it.y = y;
    it.vx = it.vy = 0;
    it.life = it.max = lifeMs;
    it.size = reach;
    it.color = color;
    it.grav = 0;
  }

  /**
   * @param {number} dtMs
   * @param {(x:number)=>number} [groundY] surface height for shard bounce.
   * @returns {void}
   */
  update(dtMs, groundY) {
    const g = this.gfx;
    this._tier((this._clock = (this._clock || 0) + dtMs));
    g.clear();
    if (this.active === 0) return;
    const bloom = tierAtLeast(this.tier, 'reduced');
    const dt = dtMs / 1000;
    for (let i = 0; i < POOL; i++) {
      const it = this.items[i];
      if (!it.on) continue;
      it.life -= dtMs;
      if (it.life <= 0) {
        it.on = false;
        this.active--;
        continue;
      }
      const t = it.life / it.max; // 1 -> 0
      if (it.kind === 3) {
        const e = 1 - t * t; // ease-out: the front starts fast
        const front = it.x + it.size * e;
        const tail = Math.max(it.x, front - 90);
        const step = 10;
        const yAt = (px) => {
          const gy = groundY ? groundY(px) : null;
          return (gy != null && Number.isFinite(gy) ? gy : it.y) - 3;
        };
        // zoomed-out camera (~0.45x): widths are in world px, so keep them chunky. A ribbon that swells toward the front, then a bright edge.
        const lift = 30 * Math.min(1, t * 2);
        const pts = [];
        const top = [];
        const span = Math.max(1, front - tail);
        for (let px = tail; px < front; px += step) {
          const y = yAt(px);
          pts.push({ x: px, y });
          top.push({ x: px, y: y - lift * ((px - tail) / span) });
        }
        const yf = yAt(front);
        pts.push({ x: front, y: yf });
        top.push({ x: front, y: yf - lift });
        g.fillStyle(it.color, 0.5 * Math.min(1, t * 2));
        g.fillPoints(top.concat(pts.slice().reverse()), true);
        g.lineStyle(10, it.color, 0.5 * Math.min(1, t * 2.2));
        g.strokePoints(pts, false, false);
        g.lineStyle(3, 0xffffff, 0.55 * Math.min(1, t * 2.2));
        g.strokePoints(pts, false, false);
        g.fillStyle(it.color, 0.95 * Math.min(1, t * 2.2));
        g.fillCircle(front, yf - 4, 7 + 5 * t);
        continue;
      }
      if (it.kind === 2) {
        const r = it.size * (1 - t);
        if (bloom) {
          // pixel-crisp bloom: two extra rings just outside, alpha falling off, integer widths and radii
          const rr = Math.round(r);
          g.lineStyle(1, it.color, 0.38 * t);
          g.strokeCircle(it.x, it.y, rr + 1);
          g.lineStyle(1, it.color, 0.18 * t);
          g.strokeCircle(it.x, it.y, rr + 2);
        }
        g.lineStyle(2, it.color, 0.9 * t);
        g.strokeCircle(it.x, it.y, r);
        continue;
      }
      if (it.kind === 4) {
        // stepped diamond burst: radius climbs in 3 px steps, an inner echo lags one step, pixel-straight edges
        const e = 1 - t;
        const step = 3;
        const rad = Math.max(step, Math.round((it.size * (1 - t * t)) / step) * step);
        const rad2 = Math.max(0, rad - step * 2);
        const cx = it.x;
        const cy = it.y;
        const dia = (r, w, a) => {
          g.lineStyle(w, it.color, a);
          g.beginPath();
          g.moveTo(cx, cy - r);
          g.lineTo(cx + r, cy);
          g.lineTo(cx, cy + r);
          g.lineTo(cx - r, cy);
          g.closePath();
          g.strokePath();
        };
        dia(rad + 2, 1, 0.1 * t);
        dia(rad + 1, 1, 0.24 * t);
        dia(rad, 2, 0.8 * t);
        if (rad2 >= step) dia(rad2, 1, 0.4 * t);
        g.fillStyle(it.color, Math.min(1, t * 2.4));
        const cs = e < 0.2 ? 4 : e < 0.45 ? 2 : 0; // white core flash, shrinks in steps
        if (cs) g.fillRect(cx - cs / 2, cy - cs / 2, cs, cs);
        continue;
      }
      it.vy += it.grav * dt;
      it.x += it.vx * dt;
      it.y += it.vy * dt;
      if (groundY && it.kind === 1) {
        const gy = groundY(it.x);
        if (gy != null && it.y > gy - 1 && it.vy > 0) {
          it.y = gy - 1;
          it.vy *= -0.35;
          it.vx *= 0.75;
          it.vr *= 0.6;
        }
      }
      if (it.kind === 1) {
        it.rot += it.vr * dt;
        const s = it.size * (0.4 + 0.6 * t);
        const c = Math.cos(it.rot);
        const sn = Math.sin(it.rot);
        const pts = [
          { x: it.x + c * s, y: it.y + sn * s },
          { x: it.x + Math.cos(it.rot + 2.4) * s * 0.8, y: it.y + Math.sin(it.rot + 2.4) * s * 0.8 },
          { x: it.x + Math.cos(it.rot - 2.2) * s * 0.9, y: it.y + Math.sin(it.rot - 2.2) * s * 0.9 },
        ];
        g.fillStyle(it.color, 0.35 * Math.min(1, t * 2));
        g.fillPoints(pts, true);
        if (bloom) {
          g.lineStyle(3, it.color, 0.16 * Math.min(1, t * 2)); // crisp glow: a wide faint stroke under the 1 px edge
          g.strokePoints(pts, true, true);
        }
        g.lineStyle(1, it.color, Math.min(1, t * 2));
        g.strokePoints(pts, true, true);
      } else {
        const sz = bloom ? Math.max(1, Math.round(it.size)) : it.size;
        const px = bloom ? Math.round(it.x) : it.x;
        const py = bloom ? Math.round(it.y) : it.y;
        if (bloom) {
          // 1 px offset additive halo around the spark core
          g.fillStyle(it.color, 0.3 * Math.min(1, t * 1.5));
          g.fillRect(Math.round(px - sz / 2) - 1, Math.round(py - sz / 2) - 1, sz + 2, sz + 2);
        }
        g.fillStyle(it.color, Math.min(1, t * 1.5));
        g.fillRect(Math.round(px - sz / 2), Math.round(py - sz / 2), sz, sz);
      }
    }
  }

  /** @returns {void} */
  destroy() {
    if (this.gfx) this.gfx.destroy();
    if (this.auraGfx) this.auraGfx.destroy();
    if (this.shimGfx) this.shimGfx.destroy();
    if (this.suctionGfx) this.suctionGfx.destroy();
    this.shimGfx = this.suctionGfx = null;
    this.auraGfx = null;
    this.gfx = null;
    this.items.length = 0;
  }
}
