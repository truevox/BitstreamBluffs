/** Which Settings layout profile to use: the roomy touch one for coarse pointers or TOUCH BUTTONS = ON. Input-driven, never canvas-size-driven. */
import { REG } from '../constants.js';

export function useTouchLayout(scene) {
  try {
    const s = scene.game.registry.get(REG.SETTINGS) || {};
    if (s.touchOverlay === 'on') return true;
    if (s.touchOverlay === 'off') return false;
    return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  } catch { return false; }
}
