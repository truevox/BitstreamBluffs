/**
 * OWNER: UI engineer. Presentation only.
 * One place that answers "how much extra juice may this scene draw?" for the cosmetic pass (#636): crisp bloom,
 * sled echoes, hazard shimmer, biome card, title intro. The orchestrator swaps `readEffects` / `readFlashes` for the
 * shared EffectsLevel module once it lands; everything else keeps calling `fxTier` / `flashTier`.
 *
 *   'full'     every extra
 *   'reduced'  the extras that are cheap and calm (halo, ladder colours, card) but no echoes, shimmer, collapse, static
 *   'off'      the pre-#636 look only
 *
 * Reduce motion (Motion.js) caps the tier at 'reduced': nothing moves for show.
 */
import { REG } from '../constants.js';
import { isReducedMotion } from './Motion.js';

const EFFECT_VALUES = ['full', 'reduced', 'off'];

/** @param {any} settings @returns {'full'|'reduced'|'off'} */
export function readEffects(settings) {
  const v = settings?.effects ?? 'full';
  return EFFECT_VALUES.includes(v) ? v : 'full';
}

/** @param {any} settings @returns {'on'|'reduced'} */
export function readFlashes(settings) {
  return (settings?.flashes ?? 'on') === 'reduced' ? 'reduced' : 'on';
}

function settingsOf(scene) {
  try {
    const reg = scene && (scene.registry || (scene.game && scene.game.registry));
    return reg && typeof reg.get === 'function' ? reg.get(REG.SETTINGS) : null;
  } catch (e) {
    return null;
  }
}

/** Effective tier for a scene: the Effects setting, capped at 'reduced' by reduce motion. @returns {'full'|'reduced'|'off'} */
export function fxTier(scene) {
  const t = readEffects(settingsOf(scene));
  if (t === 'full' && isReducedMotion(scene)) return 'reduced';
  return t;
}

/** Flash comfort: 'reduced' also applies whenever motion is reduced. @returns {'on'|'reduced'} */
export function flashTier(scene) {
  return readFlashes(settingsOf(scene)) === 'reduced' || isReducedMotion(scene) ? 'reduced' : 'on';
}

/** Pure: does this tier allow a feature that needs at least `need`? */
export function tierAtLeast(tier, need) {
  const rank = { off: 0, reduced: 1, full: 2 };
  return (rank[tier] ?? 2) >= (rank[need] ?? 2);
}
