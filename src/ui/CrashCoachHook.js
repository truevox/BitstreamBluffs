/**
 * #66: the whole GameOverScene footprint of the Crash Coach, installed from TakeoverHook (one hook file for both Game Over
 * tools). C opens the CrashCoachView over Game Over, which stays running underneath with its input off (exactly like the
 * takeover picker). Closing (Esc / BACK) cancels the search, stops the hidden RunScene and gives Game Over its input back:
 * nothing about the finished run is read for writing, so the screen is as it was.
 */
import { GAME_HEIGHT } from '../constants.js';
import { NeonText } from './Neon.js';

/** C is allowed exactly when T is: never during initials entry, in the shop, the ghost view or another coach/takeover screen. */
export function coachKeyAllowed(scene) {
  return !(scene.takeoverPicker || scene.coachView || scene.leaving || scene.entry || scene.shopOpen || scene.ghostView);
}

export function coachHintVisible(scene) {
  return coachKeyAllowed(scene) || !!scene.coachView;
}

/** @returns {{open:function, close:function}|null} */
export function installCrashCoachHook(scene, theme) {
  if (!scene.input || !scene.input.keyboard) return null;
  const hint = new NeonText(scene, theme, 260, GAME_HEIGHT - 14, 'C = CRASH COACH', { color: 'amber', vAnchor: 0.5, outline: 'none' });
  hint.setAlpha(0.7);
  const syncHint = () => { try { if (hint.scene) hint.setVisible(coachHintVisible(scene)); } catch (e) { /* cosmetic */ } };
  syncHint();
  scene.events.on('update', syncHint);

  let impl = null, loading = false, gone = false;
  const open = () => {
    if (!coachKeyAllowed(scene)) return;
    if (impl) { impl.open(); return; }
    if (loading) return;
    loading = true;
    import('./CrashCoachSession.js').then((m) => {
      loading = false;
      if (gone || !scene.sys || !scene.sys.isActive()) return;
      impl = m.createCoachSession(scene, theme);
      impl.open();
    }).catch((e) => { loading = false; console.warn('Crash Coach failed to load', e); });
  };
  const closeAll = () => { if (impl) impl.close(); };

  const onKey = () => open();
  scene.input.keyboard.on('keydown-C', onKey);
  scene.events.once('shutdown', () => {
    gone = true;
    scene.input.keyboard?.off('keydown-C', onKey);
    scene.events.off('update', syncHint);
    closeAll();
    try { hint.destroy(); } catch (e) { /* already gone */ }
  });
  return { open, close: closeAll };
}
