/**
 * Title-screen mission reroll: a small View listing the three active missions. Select a row, then REROLL (or
 * ENTER / pad A) swaps that mission for another. The rule and the save live in MissionReroll.js and
 * ProfileStore.buyMissionReroll; this view only draws the rows and reports the result it is handed.
 *
 * Opened from the Title (keyboard X, pad RT, or a tap on the MISSIONS list). Outside the run loop, so the
 * Game Over retry loop is not involved.
 */
import { View } from './View.js';
import { NeonText } from './Neon.js';
import { ellipsize, measureText } from './PixelFont.js';
import { Button } from './Button.js';
import { SHARD_GLYPH, paintPattern } from './ViewChrome.js';
import { uiSfx } from './Sound.js';

const REASON = Object.freeze({
  'insufficient-shards': 'NOT ENOUGH SHARDS',
  'no-candidate': 'NO OTHER MISSION FITS YET',
  'unavailable': 'MISSIONS UNAVAILABLE',
});

export const REROLL_VIEW = Object.freeze({ w: 300, h: 150, rowY: 24, rowH: 18 });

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
    super(scene, theme, {
      w: REROLL_VIEW.w,
      h: REROLL_VIEW.h,
      title: 'REROLL A MISSION',
      color: 'cyan',
      onClose: o.onClose,
      hints: [{ keys: ['↑', '↓'], label: 'SELECT' }, { keys: ['ENTER'], label: 'REROLL' }],
    });
    this.read = o.read;
    this.onReroll = o.onReroll;
    this.sel = 0;
    this.notice = rerollNotice(null);
    this.drawn = [];
    this.reroll = new Button(scene, theme, {
      x: 12, y: REROLL_VIEW.h - 22, w: 86, h: 16, label: 'REROLL', color: 'lime', onClick: () => this.doReroll(),
    });
    this.panel.add(this.reroll);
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
    rows.forEach((row, i) => {
      const y = REROLL_VIEW.rowY + i * REROLL_VIEW.rowH;
      const selected = i === this.sel;
      const cursor = new NeonText(this.scene, this.theme, 10, y, selected ? '▶' : ' ', { color: 'cyan', outline: 'none' });
      const titleW = REROLL_VIEW.w - 24 - 74;
      const label = new NeonText(this.scene, this.theme, 22, y, ellipsize(String(row.title || '').toUpperCase(), titleW), {
        color: row.done ? 'lime' : 'text', outline: 'none',
      });
      label.setAlpha(selected ? 1 : 0.8);
      const right = REROLL_VIEW.w - 12;
      const tagW = measureText(tag);
      const tagText = new NeonText(this.scene, this.theme, right, y, tag, {
        color: priced ? 'amber' : 'lime', anchor: 'right', outline: 'none',
      });
      this.panel.add(cursor); this.panel.add(label); this.panel.add(tagText);
      this.drawn.push(cursor, label, tagText);
      if (priced) {
        // the shard icon sits left of the number (rendered as the pixel glyph, not a font character)
        const g = this.scene.add.graphics();
        g.fillStyle(this.theme.color('amber'), 1);
        paintPattern(g, right - tagW - 9, y + 1, SHARD_GLYPH, this.theme.color('amber'), 1);
        this.panel.add(g);
        this.drawn.push(g);
      }
    });
    const note = new NeonText(this.scene, this.theme, 12, REROLL_VIEW.h - 52, this.notice, {
      color: 'text', outline: 'none',
    });
    note.setAlpha(0.9);
    this.panel.add(note);
    this.drawn.push(note);
    const foot = new NeonText(this.scene, this.theme, 12, REROLL_VIEW.h - 40, view.quote.free ? 'ONE FREE REROLL A DAY (UTC)' : 'FREE REROLL USED TODAY (UTC)', {
      color: 'cyan', outline: 'none',
    });
    foot.setAlpha(0.6);
    this.panel.add(foot);
    this.drawn.push(foot);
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

