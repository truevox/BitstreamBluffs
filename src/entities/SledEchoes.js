/**
 * OWNER: gameplay engineer. Presentation only (#636).
 * Sled echoes: while the sled is airborne and spinning fast (flip, heli, corkscrew) keep up to three recent pose snapshots and
 * draw them as fading ADDITIVE silhouettes in the sled's glow colour, so a trick leaves a strobing afterimage trail. It only READS
 * the sled (body angle and position, heliPhase, grounded, look); it has no body, emits nothing and never writes to the sim.
 *
 * The silhouette is the same local frame as GhostRider / Sled._draw (runner with curved prow, deck, torso wedge, helmet), exported as
 * the pure `drawSledSilhouette` so a test or another view can reuse it.
 */
import Phaser from 'phaser';
import { fxTier, tierAtLeast } from '../ui/FxGate.js';

export const ECHO_COUNT = 3;
export const ECHO_SNAP_MS = 55; // spacing between snapshots
export const ECHO_LIFE_MS = 210; // fade-out of one snapshot
export const ECHO_SPIN_ON = 5.5; // rad/s: engage at about 0.9 turns per second
export const ECHO_SPIN_OFF = 3.5; // hysteresis
export const ECHO_HELI_ON = 260; // deg/s of heliVel (Sled spin) that also engages it
export const ECHO_DEPTH = 19.5; // behind the live sled (20), over the ghost riders

/**
 * Draw one silhouette pose into a Graphics.
 * @param {Phaser.GameObjects.Graphics} g
 * @param {{x:number,y:number,angle:number,sx:number}} pose drawing origin (as Sled._draw's ox/oy), angle (rad), horizontal squash cos(heliPhase)
 * @param {number} color int colour
 * @param {number} alpha 0..1
 * @returns {void}
 */
export function drawSledSilhouette(g, pose, color, alpha) {
  const c = Math.cos(pose.angle);
  const s = Math.sin(pose.angle);
  let sx = pose.sx;
  if (Math.abs(sx) < 0.12) sx = sx < 0 ? -0.12 : 0.12;
  const P = (lx, ly) => ({ x: Math.round(pose.x + lx * sx * c - ly * s), y: Math.round(pose.y + lx * sx * s + ly * c) });
  g.lineStyle(2, color, alpha);
  g.strokePoints([P(-24, 11), P(18, 11), P(25, 9), P(29, 4)], false, false);
  g.fillStyle(color, alpha * 0.55);
  g.fillPoints([P(-23, 1.5), P(21, 1.5), P(28, -1), P(22, 5.5), P(-23, 5.5)], true);
  g.fillStyle(color, alpha * 0.8);
  g.fillPoints([P(-8, 1), P(0, 1), P(1, -14), P(-5, -14)], true);
  const h = P(0, -20.5);
  g.fillCircle(h.x, h.y, 4);
}

export class SledEchoes {
  /** @param {Phaser.Scene} scene @param {Object<string,number>} palette */
  constructor(scene, palette) {
    this.scene = scene;
    this.palette = palette;
    this.gfx = scene.add.graphics().setDepth(ECHO_DEPTH).setBlendMode(Phaser.BlendModes.ADD);
    this.snaps = [];
    for (let i = 0; i < ECHO_COUNT; i++) this.snaps.push({ on: false, x: 0, y: 0, angle: 0, sx: 1, age: 0, color: 0xffffff });
    this.prevAngle = null;
    this.spin = 0; // smoothed |angular velocity| rad/s
    this.active = false;
    this.sinceSnap = 0;
    this.next = 0;
    this.tier = fxTier(scene);
    this._clock = 0;
  }

  /** @param {Object<string,number>} palette @returns {void} */
  setPalette(palette) { this.palette = palette; }

  /**
   * Call once per rendered frame.
   * @param {import('./Sled.js').Sled|null} sled
   * @param {number} dtMs render dt
   * @returns {void}
   */
  update(sled, dtMs) {
    const g = this.gfx;
    if (!g) return;
    g.clear();
    const dt = dtMs > 0 ? dtMs : 0;
    this._clock += dt;
    if (this._clock > 500) { this._clock = 0; this.tier = fxTier(this.scene); }
    const body = sled && sled.body;
    if (!body || !tierAtLeast(this.tier, 'full')) {
      this._age(dt, false);
      this.prevAngle = body ? body.angle : null;
      this.active = false;
      return;
    }
    const ang = body.angle;
    const dAng = this.prevAngle === null || dt <= 0 ? 0 : Math.abs(ang - this.prevAngle);
    this.prevAngle = ang;
    const w = dt > 0 ? (dAng * 1000) / dt : 0;
    this.spin += (w - this.spin) * (1 - Math.exp(-dt / 70));
    const air = !sled.grounded;
    const heli = Math.abs(sled.heliVel || 0);
    const hot = air && (this.spin > (this.active ? ECHO_SPIN_OFF : ECHO_SPIN_ON) || heli > ECHO_HELI_ON);
    this.active = hot;
    this._age(dt, true);
    if (hot) {
      this.sinceSnap += dt;
      if (this.sinceSnap >= ECHO_SNAP_MS) {
        this.sinceSnap = 0;
        const sn = this.snaps[this.next];
        this.next = (this.next + 1) % ECHO_COUNT;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const off = sled.off || { x: 0, y: 0 };
        sn.on = true;
        sn.age = 0;
        sn.x = body.position.x - (c * off.x - s * off.y);
        sn.y = body.position.y - (s * off.x + c * off.y);
        sn.angle = ang;
        sn.sx = Math.cos((sled.heliPhase || 0) * (Math.PI / 180));
        sn.color = typeof sled._cosmetic === 'function' ? sled._cosmetic('glow', this.palette.cyan) : this.palette.cyan;
      }
    } else this.sinceSnap = ECHO_SNAP_MS;
    for (const sn of this.snaps) {
      if (!sn.on) continue;
      const t = 1 - sn.age / ECHO_LIFE_MS; // 1 -> 0
      drawSledSilhouette(g, sn, sn.color, 0.5 * t * t + 0.06);
    }
  }

  _age(dt, keep) {
    for (const sn of this.snaps) {
      if (!sn.on) continue;
      sn.age += dt;
      if (sn.age >= ECHO_LIFE_MS || !keep) sn.on = false;
    }
  }

  /** Forget every snapshot (respawn teleport, crash). @returns {void} */
  reset() {
    for (const sn of this.snaps) sn.on = false;
    this.prevAngle = null;
    this.spin = 0;
    this.active = false;
    if (this.gfx) this.gfx.clear();
  }

  /** @returns {void} */
  destroy() {
    if (this.gfx) this.gfx.destroy();
    this.gfx = null;
  }
}
