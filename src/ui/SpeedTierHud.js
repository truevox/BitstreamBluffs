/**
 * VELOCITY BONUS HUD tier readout. Pure: no Phaser imports.
 *
 * Tiers come from SCORING.speedStyle (via speedTier) so thresholds stay in one place. Hysteresis keeps the readout
 * from flickering when speed hovers near a threshold:
 *   rise  immediately to the highest tier whose minPxS <= speed (may skip tiers);
 *   drop  one tier at a time while speed < HUD_TIER_DROP_RATIO * the current tier's minPxS.
 */
import { SCORING } from '../constants.js';
import { speedTier } from '../systems/ScoreManager.js';

/** A tier is kept until speed falls below this fraction of its minPxS. */
export const HUD_TIER_DROP_RATIO = 0.9;

/**
 * @param {number} prevIndex tier index last shown (-1 = none).
 * @param {number} speedPxS  speed in px/s, as reported by HUD_SPEED_EVENT.
 * @returns {{index:number, rose:boolean}} new tier index; rose is true only when the index went up.
 *   A non-finite speed keeps prevIndex and reports rose=false.
 */
export function hudTierStep(prevIndex, speedPxS) {
  const tiers = SCORING.speedStyle;
  const start = Number.isFinite(prevIndex) ? Math.max(-1, Math.min(tiers.length - 1, Math.floor(prevIndex))) : -1;
  if (!Number.isFinite(speedPxS)) return { index: start, rose: false };

  const target = speedTier(speedPxS);
  const targetIndex = target ? target.index : -1;
  if (targetIndex > start) return { index: targetIndex, rose: true };

  let index = start;
  while (index >= 0 && speedPxS < HUD_TIER_DROP_RATIO * tiers[index].minPxS) index--;
  return { index, rose: false };
}
