/**
 * OWNER: presentation (cosmetic pass #636 C12). The shareable crash frame: RunScene captures the canvas at the crash beat
 * and Game Over shows it, dimmed, scanlined and drifting slowly, behind the panels.
 *
 * Never blocks or delays anything: the capture is fire-and-forget (renderer.snapshot is async and any failure is swallowed),
 * Game Over only mounts it when a snapshot for THIS run is ready, and every texture is removed on shutdown so nothing leaks
 * across runs. No Phaser import: it works through the scene/game objects it is handed.
 */
import { GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { isReducedMotion } from './Motion.js';

const KEY = 'bb-crash-snap';
/** One snapshot at a time: { runId, token, ready } (a stale async capture checks its token before it lands). */
let state = null;
let seq = 0;
/**
 * Backdrops currently drawing the texture. While one is mounted the texture belongs to it: a RunScene started on top of
 * Game Over (the Crash Coach replays the crash there) must not remove it, or the backdrop image renders a null texture
 * and the whole game crashes. Only the backdrop's own destroy() clears it then.
 */
let mounted = 0;

/** Drop any snapshot and its texture. Safe to call anywhere, any number of times; a no-op while a backdrop shows it. */
export function clearCrashSnapshot(game) {
  if (mounted > 0) return;
  state = null;
  seq++;
  try { if (game?.textures?.exists?.(KEY)) game.textures.remove(KEY); } catch (e) { /* ignore */ }
}

/**
 * Capture the rendered frame (RunScene, once, at the crash beat). Asynchronous and best-effort.
 * @param {Phaser.Scene} scene @param {string|null} runId
 */
export function captureCrashSnapshot(scene, runId) {
  try {
    const game = scene.game;
    const renderer = game?.renderer;
    if (!renderer || typeof renderer.snapshot !== 'function') return;
    if (mounted > 0) return; // a crash inside the Crash Coach: Game Over's frame stays the one on show
    clearCrashSnapshot(game);
    const token = seq;
    state = { runId: runId ?? null, token, ready: false };
    renderer.snapshot((img) => {
      try {
        if (!state || state.token !== token || !img || !game.textures) return;
        if (game.textures.exists(KEY)) game.textures.remove(KEY);
        game.textures.addImage(KEY, img);
        state.ready = true;
      } catch (e) { /* fall back to the plain Game Over */ }
    });
  } catch (e) { /* snapshot is optional */ }
}

/**
 * Game Over side. Mounts the backdrop when a ready snapshot belongs to `rec`; otherwise returns null (silent fallback).
 * @param {Phaser.Scene} scene GameOverScene @param {{id?:string}|null} rec the run record
 * @returns {{destroy:()=>void}|null}
 */
export function installCrashBackdrop(scene, rec) {
  try {
    const game = scene.game;
    if (!state || !state.ready || state.runId == null || !rec || rec.id !== state.runId || !game.textures.exists(KEY)) return null;
    const tc = (k, d) => { try { return scene.theme.color(k); } catch (e) { return d; } };
    const bg = tc('bg', 0x05060f), bgAlt = tc('bgAlt', 0x0c1024), magenta = tc('magenta', 0xff2bd6);
    const reduced = isReducedMotion(scene);
    const objs = [];
    const img = scene.add.image(GAME_WIDTH / 2, GAME_HEIGHT / 2, KEY).setDepth(-8).setScale(1.05).setAlpha(0.9);
    objs.push(img);
    // slightly desaturate toward the palette background, then dim
    const wash = scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, bgAlt, 0.3).setOrigin(0, 0).setDepth(-7.9);
    const dim = scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, bg, 0.22).setOrigin(0, 0).setDepth(-7.89);
    const tint = scene.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, magenta, 0.05).setOrigin(0, 0).setDepth(-7.88);
    const lines = scene.add.graphics().setDepth(-7.87);
    lines.fillStyle(bg, 0.32);
    for (let y = 0; y < GAME_HEIGHT; y += 2) lines.fillRect(0, y, GAME_WIDTH, 1);
    objs.push(wash, dim, tint, lines);
    let tween = null;
    if (!reduced && scene.tweens) {
      const base = { x: GAME_WIDTH / 2, y: GAME_HEIGHT / 2 };
      tween = scene.tweens.addCounter({
        from: 0, to: 1, duration: 16000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        onUpdate: (t) => { img.setPosition(base.x + Math.round(-6 + 12 * t.getValue()), base.y + Math.round(-3 + 6 * t.getValue())); },
      });
    }
    mounted++; // counted only once everything above built, so a failed mount never leaves the texture pinned
    let live = true;
    const handle = {
      destroy() {
        try { tween?.remove?.(); } catch (e) { /* gone */ }
        for (const o of objs) { try { o.destroy(); } catch (e) { /* gone */ } }
        objs.length = 0;
        if (live) { live = false; mounted = Math.max(0, mounted - 1); }
        clearCrashSnapshot(game); // clears once the last backdrop showing it is gone
      },
    };
    return handle;
  } catch (e) {
    return null;
  }
}
