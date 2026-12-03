// Title navigation for browser harnesses, the way a player walks it (#494 / #635).
// The Title menu is START RUN / DAILY RUN / [AI LAB] / SHOP / MORE; PROFILE, LEADERBOARD, ENTER SEED, POSTCARD,
// HOW TO PLAY, SETTINGS and BAD PHYSICS live one level down under MORE (TitleMoreView). Same approach as
// `window.__gateNav.openRow` in tools/sim/gate-playthrough.mjs: drive the REAL MenuList by label (setSelected +
// activate, which is what ArrowDown + Enter do), then wait for the sub-screen.

/** Browser-side body. `args` = { label, viaMore, settleMs }. Returns { ok: true } or { fatal }. */
async function openRowInPage({ label, viaMore, settleMs }) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const press = (menu, name) => {
    const items = (menu && menu.items) || [];
    const idx = items.findIndex((i) => String(i.label || '').toUpperCase() === name);
    if (idx < 0) return { fatal: `no ${name} row: ${JSON.stringify(items.map((i) => i.label))}` };
    menu.setSelected(idx);
    menu.activate(idx);
    return { ok: true };
  };
  const t = window.__bbGame.scene.getScene('TitleScene');
  if (!t || !t.menu) return { fatal: 'TitleScene has no menu' };
  const rowsOf = (menu) => ((menu && menu.items) || []).map((i) => ({ label: i.label, sub: i.sub }));
  let rows = rowsOf(t.menu);
  if (viaMore) {
    const m = press(t.menu, 'MORE');
    if (m.fatal) return { fatal: `Title menu: ${m.fatal}` };
    await wait(500);
    const more = t.view;
    if (!more || !more.menu) return { fatal: 'MORE opened no menu view' };
    rows = rowsOf(more.menu);
    const r = press(more.menu, label);
    if (r.fatal) return { fatal: `MORE menu: ${r.fatal}` };
  } else {
    const r = press(t.menu, label);
    if (r.fatal) return { fatal: `Title menu: ${r.fatal}` };
  }
  await wait(settleMs);
  if (!t.view) return { fatal: `${label} opened no view` };
  return { ok: true, rows };
}

/**
 * Open a Title row by label. `viaMore: true` presses MORE first and then the row of the MORE menu.
 * Throws when the row is missing (so a harness fails loudly instead of silently testing nothing).
 * The opened view is then `TitleScene.view`. Resolves `{ ok, rows }`, where `rows` is the `{label, sub}` list of the menu the
 * row was pressed in (read before the press: lets a harness assert a row's hint text).
 */
export async function openTitleRow(page, label, { viaMore = false, settleMs = 700 } = {}) {
  const r = await page.evaluate(openRowInPage, { label: String(label).toUpperCase(), viaMore, settleMs });
  if (!r || r.fatal) throw new Error(`openTitleRow(${label}): ${r && r.fatal}`);
  return r;
}

/**
 * Title > MORE > SETTINGS > AUDIO tab > MANAGE MUSIC, the way a player gets to the sound manager (P6 tabbed Settings; the row was
 * MANAGE SOUND on the old flat Settings). The sound manager is then `TitleScene.view.sub` (its `.menu`, and `.offlineView` once
 * OFFLINE MUSIC is opened). Throws if any step is missing.
 */
export async function openSoundManager(page, { settleMs = 400 } = {}) {
  await openTitleRow(page, 'SETTINGS', { viaMore: true, settleMs: 300 });
  const r = await page.evaluate(async ({ settleMs }) => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const sv = window.__bbGame.scene.getScene('TitleScene').view;
    if (!sv || sv.constructor.name !== 'SettingsView') return { fatal: `expected SettingsView, got ${sv && sv.constructor.name}` };
    const tab = sv.tabs.findIndex((t) => t.id === 'audio');
    if (tab < 0) return { fatal: 'no AUDIO tab' };
    sv._gotoTab(tab);
    const i = sv.menu.items.findIndex((x) => x.label === 'MANAGE MUSIC');
    if (i < 0) return { fatal: 'no MANAGE MUSIC row' };
    sv.menu.setSelected(i, true);
    sv.menu.handleAction('confirm');
    await wait(settleMs);
    return sv.sub ? { ok: true } : { fatal: 'MANAGE MUSIC opened no sub-screen' };
  }, { settleMs });
  if (!r || r.fatal) throw new Error(`openSoundManager: ${r && r.fatal}`);
  return r;
}
