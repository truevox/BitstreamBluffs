/**
 * OWNER: UI engineer. RUN GLITCH MOD DRAFT: a lightweight pick-1-of-3 overlay that runs BEFORE RunScene starts (Title START RUN /
 * seed runs, Game Over retry and new seed; see ui/ModDraftLayout.startRunOrDraft). PRESENTATION ONLY: the pick reaches the run as
 * a one-shot registry value (`REG.GLITCH_MOD`) that RunScene freezes in create() like the upgrade loadout, so the simulation never
 * depends on pick timing. The 3 cards are a pure function of the seed (GlitchMods.draftCards), so a retry offers the same cards and
 * the previous pick is pre-highlighted: retry = Space (Game Over) -> Space (confirm) -> ride.
 *
 * Input: 1 / 2 / 3, left / right + Space / Enter, gamepad d-pad / stick + A, tap or click a card. Esc / B / the NO MOD button runs
 * stock. A 3 s ring auto-picks the highlighted card. Reduced motion: no lift / glow animation, the ring still shows.
 */
import Phaser from 'phaser';
import { SCENES, REG, GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { Theme } from '../ui/Theme.js';
import { NeonText, strokeRectPx, glowRectPx } from '../ui/Neon.js';
import { wrapText } from '../ui/PixelFont.js';
import { MenuInput } from '../ui/MenuInput.js';
import { addScanlines } from '../ui/Scanlines.js';
import { isReducedMotion, approach, sceneTransition } from '../ui/Motion.js';
import { uiSfx } from '../ui/Sound.js';
import { GLITCH_MODS, GLITCH_MOD_NONE } from '../systems/GlitchMods.js';
import { hintRow } from '../ui/HintGrammar.js';
import {
  CARD, DRAFT_AUTO_MS, DRAFT_NUDGE_MIN_MS, DRAFT_INPUT_GRACE_MS, SEL_NONE, cardRects, noModRect, initialSelection, moveSelection,
  numberKeyIndex, selectionId, commitChoice, cardsForRegistry,
} from '../ui/ModDraftLayout.js';

export class ModDraftScene extends Phaser.Scene {
  constructor() {
    super(SCENES.MOD_DRAFT);
  }

  create() {
    this.leaving = false;
    this.seed = String(this.registry.get(REG.SEED) != null ? this.registry.get(REG.SEED) : 'default');
    this.cards = cardsForRegistry(this.registry);
    this.sel = initialSelection(this.cards, this.seed, this.registry.get(REG.GLITCH_MOD_MEMORY));
    this.autoMs = DRAFT_AUTO_MS;
    this.reduced = isReducedMotion(this);
    this.lift = this.cards.map((_, i) => (i === this.sel ? 1 : 0));
    this.cameras.main.setBackgroundColor('#05060f');
    this.theme = new Theme(this);
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05060f, 1).setOrigin(0, 0).setDepth(-20);
    this.bg = this.add.graphics().setDepth(-19);
    this.theme.bind((pal) => this._paintBackdrop(pal));

    const cx = GAME_WIDTH / 2;
    this.title = new NeonText(this, this.theme, cx, 12, 'PICK A GLITCH', { color: 'magenta', scale: 2, anchor: 'center', outline: 'glow' });
    this.sub = new NeonText(this, this.theme, cx, 33, 'ONE MOD, THIS RUN ONLY. MODS RIDE THE OPEN BOARD.', { color: 'text', anchor: 'center', outline: 'none', alpha: 0.8 });

    this.cardObjs = this.cardsRects().map((r, i) => this._buildCard(r, GLITCH_MODS[this.cards[i]], i));
    this.ring = this.add.graphics().setDepth(5);

    const nm = noModRect();
    this.noModG = this.add.graphics().setDepth(4);
    this.noModT = new NeonText(this, this.theme, nm.x + nm.w / 2, nm.y + nm.h / 2, 'NO MOD', { color: 'text', anchor: 'center', vAnchor: 0.5, outline: 'none', scale: 2 }).setDepth(6);
    this.noModHit = this.add.zone(nm.x, nm.y, nm.w, nm.h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    this.noModHit.on('pointerdown', () => this._confirm(SEL_NONE));
    this.noModHit.on('pointerover', () => this._select(SEL_NONE));

    this.legend = new NeonText(this, this.theme, cx, 238, hintRow([{ keys: ['1', '2', '3'], label: 'PICK' }, { keys: ['←', '→'], label: 'MOVE' }, { keys: ['SPACE', 'A'], label: 'GO' }, { keys: ['ESC', 'B'], label: 'NO MOD' }]), { color: 'cyan', anchor: 'center', outline: 'none', alpha: 0.9 });
    this.scan = addScanlines(this, 0.5);

    this.input_ = new MenuInput(this, (a) => this._onAction(a), { graceMs: DRAFT_INPUT_GRACE_MS });
    this._onDigit = (ev) => {
      const e = ev.originalEvent || ev;
      if (this.leaving || e.repeat || performance.now() - this.input_.born < DRAFT_INPUT_GRACE_MS) return;
      const i = numberKeyIndex(e.key);
      if (i >= 0) this._confirm(i);
    };
    if (this.input.keyboard) this.input.keyboard.on('keydown', this._onDigit);
    this.events.once('shutdown', () => { if (this.input.keyboard) this.input.keyboard.off('keydown', this._onDigit); });
    this.theme.bind(() => this._repaint());
  }

  /** @returns {{x:number,y:number,w:number,h:number}[]} */
  cardsRects() {
    return cardRects(this.cards.length);
  }

  _paintBackdrop(pal) {
    const g = this.bg;
    g.clear();
    // a faint perspective grid floor and a horizon glow: the cabinet's backdrop in two strokes
    g.fillStyle(pal.bgAlt, 1);
    g.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    for (let y = 150; y < GAME_HEIGHT; y += 12) {
      g.fillStyle(pal.cyan, 0.05 + (y - 150) / 1200);
      g.fillRect(0, y, GAME_WIDTH, 1);
    }
    g.fillStyle(pal.magenta, 0.08);
    g.fillRect(0, 44, GAME_WIDTH, 1);
  }

  _buildCard(r, mod, i) {
    const c = this.add.container(r.x, r.y).setDepth(2);
    const g = new Phaser.GameObjects.Graphics(this);
    c.add(g);
    const mk = (x, y, text, o) => { const t = new NeonText(this, this.theme, x, y, text, o); c.add(t); return t; };
    const key = mod.color;
    const badge = mk(8, 12, String(i + 1), { color: key, scale: 2, outline: 'glow' });
    const nameLines = wrapText(mod.name, Math.floor((CARD.w - 14) / 2), 2);
    const name = mk(8, 32, nameLines, { color: 'text', scale: 2, outline: 'dark' });
    const nLines = nameLines.split('\n').length;
    const desc = mk(8, 34 + nLines * 18 + 8, wrapText(mod.desc, CARD.w - 14, 3), { color: 'text', outline: 'none', alpha: 0.85 });
    const go = mk(CARD.w / 2, CARD.h - 14, 'SPACE', { color: key, anchor: 'center', outline: 'none' });
    const hit = this.add.zone(r.x, r.y - CARD.lift, r.w, r.h + CARD.lift).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => this._confirm(i));
    hit.on('pointerover', () => this._select(i));
    return { c, g, key, mod, texts: [badge, name, desc, go], go, hit };
  }

  _select(sel) {
    if (this.leaving || sel === this.sel) return;
    this.sel = sel;
    this.autoMs = Math.max(this.autoMs, DRAFT_NUDGE_MIN_MS);
    uiSfx(this, 'uiMove');
    if (this.reduced) this.lift = this.cards.map((_, k) => (k === sel ? 1 : 0));
    this._repaint();
  }

  _onAction(action) {
    if (this.leaving) return;
    if (action === 'left') this._select(moveSelection(this.sel, -1, this.cards.length));
    else if (action === 'right') this._select(moveSelection(this.sel, 1, this.cards.length));
    else if (action === 'confirm') this._confirm(this.sel);
    else if (action === 'cancel') this._confirm(SEL_NONE);
  }

  /** Commit a selection (card index, or SEL_NONE) and start the run. */
  _confirm(sel) {
    if (this.leaving) return;
    this.leaving = true;
    const id = selectionId(this.cards, sel);
    commitChoice(this.registry, this.seed, id);
    uiSfx(this, id === GLITCH_MOD_NONE ? 'uiBack' : 'uiSelect', { pitch: 1.3 });
    sceneTransition(this, () => this.scene.start(SCENES.RUN), { duration: 260 });
  }

  update(time, delta) {
    if (this.leaving) return;
    this.autoMs -= delta;
    const k = this.reduced ? 1 : approach(delta, 40);
    for (let i = 0; i < this.lift.length; i++) {
      const to = i === this.sel ? 1 : 0;
      this.lift[i] = this.reduced ? to : this.lift[i] + (to - this.lift[i]) * k;
    }
    this._repaint(time);
    if (this.autoMs <= 0) this._confirm(this.sel);
  }

  _repaint(time = 0) {
    if (!this.cardObjs) return;
    const pal = this.theme.pal;
    const tri = Math.abs(((time * 0.0016) % 1) * 2 - 1); // triangle wave, 0..1 (no native sin in the scene)
    const pulse = this.reduced ? 1 : 0.7 + 0.3 * tri;
    this.cardObjs.forEach((o, i) => {
      const L = this.lift[i];
      const on = i === this.sel;
      const r = this.cardsRects()[i];
      o.c.setPosition(r.x, r.y - Math.round(CARD.lift * L));
      o.hit.setPosition(r.x, r.y - CARD.lift);
      const col = pal[o.key];
      const g = o.g;
      g.clear();
      g.fillStyle(pal.bg, 0.92);
      g.fillRect(0, 0, CARD.w, CARD.h);
      g.fillStyle(col, on ? 1 : 0.55);
      g.fillRect(0, 0, CARD.w, 5); // the colour bar
      if (on) {
        glowRectPx(g, 0, 0, CARD.w, CARD.h, col, pulse);
        strokeRectPx(g, 0, 0, CARD.w, CARD.h, col, 1);
        strokeRectPx(g, 1, 1, CARD.w - 2, CARD.h - 2, col, 0.6);
      } else {
        strokeRectPx(g, 0, 0, CARD.w, CARD.h, col, 0.45);
      }
      o.c.setAlpha(on ? 1 : 0.62);
      o.go.setAlpha(on ? 1 : 0);
    });
    // auto-pick ring: top right, drains clockwise
    const rg = this.ring;
    rg.clear();
    const frac = Math.max(0, Math.min(1, this.autoMs / DRAFT_AUTO_MS));
    const rx = GAME_WIDTH - 22, ry = 20, rad = 9;
    const ringCol = this.sel === SEL_NONE ? pal.text : pal[this.cardObjs[Math.max(0, this.sel)].key];
    rg.lineStyle(2, pal.bgAlt, 1);
    rg.strokeCircle(rx, ry, rad);
    rg.lineStyle(2, ringCol, 1);
    rg.beginPath();
    rg.arc(rx, ry, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false);
    rg.strokePath();
    // NO MOD button
    const nm = noModRect();
    const ng = this.noModG;
    ng.clear();
    const noOn = this.sel === SEL_NONE;
    ng.fillStyle(pal.bg, 0.85);
    ng.fillRect(nm.x, nm.y, nm.w, nm.h);
    strokeRectPx(ng, nm.x, nm.y, nm.w, nm.h, noOn ? pal.text : pal.cyan, noOn ? 1 : 0.5);
    this.noModT.setColorKey(noOn ? 'lime' : 'text');
    this.noModT.setAlpha(noOn ? 1 : 0.8);
  }
}
