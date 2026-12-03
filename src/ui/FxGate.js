/**
 * OWNER: UI engineer. Presentation only.
 * One place that answers "how much extra juice may this scene draw?" for the cosmetic pass (#636): crisp bloom,
 * sled echoes, hazard shimmer, biome card, title intro. `readEffects` / `readFlashes` delegate to the shared
 * src/systems/EffectsLevel.js (the single source of truth for the EFFECTS / FLASHES settings).
 *
 *   'full'     every extra
 *   'reduced'  the extras that are cheap and calm (halo, ladder colours, card) but no echoes, shimmer, collapse, static
 *   'off'      the pre-#636 look only
 *
 * Reduce motion (Motion.js) caps the tier at 'reduced': nothing moves for show.
 */
import { REG } from '../constants.js';
import { isReducedMotion } from './Motion.js';
import { effectsLevel, flashAlphaMul } from '../systems/EffectsLevel.js';

/** Effects tier from settings alone (no reduce-motion cap); delegates to the shared EffectsLevel module. @returns {'full'|'reduced'|'off'} */
export function readEffects(settings) {
  return effectsLevel(settings, false);
}

/** @param {any} settings @returns {'on'|'reduced'} */
export function readFlashes(settings) {
  return flashAlphaMul(settings, false) < 1 ? 'reduced' : 'on';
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
  return effectsLevel(settingsOf(scene), isReducedMotion(scene));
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
