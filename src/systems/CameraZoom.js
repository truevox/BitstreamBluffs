/**
 * OWNER: gameplay (readable-chaos pass). The speed -> camera zoom curve, pure (no Phaser). RunScene.updateCamera eases
 * toward speedZoom(sled.speed), steps the result to 0.005 and clamps it at ZOOM_FLOOR. Camera only: nothing in physics,
 * terrain, score or the record reads the zoom.
 *
 * Stage 1 is the original curve and still comes from TUNING (1.0 below zoomSpeedLo -> zoomMin 0.82 at zoomSpeedHi 600).
 * v2.6.0 had one more stage, 0.62 at 1200 px/s. Marvin's ruling for this pass: at high speed the camera must pull out
 * noticeably farther. So stage 2 now reaches 0.56 already at 1000 px/s and a third stage carries on to 0.47 at 1400.
 * World px visible ahead of the rider is (GAME_WIDTH - riderScreenX) / zoom, so 0.62 -> 0.51 at 1200 px/s is +21 %.
 *
 * Legibility at the floor: a 20 px Packet Spike is 9.2 game px (18 screen px at the 2x canvas), the 64 px Glitch Chasm
 * 29 game px. The ground-hazard telegraph (HazardTelegraph.js) is drawn at a constant screen size, so the hazard is
 * announced at full size however far out the camera is.
 */
import { TUNING } from './PhysicsTuner.js';
import { GAME_WIDTH } from '../constants.js';

/** Stages after TUNING's: the zoom keeps easing (smoothstep) from the previous stage's end to `zoom` at `speedHi` px/s. */
export const ZOOM_STAGES = Object.freeze([
  Object.freeze({ speedHi: 1000, zoom: 0.56 }),
  Object.freeze({ speedHi: 1400, zoom: 0.47 }),
]);
/** Hard lower clamp for the camera zoom (boost kicks included). Was 0.6. */
export const ZOOM_FLOOR = 0.45;

const smooth01 = (t) => { const c = t < 0 ? 0 : t > 1 ? 1 : t; return c * c * (3 - 2 * c); };

/**
 * Target camera zoom for a sled speed.
 * @param {number} speedPxS
 * @param {{zoomMin:number, zoomSpeedLo:number, zoomSpeedHi:number}} [t] stage 1 (default TUNING).
 * @returns {number} 1 at rest, falling monotonically to the last stage's zoom.
 */
export function speedZoom(speedPxS, t = TUNING) {
  const v = Number.isFinite(speedPxS) ? speedPxS : 0;
  let z = 1 - (1 - t.zoomMin) * smooth01((v - t.zoomSpeedLo) / (t.zoomSpeedHi - t.zoomSpeedLo));
  let fromSpeed = t.zoomSpeedHi;
  let fromZoom = t.zoomMin;
  for (const st of ZOOM_STAGES) {
    z -= (fromZoom - st.zoom) * smooth01((v - fromSpeed) / (st.speedHi - fromSpeed));
    fromSpeed = st.speedHi;
    fromZoom = st.zoom;
  }
  return z;
}

/**
 * World px visible ahead of the rider (the zoom pivots so the rider keeps its screen x).
 * @param {number} zoom
 * @param {number} riderScreenX game px from the left edge.
 * @returns {number}
 */
export function aheadPx(zoom, riderScreenX) {
  return (GAME_WIDTH - riderScreenX) / zoom;
}

// ---------------------------------------------------------------------------------------------------- air-time juice
// Presentation-only (juice pass). The camera breathes out while the sled is airborne and punches in on a big perfect landing.
// Both are multipliers into the existing zoom; the caller clamps at ZOOM_FLOOR. Pure functions of sim state read-only.

/** Largest extra pull-out while airborne (12 %). */
export const AIR_ZOOM_MAX = 0.12;
/** Airtime (ms) at which the airtime term reaches full effect. */
export const AIR_FULL_MS = 900;
/** Height above terrain (px) at which the height term reaches full effect. */
export const AIR_FULL_HEIGHT_PX = 260;
/** Air-zoom envelope time constant (ms): how quickly the breath follows (in) and recovers (out on landing). */
export const AIR_ZOOM_TAU_IN_MS = 220;
export const AIR_ZOOM_TAU_OUT_MS = 140;
/** Punch-in on a perfect landing with a banked multiplier >= PUNCH_MIN_MULT. */
export const PUNCH_AMOUNT = 0.06;
export const PUNCH_MS = 180;
export const PUNCH_MIN_MULT = 1.5;

/**
 * 0..1 air-zoom target from time in the air and height above the terrain (whichever is stronger).
 * @param {number} airMs @param {number} [heightPx]
 * @returns {number}
 */
export function airZoomTarget(airMs, heightPx = 0) {
  const a = smooth01((Number.isFinite(airMs) ? airMs : 0) / AIR_FULL_MS);
  const h = smooth01((Number.isFinite(heightPx) ? heightPx : 0) / AIR_FULL_HEIGHT_PX);
  return Math.max(a, h);
}

/**
 * Frame-rate independent ease of the 0..1 air-zoom envelope toward its target.
 * @param {number} k current envelope @param {number} target 0..1 @param {number} dtMs
 * @returns {number}
 */
export function easeAirZoom(k, target, dtMs) {
  const tau = target > k ? AIR_ZOOM_TAU_IN_MS : AIR_ZOOM_TAU_OUT_MS;
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  return k + (target - k) * (1 - Math.exp(-dt / tau));
}

/**
 * Zoom multiplier (<= 1) for an air-zoom envelope. `amp` scales the amplitude (1 = full, 0.5 = halved).
 * @param {number} k 0..1 @param {number} [amp=1]
 * @returns {number}
 */
export function airZoomMul(k, amp = 1) {
  const c = k < 0 ? 0 : k > 1 ? 1 : k;
  return 1 - AIR_ZOOM_MAX * amp * c;
}

/**
 * Punch-in zoom multiplier (>= 1) `ageMs` after a qualifying landing: fast attack (first 25 %), eased release.
 * @param {number} ageMs @param {number} [amp=1]
 * @returns {number}
 */
export function punchInMul(ageMs, amp = 1) {
  if (!(ageMs >= 0) || ageMs >= PUNCH_MS) return 1;
  const t = ageMs / PUNCH_MS;
  const env = t < 0.25 ? smooth01(t / 0.25) : 1 - smooth01((t - 0.25) / 0.75);
  return 1 + PUNCH_AMOUNT * amp * env;
}

/** @param {string} quality @param {number} comboMult multiplier the landing used @returns {boolean} */
export function qualifiesForPunch(quality, comboMult) {
  return quality === 'perfect' && Number(comboMult) >= PUNCH_MIN_MULT;
}

// ---------------------------------------------------------------------------------------------------- ground framing
// Presentation-only (v2.34.3, Marvin 2026-12-05: "I spend most of my time in mid air with nothing but numbers on the
// screen"). The follow camera kept the rider 1/3 down the screen whatever its height, and the air breath above only pulls
// out 12 %, so on a big jump the terrain dropped below the frame. While airborne, the camera now frames the rider AND the
// ground it is about to land on: first the rider rises toward GROUND_FRAME.topY (the ground stays at groundY), then, when
// even that is not enough, the zoom caps at span / height, down to GROUND_FRAME.floor. Reads sim state; writes only the
// camera. The bands are the drone cam's PULP_SAFE screen-y band (56..206), clear of the score column and the minimap.

export const GROUND_FRAME = Object.freeze({
  /** Highest screen y (game px) the rider is raised to while airborne. */
  topY: 56,
  /** Lowest screen y the landing ground is allowed to sit at. */
  groundY: 206,
  /** The landing ground is sampled under the rider and this far ahead (vx * leadSec, capped). */
  leadSec: 0.3,
  leadMaxPx: 220,
  /** Lowest zoom the ground fit may reach (the general ZOOM_FLOOR is 0.45). */
  floor: 0.4,
  /** Fit-zoom envelope time constants: pull out quickly, settle back in gently after the landing. */
  tauOutMs: 280,
  tauInMs: 450,
  /** No-cap value of the fit zoom (the camera's upper clamp). */
  none: 1.2,
});

/**
 * Zoom at which `heightPx` of air between rider and landing ground fits between topY and groundY.
 * @param {number} heightPx world px (<= 0: no cap)
 * @returns {number} GROUND_FRAME.floor .. GROUND_FRAME.none
 */
export function groundFitZoom(heightPx) {
  const h = Number.isFinite(heightPx) ? heightPx : 0;
  const span = GROUND_FRAME.groundY - GROUND_FRAME.topY;
  if (h <= span / GROUND_FRAME.none) return GROUND_FRAME.none;
  return Math.max(GROUND_FRAME.floor, Math.min(GROUND_FRAME.none, span / h));
}

/**
 * Frame-rate independent ease of the fit zoom: zooming out follows tauOutMs, zooming back in tauInMs.
 * @param {number} z current @param {number} target @param {number} dtMs
 * @returns {number}
 */
export function easeGroundFit(z, target, dtMs) {
  const cur = Number.isFinite(z) ? z : GROUND_FRAME.none;
  const tau = target < cur ? GROUND_FRAME.tauOutMs : GROUND_FRAME.tauInMs;
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  return cur + (target - cur) * (1 - Math.exp(-dt / tau));
}

/**
 * Rider screen y (game px) that keeps the landing ground at or above groundY at `zoom`, never above topY and never
 * lower than the normal framing `defaultY`.
 * @param {number} defaultY the follow camera's usual rider screen y
 * @param {number} heightPx world px from rider to landing ground
 * @param {number} zoom current camera zoom
 * @returns {number}
 */
export function airRiderScreenY(defaultY, heightPx, zoom) {
  const h = Number.isFinite(heightPx) && heightPx > 0 ? heightPx : 0;
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const want = GROUND_FRAME.groundY - h * z;
  return Math.max(Math.min(GROUND_FRAME.topY, defaultY), Math.min(defaultY, want));
}

/** World px ahead of the rider at which the landing ground is sampled. @param {number} vx @returns {number} */
export function groundLeadPx(vx) {
  const v = Number.isFinite(vx) ? vx : 0;
  return Math.max(0, Math.min(GROUND_FRAME.leadMaxPx, v * GROUND_FRAME.leadSec));
}
