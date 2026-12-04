import { fileURLToPath, URL } from 'node:url';
// Vite configuration for Bitstream Bluffs Phaser project
// See common-issues.md and llm-notes.md for any Vite/Phaser integration gotchas.
import { defineConfig } from 'vite';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { resolvePosthogKey } from './src/systems/analytics/config.js';

// Developer/QA surfaces (BSOD QA page, run-strip, the 5 MB music-review tree and release-qa.json) are NOT part of
// the default production build. Marvin keeps them on the dev server; CI jobs that load them from dist build with
// BB_INCLUDE_TOOLS=1. BB_HIDE_QA_HOOK=1 hides window.__bbGame unless ?qa=1; today only the itch.io package build
// (tools/platform/build-itch-html5.mjs) sets it. Netlify/Pages builds do NOT set it unless their build env does.
const INCLUDE_TOOLS = process.env.BB_INCLUDE_TOOLS === '1';
const HIDE_QA_HOOK = process.env.BB_HIDE_QA_HOOK === '1';
const rel = (p) => fileURLToPath(new URL(p, import.meta.url));
// The Museum of Bad Physics is a public, player-facing page (reached from the Title's MORE menu), so it always ships.
const TOOL_INPUTS = INCLUDE_TOOLS
  ? { museum: rel('./tools/museum-of-bad-physics.html'), bsodQa: rel('./bsod-qa.html'), runStrip: rel('./tools/downhill-run-strip.html') }
  : { museum: rel('./tools/museum-of-bad-physics.html') };
/** public/ is copied wholesale; drop the dev-only review assets from a default production dist. */
const pruneDevPublicAssets = () => {
  let outDir = resolve('dist');
  return {
    name: 'bb-prune-dev-public-assets',
    apply: 'build',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    async closeBundle() {
      if (INCLUDE_TOOLS) return;
      for (const f of ['music-review', 'music/release-qa.json']) await rm(resolve(outDir, f), { recursive: true, force: true });
    },
  };
};

export default defineConfig({
  root: '.',
  plugins: [pruneDevPublicAssets()],
  define: {
    __BB_HIDE_QA_HOOK__: JSON.stringify(HIDE_QA_HOOK),
    // 'url' = clickable share links (web); 'code' = copyable text + paste code (itch iframe). See src/platform/shareMode.js.
    __BB_SHARE_MODE__: '"url"',
    __BB_ITCH_PAGE_URL__: '""',
    // Consumed by the analytics layer; empty means disabled.
    __BB_POSTHOG_KEY__: JSON.stringify(resolvePosthogKey(process.env.BB_POSTHOG_KEY)),
  },
  publicDir: 'public', // Use 'public' for static assets
  // The exact-build savestate schema uses semantic JS class identities.
  // Esbuild's default production renaming turns PowerUp into e.g. Gm and
  // makes canonical entity admission fail even for genuine stock gameplay.
  // Preserve constructor.name for both capture and isolated fresh restore.
  esbuild: {keepNames:true},
  build: {
    // Honest budget: the Phaser engine ships as its own vendor chunk (it changes far less often than game code, so it stays
    // cached across deploys); the app chunk plus lazy chunks are what we police. See P11 numbers in the release notes.
    chunkSizeWarningLimit: 1600,
    outDir: 'dist',
    emptyOutDir: true,
    // Production source maps embed the original source text; never publish them.
    sourcemap: false,
    rollupOptions: {
      output: {
        // Keep the historical `assets/main-<hash>.js` entry name (PWA update tools match it); tool pages keep their own names.
        entryFileNames: (c) => (c.name === 'game' ? 'assets/main-[hash].js' : 'assets/[name]-[hash].js'),
        manualChunks(id) { if (id.includes('/node_modules/phaser/')) return 'phaser'; },
      },
      input: { game: rel('./index.html'), ...TOOL_INPUTS },
    },
  },
  server: {
    // Opens the game when YOU start the dev server in a terminal; scripted / agent / CI runs (no TTY) never pop a browser tab.
    open: process.stdout.isTTY ? '/index.html' : false,
    port: 5173,
  },
  resolve: {
    alias: {
      phaser: 'phaser', // Vite will resolve 'phaser' from node_modules
    },
  },
});
