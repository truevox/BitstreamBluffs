/**
 * EffectsLevel: the one place cosmetic code asks "how much screen effect may I draw?". PRESENTATION ONLY, pure, no Phaser.
 *
 * Settings (SaveStore): `effects` 'auto' | 'full' | 'reduced' | 'off' (default 'auto'), `flashes` 'on' | 'reduced' (default 'on').
 * 'auto' is 'full' with a real GPU and 'reduced' on a software renderer (main.js calls setSoftwareRenderer at boot).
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
 *   isSoftwareRendererName(name) / setSoftwareRenderer(bool) / softwareRenderer()   what 'auto' resolves against
 *
 * Typical use:  const k = effectsScale(game.registry.get(REG.SETTINGS), isReducedMotion(scene)); if (k > 0) draw(count * k);
 */

/** @typedef {{effects?:string, flashes?:string}|null|undefined} FxSettings */

/** Software rasterisers report themselves in the WebGL renderer string. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|basic render driver/i;
let software = false;

/** @param {string|null|undefined} name WebGL RENDERER (or UNMASKED_RENDERER_WEBGL) string @returns {boolean} */
export function isSoftwareRendererName(name) {
  return typeof name === 'string' && SOFTWARE_RENDERER.test(name);
}

/**
 * The real renderer string of a WebGL context: UNMASKED_RENDERER_WEBGL when the browser exposes it, else RENDERER.
 * @param {WebGLRenderingContext|null|undefined} gl @returns {string}
 */
export function webglRendererName(gl) {
  try {
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
  } catch (e) {
    return '';
  }
}

/** Set once at boot from the live WebGL context. @param {boolean} on @returns {void} */
export function setSoftwareRenderer(on) { software = on === true; }

/** @returns {boolean} true when the game is drawing on a software renderer (no GPU acceleration). */
export function softwareRenderer() { return software; }

/** @param {FxSettings} s @param {boolean} [reducedMotion] @returns {'full'|'reduced'|'off'} */
export function effectsLevel(s, reducedMotion = false) {
  const e = s && s.effects;
  // 'auto' (and anything unknown): the full look with a GPU; REDUCED keeps a software renderer within its frame budget
  const base = e === 'off' || e === 'reduced' || e === 'full' ? e : software ? 'reduced' : 'full';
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
