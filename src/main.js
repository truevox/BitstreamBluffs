/**
 * Game boot + Phaser config. FOUNDATION-OWNED. Public signatures are a contract - do not change without
 * updating src/ARCHITECTURE.md.
 */
import Phaser from 'phaser';
import packageInfo from '../package.json';
import { qaHookAllowed } from './systems/DevMode.js';
import { installPlaytestTelemetry } from './systems/PlaytestTelemetry.js';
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
    },
  },
};

export const game = new Phaser.Game(config);
// Test/debug hook. Shipping builds (BB_HIDE_QA_HOOK=1) expose it only for ?qa=1 or dev mode; every other build keeps it.
if (typeof window !== 'undefined' && qaHookAllowed()) window.__bbGame = game;

if (typeof window !== 'undefined') {
  try { installPlaytestTelemetry(game, packageInfo.version); } catch { /* optional playtest tooling */ }
}
