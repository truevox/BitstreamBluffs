/**
 * The base View (a centred panel with a BACK button), in its own module so views outside Views.js
 * (GhostFavoritesView) can extend it without importing the whole view catalogue. Views.js re-exports it.
 */
import { GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { Panel } from './Panel.js';
import { Keycaps } from './ViewChrome.js';
import { Button } from './Button.js';
import { uiSfx } from './Sound.js';
import { transitionIn, transitionOut } from './Motion.js';
import { measureText } from './PixelFont.js';
import { useCompactLayout } from './TouchProfile.js';

/**
 * Phone (compact) footer for views that opt in with `compactBack: true` (#496 follow-up): the panel grows by
 * COMPACT_GROW px at the bottom (moved up if it would leave the screen) and BACK becomes a 96x32 scale-2 target in
 * the bottom-right corner. Footer buttons of the view use `compactFooter()` for the same 32 px row.
 */
export const COMPACT_GROW = 16;
export const COMPACT_BACK = Object.freeze({ w: 96, h: 32, inset: 8, bottom: 6 });

/**
 * Pure geometry of an opted-in view (tests read it). y is the panel's screen top.
 * @param {{w:number,h:number,y?:number,compact:boolean}} o
 * @returns {{w:number,h:number,y:number,back:{x:number,y:number,w:number,h:number},footerY:number,footerRight:number}}
 */
export function viewFrame({ w, h, y, compact }) {
  const y0 = y !== undefined ? y : Math.round((GAME_HEIGHT - h) / 2);
  if (!compact) return { w, h, y: y0, back: { x: w - 76, y: h - 22, w: 68, h: 16 }, footerY: h - 22, footerRight: w - 76 - 6 };
  const H = Math.min(GAME_HEIGHT - 4, h + COMPACT_GROW);
  // A centred view stays centred on its grown height (smokes and the open animation expect round((270-h)/2));
  // an explicit y is kept, clamped so the grown panel stays on screen.
  const Y = y === undefined ? Math.round((GAME_HEIGHT - H) / 2) : Math.max(2, Math.min(y0, GAME_HEIGHT - 2 - H));
  const B = COMPACT_BACK;
  const back = { x: w - B.inset - B.w, y: H - B.bottom - B.h, w: B.w, h: B.h };
  return { w, h: H, y: Y, back, footerY: back.y, footerRight: back.x - 6 };
}

/**
 * Base: centred panel with a BACK button.
 *
 * Motion: the panel opens with Motion.transitionIn (a CRT zip: a line draws across, the panel unfolds from
 * it) and closes with Motion.transitionOut (a ghost frame collapses where the panel was). Both collapse to a
 * short fade under reduce motion. The panel's geometry is never animated away from its layout outside the
 * open tween, and destroy() stays synchronous (the ghost is a separate, self-destroying graphic), so view
 * navigation and teardown behave exactly as before for every caller and test. The host scene owns the
 * dim layer behind the panel (Motion.openDim/closeDim).
 */
export class View {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./Theme.js').Theme} theme
   * @param {{w:number,h:number,title:string,color?:string,onClose:function():void,y?:number,backLabel?:string,
   *          hints?:Array<{keys?:string[],key?:string,label?:string}>, hintsAt?:'tab'|'foot'}} o
   *   `hints` draws a keycap row: in the title-tab line (right-aligned, the default) or at the panel foot,
   *   left of BACK. A tab-row hint that would run into the title tab is dropped, never overlapped.
   *   `compactBack` opts the view into the phone footer (see viewFrame): on a compact touch layout the panel grows
   *   and BACK is 96x32 at scale 2. `this.compact` tells the view which profile it is in.
   */
  constructor(scene, theme, o) {
    this.scene = scene;
    this.theme = theme;
    this.onClose = o.onClose;
    this.alive = true;
    this.compact = o.compactBack === true && useCompactLayout(scene);
    const F = viewFrame({ w: o.w, h: o.h, y: o.y, compact: this.compact });
    this.viewFrame = F; // (not `frame`: CemeteryMontageView owns a graphics by that name)
    const x = Math.round((GAME_WIDTH - o.w) / 2);
    const y = F.y;
    this.frameColorKey = o.color || 'cyan';
    this.panel = new Panel(scene, theme, { x, y, w: o.w, h: F.h, title: o.title, color: this.frameColorKey, fillAlpha: 1 });
    this.panel.setDepth(500);
    this.w = o.w;
    this.h = F.h;
    this.back = new Button(scene, theme, {
      x: F.back.x, y: F.back.y, w: F.back.w, h: F.back.h, label: o.backLabel || 'BACK', color: 'magenta',
      scale: this.compact ? 2 : 1, onClick: () => this.close(),
    });
    this.panel.add(this.back);
    this.hintRow = null;
    if (o.hints && o.hints.length) {
      const foot = o.hintsAt === 'foot';
      const caps = new Keycaps(scene, theme, {
        x: foot ? 12 : o.w - 10, y: foot ? this.h - 19 : 2, items: o.hints, align: foot ? 'left' : 'right', color: this.frameColorKey,
      });
      // the tab is the title plus 16 px padding, a 10 px slant and the three data ticks (~26 px)
      const tabEnd = measureText(String(o.title || '')) + 16 + 10 + 26;
      if (!foot && caps.x < tabEnd) caps.destroy();
      else { this.panel.add(caps); this.hintRow = caps; }
    }
    // Keycap hints are keyboard / pad help: on a phone they only crowd the footer, so the compact profile drops them.
    if (this.compact && this.hintRow) { this.hintRow.destroy(); this.hintRow = null; }
    transitionIn(scene, this.panel, { w: o.w, h: this.h, color: theme.color(this.frameColorKey) });
  }

  /**
   * A footer button rect: on the compact profile a 32 px tall button on BACK's row, else the given desktop rect.
   * @param {{x:number,y:number,w:number,h:number}} desk the desktop rect @param {number} [w] compact width (default desk.w)
   * @param {number} [x] compact x (default desk.x)
   */
  compactFooter(desk, w = desk.w, x = desk.x) {
    if (!this.compact) return desk;
    return { x, y: this.viewFrame.footerY, w, h: COMPACT_BACK.h };
  }

  close() {
    uiSfx(this.scene, 'uiBack');
    if (this.alive) this.onClose();
  }

  handleAction(action) {
    if (action === 'cancel') this.close();
    return true;
  }

  destroy() {
    this.alive = false;
    if (this.panel) {
      // A hidden panel (Settings while Manage Sound is open over it) leaves no ghost: it was not on screen.
      if (this.panel.visible !== false && this.panel.scene) {
        transitionOut(this.scene, {
          x: this.panel.x, y: this.panel.y, w: this.w, h: this.h,
          color: this.theme.color(this.frameColorKey), depth: 501,
        });
      }
      this.panel.destroy();
    }
    this.panel = null;
  }
}
