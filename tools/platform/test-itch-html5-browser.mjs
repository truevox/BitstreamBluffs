/**
 * Exercise the actual portal files the way itch.io embeds them: a HOST page on one site, the GAME in a cross-site
 * iframe (nested path, `allow=` list like itch's embed). No itch upload. Checks boot, run start, storage in the
 * embedded context, the hidden QA hook, an outbound-host allowlist, and the package contents.
 *
 * Analytics: every build now carries the committed PostHog project key, but analytics is a no-op on localhost / 127.*
 * (src/systems/analytics guard), and this smoke serves on those hosts, so by default ZERO PostHog traffic is allowed.
 * Env: BB_POSTHOG_KEY — set it to a real key only to allow the PostHog US hosts in the allowlist (e.g. when debugging).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { auditItchPackage } from './audit-itch-package.mjs';

const directory = path.resolve(process.argv[2] || 'dist-itch');
const zipPath = path.resolve(process.argv[3] || path.join(directory, '..', 'bitstream-bluffs-itch-html5.zip'));
const base = '/uploads/bitstream-bluffs/';
const root = path.join(directory, '..', '__itch-browser-host');
const EMBED_ALLOW = 'autoplay; fullscreen *; gamepad *; clipboard-write';
const posthogBuilt = !!process.env.BB_POSTHOG_KEY && process.env.BB_POSTHOG_KEY.toLowerCase() !== 'off';

// The R2 music host is read from the source of truth, not duplicated.
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const stemSource = fs.readFileSync(path.join(repoRoot, 'src/systems/music/StemMusicDirector.js'), 'utf8');
const r2Host = /https:\/\/([a-z0-9.-]+)\/releases\//i.exec(stemSource)?.[1];
assert(r2Host, 'R2 music host found in StemMusicDirector.js');

fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(path.join(root, 'uploads', 'bitstream-bluffs'), { recursive: true });
fs.cpSync(directory, path.join(root, 'uploads', 'bitstream-bluffs'), { recursive: true });

const types = { '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json', '.png':'image/png', '.jpg':'image/jpeg', '.ico':'image/x-icon' };
const serve = (docRoot, extra) => http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (extra?.[pathname]) { response.writeHead(200, { 'Content-Type': 'text/html' }).end(extra[pathname]); return; }
  const full = path.resolve(docRoot, '.' + pathname);
  if (!(full === docRoot || full.startsWith(docRoot + path.sep)) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    response.writeHead(404).end('Missing'); return;
  }
  response.setHeader('Content-Type', types[path.extname(full)] || 'application/octet-stream');
  fs.createReadStream(full).pipe(response);
});
const listen = (server, host) => new Promise(resolve => server.listen(0, host, resolve));

// Game site (127.0.0.1) and host site (localhost) are different SITES, like itch.io vs html-classic.itch.zone.
const gameServer = serve(root);
await listen(gameServer, '127.0.0.1');
const gameOrigin = `http://127.0.0.1:${gameServer.address().port}`;
const embed = (query) => `<!doctype html><title>Portal host</title><iframe id="game" src="${gameOrigin}${base}index.html${query}" allow="${EMBED_ALLOW}" allowfullscreen style="width:1000px;height:650px;border:0"></iframe>`;
const hostServer = serve(root, { '/host.html': embed('?qa=1'), '/host-noqa.html': embed('') });
await listen(hostServer, '127.0.0.1');
// 'localhost' resolves to loopback but is a different site from 127.0.0.1.
const hostOrigin = `http://localhost:${hostServer.address().port}`;
const allowedHosts = new Set([`localhost:${hostServer.address().port}`, `127.0.0.1:${gameServer.address().port}`, r2Host]);
if (posthogBuilt) for (const h of ['us.i.posthog.com', 'us-assets.i.posthog.com']) allowedHosts.add(h);

const frameOf = async (page) => (await (await page.locator('iframe#game').elementHandle()).contentFrame());
let browser;
try {
  browser = await chromium.launch({ headless:true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined, args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width:1200, height:800 } });
  const page = await context.newPage();
  const failures = [], requests = [], music = [], contacted = new Set();
  page.on('pageerror', err => failures.push(`JS: ${err}`));
  page.on('request', request => {
    const url = new URL(request.url());
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) return;
    contacted.add(url.host);
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (!['http:', 'https:'].includes(url.protocol)) return;
    if (url.origin === gameOrigin) {
      requests.push([url.pathname, response.status()]);
      if (response.status() >= 400 || !url.pathname.startsWith(base)) failures.push(`Asset ${response.status()}: ${url.pathname}`);
    } else if (url.hostname === r2Host) {
      music.push([url.pathname, response.status()]);
    }
  });
  await page.goto(hostOrigin + '/host.html');
  const frame = await frameOf(page);
  // Boot-ready signal (independent of the QA hook), then the hook that ?qa=1 keeps for this test.
  await frame.waitForFunction(() => window.__bbBooted === true && document.documentElement.dataset.bbBooted === '1', null, { timeout: 60_000 });
  await frame.waitForFunction(() => window.__bbGame?.scene?.isActive('TitleScene'), null, { timeout: 60_000 });
  assert.equal(await frame.evaluate(() => !!document.getElementById('bb-splash')), false, 'splash removed after first frame');
  await frame.waitForFunction(() => window.__bbGame?.registry?.get('audioSynth')?._stemMusic?.ready, null, { timeout: 30_000 });
  const trackCount = await frame.evaluate(() => window.__bbGame.registry.get('audioSynth')._stemMusic.catalog.length);
  assert.equal(trackCount, 33, 'all 33 streamed songs must be available');
  assert(music.some(([p, status]) => p.endsWith('/catalog.json') && status === 200), 'remote R2 catalog fetched');
  // Exercise the complete cross-origin chain (catalog -> pack -> actual OGG),
  // not only the presence of a remote track listing.
  const sample = await frame.evaluate(async () => {
    const director = window.__bbGame.registry.get('audioSynth')._stemMusic;
    const packURL = new URL(director.catalog[0].manifest, director.catalogUrl);
    const packResponse = await fetch(packURL);
    if (!packResponse.ok) throw Error(`Remote pack: HTTP ${packResponse.status}`);
    const pack = await packResponse.json();
    const stem = Object.values(pack.segments[0].sources).find(s => s.endsWith('.ogg'));
    if (!stem) throw Error('No remote OGG stem found');
    const stemResponse = await fetch(new URL(stem, packURL));
    if (!stemResponse.ok) throw Error(`Remote stem: HTTP ${stemResponse.status}`);
    const bytes = (await stemResponse.arrayBuffer()).byteLength;
    return { bytes, type: stemResponse.headers.get('content-type') };
  });
  assert(sample.bytes > 1000 && sample.type?.includes('audio'), 'remote OGG fetched and decoded over CORS');

  // Storage in the cross-site iframe: a settings write must persist across an iframe reload, or the game must
  // show/own its STORAGE BLOCKED state (SaveStore.persistent === false drives that title notice).
  await frame.evaluate(() => {
    const g = window.__bbGame, store = g.registry.get('saveStore');
    store.saveSettings({ ...g.registry.get('settings'), windVolume: 0.37 });
  });
  await frame.evaluate(() => location.reload());
  await page.waitForFunction(() => true);
  const reloaded = await frameOf(page);
  await reloaded.waitForFunction(() => window.__bbGame?.scene?.isActive('TitleScene'), null, { timeout: 60_000 });
  const storage = await reloaded.evaluate(() => {
    const g = window.__bbGame;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('bb.settings') || 'null'); } catch { /* blocked or corrupt */ }
    return { persistedWind: saved?.windVolume, persistent: g.registry.get('saveStore').persistent, hookWind: g.registry.get('settings').windVolume };
  });
  const persisted = Math.abs((storage.persistedWind ?? -1) - 0.37) < 1e-6 && Math.abs((storage.hookWind ?? -1) - 0.37) < 1e-6;
  assert(persisted || storage.persistent === false, `settings persisted across iframe reload or STORAGE BLOCKED shown: ${JSON.stringify(storage)}`);

  await reloaded.evaluate(() => window.__bbGame.scene.getScene('TitleScene').startRun('itch-browser-smoke'));
  await reloaded.waitForFunction(() => window.__bbGame?.scene?.isActive('RunScene'), null, { timeout:30_000 });
  await page.waitForTimeout(1200);
  assert(requests.some(([p]) => p.startsWith(base + 'assets/menu/')), 'menu art loads from iframe subpath');
  assert(requests.some(([p]) => p.endsWith('/music/catalog.json')), 'local billboard metadata loads');
  assert.deepEqual(failures, []);

  // The QA hook is hidden unless ?qa=1: a fresh player context must see no window.__bbGame.
  const plain = await (await browser.newContext({ viewport: { width:1200, height:800 } })).newPage();
  const plainErrors = [];
  plain.on('pageerror', err => plainErrors.push(String(err)));
  plain.on('request', request => { const u = new URL(request.url()); if (['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol) && u.host) contacted.add(u.host); });
  await plain.goto(hostOrigin + '/host-noqa.html');
  const plainFrame = await frameOf(plain);
  await plainFrame.waitForFunction(() => window.__bbBooted === true, null, { timeout: 60_000 });
  await plain.waitForTimeout(1500);
  assert.equal(await plainFrame.evaluate(() => typeof window.__bbGame), 'undefined', 'window.__bbGame hidden without ?qa=1');
  assert.equal(await plainFrame.evaluate(() => !!document.querySelector('#bb-splash .t1')?.textContent.includes('LOAD FAILED')), false, 'no LOAD FAILED splash');
  assert.deepEqual(plainErrors, []);
  await plain.context().close();

  // R2 being offline must not stop the player from starting a run.
  const offline = await context.newPage();
  await offline.route(`https://${r2Host}/**`, route => route.abort());
  const offlineErrors = [];
  offline.on('pageerror', err => offlineErrors.push(String(err)));
  await offline.goto(hostOrigin + '/host.html');
  const offlineFrame = await frameOf(offline);
  await offlineFrame.waitForFunction(() => window.__bbGame?.scene?.isActive('TitleScene'), null, { timeout:60_000 });
  await offlineFrame.evaluate(() => window.__bbGame.scene.getScene('TitleScene').startRun('itch-offline-music-smoke'));
  await offlineFrame.waitForFunction(() => window.__bbGame?.scene?.isActive('RunScene'), null, { timeout:30_000 });
  assert.deepEqual(offlineErrors, [], 'remote music failure cannot crash the game');
  await offline.close();

  // Outbound allowlist: nothing but the two local origins, R2, and (only if built with a key) PostHog US.
  const unexpected = [...contacted].filter(h => !allowedHosts.has(h));
  assert.deepEqual(unexpected, [], `unexpected outbound hosts: ${unexpected.join(', ')} (allowed: ${[...allowedHosts].join(', ')})`);
  assert(![...contacted].some(h => /ytimg|youtube|youtu\.be/i.test(h)), 'no YouTube/ytimg requests');

  // Package contents: reuse the auditor (source maps, QA pages, stem packs) on the directory and the ZIP itself.
  const audit = auditItchPackage(directory);
  assert.deepEqual(audit.failures, [], 'dist-itch passes the package auditor');
  let zipEntries = null;
  if (fs.existsSync(zipPath)) {
    zipEntries = JSON.parse(execFileSync('python3', ['-I', '-c', 'import sys,json,zipfile;print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))', zipPath], { encoding: 'utf8' }));
    const bad = zipEntries.filter(n => /\.map$/i.test(n) || /(?:bsod-?qa|(?:downhill-)?run-?strip|release-qa)\b/i.test(n) || /^music-review\//.test(n));
    assert.deepEqual(bad, [], 'ZIP has no source maps or QA/review pages');
    assert(zipEntries.includes('index.html'), 'index.html at ZIP root');
  }
  console.log('PASS_ITCH_IFRAME', JSON.stringify({ trackCount, assetRequests:requests.length, remoteMusicRequests:music.length, iframeBase:base, crossSite:{ host:hostOrigin, game:gameOrigin }, storage, hosts:[...contacted].sort(), posthogBuilt, zipEntries: zipEntries?.length ?? 'no-zip' }));
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => hostServer.close(resolve));
  await new Promise(resolve => gameServer.close(resolve));
  fs.rmSync(root, { recursive:true, force:true });
}
