/**
 * OWNER: UI engineer.
 * ABOUT / CREDITS and the PRIVACY page. Exported for Settings (GAME tab) and the Title MORE menu:
 *   new AboutView(scene, theme, { onClose })
 * Geometry: SettingsLayout.aboutLayout / privacyLayout. Keyboard / pad move focus over the three buttons (left, right,
 * up, down), confirm presses, cancel closes; mouse and touch click them. Hidden: seven presses of N / pad X
 * (the `alt` action) unlock developer mode, the same as tapping the version label in Settings seven times.
 */
import Phaser from 'phaser';
import { View } from './View.js';
import { Button } from './Button.js';
import { NeonText } from './Neon.js';
import { paintRule } from './ViewChrome.js';
import { aboutLayout, privacyLayout } from './SettingsLayout.js';
import { useTouchLayout, useCompactLayout } from './TouchProfile.js';
import { GAME_NAME, TAGLINE, VERSION_TEXT, LICENSE_LINE, PRIVACY_SUMMARY, creditRows, privacyLines, createUnlockCounter } from './AboutText.js';
import { openMaxiSoundtrack } from './ExternalLink.js';
import { wrapText } from './PixelFont.js';
import { unlockDevMode } from '../systems/DevMode.js';
import { showToast } from './Toast.js';

export class AboutView extends View {
  /** @param {{onClose:function():void}} o */
  constructor(scene, theme, o) {
    const compact = useCompactLayout(scene);
    const touch = useTouchLayout(scene) || compact;
    const L = aboutLayout({ touch, compact });
    super(scene, theme, { w: L.panel.w, h: L.panel.h, y: L.panel.y, title: 'ABOUT', color: 'magenta', onClose: o.onClose,
      hints: [{ keys: ['←', '→'], label: 'SELECT' }] });
    this.L = L;
    this.privacyView = null;
    this.back.destroy();
    const P = this.panel;
    const add = (x, y, text, opts) => { const t = new NeonText(scene, theme, x, y, text, opts); P.add(t); return t; };
    add(L.heading.x, L.heading.y, GAME_NAME, { color: 'amber', scale: 2, outline: 'glow' });
    add(L.heading.x + L.heading.w, L.heading.y + 6, VERSION_TEXT, { color: 'text', anchor: 'right', outline: 'none', alpha: 0.75 });
    add(L.tagline.x, L.tagline.y, TAGLINE, { color: 'text', outline: 'none', alpha: 0.7 });
    const g = new Phaser.GameObjects.Graphics(scene);
    P.add(g);
    theme.bind((pal) => { if (!g.scene) return; g.clear(); paintRule(g, 12, L.panel.w - 12, L.credits.y - 5, pal.magenta, 0.5); paintRule(g, 12, L.panel.w - 12, L.license.y - 5, pal.magenta, 0.5); });
    creditRows(Phaser.VERSION ? String(Phaser.VERSION).replace(/^(\d+\.\d+).*/, '$1') : '3').forEach((r, i) => {
      add(L.credits.x, L.credits.y + i * 12, r.label, { color: 'text', outline: 'none', alpha: 0.6 });
      add(L.credits.x + 96, L.credits.y + i * 12, r.value, { color: 'cyan', outline: 'none' });
    });
    add(L.privacy.x, L.privacy.y, wrapText(PRIVACY_SUMMARY, L.privacy.w, 4), { color: 'text', outline: 'none', alpha: 0.85 });
    add(L.license.x, L.license.y, LICENSE_LINE, { color: 'text', outline: 'none', alpha: 0.7 });
    this.buttons = [
      new Button(scene, theme, { x: L.privacyBtn.x, y: L.privacyBtn.y, w: L.privacyBtn.w, h: L.privacyBtn.h, label: 'PRIVACY', color: 'cyan', onClick: () => this._openPrivacy() }),
      new Button(scene, theme, { x: L.link.x, y: L.link.y, w: L.link.w, h: L.link.h, label: 'SOUNDTRACK BY MAXI - YOUTUBE', color: 'magenta', onClick: () => openMaxiSoundtrack() }),
      new Button(scene, theme, { x: L.back.x, y: L.back.y, w: L.back.w, h: L.back.h, label: 'BACK', color: 'magenta', scale: compact ? 2 : 1, onClick: () => this.close() }),
    ];
    this.buttons.forEach((b) => P.add(b));
    this.back = this.buttons[2];
    this.focus = 2;
    this._setFocus(2);
    this.unlock = createUnlockCounter({ onUnlock: () => { unlockDevMode(); showToast(scene, theme, P, 'DEVELOPER MODE ON', { x: L.panel.w / 2, y: L.panel.h - 40 }); } });
  }

  _setFocus(i) {
    this.focus = (i + this.buttons.length) % this.buttons.length;
    this.buttons.forEach((b, n) => b.setHover(n === this.focus));
  }

  _openPrivacy() {
    if (this.privacyView) return;
    this.panel.setVisible(false);
    this.privacyView = new PrivacyView(this.scene, this.theme, { onClose: () => {
      this.privacyView?.destroy();
      this.privacyView = null;
      this.panel.setVisible(true);
    } });
  }

  handleAction(action) {
    if (this.privacyView) return this.privacyView.handleAction(action);
    switch (action) {
      case 'left': case 'up': this._setFocus(this.focus - 1); break;
      case 'right': case 'down': this._setFocus(this.focus + 1); break;
      case 'confirm': this.buttons[this.focus].zone.emit('pointerdown'); break;
      case 'alt': this.unlock.press(); break;
      case 'cancel': this.close(); break;
      default: break;
    }
    return true;
  }

  destroy() {
    this.privacyView?.destroy();
    this.privacyView = null;
    super.destroy();
  }
}

/** The long privacy page. */
export class PrivacyView extends View {
  constructor(scene, theme, o) {
    const compact = useCompactLayout(scene);
    const touch = useTouchLayout(scene) || compact;
    const L = privacyLayout({ touch, compact });
    super(scene, theme, { w: L.panel.w, h: L.panel.h, y: L.panel.y, title: 'PRIVACY', color: 'cyan', onClose: o.onClose });
    this.back.destroy();
    let y = L.body.y;
    for (const line of privacyLines(L.body.w)) {
      if (line.text) this.panel.add(new NeonText(scene, theme, L.body.x, y, line.text, { color: line.heading ? 'cyan' : 'text', outline: 'none', alpha: line.heading ? 1 : 0.85 }));
      y += 10;
    }
    this.back = new Button(scene, theme, { x: L.back.x, y: L.back.y, w: L.back.w, h: L.back.h, label: 'BACK', color: 'magenta', scale: compact ? 2 : 1, onClick: () => this.close() });
    this.panel.add(this.back);
  }

  handleAction(action) {
    if (action === 'cancel' || action === 'confirm') this.close();
    return true;
  }
}
