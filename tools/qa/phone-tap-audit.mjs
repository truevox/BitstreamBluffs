#!/usr/bin/env node
/**
 * Phone tap-target audit (#496): opens each Title screen on a 667x375 touch viewport (the compact layout) in the real
 * game and lists every visible interactive object smaller than 32x32 native px (DESIGN.md). Needs a running dev server.
 *
 *   BROWSER=none npx vite --port 4318 &   node tools/qa/phone-tap-audit.mjs [--url=http://localhost:4318/] [--only=name,...] [--shots=dir]
 *
 * Exit code 1 when any audited screen has an undersized target (keyboard-only chrome is never interactive, so it is
 * never counted). Read-only: nothing is saved.
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const val = (n) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : null; };
const BASE = val('url') || 'http://localhost:4318/';
const only = val('only') ? val('only').split(',') : null;
const shots = val('shots'); // directory: also save a PNG of each screen
const MIN = 32;

// Each screen: a list of steps run in the page. menu: a Title row (or a row under MORE); call: a TitleScene method;
// view: a method on the open view (awaited); eval: page-side JS with `t` = TitleScene.
const SCREENS = [
  { name: 'title', steps: [] },
  { name: 'more', steps: [{ call: '_openMore' }] },
  { name: 'daily', steps: [{ menu: 'DAILY RUN' }] },
  { name: 'lab', steps: [{ menu: 'AI LAB' }] },
  { name: 'shop', steps: [{ menu: 'SHOP' }] },
  { name: 'seed', steps: [{ menu: 'ENTER SEED' }] },
  { name: 'ghost-link', steps: [{ call: '_openGhostLink' }] },
  { name: 'leaderboard', steps: [{ menu: 'LEADERBOARD' }] },
  { name: 'profile', steps: [{ menu: 'PROFILE' }] },
  { name: 'achievements', steps: [{ menu: 'PROFILE' }, { view: '_openAchievements' }] },
  { name: 'postcard', steps: [{ menu: 'POSTCARD' }] },
  { name: 'how-to-play', steps: [{ menu: 'HOW TO PLAY' }] },
  { name: 'settings', steps: [{ menu: 'SETTINGS' }] },
  { name: 'reroll', steps: [{ call: '_openReroll' }] },
  { name: 'daily-draft', steps: [{ menu: 'DAILY RUN' }, { eval: 't.view.menu.activate(2)' }] },
  { name: 'daily-board', steps: [{ menu: 'DAILY RUN' }, { eval: 't.view.menu.activate(3)' }] },
  { name: 'titles', steps: [{ menu: 'PROFILE' }, { view: '_openTitles' }] },
  { name: 'archive-manager', steps: [{ menu: 'SHOP' }, { view: '_openArchiveManager' }] },
  { name: 'past-attempts', steps: [{ menu: 'SETTINGS' }, { view: '_openHistory' }] },
  { name: 'sound', steps: [{ menu: 'SETTINGS' }, { view: '_openSound' }] },
  { name: 'music-library', steps: [{ menu: 'SETTINGS' }, { view: '_openSound' }, { eval: 'await t.view.sub._openLibrary()' }] },
  { name: 'offline-music', steps: [{ menu: 'SETTINGS' }, { view: '_openSound' }, { eval: 'await t.view.sub._openOfflineMusic()' }] },
  { name: 'remap', steps: [{ menu: 'SETTINGS' }, { view: '_openRemap' }] },
  { name: 'about', steps: [{ menu: 'SETTINGS' }, { view: '_openAbout' }] },
  { name: 'privacy', steps: [{ menu: 'SETTINGS' }, { view: '_openPrivacy' }] },
  // In-run screens, staged by the screenshot gallery's page driver (tools/qa/gallery-page.js) on the sim harness.
  { name: 'pause', gallery: ['pause', {}] },
  { name: 'gameover', gallery: ['gameover', {}] },
  { name: 'gameover-tools', gallery: ['gameover', { tools: true }] },
  { name: 'gameover-report', gallery: ['gameover', { report: true }] },
  { name: 'gameover-ghosts', gallery: ['gameover', { modal: 'ghosts' }] },
  { name: 'gameover-ranks', gallery: ['gameover', { modal: 'ranks' }] },
  { name: 'gameover-montage', gallery: ['gameover', { modal: 'montage' }] },
  { name: 'gameover-jukebox', gallery: ['gameover', { jukebox: true }] },
];

const b = await chromium.launch();
let bad = 0;
for (const s of SCREENS) {
  if (only && !only.includes(s.name)) continue;
  const ctx = await b.newContext({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      localStorage.setItem('bb.profile', JSON.stringify({ v: 1, upgradesChosen: true, upgradesEnabled: false }));
      localStorage.setItem('bb.settings', JSON.stringify({ touchOverlay: 'on' }));
    } catch (e) { /* ignore */ }
  });
  if (s.gallery) for (const f of ['tools/sim/browser.js', 'tools/sim/shots-page.js', 'tools/qa/gallery-page.js']) await page.addInitScript({ path: new URL('../../' + f, import.meta.url).pathname });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__bbGame && window.__bbGame.scene.isActive('TitleScene'), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  let res;
  try {
    res = await page.evaluate(async ({ steps, MIN, gallery }) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const game = window.__bbGame;
      const t = game.scene.getScene('TitleScene');
      if (gallery) await window.__gallery.run(gallery[0], gallery[1]);
      else if (t.attract) { t._exitAttract?.(); await sleep(300); }
      for (const st of steps || []) {
        if (st.menu) {
          let i = t.menu.items.findIndex((x) => x.label === st.menu);
          if (i >= 0) t.menu.activate(i);
          else {
            t._openMore(); await sleep(400);
            const j = t.view.menu.items.findIndex((x) => x.label === st.menu);
            if (j < 0) throw new Error('no row ' + st.menu);
            t.view.menu.activate(j);
          }
        }
        if (st.call) await t[st.call]();
        if (st.view) await t.view[st.view]();
        if (st.eval) await (new (Object.getPrototypeOf(async function () {}).constructor)('t', st.eval))(t);
        await sleep(700);
      }
      const shown = (o) => { for (let p = o; p; p = p.parentContainer) { if (p.visible === false || p.alpha === 0) return false; } return true; };
      const out = [];
      for (const sc of game.scene.getScenes(true)) {
        for (const o of sc.input?._list || []) {
          if (!o.input || !o.input.enabled || !shown(o)) continue;
          let r;
          try { r = o.getBounds(); } catch (e) { continue; }
          const w = Math.round(r.width), h = Math.round(r.height);
          if (w < MIN || h < MIN) {
            // name it by the nearest text: the object's own label, or a sibling text in its container
            let label = '';
            const par = o.parentContainer;
            const txt = (x) => x && (x.text || x.main?.text || '');
            if (par) for (const c of par.list) { const s = txt(c); if (s) { label = s; break; } }
            out.push({ scene: sc.scene.key, x: Math.round(r.x), y: Math.round(r.y), w, h, label: String(label).slice(0, 40), type: o.type });
          }
        }
      }
      const sub = t.view && (t.view.sub || null);
      const top = t.view && (sub?.libraryView || sub?.offlineView || sub || t.view);
      return { view: gallery ? game.scene.getScenes(true).map((x) => x.scene.key).join('+') : top ? top.constructor.name : null, small: out };
    }, { steps: s.steps, MIN, gallery: s.gallery || null });
  } catch (e) { res = { error: String(e.message || e) }; }
  if (res.error) console.log(`${s.name}: ERROR ${res.error}`);
  else {
    console.log(`${s.name} (${res.view || 'Title'}): ${res.small.length ? res.small.length + ' undersized' : 'ok'}`);
    for (const x of res.small) console.log(`   ${x.w}x${x.h} @${x.x},${x.y} ${x.scene} ${x.type} "${x.label}"`);
    bad += res.small.length;
  }
  if (shots && !res.error) await page.screenshot({ path: `${shots}/${s.name}.png` });
  if (errors.length) console.log('   page errors: ' + errors.slice(0, 3).join(' | '));
  await ctx.close();
}
await b.close();
process.exit(bad ? 1 : 0);
