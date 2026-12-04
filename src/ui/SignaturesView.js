/**
 * OWNER: UI engineer.
 * Phone SIGNATURES screen (#496), opened from PILOT PROFILE on a compact touch layout. The desktop Profile draws the
 * biome names and their ON/OFF toggles inline at a 9 px pitch; on a phone those rows cannot be 32 px targets in that
 * panel, so they live here instead: one scrolling list (MenuList windowed, 32 px rows, scale 2) with the toggles
 * first, then every other signature as a read-only line. Geometry: ProfileLayout.SIGNATURES_VIEW; rows:
 * ProfileLayout.signatureListRows. Keyboard / pad: up/down walk the toggles (the window scrolls with them and past
 * the read-only lines at either end), left/right/confirm flip a toggle, cancel or BACK returns to the Profile.
 */
import { View } from './View.js';
import { MenuList } from './MenuList.js';
import { NeonText } from './Neon.js';
import { fitMenuRow, MENU_SCROLLBAR_W } from './MenuGeometry.js';
import { SIGNATURES_VIEW } from './ProfileLayout.js';

export class SignaturesView extends View {
  /**
   * @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme
   * @param {{rows:ReturnType<typeof import('./ProfileLayout.js').signatureListRows>, get:function(string):boolean,
   *   set:function(string,boolean):void, summary?:string, onClose:function():void}} o
   */
  constructor(scene, theme, o) {
    const G = SIGNATURES_VIEW;
    super(scene, theme, { w: G.w, h: G.h, title: 'SIGNATURES', color: 'magenta', onClose: o.onClose, backLabel: 'BACK', compactBack: true });
    const items = o.rows.map((r) => {
      const item = r.kind === 'toggle'
        ? { kind: 'choice', label: r.text, color: r.color, options: [{ value: false, label: 'OFF' }, { value: true, label: 'ON' }],
          get: () => Boolean(o.get(r.id)), set: (v) => o.set(r.id, Boolean(v)) }
        : { kind: 'static', label: r.text, color: r.color, heading: r.kind === 'heading', disabled: true,
          ...(r.kind === 'name' ? { alpha: r.alpha === undefined ? 1 : r.alpha, sub: r.sub, subColor: r.subColor, subAlpha: r.state ? 1 : 0.6 } : {}) };
      const f = fitMenuRow(item, G.list.w, { gutter: MENU_SCROLLBAR_W + 2 });
      return { ...item, scale: f.scale, valueScale: f.valueScale, sub: f.sub };
    });
    this.items = items;
    this.menu = new MenuList(scene, theme, {
      x: G.list.x, y: G.list.y, w: G.list.w, rowH: G.rowH, items, color: 'magenta', parent: this.panel, visibleRows: G.visibleRows, scale: 2, valueScale: 2,
    });
    if (o.summary) {
      this.summary = new NeonText(scene, theme, 12, G.summaryY, o.summary, { color: 'cyan', alpha: 0.9 });
      this.panel.add(this.summary);
    }
  }

  handleAction(action, source) {
    if (action !== 'cancel' && this.menu.handleAction(action)) return true;
    return super.handleAction(action, source);
  }
}
