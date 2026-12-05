/**
 * OWNER: gameplay engineer.
 * Public signatures are a contract - do not change without updating src/ARCHITECTURE.md.
 *
 * Neon ribbon behind the sled; hue shifts with speed (cyan -> lime -> amber -> magenta, via the palette so the
 * colour-blind palette works). Two layers: a tapered Graphics ribbon built from the last N positions, plus a
 * Phaser 3.60+ particle emitter (`scene.add.particles(x, y, texture, config)`) for sparks. The spark texture is
 * generated at runtime (no image assets).
 */
import Phaser from 'phaser';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { flowTrailScale } from '../systems/JuiceCurves.js';
import { fxTier, tierAtLeast } from '../ui/FxGate.js';

const TEX_KEY = 'bb-spark';
const MAX_POINTS = 30;

function lerpColor(a, b, t) {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

export class TrailParticles {
  /**
   * @param {Phaser.Scene} scene
   * @param {Object<string,number>} palette
   */
  constructor(scene, palette, trailStops) {
    this.scene = scene;
    this.palette = palette;
    // W4 trail hue. A cosmetic trail replaces all four speed stops, because the trail already colours by
    // speed and swapping one stop would fight that gradient. Absent (every pre-W4 caller), the palette
    // stops are used unchanged.
    this.stops = Array.isArray(trailStops) && trailStops.length === 4
      ? trailStops.map((h) => (/^#[0-9a-fA-F]{6}$/.test(h) ? parseInt(h.slice(1), 16) : null))
      : null;
    if (this.stops && this.stops.some((v) => v === null)) this.stops = null;
    this.points = [];
    this.destroyed = false;
    this.speedRef = 900;
    this.flowK = 1; // eased trail width/intensity multiplier from the Flow multiplier (1..1.8)

    if (!scene.textures.exists(TEX_KEY)) {
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1);
      g.fillRect(0, 0, 3, 3);
      g.generateTexture(TEX_KEY, 3, 3);
      g.destroy();
    }
    // Fork without advancing the run's visualFx (or physics) state. Phaser's
    // {min,max} particle configs secretly call unseeded Math.random on emit.
    const sparkRng = scene.runRandom?.visualFx?.fork('trail/sparks') || cosmeticRandom('visual/trail');
    this.gfx = scene.add.graphics().setDepth(15);
    // #636 crisp bloom: a second, wider, low-alpha ADDITIVE pass under the ribbon core (integer widths only).
    this.glowGfx = scene.add.graphics().setDepth(14.5).setBlendMode(Phaser.BlendModes.ADD);
    this.tier = fxTier(scene);
    this._clock = 0;
    this.emitter = scene.add.particles(0, 0, TEX_KEY, {
      // The generated texture has one frame; Phaser defaults to choosing
      // a random index from an EMPTY frame list unless this is explicit.
      frame: '__BASE',
      lifespan: { onEmit: () => sparkRng.range(280, 620) },
      speed: { onEmit: () => sparkRng.range(4, 46) },
      angle: { onEmit: () => sparkRng.range(0, 360) },
      scale: { start: 1.4, end: 0 },
      alpha: { start: 0.95, end: 0 },
      blendMode: 'ADD',
      emitting: false,
    });
    this.emitter.setDepth(14);
  }

  /** @param {Object<string,number>} palette @returns {void} */
  /**
   * Swap the trail hue mid-run (a palette toggle, or a colourblind switch refusing cosmetics).
   * @param {string[]|null} trailStops four hex strings, or null for the palette gradient
   * @returns {void}
   */
  setStops(trailStops) {
    this.stops = Array.isArray(trailStops) && trailStops.length === 4
      ? trailStops.map((h) => (/^#[0-9a-fA-F]{6}$/.test(h) ? parseInt(h.slice(1), 16) : null))
      : null;
    if (this.stops && this.stops.some((v) => v === null)) this.stops = null;
  }

  setPalette(palette) {
    this.palette = palette;
  }

  /**
   * Colour for a given speed: cyan (slow) -> lime -> amber -> magenta (fast).
   * @param {number} speedPxS
   * @returns {number} 0xRRGGBB
   */
  colorForSpeed(speedPxS) {
    const p = this.palette;
    const stops = this.stops || [p.cyan, p.lime, p.amber, p.magenta];
    const t = Math.min(0.9999, Math.max(0, speedPxS / this.speedRef)) * (stops.length - 1);
    const i = Math.floor(t);
    return lerpColor(stops[i], stops[i + 1], t - i);
  }

  /**
   * @param {number} x sled world x (trail anchor).
   * @param {number} y sled world y (trail anchor).
   * @param {number} speedPxS
   * @param {number} [flow=1] current Flow multiplier (1..3): widens and brightens the ribbon
   * @param {number} [dtMs=16.7] render dt for the (frame-rate independent) ease of the flow scale
   * @returns {void}
   */
  update(x, y, speedPxS, flow = 1, dtMs = 16.7) {
    if (this.destroyed) return;
    const pts = this.points;
    // recycle the oldest point instead of allocating one per frame
    let pt;
    if (pts.length >= MAX_POINTS) { pt = pts.shift(); pt.x = x; pt.y = y; pt.s = speedPxS; } else pt = { x, y, s: speedPxS };
    pts.push(pt);
    const fk = flowTrailScale(flow);
    this.flowK += (fk - this.flowK) * (1 - Math.exp(-(dtMs > 0 ? dtMs : 0) / 250));
    const wk = this.flowK;
    const ak = 1 + (wk - 1) * 0.6; // alpha lift, capped below

    const col = this.colorForSpeed(speedPxS);
    const g = this.gfx;
    g.clear();
    const n = pts.length;
    const gg = this.glowGfx;
    this._clock += dtMs > 0 ? dtMs : 0;
    if (this._clock > 500) { this._clock = 0; this.tier = fxTier(this.scene); }
    const bloom = !!gg && tierAtLeast(this.tier, 'reduced');
    if (gg) gg.clear();
    for (let i = 1; i < n; i++) {
      const t = i / (n - 1); // 0 tail -> 1 head
      const a = pts[i - 1];
      const b = pts[i];
      const c = this.colorForSpeed(b.s);
      const wMax = (2 + Math.min(3, speedPxS / 300)) * wk;
      if (bloom) {
        gg.lineStyle(Math.max(2, Math.round(wMax * t * 4.2)), c, Math.min(0.5, 0.07 * t * ak));
        gg.lineBetween(a.x, a.y, b.x, b.y);
      }
      g.lineStyle(wMax * t * 2.4, c, Math.min(1, 0.14 * t * ak));
      g.lineBetween(a.x, a.y, b.x, b.y);
      g.lineStyle(Math.max(0.6, wMax * t), c, Math.min(1, 0.9 * t * ak));
      g.lineBetween(a.x, a.y, b.x, b.y);
    }

    if (speedPxS > 40) {
      this.emitter.setParticleTint(col);
      const count = (speedPxS > 450 ? 2 : 1) + (wk >= 1.4 ? 1 : 0);
      this.emitter.emitParticleAt(x, y, count);
    }
  }

  /** Forget the ribbon (after a respawn teleport). @returns {void} */
  reset() {
    this.points.length = 0;
    if (this.gfx) this.gfx.clear();
    if (this.glowGfx) this.glowGfx.clear();
  }

  /** @returns {void} */
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.emitter) this.emitter.destroy();
    if (this.gfx) this.gfx.destroy();
    if (this.glowGfx) this.glowGfx.destroy();
    this.glowGfx = null;
    this.emitter = null;
    this.gfx = null;
    this.points.length = 0;
  }
}
