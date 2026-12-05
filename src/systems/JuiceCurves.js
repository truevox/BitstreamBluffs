/**
 * Presentation-only juice helpers (no Phaser, no RNG, no sim state): landing burst scaling, speed-tier aura selection and
 * trail flow scaling. Callers read sim state and draw; nothing here feeds physics, score, replay or hashes.
 */
import { SCORING } from '../constants.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Banked points at which the landing burst saturates. */
export const BURST_FULL_POINTS = 20000;

/**
 * 0..1 burst scale on a log scale of banked points (100 pts ~ 0.46, 1000 ~ 0.7, 20000 = 1).
 * @param {number} bankedPoints
 * @returns {number}
 */
export function burstScale(bankedPoints) {
  const p = Number.isFinite(bankedPoints) && bankedPoints > 0 ? bankedPoints : 0;
  return clamp01(Math.log10(1 + p) / Math.log10(1 + BURST_FULL_POINTS));
}

/** Snow spray particle count for a burst scale, capped. @param {number} k 0..1 @returns {number} */
export function sprayCount(k) {
  return Math.round(6 + 26 * clamp01(k));
}

/**
 * Speed-tier aura index from the shared speedStyle table: 0 none, 1 FAST (cyan), 2 BLAZING (amber), 3 LUDICROUS (magenta).
 * @param {number} speedPxS
 * @returns {number}
 */
export function auraTier(speedPxS) {
  const tiers = SCORING.speedStyle;
  let t = 0;
  for (let i = 0; i < tiers.length; i++) if (speedPxS >= tiers[i].minPxS) t = i + 1;
  return t;
}

/** Palette token names per aura tier (DESIGN.md: cyan structure, amber reward, magenta headline). */
export const AURA_TOKENS = Object.freeze([null, 'cyan', 'amber', 'magenta']);

/**
 * Trail width/intensity multiplier from the Flow multiplier (1..3): 1 -> 1, 3 -> 1.8.
 * @param {number} flow
 * @returns {number}
 */
export function flowTrailScale(flow) {
  const f = Number.isFinite(flow) ? Math.min(3, Math.max(1, flow)) : 1;
  return 1 + 0.4 * (f - 1);
}
