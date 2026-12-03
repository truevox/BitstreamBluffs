// Test a production build at a canonical root or subdirectory URL.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const expectedVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version;
import { chromium } from 'playwright';
import { openTitleRow } from './lib/title-nav.mjs';
const base = new URL(process.argv[2]);
assert(base.pathname.endsWith('/'));
const browser = await chromium.launch({headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage();
  const failures = [], requests = [];
  page.on('pageerror', e => failures.push(String(e)));
  page.on('response', r => {
    const u = new URL(r.url());
    // Phaser rasterizes SVG textures via local blob: URLs. They share the page's
    // origin but are not HTTP assets or deployment paths.
    if (!['http:', 'https:'].includes(u.protocol) || u.origin !== base.origin) return;
    requests.push(u.pathname);
    if (!u.pathname.startsWith(base.pathname) || r.status() >= 400) failures.push(`${r.status()} ${u.pathname}`);
  });
  page.on('requestfailed', r => {
    const u = new URL(r.url());
    if (['http:', 'https:'].includes(u.protocol) && u.origin === base.origin && r.failure()?.errorText !== 'net::ERR_ABORTED') failures.push(`${r.failure()?.errorText} ${u.href}`);
  });
  assert.equal((await page.goto(base.href)).status(), 200);
  await page.waitForFunction(() => window.__bbGame?.scene?.isActive('TitleScene'), null, {timeout: 60000});
  // The version label is NOT on the Title. It only appears when PROFILE is opened in the first 15 s the page is open.
  assert.equal(await page.evaluate(() => window.__bbGame.scene.getScene('TitleScene').versionLabel), undefined, 'no version label on Title');
  // #494: PROFILE lives under MORE now. Walk it the way a player does (MORE, then PROFILE).
  const openProfile = p => openTitleRow(p, 'PROFILE', {viaMore: true, settleMs: 100});
  const readVersion = p => p.evaluate(() => {
    const view = window.__bbGame.scene.getScene('TitleScene').view;
    const label = view?.versionReveal?.label;
    return {text: label?.main?.text, visible: label?.visible, alpha: label?.alpha, x: label?.x, y: label?.y, scale: label?.scaleX, age: performance.now()};
  });
  const early = await readVersion(page);
  assert.equal(early.text, undefined, 'Title alone shows no version');
  assert(early.age < 15000, `early Profile check must run inside the 15 s window (age ${early.age})`);
  await openProfile(page);
  const version = await readVersion(page);
  assert.equal(version.text, `v${expectedVersion}`);
  assert(version.visible && version.alpha > 0 && version.alpha <= 0.7, 'version is subtle but visible');
  assert.equal(version.scale, 1, 'version uses small native pixel text');
  assert(version.x > 300 && version.y < 12, 'version is in the right of the Profile title-tab row');
  await page.waitForTimeout(1000);
  const heldVersion = await readVersion(page);
  assert(heldVersion.visible && heldVersion.alpha === version.alpha, 'version holds before fade');
  await page.waitForFunction(() => {
    const label = window.__bbGame.scene.getScene('TitleScene').view?.versionReveal?.label;
    return label && !label.visible && label.alpha === 0;
  }, null, {timeout: 40000}); // 3 s hold + 400 ms fade in GAME time: stretches under a loaded runner
  // Late context: wait past 15 s of page age, then open Profile: nothing.
  {
    const late = await browser.newPage();
    late.on('pageerror', e => failures.push(String(e)));
    await late.goto(base.href);
    await late.waitForFunction(() => window.__bbGame?.scene?.isActive('TitleScene'), null, {timeout: 60000});
    await late.waitForFunction(() => performance.now() > 15500, null, {timeout: 30000});
    await openProfile(late);
    await late.waitForTimeout(500);
    const lateVersion = await readVersion(late);
    assert.equal(lateVersion.text, undefined, 'no version label when Profile is opened after 15 s');
    await late.close();
  }
  await page.waitForFunction(() => window.__bbGame?.registry?.get('audioSynth')?._stemMusic?.ready, null, {timeout: 30000});
  assert(requests.includes(base.pathname + 'music/catalog.json'), 'actual game loaded music catalog');
  const assets = await page.evaluate(async () => {
    const manifestURL = document.querySelector('link[rel=manifest]').href;
    const get = async url => { const r = await fetch(url); if (!r.ok) throw Error(`${r.status} ${url}`); return r.json(); };
    const manifest = await get(manifestURL);
    const catalogURL = new URL('music/catalog.json', location.href);
    const catalog = await get(catalogURL);
    const packURL = new URL(catalog.tracks[0].manifest, catalogURL);
    await get(packURL);
    await Promise.all(manifest.icons.map(async icon => {
      const r = await fetch(new URL(icon.src, manifestURL)); if (!r.ok) throw Error(`Icon ${r.status}`);
    }));
    return { scope: new URL(manifest.scope, manifestURL).href, start: new URL(manifest.start_url, manifestURL).href, tracks: catalog.tracks.length };
  });
  assert.equal(assets.scope, base.href);
  assert.equal(assets.start, base.href);
  assert(assets.tracks > 0);
  await page.evaluate(() => window.__bbGame.scene.getScene('TitleScene').startRun('hosting-smoke'));
  await page.waitForFunction(() => window.__bbGame?.scene?.isActive('RunScene'), null, {timeout: 30000});
  assert(requests.some(p => p.startsWith(base.pathname + 'assets/menu/')), 'menu artwork requested');
  assert.deepEqual(failures, []);
  console.log(`PASS ${base.href}: title, run, manifest, icons, ${assets.tracks} tracks; ${requests.length} same-origin responses`);
} finally { await browser.close(); }
