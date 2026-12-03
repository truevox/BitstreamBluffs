#!/usr/bin/env node
/**
 * Frame-time probe (issue #636 acceptance: "frame time within +10% of baseline"). Boots a REAL RunScene in headless Chromium
 * (vite dev server + Playwright), drives it with a scripted pad at a fixed 1/60 s (game.step: update + real render), and times
 * every frame INCLUDING a GPU flush (1x1 readPixels). Variants are interleaved across rounds to spread machine noise.
 *
 *   node tools/qa/frame-probe.mjs [--baseline=/path/to/pre-cosmetic/tree] [--root=/path/to/cosmetic/tree]
 *        [--variants=baseline,full,reduced,off] [--rounds=3] [--frames=900] [--warmup=120] [--seed=S] [--mask=N]
 *        [--modes=swiftshader,gpu] [--god] [--ab=full,noAtmo,... [--block=15] [--ab-effects=full]] [--bsod-gap=PX] [--out=results.json] [--chrome=PATH]
 *
 *  variants   baseline = the --baseline tree with default settings (it has no `effects` setting);
 *             full|reduced|off = the --root tree (default: this checkout) with SaveStore setting effects=<v>.
 *             "<effects>+<patch>[+<patch>]" times with page-side patches that switch one effect off, e.g. full+noEchoes+noTunnel
 *             (patches: noAmbient noTunnel noShootingStar noBsodWall noEchoes noShimmer noCrt).
 *  modes      swiftshader = CI-comparable software GL; gpu = the real GPU through ANGLE (the actual renderer string is reported
 *             and the mode is skipped if Chromium fell back to SwiftShader).
 *  --bsod-gap  at measured frame 60 pull the BSOD wall back to PX behind the sled so the threat (proximity>0) is on screen for
 *             most of the sample (default 1200; 0 = leave the wall alone, the scripted sled outruns it). Probe-run poke only.
 *  --god      pin sled invulnerable (keeps a long sample alive when the scripted pad crashes); crash frames are reported anyway.
 *
 * Each tree is served by ITS OWN node_modules/.bin/vite; page helpers (tools/sim/browser.js, tools/sim/shots-page.js,
 * tools/qa/frame-probe-page.js) are always injected from THIS checkout, so the baseline tree needs no tooling files.
 * Output: per-sample stats (median/p90/p99/mean ms, cpu-only median) + pooled stats per variant and mode, as JSON.
 */
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const self = path.resolve(here, '../..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const val = (n, d = null) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const flag = (n) => args.includes(`--${n}`);
const roots = { cosmetic: path.resolve(val('root', self)), baseline: val('baseline') ? path.resolve(val('baseline')) : null };
const variants = val('variants', 'baseline,full,off,reduced').split(',').filter(Boolean);
const rounds = Number(val('rounds', 3));
const frames = Number(val('frames', 900));
const warmup = Number(val('warmup', 120));
const seed = val('seed', 'fp-2');
const mask = Number(val('mask', 1));
const modes = val('modes', 'swiftshader,gpu').split(',').filter(Boolean);
const god = flag('god');
const bsodGap = Number(val('bsod-gap', 1200));
const chrome = val('chrome', '/run/current-system/sw/bin/google-chrome');
const outFile = val('out');

/**
 * Named page-side patches (function bodies run in the page with (env, scene, game) AFTER RunScene exists). They only switch a
 * cosmetic effect's per-frame work off (no src change); each logs nothing and tolerates a missing target. Combine with `+`:
 * variant "full+noEchoes+noTunnel". Used for the per-effect cost breakdown when full exceeds baseline by > 10%.
 */
const PATCHES = {
  noAmbient: `const a = scene.bg && scene.bg.atmo; if (a) a.drawAmbient = () => {};`,
  noTunnel: `const a = scene.bg && scene.bg.atmo; if (a) a.drawTunnel = () => {};`,
  noShootingStar: `const a = scene.bg && scene.bg.atmo; if (a) a.drawShootingStar = () => {};`,
  noBsodWall: `const w = scene.bsodWall; if (w) { w.update = () => {}; w.hide && w.hide(); }`,
  noEchoes: `const e = scene.echoes; if (e) { e.update = () => {}; }`,
  noShimmer: `const f = scene.fx; if (f) { for (const m of ['shimmer','aura','suction']) if (typeof f[m] === 'function') f[m] = () => {}; }`,
  noCrt: `scene.cameras.main.resetPostPipeline();`,
};
if (!val('baseline') && !val('ab') && variants.includes('baseline')) { console.error('variant "baseline" needs --baseline=/path/to/pre-cosmetic/tree'); process.exit(2); }

const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const servers = {};
async function serve(key, dir) {
  if (servers[key]) return servers[key];
  const port = await freePort();
  const vite = spawn(path.join(dir, 'node_modules/.bin/vite'), ['--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: dir, env: { ...process.env, BROWSER: 'none' }, stdio: 'ignore' });
  for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break; } catch (e) { /* wait */ } await new Promise((r) => setTimeout(r, 100)); }
  return (servers[key] = { port, vite });
}

const MODE_ARGS = {
  swiftshader: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'],
  gpu: ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--mute-audio'],
};
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]; };
const stats = (a) => ({ n: a.length, median: pct(a, 0.5), p90: pct(a, 0.9), p99: pct(a, 0.99), mean: a.reduce((x, y) => x + y, 0) / a.length });
const r3 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1000) / 1000 : v]));
const load = () => execSync('cat /proc/loadavg').toString().split(' ').slice(0, 3).join(' ');

async function sample(browser, variant, extra = {}) {
  const [eff, ...patches] = variant.split('+');
  for (const pn of patches) if (!PATCHES[pn]) throw new Error(`unknown patch ${pn}; have ${Object.keys(PATCHES).join(',')}`);
  const isBase = eff === 'baseline';
  const dir = isBase ? roots.baseline : roots.cosmetic;
  const srv = await serve(isBase ? 'baseline' : 'cosmetic', dir);
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  try {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    await page.addInitScript(([e, b]) => {
      try {
        localStorage.setItem('bb.profile', JSON.stringify({ v: 1, upgradesChosen: true, upgradesEnabled: false }));
        if (!b) localStorage.setItem('bb.settings', JSON.stringify({ v: 1, effects: e }));
      } catch (x) { /* ignore */ }
    }, [isBase ? 'full' : eff, isBase]);
    for (const f of ['tools/sim/browser.js', 'tools/sim/shots-page.js', 'tools/qa/frame-probe-page.js']) await page.addInitScript({ path: path.join(self, f) });
    await page.goto(`http://127.0.0.1:${srv.port}/`);
    await page.waitForFunction(() => window.__bbGame && window.__bbGame.scene.isActive('TitleScene'), null, { timeout: 120000 });
    const res = await page.evaluate((o) => window.__frameProbe.run(o), { seed, mask, frames, warmup, god, bsodGap, ...extra, patchSrc: patches.length ? patches.map((x) => '{ ' + PATCHES[x] + ' }').join('\n') : undefined });
    if (!isBase && res.info.settings && res.info.settings.effects !== eff) errors.push(`effects setting is ${res.info.settings.effects}, wanted ${eff}`);
    return { variant, ...res, errors };
  } finally { await ctx.close().catch(() => {}); }
}

const abConds = val('ab') ? val('ab').split(',') : null;
if (abConds) {
  // Per-effect cost on the cosmetic tree: one page cycles the conditions in short blocks so load drift hits all equally.
  // conditions: full noAtmo noBsodWall noEchoes noShimmer noCrt allOff  (all with sled invulnerable; BSOD wall re-poked into range)
  const browser = await chromium.launch({ executablePath: chrome, args: MODE_ARGS[modes[0]] });
  const res = { tool: 'frame-probe --ab', args: { abConds, frames, warmup, seed, mask, mode: modes[0], block: Number(val('block', 15)) }, loadStart: load(), rounds: [] };
  for (let r = 0; r < rounds; r++) {
    const s = await sample(browser, val('ab-effects', 'full'), { ab: abConds, abBlock: Number(val('block', 15)), god: true });
    if (!res.renderer) res.renderer = s.info.renderer;
    res.rounds.push(Object.fromEntries(Object.entries(s.ab).map(([k, v]) => [k, { total: r3(stats(v.ms)), cpu: r3(stats(v.cpu)) }])));
    res.rounds[r]._errors = s.errors;
    console.log('round', r, abConds.map((c) => `${c} ${s.ab[c] ? stats(s.ab[c].ms).median.toFixed(1) : '-'}/${s.ab[c] ? stats(s.ab[c].cpu).median.toFixed(1) : '-'}`).join('  '));
    (res.pool ||= {}); for (const [k, v] of Object.entries(s.ab)) { (res.pool[k] ||= { ms: [], cpu: [] }); res.pool[k].ms.push(...v.ms); res.pool[k].cpu.push(...v.cpu); }
  }
  res.pooled = Object.fromEntries(Object.entries(res.pool).map(([k, v]) => [k, { total: r3(stats(v.ms)), cpu: r3(stats(v.cpu)) }]));
  delete res.pool; res.loadEnd = load();
  await browser.close();
  for (const s of Object.values(servers)) s.vite.kill();
  const f = val('out'); if (f) { writeFileSync(f, JSON.stringify(res, null, 1)); console.log('wrote', f); }
  const base = res.pooled.full;
  console.log(`\n== per-effect (${modes[0]}, renderer ${res.renderer})\ncond          median   p90  cpu-med   d(median)  d(cpu)  [vs full]`);
  for (const [k, v] of Object.entries(res.pooled)) console.log(`${k.padEnd(12)} ${v.total.median.toFixed(2).padStart(7)} ${v.total.p90.toFixed(2).padStart(6)} ${v.cpu.median.toFixed(2).padStart(7)}   ${((v.total.median / base.total.median - 1) * 100).toFixed(1).padStart(6)}%  ${((v.cpu.median / base.cpu.median - 1) * 100).toFixed(1).padStart(6)}%`);
  console.log(`load avg start: ${res.loadStart} end: ${res.loadEnd}`);
  process.exit(0);
}
const out = { tool: 'tools/qa/frame-probe.mjs', args: { roots, variants, rounds, frames, warmup, seed, mask, god, bsodGap, modes }, loadStart: load(), modes: {} };
for (const mode of modes) {
  let browser;
  try { browser = await chromium.launch({ executablePath: chrome, args: MODE_ARGS[mode] }); } catch (e) { console.error(`mode ${mode}: launch failed: ${e.message.split('\n')[0]}`); out.modes[mode] = { skipped: 'launch failed' }; continue; }
  const M = { samples: [], pooled: {}, perRound: {} };
  out.modes[mode] = M;
  try {
    for (let r = 0; r < rounds; r++) {
      for (const v of variants) {
        const s = await sample(browser, v);
        if (r === 0 && !M.renderer) {
          M.renderer = s.info.renderer;
          if (mode === 'gpu' && /swiftshader|llvmpipe|software/i.test(M.renderer || '')) { M.skipped = `fell back to software renderer: ${M.renderer}`; console.error(M.skipped); break; }
        }
        const rec = { round: r, variant: v, total: r3(stats(s.ms)), cpu: r3(stats(s.cpu)), info: s.info, errors: s.errors, ms: s.ms.map((x) => Math.round(x * 100) / 100), cpuMs: s.cpu.map((x) => Math.round(x * 100) / 100) };
        delete rec.info.settings; // large; effects verified above
        M.samples.push(rec);
        console.log(`[${mode}] r${r} ${v.padEnd(10)} median ${rec.total.median.toFixed(2)} p90 ${rec.total.p90.toFixed(2)} p99 ${rec.total.p99.toFixed(2)} mean ${rec.total.mean.toFixed(2)} cpu-med ${rec.cpu.median.toFixed(2)} crash:${s.info.crashFrames} dist:${s.info.distM}m ${s.errors.length ? 'ERR ' + s.errors[0] : ''}`);
      }
      if (M.skipped) break;
    }
  } finally { await browser.close().catch(() => {}); }
  for (const v of variants) {
    const mine = M.samples.filter((x) => x.variant === v);
    if (!mine.length) continue;
    M.pooled[v] = { total: r3(stats(mine.flatMap((x) => x.ms))), cpu: r3(stats(mine.flatMap((x) => x.cpuMs))), medianOfRoundMedians: Math.round(pct(mine.map((x) => x.total.median), 0.5) * 1000) / 1000, roundMedians: mine.map((x) => x.total.median) };
  }
  const base = M.pooled.baseline || null;
  if (base) for (const v of variants) if (v !== 'baseline' && M.pooled[v]) M.pooled[v].deltaVsBaselinePct = { median: Math.round((M.pooled[v].total.median / base.total.median - 1) * 1000) / 10, mean: Math.round((M.pooled[v].total.mean / base.total.mean - 1) * 1000) / 10, p99: Math.round((M.pooled[v].total.p99 / base.total.p99 - 1) * 1000) / 10 };
}
out.loadEnd = load();
for (const s of Object.values(servers)) s.vite.kill();
if (outFile) { mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true }); writeFileSync(outFile, JSON.stringify(out)); console.log('wrote', outFile); }
for (const [mode, M] of Object.entries(out.modes)) {
  if (M.skipped) { console.log(`\n== ${mode}: SKIPPED (${M.skipped})`); continue; }
  console.log(`\n== ${mode}  renderer: ${M.renderer}\nvariant      median    p90     p99    mean   vsBase(median)  | cpu-only median`);
  for (const [v, p] of Object.entries(M.pooled)) console.log(`${v.padEnd(12)} ${p.total.median.toFixed(2).padStart(7)} ${p.total.p90.toFixed(2).padStart(7)} ${p.total.p99.toFixed(2).padStart(7)} ${p.total.mean.toFixed(2).padStart(7)}   ${(p.deltaVsBaselinePct ? p.deltaVsBaselinePct.median + '%' : '-').padStart(8)}  | ${p.cpu.median.toFixed(2)}`);
}
console.log(`load avg start: ${out.loadStart}  end: ${out.loadEnd}`);
process.exit(0);
