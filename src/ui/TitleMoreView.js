/**
 * OWNER: UI engineer.
 * The Title's MORE overlay (#494): supporting features one tap away so the Title keeps one primary action.
 * Geometry: TitleMoreLayout. Keyboard / pad via handleAction (MenuList), mouse and touch via its row zones.
 */
import { View } from './View.js';
import { MenuList } from './MenuList.js';
import { moreLayout } from './TitleMoreLayout.js';

export class TitleMoreView extends View {
  /**
   * @param {Phaser.Scene} scene @param {import('./Theme.js').Theme} theme
   * @param {{items:object[], onClose:function():void}} o menu items (kind 'action'); onClose backs out
   */
  constructor(scene, theme, o) {
    const g = moreLayout(o.items.length);
    super(scene, theme, { w: g.panel.w, h: g.panel.h, title: 'MORE', color: 'cyan', onClose: o.onClose, y: g.panel.y });
    this.menu = new MenuList(scene, theme, {
      x: g.menu.x, y: g.menu.y, w: g.menu.w, rowH: g.rowH, items: o.items, scale: g.scale, color: 'cyan', parent: this.panel,
    });
  }

  handleAction(action, source) {
    if (this.menu.handleAction(action)) return true;
    return super.handleAction(action, source);
  }
}
