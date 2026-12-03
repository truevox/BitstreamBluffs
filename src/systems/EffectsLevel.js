/**
 * EffectsLevel: the one place cosmetic code asks "how much screen effect may I draw?". PRESENTATION ONLY, pure, no Phaser.
 *
 * Settings (SaveStore): `effects` 'full' | 'reduced' | 'off' (default 'full'), `flashes` 'on' | 'reduced' (default 'on').
 * Reduce Motion (ui/Motion.js isReducedMotion) caps 'full' at 'reduced'. 'off' is always flat.
 *
 * API (all take the settings object, tolerate null/undefined, and never throw):
 *   effectsLevel(settings, reducedMotion)  -> 'full' | 'reduced' | 'off'
 *   effectsScale(settings, reducedMotion)  -> 1 | 0.5 | 0   multiply amplitudes / counts / alpha of decorative FX by it
 *   effectsOn(settings, reducedMotion)     -> boolean       effectsScale > 0
 *   effectsFull(settings, reducedMotion)   -> boolean       true only for full (use to gate jitter, tears, strobing)
 *   flashAlphaMul(settings, reducedMotion) -> 1 | 0.4       multiply full-screen flash alpha; 0.4 when flashes === 'reduced' or reduced motion
 *   allowHardFlash(settings, reducedMotion)-> boolean       inversion, white strobes, >3 Hz flicker: only effects 'full' AND flashes 'on'
 *   glitchAllowed(settings, reducedMotion) -> boolean       the random GlitchDirector visuals (post glitch + HUD jitter); DESIGN 7: not under reduce motion
 *
 *   markTube(scene) / hasTube(scene)       GlitchPipeline marks scenes whose shader owns the CRT tube; Scanlines.js then skips its overlay
 *
 * Typical use:  const k = effectsScale(game.registry.get(REG.SETTINGS), isReducedMotion(scene)); if (k > 0) draw(count * k);
 */

/** @typedef {{effects?:string, flashes?:string}|null|undefined} FxSettings */

/** @param {FxSettings} s @param {boolean} [reducedMotion] @returns {'full'|'reduced'|'off'} */
export function effectsLevel(s, reducedMotion = false) {
  const e = s && s.effects;
  const base = e === 'off' || e === 'reduced' ? e : 'full';
  if (base === 'full' && reducedMotion === true) return 'reduced';
  return base;
}

/** @param {FxSettings} s @param {boolean} [rm] @returns {number} 1, 0.5 or 0. */
export function effectsScale(s, rm = false) {
  const l = effectsLevel(s, rm);
  return l === 'full' ? 1 : l === 'reduced' ? 0.5 : 0;
}

/** @param {FxSettings} s @param {boolean} [rm] @returns {boolean} */
export function effectsOn(s, rm = false) { return effectsLevel(s, rm) !== 'off'; }

/** @param {FxSettings} s @param {boolean} [rm] @returns {boolean} */
export function effectsFull(s, rm = false) { return effectsLevel(s, rm) === 'full'; }

/** @param {FxSettings} s @param {boolean} [rm] @returns {number} multiplier for full-screen flash alpha. */
export function flashAlphaMul(s, rm = false) {
  return (s && s.flashes === 'reduced') || rm === true ? 0.4 : 1;
}

/** @param {FxSettings} s @param {boolean} [rm] @returns {boolean} hard inversion / strobe permitted. */
export function allowHardFlash(s, rm = false) {
  return effectsLevel(s, rm) === 'full' && !(s && s.flashes === 'reduced');
}

/** @param {FxSettings} s @param {boolean} [rm] @returns {boolean} random glitch visuals permitted. */
export function glitchAllowed(s, rm = false) {
  return rm !== true && effectsLevel(s, rm) !== 'off';
}

const TUBE = new WeakSet();
/** @param {object} scene @returns {void} */
export function markTube(scene) { if (scene && typeof scene === 'object') TUBE.add(scene); }
/** @param {object} scene @returns {boolean} */
export function hasTube(scene) { return !!scene && TUBE.has(scene); }
