/**
 * Reproducible HTML5 portal build. Ordinary web releases keep their own
 * hosting/PWA behavior; this bundle streams music from the existing HTTPS R2
 * catalog and never copies the ~468 MB of redundant local OGG stem packs.
 */
import { build } from 'vite';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditItchPackage } from './audit-itch-package.mjs';
import { resolvePosthogKey } from '../../src/systems/analytics/config.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = path.resolve(process.argv[2] || path.join(root, 'dist-itch'));
const zip = path.resolve(process.argv[3] || path.join(root, 'bitstream-bluffs-itch-html5.zip'));
if (output === path.resolve(root) || (output.startsWith(path.resolve(root) + path.sep) && output !== path.resolve(root, 'dist-itch'))) throw new Error('Refusing to replace any source directory');
if (zip.startsWith(`${output}${path.sep}`)) throw new Error('ZIP must not be located inside its own build tree');

// The portal bundle is a shipping surface: never include QA/dev tool pages, always hide window.__bbGame (unless ?qa=1),
// and share via copyable codes (the itch iframe address is useless to recipients). vite.config.js reads the env vars when
// build() loads the config; the `define` override below makes the same values explicit and independent of config load order.
if (process.env.BB_INCLUDE_TOOLS === '1') throw new Error('Refusing to build the itch.io package with BB_INCLUDE_TOOLS=1 (QA/dev pages must not ship)');
process.env.BB_HIDE_QA_HOOK = '1';
// Committed public project key unless BB_POSTHOG_KEY overrides it; BB_POSTHOG_KEY=off compiles analytics out.
const posthogKey = resolvePosthogKey(process.env.BB_POSTHOG_KEY);

// Vite's publicDir:false is crucial: copying public/ and removing music later
// still costs build time and risks accidentally packaging original private media.
await build({
  root, base: './', publicDir: false,
  define: {
    __BB_HIDE_QA_HOOK__: 'true',
    __BB_SHARE_MODE__: JSON.stringify('code'),
    __BB_ITCH_PAGE_URL__: JSON.stringify(process.env.BB_ITCH_PAGE_URL || ''),
    __BB_POSTHOG_KEY__: JSON.stringify(posthogKey),
  },
  build: { outDir: output, emptyOutDir: true, sourcemap: false },
});
for (const folder of ['assets', 'icons']) {
  await cp(path.join(root, 'public', folder), path.join(output, folder), { recursive: true });
}
for (const file of ['manifest.webmanifest']) {
  await cp(path.join(root, 'public', file), path.join(output, file));
}
await mkdir(path.join(output, 'music', 'billboard'), { recursive: true });
// Local album-art thumbnails: with these shipped the game never needs the YouTube thumbnail fallback.
await cp(path.join(root, 'public/music/thumbnails'), path.join(output, 'music/thumbnails'), { recursive: true });
await cp(path.join(root, 'public/music/billboard/generic-now-playing.png'), path.join(output, 'music/billboard/generic-now-playing.png'));
await cp(path.join(root, 'public/music/transition-grids.json'), path.join(output, 'music/transition-grids.json'));

// Phaser's BillboardArt preloader expects a local metadata URL. An explicit
// empty catalog prevents both its 404 and a fake local fallback to missing packs.
// The normal 33-song catalog remains remote-first on Cloudflare R2.
await writeFile(path.join(output, 'music/catalog.json'), JSON.stringify({ format: 'bitstream-music-catalog-v1', tracks: [] }));

// Vite rewrites JS entry chunks for base:'./', but public-relative links that
// are not imported by Vite remain root-absolute. itch.io uses a subdirectory.
const htmlPath = path.join(output, 'index.html');
const original = await readFile(htmlPath, 'utf8');
const portable = original.replace('href="/manifest.webmanifest"', 'href="./manifest.webmanifest"')
  .replace('href="/icons/apple-touch-icon.png"', 'href="./icons/apple-touch-icon.png"');
if (portable === original || portable.includes('href="/manifest.webmanifest"') || portable.includes('href="/icons/apple-touch-icon.png"')) throw new Error('Unexpected HTML path format');
await writeFile(htmlPath, portable);

execFileSync(process.execPath, [fileURLToPath(new URL('../verify-no-production-sourcemaps.mjs', import.meta.url)), output], { stdio: 'inherit' });
const report = auditItchPackage(output);
if (!report.ok) throw new Error(`Invalid itch.io package: ${report.failures.join('; ')}`);

// Python stdlib ZIP is available on the Linux build machine; no npm archiver dependency.
execFileSync('python3', [fileURLToPath(new URL('./make-itch-zip.py', import.meta.url)), output, zip], { stdio: 'inherit' });
console.log('PASS_ITCH_HTML5_PACKAGE', JSON.stringify({ output, zip, ...report }));
