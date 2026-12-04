/**
 * Fullscreen and pixel-perfect scaling (Settings > VIDEO). Presentation only; works through Phaser's ScaleManager so
 * pointer mapping (transformX/Y use the live display scale) stays correct in every mode.
 *
 * FIT      : the canvas fills the window, any scale factor (the default, Phaser.Scale.FIT).
 * INTEGER  : whole-number zoom only (largest that fits), so every game pixel is the same size. Falls back to FIT when
 *            the window is smaller than one native canvas (a zoom of 1 would not fit).
 */
import Phaser from 'phaser';

let installed = new WeakSet();

/** @returns {{available:boolean, reason:string}} */
export function fullscreenSupport(game) {
  let available = false;
  try { available = !!game?.scale?.fullscreen?.available; } catch { available = false; }
  return available ? { available, reason: '' } : { available, reason: 'NOT SUPPORTED BY THIS BROWSER' };
}

export function isFullscreen(game) {
  try { return !!game?.scale?.isFullscreen; } catch { return false; }
}

/** Toggle fullscreen on the game container. Never throws (a refused request just leaves the window as it was). */
export function toggleFullscreen(game) {
  try {
    if (!fullscreenSupport(game).available) return false;
    if (game.scale.isFullscreen) game.scale.stopFullscreen();
    else game.scale.startFullscreen({ navigationUI: 'hide' });
    return true;
  } catch { return false; }
}

/** @returns {number} the whole-number zoom that fits the parent, or 0 when even 1x does not fit. */
export function fittingZoom(parentW, parentH, baseW, baseH) {
  const z = Math.floor(Math.min(parentW / baseW, parentH / baseH));
  return z >= 1 ? z : 0;
}

/** Apply a scale mode ('fit' | 'integer') now and keep it right across window resizes. */
export function applyScaleMode(game, mode) {
  const sm = game?.scale;
  if (!sm || typeof sm.refresh !== 'function') return;
  const integer = mode === 'integer';
  sm._bbIntegerScale = integer;
  const apply = () => {
    try {
      const p = sm.parentSize, b = sm.gameSize;
      const z = integer ? fittingZoom(p.width, p.height, b.width, b.height) : 0;
      if (z > 0) {
        if (sm.scaleMode !== Phaser.Scale.NONE) sm.scaleMode = Phaser.Scale.NONE;
        if (sm.zoom !== z) { sm.zoom = z; sm._resetZoom = true; }
      } else if (sm.scaleMode !== Phaser.Scale.FIT) {
        sm.scaleMode = Phaser.Scale.FIT;
        sm.zoom = 1;
        sm._resetZoom = true;
      }
      sm.refresh();
    } catch { /* leave the window as it is */ }
  };
  if (!installed.has(sm)) {
    installed.add(sm);
    sm.on('resize', () => {
      if (!sm._bbIntegerScale) return;
      const p = sm.parentSize, b = sm.gameSize;
      const z = fittingZoom(p.width, p.height, b.width, b.height);
      const wantNone = z > 0;
      if ((wantNone && (sm.scaleMode !== Phaser.Scale.NONE || sm.zoom !== z)) || (!wantNone && sm.scaleMode !== Phaser.Scale.FIT)) sm._bbApply?.();
    });
  }
  sm._bbApply = apply;
  apply();
}
