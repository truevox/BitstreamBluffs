/**
 * OWNER: gameplay engineer.
 * Pooled one-shot effects drawn into a single Graphics: neon shards (crash explosion), sparks (landings, pickups) and
 * expanding rings. A fixed-size pool means no allocation per effect and nothing to leak on restart.
 */
import Phaser from 'phaser';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { auraTier, AURA_TOKENS } from '../systems/JuiceCurves.js';

const POOL = 160;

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
    g.clear();
    if (this.active === 0) return;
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
        g.lineStyle(2, it.color, 0.9 * t);
        g.strokeCircle(it.x, it.y, r);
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
        g.lineStyle(1, it.color, Math.min(1, t * 2));
        g.strokePoints(pts, true, true);
      } else {
        g.fillStyle(it.color, Math.min(1, t * 1.5));
        g.fillRect(it.x - it.size / 2, it.y - it.size / 2, it.size, it.size);
      }
    }
  }

  /** @returns {void} */
  destroy() {
    if (this.gfx) this.gfx.destroy();
    if (this.auraGfx) this.auraGfx.destroy();
    this.auraGfx = null;
    this.gfx = null;
    this.items.length = 0;
  }
}
