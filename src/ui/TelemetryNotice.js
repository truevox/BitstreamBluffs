/**
 * One-time, non-blocking first-run notice on the Title: this playtest build sends anonymous gameplay stats.
 * Shown only while the `telemetry` setting is 'unset' and telemetry would really be collecting (production playtest host or
 * ?playtest=1). OK (click / tap / Y) records telemetry:'on' so it never shows again; the player can switch it off in
 * Settings > DATA, which another module builds on the same `telemetry` setting. Never blocks input: it is a corner card.
 */
import { Panel } from './Panel.js';
import { NeonText } from './Neon.js';
import { Button } from './Button.js';
import { wrapText, FONT_LINE_H } from './PixelFont.js';
import { telemetryNoticeApplies } from '../systems/PlaytestTelemetry.js';

export const TELEMETRY_NOTICE_TEXT = 'THIS PLAYTEST BUILD SENDS ANONYMOUS GAMEPLAY STATS. TURN OFF IN SETTINGS > DATA.';
/** Free band left of the logo (TITLE_BANDS.logo starts at x 110) and above the menu (y 154). */
export const TELEMETRY_NOTICE_RECT = Object.freeze({ x: 4, y: 4, w: 102 });

/** @returns {{lines:string[], rect:{x:number,y:number,w:number,h:number}, ok:{x:number,y:number,w:number,h:number}}} pure layout */
export function telemetryNoticeLayout(text = TELEMETRY_NOTICE_TEXT) {
  const r = TELEMETRY_NOTICE_RECT;
  const lines = wrapText(text, r.w - 10, 10).split('\n');
  const textH = lines.length * FONT_LINE_H;
  const okH = 14;
  const h = 14 + textH + 4 + okH + 6;
  return { lines, rect: { x: r.x, y: r.y, w: r.w, h }, ok: { x: r.x + 6, y: r.y + 14 + textH + 4, w: r.w - 12, h: okH } };
}

/** @returns {{destroy:function():void}|null} */
export function maybeShowTelemetryNotice(scene, theme) {
  if (typeof window === 'undefined' || !telemetryNoticeApplies(window)) return null;
  const L = telemetryNoticeLayout();
  const panel = new Panel(scene, theme, { x: L.rect.x, y: L.rect.y, w: L.rect.w, h: L.rect.h, color: 'amber', title: 'NOTICE', fillAlpha: 0.95 });
  panel.setDepth(60);
  const text = new NeonText(scene, theme, L.rect.x + 5, L.rect.y + 14, L.lines.join('\n'), { color: 'text', outline: 'none' });
  text.setDepth(61);
  let done = false;
  const parts = [panel, text];
  const finish = () => {
    if (done) return;
    done = true;
    try { scene.input?.keyboard?.off('keydown-Y', finish); } catch { /* scene gone */ }
    for (const p of parts) { try { p.destroy(); } catch { /* already gone */ } }
    // services.js is loaded lazily only to persist the acknowledgement.
    import('../services.js').then((m) => m.updateSetting(scene.game, 'telemetry', 'on')).catch(() => { /* shows again next visit */ });
  };
  const ok = new Button(scene, theme, { x: L.ok.x, y: L.ok.y, w: L.ok.w, h: L.ok.h, label: 'OK', color: 'amber', onClick: finish });
  ok.setDepth(61);
  parts.push(ok);
  try { scene.input?.keyboard?.on('keydown-Y', finish); } catch { /* no keyboard */ }
  scene.events.once('shutdown', () => {
    done = true;
    try { scene.input?.keyboard?.off('keydown-Y', finish); } catch { /* ignore */ }
    for (const p of parts) { try { p.destroy(); } catch { /* already gone */ } }
  });
  return { destroy: finish };
}
