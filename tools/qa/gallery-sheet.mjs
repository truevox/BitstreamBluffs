#!/usr/bin/env node
/**
 * Side-by-side contact sheet for two gallery dirs made by tools/qa/gallery.mjs.
 *   node tools/qa/gallery-sheet.mjs <beforeDir> <afterDir> [out.html]
 * One row per shot name found in either dir (before | after), names as captions, a flag when the PNG bytes are identical,
 * and any manifest errors. Plain HTML with absolute file:// image refs. Default output: <afterDir>/sheet.html.
 */
import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [bArg, aArg, outArg] = process.argv.slice(2);
if (!bArg || !aArg) { console.error('usage: gallery-sheet.mjs <beforeDir> <afterDir> [out.html]'); process.exit(2); }
const bDir = path.resolve(bArg); const aDir = path.resolve(aArg);
const out = path.resolve(outArg || path.join(aDir, 'sheet.html'));
const pngs = (d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)) : []);
const names = [...new Set([...pngs(bDir), ...pngs(aDir)])].sort();
const man = (d) => { try { return Object.fromEntries(JSON.parse(readFileSync(path.join(d, 'manifest.json'), 'utf8')).shots.map((s) => [s.name, s])); } catch (e) { return {}; } };
const mb = man(bDir); const ma = man(aDir);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const same = (n) => { try { return Buffer.compare(readFileSync(path.join(bDir, n + '.png')), readFileSync(path.join(aDir, n + '.png'))) === 0; } catch (e) { return false; } };
const cell = (d, n, m) => {
  const f = path.join(d, n + '.png');
  const errs = (m[n] && m[n].errors && m[n].errors.length) ? `<div class="err">${esc(m[n].errors.length)} page error(s): ${esc(m[n].errors[0])}</div>` : '';
  const fail = m[n] && m[n].error ? `<div class="err">FAILED: ${esc(m[n].error)}</div>` : '';
  return existsSync(f) ? `<a href="${pathToFileURL(f).href}"><img loading="lazy" src="${pathToFileURL(f).href}"></a>${errs}${fail}` : `<div class="miss">missing</div>${fail}`;
};
const rows = names.map((n) => {
  const s = existsSync(path.join(bDir, n + '.png')) && existsSync(path.join(aDir, n + '.png')) ? (same(n) ? '<span class="same">identical</span>' : '<span class="diff">changed</span>') : '';
  return `<section><h2>${esc(n)} ${s}</h2><div class="pair"><figure><figcaption>before</figcaption>${cell(bDir, n, mb)}</figure><figure><figcaption>after</figcaption>${cell(aDir, n, ma)}</figure></div></section>`;
}).join('\n');
writeFileSync(out, `<!doctype html><html><head><meta charset="utf-8"><title>Gallery before / after</title><style>
body{background:#111;color:#ddd;font:14px system-ui,sans-serif;margin:16px}h1{font-size:18px}h2{font-size:15px;margin:18px 0 6px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}figure{margin:0}figcaption{color:#8ab;font-size:12px;margin-bottom:2px}
img{width:100%;height:auto;image-rendering:pixelated;border:1px solid #333;background:#000}
.same{color:#7c7;font-weight:normal}.diff{color:#fb4;font-weight:normal}.err,.miss{color:#f66;font-size:12px;padding:8px;border:1px dashed #633}
</style></head><body><h1>Gallery: before ${esc(bDir)} | after ${esc(aDir)}</h1>
${rows}</body></html>`);
console.log(`wrote ${out} (${names.length} shots, ${names.filter(same).length} byte-identical)`);
