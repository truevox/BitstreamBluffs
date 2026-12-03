/**
 * OWNER: UI engineer.
 * Modal confirm dialog drawn inside a Settings panel (RESET SETTINGS, DELETE ALL DATA, the key-remap conflict).
 * Geometry comes from SettingsLayout.dialogLayout. Keyboard / gamepad: left and right move focus, confirm presses,
 * cancel closes (the safe button has the initial focus). Mouse and touch press the buttons directly.
 *
 * A button may be a HOLD button (`holdMs`): it only fires after being held that long, by pointer, by Enter / Space,
 * or by gamepad A, with a filling bar. Destructive buttons use `danger` and are never the initial focus.
 */
import Phaser from 'phaser';
import { NeonText, glowRectPx } from './Neon.js';
import { Button } from './Button.js';
import { wrapText } from './PixelFont.js';
import { dialogLayout } from './SettingsLayout.js';
import { uiSfx } from './Sound.js';

export const HOLD_MS = 2000;

export class SettingsDialog {
  /**
   * @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme
   * @param {Phaser.GameObjects.Container} parent panel to draw into
   * @param {{title:string, body:string, touch?:boolean, color?:string, focus?:number,
   *   layout?:ReturnType<typeof dialogLayout>, dim?:{w:number,h:number},
   *   buttons:Array<{label:string, color?:string, onPress:function():void, holdMs?:number}>, onClose?:function():void}} o
   * `layout` replaces SettingsLayout.dialogLayout (the Pause RESTART / QUIT confirm centres itself in the Pause panel);
   * `dim` is the area the backdrop shade covers (default: the 448 px Settings panel).
   */
  constructor(scene, theme, parent, o) {
    this.scene = scene;
    this.theme = theme;
    this.o = o;
    this.alive = true;
    this.focus = o.focus ?? 0;
    this.hold = null; // {index, source, t}
    const L = this.layout = o.layout || dialogLayout({ touch: o.touch === true, compact: o.compact === true, buttons: o.buttons.length });
    const root = this.root = scene.add.container(0, 0);
    root.setDepth(50);
    parent.add(root);
    // Swallows pointer events for everything underneath the dialog.
    const shield = new Phaser.GameObjects.Zone(scene, 0, 0, parent.frameWidth || 448, parent.h || 240).setOrigin(0, 0).setInteractive();
    root.add(shield);
    this.g = new Phaser.GameObjects.Graphics(scene);
    root.add(this.g);
    this.bar = new Phaser.GameObjects.Graphics(scene);
    this.colorKey = o.color || 'amber';
    this.titleText = new NeonText(scene, theme, L.title.x, L.title.y, o.title, { color: this.colorKey, outline: 'glow' });
    root.add(this.titleText);
    this.bodyText = new NeonText(scene, theme, L.body.x, L.body.y, wrapText(o.body, L.body.w, L.bodyLines), { color: 'text', outline: 'none' });
    root.add(this.bodyText);
    this.buttons = o.buttons.map((b, i) => {
      const r = L.buttons[i];
      const btn = new Button(scene, theme, { x: r.x, y: r.y, w: r.w, h: r.h, label: b.label, color: b.color || 'cyan',
        onClick: () => (b.holdMs ? this._startHold(i, 'pointer') : this._press(i)) });
      if (b.holdMs) {
        const stop = () => this._stopHold('pointer');
        btn.zone.on('pointerup', stop);
        btn.zone.on('pointerupoutside', stop);
        btn.zone.on('pointerout', stop);
      }
      root.add(btn);
      return btn;
    });
    root.add(this.bar);
    this._unbind = theme.bind((pal) => this._paint(pal));
    this._tick = (time, delta) => this._update(delta);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this._tick);
    // Raw Enter / Space hold detection (MenuInput only reports presses).
    this._held = new Set();
    this._kd = (e) => { if (['Enter', 'Space', 'NumpadEnter'].includes(e.code)) this._held.add(e.code); };
    this._ku = (e) => { this._held.delete(e.code); };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._kd, true);
      window.addEventListener('keyup', this._ku, true);
    }
    this._needRelease = this._padA();
    this._setFocus(this.focus);
  }

  _paint(pal) {
    const g = this.g;
    if (!g || !g.scene) return;
    const f = this.layout.frame;
    g.clear();
    g.fillStyle(0x000000, 0.55);
    g.fillRect(0, 0, this.o.dim ? this.o.dim.w : 448, this.o.dim ? this.o.dim.h : 400);
    glowRectPx(g, f.x, f.y, f.w, f.h, pal[this.colorKey], 1);
    g.fillStyle(pal.bg, 1);
    g.fillRect(f.x, f.y, f.w, f.h);
    g.lineStyle(1, pal[this.colorKey], 1);
    g.strokeRect(f.x + 0.5, f.y + 0.5, f.w - 1, f.h - 1);
  }

  _setFocus(i) {
    this.focus = (i + this.buttons.length) % this.buttons.length;
    this.buttons.forEach((b, n) => b.setHover(n === this.focus));
  }

  _press(i) {
    const b = this.o.buttons[i];
    if (!b || !this.alive) return;
    b.onPress();
  }

  _startHold(index, source) {
    if (this.hold || !this.alive) return;
    this.hold = { index, source, t: 0 };
    this._setFocus(index);
  }

  _stopHold(source) {
    if (this.hold && (!source || this.hold.source === source)) { this.hold = null; this._paintBar(0); }
  }

  _padA() {
    try {
      const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
      for (const p of pads) if (p && p.connected && p.buttons[0] && p.buttons[0].pressed) return true;
    } catch { /* no gamepad API */ }
    return false;
  }

  _update(delta) {
    if (!this.alive) return;
    const held = this.o.buttons[this.focus]?.holdMs ? (this._held.size > 0 || this._padA()) : false;
    // a confirm already held when the dialog opened must be released before it can count
    if (this._needRelease) { if (!held) this._needRelease = false; }
    else if (held && !this.hold) this._startHold(this.focus, 'key');
    if (!held && this.hold && this.hold.source === 'key') this._stopHold('key');
    if (!this.hold) return;
    this.hold.t += delta;
    const ms = this.o.buttons[this.hold.index].holdMs;
    this._paintBar(Math.min(1, this.hold.t / ms));
    if (this.hold.t >= ms) {
      const i = this.hold.index;
      this.hold = null;
      this._paintBar(0);
      this._press(i);
    }
  }

  _paintBar(p) {
    const bar = this.bar;
    if (!bar || !bar.scene) return;
    bar.clear();
    if (p <= 0) return;
    const r = this.layout.buttons[this.hold ? this.hold.index : this.focus];
    bar.fillStyle(this.theme.color('danger'), 0.55);
    bar.fillRect(r.x, r.y, Math.round(r.w * p), r.h);
  }

  /** @returns {boolean} true (a dialog always consumes input) */
  handleAction(action) {
    if (!this.alive) return false;
    if (action === 'left') { this._setFocus(this.focus - 1); uiSfx(this.scene, 'uiMove'); }
    else if (action === 'right') { this._setFocus(this.focus + 1); uiSfx(this.scene, 'uiMove'); }
    else if (action === 'cancel') this.close();
    else if (action === 'confirm') {
      // Hold buttons only fire from a real hold (see _update); a tap just hints.
      if (!this.o.buttons[this.focus].holdMs) this._press(this.focus);
    }
    return true;
  }

  close() {
    if (!this.alive) return;
    const cb = this.o.onClose;
    this.destroy();
    if (cb) cb();
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this._tick);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._kd, true);
      window.removeEventListener('keyup', this._ku, true);
    }
    if (this._unbind) this._unbind();
    this._unbind = null;
    this.root.destroy();
  }
}
