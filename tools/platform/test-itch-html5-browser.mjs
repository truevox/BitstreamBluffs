/** Exercise the actual portal files *inside a nested-path iframe*. No itch upload. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const directory = path.resolve(process.argv[2] || 'dist-itch');
const base = '/uploads/bitstream-bluffs/';
const root = path.join(directory, '..', '__itch-browser-host');
fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(path.join(root, 'uploads', 'bitstream-bluffs'), { recursive: true });
fs.cpSync(directory, path.join(root, 'uploads', 'bitstream-bluffs'), { recursive: true });
fs.writeFileSync(path.join(root, 'host.html'), `<!doctype html><title>Portal host</title><iframe id="game" src="${base}index.html" style="width:1000px;height:650px"></iframe>`);

const types = { '.html':'text/html', '.js':'application/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json', '.png':'image/png', '.jpg':'image/jpeg', '.ico':'image/x-icon' };
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const full = path.resolve(root, '.' + pathname);
  if (!(full === root || full.startsWith(root + path.sep)) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    response.writeHead(404).end('Missing'); return;
  }
  response.setHeader('Content-Type', types[path.extname(full)] || 'application/octet-stream');
  fs.createReadStream(full).pipe(response);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ headless:true, args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width:1200, height:800 } });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const failures = [], requests = [], music = [];
  page.on('pageerror', err => failures.push(`JS: ${err}`));
  page.on('response', response => {
    const url = new URL(response.url());
    if (!['http:', 'https:'].includes(url.protocol)) return;
    if (url.origin === origin) {
      requests.push([url.pathname, response.status()]);
      if (response.status() >= 400 || (url.pathname !== '/host.html' && !url.pathname.startsWith(base))) failures.push(`Asset ${response.status()}: ${url.pathname}`);
    } else if (url.hostname === 'bsb-audio.bearcave.win') {
      music.push([url.pathname, response.status()]);
    }
  });
  await page.goto(origin + '/host.html');
  const frame = await (await page.locator('iframe#game').elementHandle()).contentFrame();
  await frame.waitForFunction(() => window.__bbGame?.scene?.isActive('TitleScene'), null, { timeout: 60_000 });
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

  await frame.evaluate(() => window.__bbGame.scene.getScene('TitleScene').startRun('itch-browser-smoke'));
  await frame.waitForFunction(() => window.__bbGame?.scene?.isActive('RunScene'), null, { timeout:30_000 });
  await page.waitForTimeout(1200);
  assert(requests.some(([p]) => p.startsWith(base + 'assets/menu/')), 'menu art loads from iframe subpath');
  assert(requests.some(([p]) => p.endsWith('/music/catalog.json')), 'local billboard metadata loads');
  assert.deepEqual(failures, []);

  // R2 being offline must not stop the player from starting a run.
  const offline = await browser.newPage();
  await offline.route('https://bsb-audio.bearcave.win/**', route => route.abort());
  const offlineErrors = [];
  offline.on('pageerror', err => offlineErrors.push(String(err)));
  await offline.goto(origin + '/host.html');
  const offlineFrame = await (await offline.locator('iframe#game').elementHandle()).contentFrame();
  await offlineFrame.waitForFunction(() => window.__bbGame?.scene?.isActive('TitleScene'), null, { timeout:60_000 });
  await offlineFrame.evaluate(() => window.__bbGame.scene.getScene('TitleScene').startRun('itch-offline-music-smoke'));
  await offlineFrame.waitForFunction(() => window.__bbGame?.scene?.isActive('RunScene'), null, { timeout:30_000 });
  assert.deepEqual(offlineErrors, [], 'remote music failure cannot crash the game');
  await offline.close();
  console.log('PASS_ITCH_IFRAME', JSON.stringify({ trackCount, assetRequests:requests.length, remoteMusicRequests:music.length, iframeBase:base }));
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(root, { recursive:true, force:true });
}
