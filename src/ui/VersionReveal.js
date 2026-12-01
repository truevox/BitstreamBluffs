/**
 * Version label reveal. The build version is NOT on the Title screen. It is only shown if the Profile screen is
 * opened during the first 15 s the page has been open, at most once per page load: it holds, then fades and hides.
 * Phaser-free decision helper (`versionRevealEligible`) plus the one-shot reveal used by ProfileView.
 */
import packageInfo from '../../package.json';
import { NeonText } from './Neon.js';
import { isReducedMotion, tweenProgress, Ease } from './Motion.js';

export const VERSION_REVEAL_WINDOW_MS = 15000;
export const VERSION_LABEL_ALPHA = 0.65;
export const VERSION_HOLD_MS = 3000;
export const VERSION_FADE_MS = 400;
export const VERSION_FADE_REDUCED_MS = 120;

const shownFor = new WeakSet();

/** performance.now() is time since the page was opened; injectable for tests. */
function pageAgeMs() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Infinity;
}

/**
 * True only while the page has been open for under 15 s and the label has not been revealed yet for this game.
 * @param {number} nowMs ms since page open
 * @param {WeakSet<object>} shownSet games that already showed it
 * @param {object} game
 */
export function versionRevealEligible(nowMs, shownSet, game) {
  return Number.isFinite(nowMs) && nowMs < VERSION_REVEAL_WINDOW_MS && !(game && shownSet.has(game));
}

/**
 * Reveal the label in `parent` (a container in the view) if still eligible, and mark it shown. The label is
 * right-aligned at container-local (x, y), looks like the old Title label (text colour, dark outline, scale 1, alpha 0.65),
 * holds 3 s, fades over 400 ms (120 ms with reduced motion), then hides.
 * @returns {{label:NeonText, destroy:function():void}|null} null when not eligible; call destroy() when the view goes away
 */
export function revealVersionLabel(scene, theme, parent, x, y, { nowMs = pageAgeMs(), shownSet = shownFor, version = packageInfo.version } = {}) {
  if (!versionRevealEligible(nowMs, shownSet, scene.game)) return null;
  shownSet.add(scene.game);
  const label = new NeonText(scene, theme, x, y, `v${version}`, { color: 'text', outline: 'dark', scale: 1, anchor: 'right' });
  label.setAlpha(VERSION_LABEL_ALPHA);
  if (parent && parent.add) parent.add(label);
  let tween = null;
  const timer = scene.time.delayedCall(VERSION_HOLD_MS, () => {
    if (!label.scene) return;
    tween = tweenProgress(scene, {
      duration: isReducedMotion(scene) ? VERSION_FADE_REDUCED_MS : VERSION_FADE_MS,
      ease: Ease.outQuad,
      onUpdate: (p) => { if (label.scene) label.setAlpha(VERSION_LABEL_ALPHA * (1 - p)); },
      onComplete: () => { if (label.scene) label.setVisible(false); },
    });
  });
  return {
    label,
    destroy() {
      if (timer && timer.remove) timer.remove(false);
      if (tween && tween.stop) tween.stop();
      if (label.scene) label.destroy();
    },
  };
}
