/**
 * OWNER: UI engineer. Presentation only (#636).
 * Biome arrival moment, replacing the plain biome strip: a CRT "channel change" (picture collapses to a line, a static burst band,
 * under 400 ms, the centre clears quickly) and a big pixel-type card, "NOW ENTERING" over the biome name, in the biome accent,
 * zipping in and out (~1.8 s). Timelines and the accent table are pure (tested); the class only paints them.
 *
 * Reduced motion / Effects reduced or off: no collapse, no static, no zip: the card just fades in and out (Motion.REDUCED_MS).
 * Flashes reduced: no bright line flash and softer bars.
 */
import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { NeonText } from './Neon.js';
import { measureText } from './PixelFont.js';
import { Ease, clamp01, REDUCED_MS } from './Motion.js';
import { BIOME_CARD, biomeCardBox } from './HudLayout.js';
import { cosmeticRandom } from '../systems/CosmeticRandom.js';
import { fxTier, flashTier } from './FxGate.js';

export const CARD_TIMING = Object.freeze({ inMs: 240, holdMs: 1300, outMs: 260 });
export const CARD_TOTAL_MS = CARD_TIMING.inMs + CARD_TIMING.holdMs + CARD_TIMING.outMs; // 1800
/** Channel change: bars close (0..CLOSE), hold as a line (..HOLD), open (..OPEN); static fades out by TOTAL. */
export const CHANNEL = Object.freeze({ closeMs: 90, holdMs: 45, openMs: 170, totalMs: 390 });

/** Accent palette key per biome id (never `danger`). Unknown ids use magenta, the arcade bridge cyan. */
export const BIOME_ACCENT = Object.freeze({
  debutmont: 'cyan', 'crystal-cavern': 'cyan', 'candy-cane-canyon': 'magenta', 'garbage-dump-glacier': 'lime',
  'micro-mountain': 'lime', 'pyramid-peak': 'amber', 'sky-jellyfish-mountain': 'magenta', 'space-mountain': 'magenta',
  'steampunk-slopes': 'amber', 'underwater-mountain': 'cyan', 'vertigo-vents': 'lime',
});

/** @param {string|null|undefined} id @returns {'cyan'|'magenta'|'lime'|'amber'} */
export function biomeAccentKey(id) {
  if (!id) return 'cyan';
  return BIOME_ACCENT[id] || 'magenta';
}

/**
 * Text scales for a card: the name is as large as fits the band (4, then 3, then 2), the kicker is always 1.
 * @param {string} name upper-case name @returns {{nameScale:number, kickerScale:number, w:number}}
 */
export function biomeCardScales(name) {
  const px = measureText(name);
  let nameScale = 4;
  while (nameScale > 2 && px * nameScale > BIOME_CARD.maxW) nameScale--;
  return { nameScale, kickerScale: 1, w: Math.min(BIOME_CARD.maxW, Math.max(px * nameScale, measureText('NOW ENTERING') + 14)) };
}

/**
 * Card envelope at `t` ms since it started.
 * @param {number} t @param {boolean} still no zip: fade only @returns {{alive:boolean, zip:number, out:number, alpha:number}}
 *  zip 0..1 grows the card in (horizontal), out 0..1 collapses it away (vertical)
 */
export function cardPhase(t, still = false) {
  if (t < 0) return { alive: true, zip: 0, out: 0, alpha: 0 };
  const total = still ? REDUCED_MS * 2 + CARD_TIMING.holdMs : CARD_TOTAL_MS;
  if (t >= total) return { alive: false, zip: 1, out: 1, alpha: 0 };
  if (still) {
    const a = t < REDUCED_MS ? t / REDUCED_MS : t > total - REDUCED_MS ? (total - t) / REDUCED_MS : 1;
    return { alive: true, zip: 1, out: 0, alpha: clamp01(a) };
  }
  const zip = Ease.outBack(clamp01(t / CARD_TIMING.inMs));
  const out = Ease.inCubic(clamp01((t - CARD_TIMING.inMs - CARD_TIMING.holdMs) / CARD_TIMING.outMs));
  return { alive: true, zip: clamp01(zip), out, alpha: clamp01(t / 80) * (1 - out * out) };
}

/**
 * Channel change at `t` ms: `cover` is how much of each half of the screen the bars cover (0..1, 1 = a line), `line` the bright
 * line strength, `stat` the static burst alpha. Gone by CHANNEL.totalMs.
 * @returns {{alive:boolean, cover:number, line:number, stat:number}}
 */
export function channelPhase(t) {
  if (t < 0 || t >= CHANNEL.totalMs) return { alive: t < 0, cover: 0, line: 0, stat: 0 };
  const { closeMs, holdMs, openMs } = CHANNEL;
  let cover;
  if (t < closeMs) cover = Ease.inCubic(t / closeMs);
  else if (t < closeMs + holdMs) cover = 1;
  else cover = 1 - Ease.outCubic(clamp01((t - closeMs - holdMs) / openMs));
  const line = t >= closeMs - 20 && t < closeMs + holdMs + 40 ? 1 : 0;
  const stat = clamp01(1 - Math.max(0, t - (closeMs - 30)) / (CHANNEL.totalMs - closeMs + 30));
  return { alive: true, cover, line, stat };
}

export class BiomeCard {
  /** @param {Phaser.Scene} scene UIScene @param {import('./Theme.js').Theme} theme @param {Phaser.GameObjects.Container} [parent] */
  constructor(scene, theme, parent) {
    this.scene = scene;
    this.theme = theme;
    this.t = -1; // ms since play(); -1 = idle
    this.still = false;
    this.channel = false;
    this.soft = false;
    this.c = scene.add.container(0, 0).setVisible(false);
    if (parent) parent.add(this.c);
    this.rules = new Phaser.GameObjects.Graphics(scene);
    this.kicker = new NeonText(scene, theme, GAME_WIDTH / 2, BIOME_CARD.y, 'NOW ENTERING', { color: 'text', scale: 1, anchor: 'center', outline: 'dark' });
    this.name = new NeonText(scene, theme, GAME_WIDTH / 2, BIOME_CARD.y + BIOME_CARD.kickerH + BIOME_CARD.gap, '', { color: 'magenta', scale: 4, anchor: 'center', outline: 'dark' });
    this.c.add([this.rules, this.kicker, this.name]);
    this.fxG = scene.add.graphics().setDepth(900).setVisible(false); // the channel change, over every HUD row
    this.accent = 'magenta';
    this.box = biomeCardBox(0);
    this.rand = cosmeticRandom('ui/biomeCard');
  }

  /** Is a card on screen? */
  get active() { return this.t >= 0; }

  /**
   * Start a card (replaces any current one).
   * @param {string} name display name @param {string|null} id biome id (null = arcade bridge)
   * @param {{reduced?:boolean}} [o]
   * @returns {void}
   */
  play(name, id, o = {}) {
    const tier = fxTier(this.scene);
    const text = String(name || '').toUpperCase();
    const { nameScale, w } = biomeCardScales(text);
    this.accent = biomeAccentKey(id);
    this.name.setText(text).setScale(nameScale).setColorKey(this.accent);
    this.kicker.setText('▶ NOW ENTERING').setColorKey('text');
    this.box = biomeCardBox(w);
    this.nameScale = nameScale;
    this.name.setY(BIOME_CARD.y + BIOME_CARD.kickerH + BIOME_CARD.gap + Math.round((BIOME_CARD.h - BIOME_CARD.kickerH - BIOME_CARD.gap - 8 * nameScale) / 2));
    this.still = o.reduced === true || tier !== 'full';
    this.channel = !this.still;
    this.soft = flashTier(this.scene) === 'reduced';
    this.t = 0;
    this.c.setVisible(true).setAlpha(0);
    this._paintRules(1);
  }

  /** Advance by render dt (ms). @returns {void} */
  update(dtMs) {
    if (this.t < 0) return;
    this.t += dtMs > 0 ? dtMs : 0;
    const ph = cardPhase(this.t, this.still);
    if (!ph.alive) { this.stop(); return; }
    const sx = this.still ? 1 : Math.max(0.04, ph.zip);
    const sy = this.still ? 1 : Math.max(0.05, 1 - ph.out);
    const cy = this.box.y + this.box.h / 2;
    this.c.setAlpha(ph.alpha).setScale(sx, sy).setPosition(Math.round(GAME_WIDTH / 2 * (1 - sx)), Math.round(cy * (1 - sy)));
    this._paintRules(ph.zip);
    this._paintChannel();
  }

  _paintRules(k) {
    const g = this.rules;
    g.clear();
    const { x, w, y } = this.box;
    const col = this.theme.color(this.accent);
    const kw = measureText('▶ NOW ENTERING') + 8;
    const mid = Math.round(GAME_WIDTH / 2);
    const rule = Math.max(0, Math.floor((w - kw) / 2) - 2);
    const ry = y + 3;
    g.fillStyle(col, 0.9);
    g.fillRect(x, ry, rule, 1);
    g.fillRect(mid + Math.ceil(kw / 2) + 2, ry, rule, 1);
    g.fillStyle(col, 0.3);
    g.fillRect(x, ry + 1, rule, 1);
    g.fillRect(mid + Math.ceil(kw / 2) + 2, ry + 1, rule, 1);
    // underline of the name, with end ticks
    const uy = y + this.box.h - 2;
    g.fillStyle(col, 0.85);
    g.fillRect(x, uy, w, 1);
    g.fillStyle(col, 0.3);
    g.fillRect(x, uy + 1, w, 1);
    g.fillStyle(col, 1);
    g.fillRect(x, uy - 3, 1, 4);
    g.fillRect(x + w - 1, uy - 3, 1, 4);
  }

  _paintChannel() {
    const g = this.fxG;
    g.clear();
    if (!this.channel) { g.setVisible(false); return; }
    const ph = channelPhase(this.t);
    if (!ph.alive || (ph.cover <= 0 && ph.stat <= 0.02)) { g.setVisible(false); return; }
    g.setVisible(true);
    const half = GAME_HEIGHT / 2;
    const bar = Math.round(half * ph.cover) - (ph.cover >= 1 ? 1 : 0);
    const bg = this.theme.color('bg');
    const col = this.theme.color(this.accent);
    const ba = this.soft ? 0.55 : 0.88;
    if (bar > 0) {
      g.fillStyle(bg, ba);
      g.fillRect(0, 0, GAME_WIDTH, bar);
      g.fillRect(0, GAME_HEIGHT - bar, GAME_WIDTH, bar);
      // glowing leading edges
      g.fillStyle(col, 0.55);
      g.fillRect(0, bar - 1, GAME_WIDTH, 1);
      g.fillRect(0, GAME_HEIGHT - bar, GAME_WIDTH, 1);
    }
    if (ph.line && !this.soft) {
      g.fillStyle(this.theme.color('text'), 0.95);
      g.fillRect(0, half - 1, GAME_WIDTH, 2);
      g.fillStyle(col, 0.4);
      g.fillRect(0, half - 3, GAME_WIDTH, 2);
      g.fillRect(0, half + 1, GAME_WIDTH, 2);
    }
    // static burst: hard pixel dashes in two bands hugging the bar edges (never in the clear middle once it has opened)
    if (ph.stat > 0.02) {
      const r = this.rand;
      const bands = [bar, GAME_HEIGHT - bar];
      const rows = Math.round(10 * ph.stat) + 2;
      for (const edge of bands) {
        for (let i = 0; i < rows; i++) {
          const yy = Math.round(edge + (r.next() - 0.5) * 34);
          const ww = 6 + Math.round(r.next() * 60);
          const xx = Math.round(r.next() * (GAME_WIDTH - ww));
          g.fillStyle(r.next() < 0.5 ? this.theme.color('text') : col, (this.soft ? 0.3 : 0.55) * ph.stat);
          g.fillRect(xx, yy, ww, 1 + (r.next() < 0.3 ? 1 : 0));
        }
      }
    }
  }

  /** Hide at once (run end, restart). @returns {void} */
  stop() {
    this.t = -1;
    this.c.setVisible(false);
    this.fxG.clear().setVisible(false);
  }

  /** @returns {void} */
  destroy() {
    this.c.destroy();
    this.fxG.destroy();
  }
}
