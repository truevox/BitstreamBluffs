/**
 * OWNER: UI engineer.
 * The Title's MORE overlay (#494): supporting features one tap away so the Title keeps one primary action.
 * Geometry: TitleMoreLayout. Keyboard / pad via handleAction (MenuList), mouse and touch via its row zones.
 * Compact (#496, phone landscape): two columns of 32 px rows, sub-labels fitted to the column, a 96x32 BACK at scale 2.
 */
import { View } from './View.js';
import { MenuList } from './MenuList.js';
import { Button } from './Button.js';
import { moreLayout, fitMoreSub } from './TitleMoreLayout.js';
import { useCompactLayout } from './TouchProfile.js';

export class TitleMoreView extends View {
  /**
   * @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme
   * @param {{items:object[], onClose:function():void, selected?:number}} o menu items (kind 'action'); onClose backs out;
   *   selected = the row the cursor opens on (the row a sub-screen was opened from, when backing out to MORE)
   */
  constructor(scene, theme, o) {
    const compact = useCompactLayout(scene);
    const g = moreLayout(o.items.length, { compact });
    super(scene, theme, { w: g.panel.w, h: g.panel.h, title: 'MORE', color: 'cyan', onClose: o.onClose, y: g.panel.y });
    this.compact = compact;
    let items = o.items;
    if (compact) {
      const colW = g.menu.w / g.columns;
      items = items.map((it) => ({ ...it, sub: fitMoreSub(it.label, it.sub, colW, g.scale) }));
      this.back.destroy();
      this.back = new Button(scene, theme, { x: g.back.x, y: g.back.y, w: g.back.w, h: g.back.h, label: 'BACK', color: 'magenta', scale: 2, onClick: () => this.close() });
      this.panel.add(this.back);
    }
    this.menu = new MenuList(scene, theme, {
      x: g.menu.x, y: g.menu.y, w: g.menu.w, rowH: g.rowH, items, scale: g.scale, color: 'cyan', parent: this.panel,
      selected: o.selected,
      ...(compact ? { columns: g.columns, rowsPerColumn: g.rowsPerColumn } : {}),
    });
  }

  handleAction(action, source) {
    if (this.menu.handleAction(action)) return true;
    return super.handleAction(action, source);
  }
}
