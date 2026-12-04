/**
 * Game boot + Phaser config. FOUNDATION-OWNED. Public signatures are a contract - do not change without
 * updating src/ARCHITECTURE.md.
 */
import Phaser from 'phaser';
import packageInfo from '../package.json';
import { qaHookAllowed } from './systems/DevMode.js';
import { installAnalytics } from './systems/analytics/install.js';
import { GAME_WIDTH, GAME_HEIGHT, TARGET_FPS } from './constants.js';
import { PreloadScene } from './scenes/PreloadScene.js';
import { TitleScene } from './scenes/TitleScene.js';
import { PlayableAttractRunScene as RunScene } from './scenes/PlayableAttractRunScene.js';
import { UIScene } from './scenes/UIScene.js';
import { PauseScene } from './scenes/PauseScene.js';
import { GameOverScene } from './scenes/GameOverScene.js';
import { TakeoverEndScene } from './scenes/TakeoverEndScene.js';
import { ModDraftScene } from './scenes/ModDraftScene.js';
import { GlitchPipeline, GLITCH_PIPELINE_KEY } from './shaders/GlitchPipeline.js';
import { isSoftwareRendererName, setSoftwareRenderer, webglRendererName } from './systems/EffectsLevel.js';
import { createCrashGuard, showScreen, watchContextLoss } from './platform/crashGuard.js';
import { detectWebGL, WEBGL_FIX_TIPS } from './platform/webglSupport.js';
import { installRotateScreen } from './ui/RotateScreen.js';
import { requestPersistentStorage } from './platform/persistStorage.js';

/** @type {Phaser.Types.Core.GameConfig} */
export const config = {
  type: Phaser.WEBGL, // WebGL mandatory (design doc section 3); no canvas fallback
  parent: 'game-container',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: '#05060f',
  pixelArt: true,
  roundPixels: true,
  powerPreference: 'high-performance',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  fps: { target: TARGET_FPS, forceSetTimeOut: false }, // no fps.limit: Phaser's limiter drops early rAF frames and stutters
  input: { gamepad: true },
  physics: {
    default: 'matter',
    matter: {
      gravity: { x: 0, y: 0.9 }, // 900 px/s^2 (scale 0.001 -> px/s^2 / 1000); see ARCHITECTURE.md section 7
      autoUpdate: false, // RunScene steps the world manually in <= 8 ms sub-steps (PhysicsTuner.stepWorld)
      debug: false,
    },
  },
  // Order only matters for the first scene; the rest are started by key.
  scene: [PreloadScene, TitleScene, RunScene, UIScene, PauseScene, GameOverScene, TakeoverEndScene, ModDraftScene],
  callbacks: {
    postBoot: (game) => {
      game.renderer.pipelines.addPostPipeline(GLITCH_PIPELINE_KEY, GlitchPipeline);
      // SCREEN FX AUTO resolves to REDUCED on a software renderer (no GPU acceleration)
      setSoftwareRenderer(isSoftwareRendererName(webglRendererName(game.renderer && game.renderer.gl)));
    },
  },
};

const hasWindow = typeof window !== 'undefined';
/** Installed before the game exists so boot failures are caught too (src/platform/crashGuard.js). */
export const crashGuard = hasWindow ? createCrashGuard({ version: packageInfo.version }) : null;

/** @type {Phaser.Game|null} null when WebGL is unavailable (a styled screen explains it) or boot threw. */
export let game = null;
const webgl = hasWindow ? detectWebGL(document) : { ok: true };
if (!webgl.ok) {
  showScreen({
    title: 'WEBGL UNAVAILABLE',
    message: 'BITSTREAM BLUFFS NEEDS WEBGL TO DRAW THE GAME, BUT YOUR BROWSER IS NOT OFFERING IT. TRY THESE:',
    tips: WEBGL_FIX_TIPS,
    detail: webgl.reason,
    accent: 'amber',
    reloadLabel: 'TRY AGAIN',
    report: crashGuard.report(new Error(`WEBGL UNAVAILABLE: ${webgl.reason}`), 'webgl'),
  });
} else {
  try {
    game = new Phaser.Game(config);
  } catch (err) {
    if (crashGuard) crashGuard.fatal(err, { title: 'BOOT FAILED', kind: 'boot' });
    else throw err;
  }
}
if (hasWindow && game) {
  // Best-effort, fire-and-forget: never awaited, never blocks boot, never throws (src/platform/persistStorage.js).
  requestPersistentStorage();
  // Test/debug hook. Shipping builds (BB_HIDE_QA_HOOK=1) expose it only for ?qa=1 or dev mode; every other build keeps it.
  if (qaHookAllowed()) window.__bbGame = game;
  // Boot-ready signal for the index.html watchdog and the itch smoke test; independent of the (possibly hidden) QA hook.
  try { if (typeof window.__bbBootDone === 'function') window.__bbBootDone(); else { window.__bbBooted = true; document.documentElement.setAttribute('data-bb-booted', '1'); } } catch { /* cosmetic */ }
  crashGuard.attachGame(game);
  // The inline splash in index.html stays until the first Phaser frame has been drawn.
  game.events.once(Phaser.Core.Events.POST_RENDER, () => { const el = document.getElementById('bb-splash'); if (el) el.remove(); });
  game.events.once(Phaser.Core.Events.READY, () => {
    if (game.canvas) watchContextLoss(game.canvas, { game, report: (e) => crashGuard.report(e, 'webgl-context') });
  });
}

if (hasWindow && game) {
  // #496: a phone held upright gets the on-brand rotate screen (a DOM overlay; it never touches the sim or the scenes).
  try { installRotateScreen(game); } catch { /* cosmetic */ }
  try { installAnalytics(game, packageInfo.version); } catch { /* optional, opt-out analytics never blocks boot */ }
}
