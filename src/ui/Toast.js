/** A small self-removing label inside a panel (e.g. DEVELOPER MODE ON). Plain fade; no motion to reduce. */
import { NeonText } from './Neon.js';

export function showToast(scene, theme, parent, text, { x, y, ms = 1800, color = 'lime' } = {}) {
  const t = new NeonText(scene, theme, x, y, text, { color, anchor: 'center', outline: 'dark' });
  t.setDepth(60);
  if (parent && parent.add) parent.add(t);
  scene.time.delayedCall(ms, () => { if (t.scene) t.destroy(); });
  return t;
}
