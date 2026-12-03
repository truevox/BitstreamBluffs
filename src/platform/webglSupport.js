/**
 * WebGL availability probe. Phaser is forced to WEBGL (no canvas fallback), so a browser without WebGL would
 * otherwise end in a blank page. Probe once before creating the game; release the probe context afterwards.
 */

/**
 * @param {Document} [doc]
 * @returns {{ok:true}|{ok:false, reason:string}}
 */
export function detectWebGL(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return { ok: false, reason: 'NO DOCUMENT' };
  try {
    const canvas = doc.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return { ok: false, reason: 'THE BROWSER REFUSED TO CREATE A WEBGL CONTEXT' };
    if (typeof gl.isContextLost === 'function' && gl.isContextLost()) return { ok: false, reason: 'THE WEBGL CONTEXT WAS LOST AT CREATION' };
    try {
      const ext = gl.getExtension && gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    } catch (e) { /* probe cleanup is best effort */ }
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: `WEBGL CHECK FAILED: ${(e && e.message) || e}` };
  }
}

export const WEBGL_FIX_TIPS = Object.freeze([
  'TURN ON HARDWARE ACCELERATION IN YOUR BROWSER SETTINGS',
  'UPDATE YOUR GRAPHICS DRIVER AND YOUR BROWSER',
  'CLOSE OTHER TABS OR WINDOWS THAT USE THE GPU, THEN RELOAD',
  'TRY ANOTHER BROWSER SUCH AS CHROME, FIREFOX OR EDGE',
]);
