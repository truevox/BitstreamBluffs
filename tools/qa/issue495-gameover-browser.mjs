#!/usr/bin/env node
/**
 * #495 Game Over hierarchy, real game: for each state (normal, initials entry, offer present, DETAILS tab, local ranks modal,
 * report modal, shop open, tap-to-retry) measure every drawn object against the others (no overlaps, nothing outside its panel)
 * and press Space: the run must restart at once (RunScene) from every state. Also checks Enter retries outside the entry.
 *
 *   node tools/qa/issue495-gameover-browser.mjs [--reduced]
 * Exit code 1 on any failure. Uses the same harness as tools/qa/gallery.mjs.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const reduced = process.argv.includes('--reduced');
const CASES = [
  { state: 'normal' }, { state: 'normal', press: 'enter' }, { state: 'entry' }, { state: 'offer' }, { state: 'details' },
  { state: 'ranks' }, { state: 'report' }, { state: 'shop' }, { state: 'tap' },
];
const port = await new Promise((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const vite = spawn(path.join(root, 'node_modules/.bin/vite'), ['--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: root, env: { ...process.env, BROWSER: 'none' }, stdio: 'ignore' });
let browser; let failed = 0;
try {
  for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch (e) { /* wait */ } await new Promise((r) => setTimeout(r, 100)); }
  const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'];
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const cands = [process.env.PW_CHROMIUM, ...(existsSync(base) ? readdirSync(base).filter((d) => d.startsWith('chromium')).map((d) => path.join(base, d, 'chrome-linux64/chrome')) : [])].filter((p) => p && existsSync(p));
  try { browser = await chromium.launch({ args }); } catch (e) { browser = await chromium.launch({ args, executablePath: process.env.PW_CHROMIUM || cands[0] }); }
  for (const c of CASES) {
    const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { try { localStorage.setItem('bb.profile', JSON.stringify({ v: 1, upgradesChosen: true, upgradesEnabled: false })); } catch (e) { /* ignore */ } });
    for (const f of ['tools/sim/browser.js', 'tools/sim/shots-page.js', 'tools/qa/gallery-page.js']) await page.addInitScript({ path: path.join(root, f) });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForFunction(() => window.__bbGame && window.__bbGame.scene.isActive('TitleScene'), null, { timeout: 90000 });
    const r = await page.evaluate(([n, o]) => window.__gallery.run(n, o), ['gameover495', { ...c, reduced }]);
    const bad = [];
    if (!r.retried) bad.push('did not retry');
    if (r.overlaps.length) bad.push(`overlaps: ${r.overlaps.join('; ')}`);
    if (r.outside.length) bad.push(`outside panel: ${r.outside.join('; ')}`);
    if (r.innerOver.length) bad.push(`text overlaps: ${r.innerOver.join('; ')}`);
    if (errors.length) bad.push(`page errors: ${errors.join('; ')}`);
    console.log(bad.length ? 'FAIL' : 'ok  ', c.state + (c.press ? '/' + c.press : ''), `(${r.named} objs, ${r.inner} texts)`, bad.join(' | '));
    failed += bad.length ? 1 : 0;
    await ctx.close();
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill();
}
console.log(failed ? `FAIL: ${failed} state(s)` : 'PASS: Game Over layout is clean and retry is instant in every state');
process.exit(failed ? 1 : 0);
