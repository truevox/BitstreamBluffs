/**
 * One-time, non-blocking notice on the Title: anonymous gameplay stats are on and where to turn them off.
 * Shown only while analytics would really run (key compiled in, no Global Privacy Control, not opted out) and the
 * player has not dismissed it. OK (click / tap / Y) records `bb.analytics.noticeSeen`; it never changes the ANALYTICS
 * setting (that stays Settings > DATA). A corner card left of the logo; it never blocks input.
 */
import { Panel } from './Panel.js';
import { NeonText } from './Neon.js';
import { Button } from './Button.js';
import { wrapText, FONT_LINE_H } from './PixelFont.js';
import { analyticsNoticeApplies, markAnalyticsNoticeSeen } from '../systems/analytics/Analytics.js';

export const ANALYTICS_NOTICE_TEXT = 'ANONYMOUS GAMEPLAY STATS HELP IMPROVE BSB. TURN OFF IN SETTINGS > DATA.';
/** Free band left of the logo (TITLE_BANDS.logo starts at x 110) and above the menu (y 154). */
export const ANALYTICS_NOTICE_RECT = Object.freeze({ x: 4, y: 4, w: 102 });

/** @returns {{lines:string[], rect:{x:number,y:number,w:number,h:number}, ok:{x:number,y:number,w:number,h:number}}} pure layout */
export function analyticsNoticeLayout(text = ANALYTICS_NOTICE_TEXT) {
  const r = ANALYTICS_NOTICE_RECT;
  const lines = wrapText(text, r.w - 10, 10).split('\n');
  const textH = lines.length * FONT_LINE_H;
  const okH = 14;
  const h = 14 + textH + 4 + okH + 6;
  return { lines, rect: { x: r.x, y: r.y, w: r.w, h }, ok: { x: r.x + 6, y: r.y + 14 + textH + 4, w: r.w - 12, h: okH } };
}

/** @returns {{destroy:function():void}|null} */
export function maybeShowAnalyticsNotice(scene, theme) {
  if (!analyticsNoticeApplies()) return null;
  const L = analyticsNoticeLayout();
  const panel = new Panel(scene, theme, { x: L.rect.x, y: L.rect.y, w: L.rect.w, h: L.rect.h, color: 'amber', title: 'NOTICE', fillAlpha: 0.95 });
  panel.setDepth(60);
  const text = new NeonText(scene, theme, L.rect.x + 5, L.rect.y + 14, L.lines.join('\n'), { color: 'text', outline: 'none' });
  text.setDepth(61);
  let done = false;
  const parts = [panel, text];
  const finish = () => {
    if (done) return;
    done = true;
    close();
    markAnalyticsNoticeSeen();
  };
  function close() {
    try { scene.input?.keyboard?.off('keydown-Y', finish); } catch { /* scene gone */ }
    for (const p of parts) { try { p.destroy(); } catch { /* already gone */ } }
  }
  const ok = new Button(scene, theme, { x: L.ok.x, y: L.ok.y, w: L.ok.w, h: L.ok.h, label: 'OK', color: 'amber', onClick: finish });
  ok.setDepth(61);
  parts.push(ok);
  try { scene.input?.keyboard?.on('keydown-Y', finish); } catch { /* no keyboard */ }
  scene.events.once('shutdown', () => { done = true; close(); });
  return { destroy: finish };
}
