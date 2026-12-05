/**
 * Title-screen mission reroll: a small View listing the three active missions. Select a row, then REROLL (or
 * ENTER / pad A) swaps that mission for another. The rule and the save live in MissionReroll.js and
 * ProfileStore.buyMissionReroll; this view only draws the rows and reports the result it is handed.
 *
 * Opened from the Title (keyboard X, pad RT, or a tap on the MISSIONS list). Outside the run loop, so the
 * Game Over retry loop is not involved.
 */
import Phaser from 'phaser';
import { View } from './View.js';
import { NeonText } from './Neon.js';
import { ellipsize, measureText } from './PixelFont.js';
import { Button } from './Button.js';
import { SHARD_GLYPH, paintPattern } from './ViewChrome.js';
import { uiSfx } from './Sound.js';
import { useCompactLayout } from './TouchProfile.js';

const REASON = Object.freeze({
  'insufficient-shards': 'NOT ENOUGH SHARDS',
  'no-candidate': 'NO OTHER MISSION FITS YET',
  'unavailable': 'MISSIONS UNAVAILABLE',
});

export const REROLL_VIEW = Object.freeze({ w: 300, h: 150, rowY: 24, rowH: 18 });
/** Phone (#496, compact touch profile): wider, 32 px tappable rows with scale-2 titles where they fit, REROLL on BACK's row. */
export const REROLL_VIEW_COMPACT = Object.freeze({ w: 440, h: 170, rowY: 22, rowH: 32 });

/**
 * The text of one row's cost tag, without the shard icon: 'FREE' or the number of shards.
 * @param {{free:boolean, cost:number}} quote
 */
export function rerollCostLabel(quote) {
  return quote && quote.free ? 'FREE' : String(quote ? quote.cost : 0);
}

/**
 * The line under the rows after an attempt. Never a bare failure code.
 * @param {{ok:boolean, reason?:string, free?:boolean}|null} r
 */
export function rerollNotice(r) {
  if (!r) return 'PICK A MISSION, THEN REROLL';
  if (r.ok) return r.free ? 'REROLLED: FREE TODAY' : 'REROLLED: 15 SHARDS SPENT';
  return REASON[r.reason] || 'REROLL REFUSED';
}

export class MissionRerollView extends View {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./Theme.js').Theme} theme
   * @param {{onClose:function():void,
   *          read:function():{rows:Array<{id:string,title:string,done?:boolean}>, quote:{free:boolean,cost:number}, shards:number},
   *          onReroll:function(number):Object}} o
   */
  constructor(scene, theme, o) {
    const G = useCompactLayout(scene) ? REROLL_VIEW_COMPACT : REROLL_VIEW;
    super(scene, theme, {
      w: G.w,
      h: G.h,
      title: 'REROLL A MISSION',
      color: 'cyan',
      onClose: o.onClose,
      compactBack: true,
      hints: [{ keys: ['↑', '↓'], label: 'SELECT' }, { keys: ['ENTER'], label: 'REROLL' }],
    });
    this.read = o.read;
    this.onReroll = o.onReroll;
    this.sel = 0;
    this.notice = rerollNotice(null);
    this.drawn = [];
    this.G = this.compact ? REROLL_VIEW_COMPACT : REROLL_VIEW;
    this.reroll = new Button(scene, theme, {
      ...this.compactFooter({ x: 12, y: REROLL_VIEW.h - 22, w: 86, h: 16 }, 128), label: 'REROLL', color: 'lime', fitScale: this.compact ? 2 : 1,
      onClick: () => this.doReroll(),
    });
    this.panel.add(this.reroll);
    // A tap on a row selects it (touch had no other way to pick anything but the first mission). Built once, sized to
    // the row pitch; draw() never rebuilds them.
    this.rowZones = [0, 1, 2].map((i) => {
      const z = new Phaser.GameObjects.Zone(scene, 8, this.G.rowY + i * this.G.rowH - (this.compact ? 0 : 3), this.w - 16, this.G.rowH).setOrigin(0, 0);
      z.setInteractive({ useHandCursor: true });
      z.on('pointerdown', () => this.select(i));
      this.panel.add(z);
      return z;
    });
    this.draw();
  }

  /** Redraw the rows, cost tags and notice from the current registry state. */
  draw() {
    if (!this.panel) return;
    for (const d of this.drawn) d.destroy();
    this.drawn = [];
    const view = this.read() || { rows: [], quote: { free: false, cost: 0 }, shards: 0 };
    const rows = (view.rows || []).slice(0, 3);
    const tag = rerollCostLabel(view.quote);
    const priced = !view.quote.free;
    (this.rowZones || []).forEach((z, i) => { if (z.input) z.input.enabled = i < rows.length; });
    const G = this.G;
    const k = this.compact ? 2 : 1;
    rows.forEach((row, i) => {
      // compact rows are 32 px: text is centred in them (scale 2 is 14 px tall, scale 1 about 7)
      const y = G.rowY + i * G.rowH + (this.compact ? 9 : 0);
      const selected = i === this.sel;
      if (this.compact && selected) {
        const hl = this.scene.add.graphics();
        hl.fillStyle(this.theme.color('cyan'), 0.12);
        hl.fillRect(8, G.rowY + i * G.rowH + 1, this.w - 16, G.rowH - 2);
        this.panel.add(hl);
        this.drawn.push(hl);
      }
      const cursor = new NeonText(this.scene, this.theme, 10, y, selected ? '▶' : ' ', { color: 'cyan', outline: 'none', scale: k });
      const tagW = measureText(tag) * k;
      const titleW = G.w - 22 - 12 - tagW - 9 * k - 8;
      const title = String(row.title || '').toUpperCase();
      const ts = this.compact && measureText(title) * 2 <= titleW ? 2 : 1; // scale 2 where the words fit, never clipped
      const label = new NeonText(this.scene, this.theme, 10 + 12 * k, y + (ts < k ? 4 : 0), ellipsize(title, Math.floor(titleW / ts)), {
        color: row.done ? 'lime' : 'text', outline: 'none', scale: ts,
      });
      label.setAlpha(selected ? 1 : 0.8);
      const right = G.w - 12;
      const tagText = new NeonText(this.scene, this.theme, right, y, tag, {
        color: priced ? 'amber' : 'lime', anchor: 'right', outline: 'none', scale: k,
      });
      this.panel.add(cursor); this.panel.add(label); this.panel.add(tagText);
      this.drawn.push(cursor, label, tagText);
      if (priced) {
        // the shard icon sits left of the number (rendered as the pixel glyph, not a font character)
        // painted at the origin of its own graphics, so the scale-2 icon is a plain setScale
        const g = this.scene.add.graphics().setPosition(right - tagW - 9 * k, y + k).setScale(k);
        paintPattern(g, 0, 0, SHARD_GLYPH, this.theme.color('amber'), 1);
        this.panel.add(g);
        this.drawn.push(g);
      }
    });
    const noteY = this.compact ? G.rowY + 3 * G.rowH + 4 : REROLL_VIEW.h - 52;
    const note = new NeonText(this.scene, this.theme, 12, noteY, this.notice, {
      color: 'text', outline: 'none',
    });
    note.setAlpha(0.9);
    this.panel.add(note);
    this.drawn.push(note);
    const foot = new NeonText(this.scene, this.theme, 12, noteY + 12, view.quote.free ? 'ONE FREE REROLL A DAY (UTC)' : 'FREE REROLL USED TODAY (UTC)', {
      color: 'cyan', outline: 'none',
    });
    foot.setAlpha(0.6);
    this.panel.add(foot);
    this.drawn.push(foot);
  }

  /** Select row i (a tap on it). */
  select(i) {
    const n = (this.read() || { rows: [] }).rows.length;
    if (i < 0 || i >= Math.min(3, n) || i === this.sel) return;
    this.sel = i;
    uiSfx(this.scene, 'uiMove');
    this.draw();
  }

  /** Reroll the selected row. Reports through the notice line and redraws. */
  doReroll() {
    const r = this.onReroll(this.sel);
    if (r && r.ok) uiSfx(this.scene, 'uiSelect', { pitch: 1.2 });
    else uiSfx(this.scene, 'uiBack');
    this.notice = rerollNotice(r);
    this.draw();
  }

  handleAction(action) {
    if (action === 'cancel') { this.close(); return true; }
    const n = Math.max(1, Math.min(3, (this.read() || { rows: [] }).rows.length));
    if (action === 'up') { this.sel = (this.sel + n - 1) % n; this.draw(); return true; }
    if (action === 'down') { this.sel = (this.sel + 1) % n; this.draw(); return true; }
    if (action === 'confirm') { this.doReroll(); return true; }
    return true;
  }

  destroy() {
    for (const d of this.drawn) d.destroy();
    this.drawn = [];
    super.destroy();
  }
}

