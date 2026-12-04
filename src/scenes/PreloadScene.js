/**
 * OWNER: UI engineer.
 * Gameplay has no image assets (shapes + synthesized audio + a runtime-generated bitmap font), so create()
 * generates the font and overlay textures synchronously, calls createServices() and moves on. Boot-to-title
 * budget: TIMING.maxBootToPlayMs.
 *
 * The menus' authored SVG art (public/assets/menu, ~100 KB) is queued in preload(), so it is rasterised before
 * the Title is built. It is decoration only: a file that fails to load fires the loader's error event and is
 * simply absent, and every menu falls back to procedural drawing (see ui/MenuArt.js).
 */
import Phaser from 'phaser';
import { SCENES, GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { createServices } from '../services.js';
import { installFonts, FONT_KEY } from '../ui/PixelFont.js';
import { installScanlineTexture } from '../ui/Scanlines.js';
import { queueMenuArt } from '../ui/MenuArt.js';
import { queueBackdropArt } from '../ui/BackdropArt.js';
import { bootPalette, showScreen, buildReport } from '../platform/crashGuard.js';
import { queueBillboardArt, prewarmBillboardArt } from '../entities/BillboardArt.js';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super(SCENES.PRELOAD);
  }

  preload() {
    this._buildProgress();
    this.load.on('loaderror', (file) => {
      // Cosmetic: log once per file and carry on; MenuArt.hasArt() reports it missing and the menus fall back.
      console.warn('[BitstreamBluffs] cosmetic art failed to load:', file && file.key);
    });
    queueMenuArt(this.load);
    queueBackdropArt(this.load); // #65: Debutmont ridges / sky and the arcade bridge art (cosmetic, optional like the menu art)
    queueBillboardArt(this.load);
  }

  create() {
    installFonts(this);
    installScanlineTexture(this);
    prewarmBillboardArt(this.game); // one bounded load per catalog YouTube ID, never per frame
    createServices(this.game)
      .then(() => this.scene.start(SCENES.TITLE))
      .catch((err) => this._bootFailed(err));
  }

  /** Crisp, integer-pixel progress bar in palette colours; fonts exist before the first frame so a label is safe. */
  _buildProgress() {
    const hex = (k) => parseInt(bootPalette()[k].slice(1), 16);
    const pal = { bg: hex('bg'), bgAlt: hex('bgAlt'), cyan: hex('cyan'), text: hex('text') };
    this.cameras.main.setBackgroundColor(pal.bg);
    installFonts(this);
    const W = 160, H = 10;
    const x = Math.round((GAME_WIDTH - W) / 2), y = Math.round(GAME_HEIGHT / 2);
    this.add.bitmapText(GAME_WIDTH / 2, y - 14, FONT_KEY, 'LOADING').setOrigin(0.5).setTint(pal.cyan);
    const g = this.add.graphics();
    const draw = (p) => {
      g.clear();
      g.fillStyle(pal.cyan, 1).fillRect(x - 2, y - 2, W + 4, H + 4);
      g.fillStyle(pal.bgAlt, 1).fillRect(x, y, W, H);
      g.fillStyle(pal.text, 1).fillRect(x + 2, y + 2, Math.round((W - 4) * Math.min(1, Math.max(0, p))), H - 4);
    };
    draw(0);
    this.load.on('progress', draw);
    this.load.once('complete', () => draw(1));
  }

  /** Styled boot-failure panel (DOM, so it works whatever state the game is in) with RELOAD / COPY REPORT. */
  _bootFailed(err) {
    console.error('[BitstreamBluffs] service boot failed', err);
    showScreen({
      title: 'BOOT FAILED',
      message: 'THE GAME COULD NOT FINISH STARTING. RELOAD TO TRY AGAIN. YOUR SAVED PROGRESS WAS NOT CHANGED.',
      detail: String((err && err.message) || err),
      report: buildReport({ error: err, scene: SCENES.PRELOAD, kind: 'boot', userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '' }),
    });
  }
}
