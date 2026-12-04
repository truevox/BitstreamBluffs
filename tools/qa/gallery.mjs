#!/usr/bin/env node
/**
 * Before/after screenshot gallery: a FIXED, NAMED set of PNGs of the real game (vite dev server + headless Chromium,
 * swiftshader), driven page-side by tools/qa/gallery-page.js on top of the sim harness (tools/sim/browser.js pins Date and
 * Math.random, shots-page.js steps the game at a fixed 1/60 s). Run it on two trees and compare with gallery-sheet.mjs.
 *
 *   node tools/qa/gallery.mjs <outDir> [--only=01-title,05-run-debutmont] [--reduced] [--effects=full|reduced|off] [--list]
 *
 * Each shot gets a fresh page (independent; a failing shot is logged and the rest continue). Writes <outDir>/manifest.json
 * ({name, file, ok, meta, errors}). Stock profile {v:1,upgradesChosen:true,upgradesEnabled:false} is seeded (no Glitch Mod draft).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { mkdirSync, writeFileSync, readdirSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const flag = (n) => args.some((a) => a === `--${n}`);
const val = (n) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : null; };
const outDir = path.resolve(args.find((a) => !a.startsWith('--')) || 'gallery-out');
const reduced = flag('reduced');
const effects = ['full', 'reduced', 'off'].includes(val('effects')) ? val('effects') : null; // seeds the SaveStore `effects` setting (cosmetic pass #636)
const only = val('only') ? val('only').split(',').map((s) => s.trim()).filter(Boolean) : null;

const DESK = { viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 };
const LAND = { viewport: { width: 667, height: 375 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const PORT = { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const BIOME_IDS = ['debutmont', 'garbage-dump-glacier', 'pyramid-peak', 'underwater-mountain', 'crystal-cavern', 'space-mountain',
  'candy-cane-canyon', 'sky-jellyfish-mountain', 'steampunk-slopes', 'micro-mountain', 'vertigo-vents'];

const SHOTS = [
  { name: '01-title', ctx: DESK, sc: 'title', o: { frames: 260 } },
  // 02: the Title has no overflow/"more" menu in this tree: the 7 rows are all visible. Skipped gracefully (see manifest).
  { name: '02-title-menu-more', ctx: DESK, sc: 'title', o: { frames: 260, more: true } },
  { name: '03-settings', ctx: DESK, sc: 'title', o: { frames: 260, menu: 'SETTINGS' } },
  { name: '04-pause', ctx: DESK, sc: 'pause' },
  ...BIOME_IDS.map((id, i) => ({ name: `${String(5 + i).padStart(2, '0')}-run-${id}`, ctx: DESK, sc: 'biome', o: { id } })),
  { name: '05b-run-bridge', ctx: DESK, sc: 'bridge' },
  { name: '16-bsod-close', ctx: DESK, sc: 'bsodClose' },
  { name: '17-crash', ctx: DESK, sc: 'crash', o: { after: 10 } },
  { name: '18-gameover', ctx: DESK, sc: 'gameover' },
  { name: '19-gameover-report', ctx: DESK, sc: 'gameover', o: { report: true } },
  { name: '20-phone-landscape-title', ctx: LAND, sc: 'title', o: { frames: 260 } },
  { name: '21-phone-portrait', ctx: PORT, sc: 'title', o: { frames: 260 } },
  { name: '22-phone-gameover', ctx: LAND, sc: 'gameover' },
  // #495: the Game Over hierarchy states (initials entry, the DETAILS tab, the offer slot).
  { name: '23-gameover-entry', ctx: DESK, sc: 'gameover', o: { entry: true } },
  { name: '24-gameover-details', ctx: DESK, sc: 'gameover', o: { details: true } },
  { name: '25-gameover-offer', ctx: DESK, sc: 'gameover', o: { bank: 400 } },
  { name: '26-phone-gameover-details', ctx: LAND, sc: 'gameover', o: { details: true, bank: 400 } },
  // v2.33.0 phone follow-ups: the jukebox player panel (one 32 px strip opens it) and the compact sub-views.
  { name: '27-phone-title-jukebox', ctx: LAND, sc: 'title', o: { frames: 260, jukebox: true } },
  { name: '28-phone-gameover-jukebox', ctx: LAND, sc: 'gameover', o: { jukebox: true } },
  { name: '29-phone-title-more', ctx: LAND, sc: 'title', o: { frames: 260, more: true } },
  { name: '30-phone-shop', ctx: LAND, sc: 'title', o: { frames: 260, menu: 'SHOP' } },
  { name: '31-phone-profile', ctx: LAND, sc: 'title', o: { frames: 260, menu: 'PROFILE' } },
  { name: '32-phone-settings', ctx: LAND, sc: 'title', o: { frames: 260, menu: 'SETTINGS' } },
  { name: '33-phone-gameover-ghosts', ctx: LAND, sc: 'gameover', o: { modal: 'ghosts' } },
  { name: '34-phone-gameover-ranks', ctx: LAND, sc: 'gameover', o: { modal: 'ranks' } },
  { name: '35-phone-gameover-montage', ctx: LAND, sc: 'gameover', o: { modal: 'montage' } },
  // #496 scrolling phone lists: Shop scrolled to its foot, Settings AUDIO scrolled, Profile's SIGNATURES list
  { name: '36-phone-shop-scrolled', ctx: LAND, sc: 'title', o: { frames: 260, level: 20, bank: 1500, menu: 'SHOP', scroll: 99 } },
  { name: '37-phone-settings-scrolled', ctx: LAND, sc: 'title', o: { frames: 260, menu: 'SETTINGS', scroll: 99 } },
  { name: '38-phone-profile-signatures', ctx: LAND, sc: 'title', o: { frames: 260, level: 20, menu: 'PROFILE', call: '_openSignatures' } },
  { name: '40-phone-achievements', ctx: LAND, sc: 'title', o: { frames: 260, menu: 'PROFILE', call: '_openAchievements' } },
  { name: '41-phone-archive-search', ctx: LAND, sc: 'title', o: { frames: 260, menu: 'SHOP', call: ['_openArchiveManager', '_openArchiveSearch'] } },
  { name: '39-phone-signatures-scrolled', ctx: LAND, sc: 'title', o: { frames: 260, level: 20, menu: 'PROFILE', call: '_openSignatures', down: 8 } },
];
if (flag('list')) { console.log(SHOTS.map((s) => s.name).join('\n')); process.exit(0); }
const want = SHOTS.filter((s) => !only || only.some((o) => s.name === o || s.name.startsWith(o + '-') || s.name.startsWith(o)));
mkdirSync(outDir, { recursive: true });

const port = await new Promise((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const vite = spawn(path.join(root, 'node_modules/.bin/vite'), ['--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: root, env: { ...process.env, BROWSER: 'none' }, stdio: 'ignore' });
const manifest = { generated: 'fixed-clock', reduced, effects, shots: [] };
let browser;
const t0 = Date.now();
try {
  for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch (e) { /* wait */ } await new Promise((r) => setTimeout(r, 100)); }
  const launchArgs = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'];
  try { browser = await chromium.launch({ args: launchArgs }); } catch (e) {
    // Playwright wants a newer browser build than the sandbox has: fall back to any preinstalled chromium (or $PW_CHROMIUM).
    const base = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
    const cands = [process.env.PW_CHROMIUM, ...(existsSync(base) ? readdirSync(base).filter((d) => d.startsWith('chromium-')).map((d) => path.join(base, d, 'chrome-linux64/chrome')) : [])].filter((p) => p && existsSync(p));
    if (!cands.length) throw e;
    browser = await chromium.launch({ args: launchArgs, executablePath: cands[0] });
  }
  for (const shot of want) {
    const rec = { name: shot.name, file: `${shot.name}.png`, ok: false, meta: null, errors: [] };
    manifest.shots.push(rec);
    if (shot.skip) { rec.skipped = shot.skip; console.log('skip', shot.name, '-', shot.skip); continue; }
    const st = Date.now();
    let ctx;
    try {
      ctx = await browser.newContext({ ...shot.ctx, reducedMotion: reduced ? 'reduce' : 'no-preference' });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => rec.errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error') rec.errors.push(`console: ${m.text().slice(0, 300)}`); });
      await page.addInitScript(() => { try { localStorage.setItem('bb.profile', JSON.stringify({ v: 1, upgradesChosen: true, upgradesEnabled: false })); } catch (e) { /* ignore */ } });
      if (effects) await page.addInitScript((e) => { try { localStorage.setItem('bb.settings', JSON.stringify({ effects: e })); } catch (err) { /* ignore */ } }, effects);
      for (const f of ['tools/sim/browser.js', 'tools/sim/shots-page.js', 'tools/qa/gallery-page.js']) await page.addInitScript({ path: path.join(root, f) });
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.waitForFunction(() => window.__bbGame && window.__bbGame.scene.isActive('TitleScene'), null, { timeout: 90000 });
      rec.meta = await page.evaluate(([n, o]) => window.__gallery.run(n, o), [shot.sc, { ...(shot.o || {}), reduced }]);
      rec.meta.viewport = `${shot.ctx.viewport.width}x${shot.ctx.viewport.height}`;
      await page.screenshot({ path: path.join(outDir, rec.file) });
      rec.ok = true;
    } catch (e) {
      rec.error = String(e && e.message || e).split('\n')[0];
      console.error('FAIL', shot.name, rec.error);
    } finally {
      if (ctx) await ctx.close().catch(() => {});
    }
    rec.ms = Date.now() - st;
    console.log(rec.ok ? 'ok  ' : 'FAIL', shot.name, `${rec.ms}ms`, rec.errors.length ? `(${rec.errors.length} page errors)` : '');
  }
} finally {
  manifest.totalMs = Date.now() - t0;
  // a partial run (--only) merges into an existing manifest of the same mode instead of clobbering it
  let merged = manifest.shots;
  try {
    const old = JSON.parse(readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
    if (old.reduced === reduced && (old.effects || null) === effects) {
      const ran = new Set(manifest.shots.map((x) => x.name));
      merged = [...old.shots.filter((x) => !ran.has(x.name)), ...manifest.shots].sort((a, b) => a.name.localeCompare(b.name));
    }
  } catch (e) { /* none yet */ }
  writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ ...manifest, shots: merged }, null, 2));
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}
console.log(`done ${manifest.shots.filter((s) => s.ok).length}/${manifest.shots.length} in ${Math.round(manifest.totalMs / 1000)}s -> ${outDir}`);
process.exit(0);
