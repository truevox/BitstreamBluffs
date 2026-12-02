#!/usr/bin/env node
/**
 * Per-biome crash exposure from the real headless sim (LOCAL QA ONLY, not a fairness verdict).
 *
 *   node tools/sim/biome-crash-rates.mjs --seeds 24 --policy hop --maxM 4000 [--biomes pyramid-peak,vertigo-vents]
 *          [--workers 4] [--out FILE] [--from FILE]
 *
 * For each biome it runs `tools/sim/run.mjs` at mask = that biome's bit (Debutmont = mask 0), then charges every metre
 * ridden and every crash to the biome the GENERATOR says that x belongs to (`TerrainGenerator.biomeAtX`, the same
 * answer the terrain uses; arcade bridges are reported as `arcade`). Output: crashes per km per biome, with causes, so
 * a biome's danger is compared on its own ground rather than diluted by the Debutmont and bridge stretches of its run.
 * `--from FILE` re-reports a previous `--out` without re-running the sim.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TerrainGenerator } from '../../src/systems/TerrainGenerator.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i];
  if (k.startsWith('--')) args[k.slice(2)] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true;
}
const readDir = (sub) => readdirSync(path.join(root, 'src/data', sub)).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(readFileSync(path.join(root, 'src/data', sub, f), 'utf8')));
const byId = (a) => Object.fromEntries(a.map((d) => [d.id, d]));
const content = { chunks: readDir('chunks'), hazards: byId(readDir('hazards')), powerups: byId(readDir('powerups')), terrainMods: byId(readDir('terrainMods')), biomes: readDir('biomes') };
const PPM = 20;
const STEP_M = 5;

function genFor(seed, mask) {
  return new TerrainGenerator({
    seed: String(seed), chunkDefs: content.chunks, hazardDefs: content.hazards, powerupDefs: content.powerups,
    modDefs: content.terrainMods, biomeDefs: content.biomes, biomeMask: mask >>> 0,
  });
}

function attribute(runs, mask) {
  const acc = {};
  const slot = (id) => (acc[id] ||= { km: 0, crashes: 0, causes: {} });
  for (const r of runs) {
    const gen = genFor(r.seed, mask);
    const tag = (m) => gen.biomeAtX(m * PPM) || 'arcade';
    for (let m = 0; m < r.distM; m += STEP_M) slot(tag(m)).km += Math.min(STEP_M, r.distM - m) / 1000;
    if (r.crash) {
      const s = slot(tag(r.crash.distM));
      s.crashes++;
      s.causes[r.crash.cause] = (s.causes[r.crash.cause] || 0) + 1;
    }
  }
  return acc;
}

let report;
if (args.from) {
  report = JSON.parse(readFileSync(args.from, 'utf8'));
} else {
  const wanted = args.biomes ? String(args.biomes).split(',') : content.biomes.map((b) => b.id);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'bb-biome-crash-'));
  report = { settings: { seeds: args.seeds || 24, policy: args.policy || 'hop', maxM: args.maxM || 4000 }, biomes: {} };
  for (const id of wanted) {
    const b = content.biomes.find((d) => d.id === id);
    if (!b) throw new Error(`unknown biome ${id}`);
    const mask = b.bit === 1 ? 0 : b.bit;
    const out = path.join(tmp, `${id}.json`);
    const cli = ['tools/sim/run.mjs', '--seeds', String(report.settings.seeds), '--policy', report.settings.policy,
      '--maxM', String(report.settings.maxM), '--maxSec', String(args.maxSec || 300), '--biomeMask', String(mask),
      '--workers', String(args.workers || 4), '--quiet', '--out', out];
    const env = { ...process.env, CHROMIUM_EXECUTABLE: process.env.CHROMIUM_EXECUTABLE || '/opt/pw-browsers/chromium' };
    let res = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      res = spawnSync(process.execPath, cli, { cwd: root, env, stdio: ['ignore', 'inherit', 'inherit'] });
      if (res.status === 0) break;
      console.error(`[biome-crash-rates] sim attempt ${attempt} failed for ${id}`);
    }
    if (res.status !== 0) { console.error(`[biome-crash-rates] SKIPPED ${id}: sim failed 3 times`); continue; }
    const runs = JSON.parse(readFileSync(out, 'utf8')).results.map((r) => ({ seed: r.seed, distM: r.distM, crash: r.crash ? { distM: r.crash.distM, cause: r.crash.cause } : null }));
    report.biomes[id] = { mask, runs, own: attribute(runs, mask)[id] || { km: 0, crashes: 0, causes: {} } };
  }
}

const rows = Object.entries(report.biomes).map(([id, r]) => {
  const o = r.own;
  return { id, km: o.km, crashes: o.crashes, perKm: o.km ? o.crashes / o.km : 0, causes: o.causes };
});
// Crashes the GROUND itself caused (not hazards or the BSOD wall): bad landings, head/torso into terrain, chasm falls.
// Hazard deaths dominate a hop bot's runs and are noise for a terrain-shape comparison; these are the signal.
const TERRAIN_CAUSES = ['badLanding', 'terrain', 'chasm'];
for (const r of rows) r.terrainPerKm = r.km ? TERRAIN_CAUSES.reduce((a, c) => a + (r.causes[c] || 0), 0) / r.km : 0;
const base = rows.find((r) => r.id === 'debutmont');
console.log('biome                    km-in-biome  crashes  crash/km  vs-debutmont  terrain/km  causes');
for (const r of rows) {
  const rel = base && base.perKm ? `${(((r.perKm / base.perKm) - 1) * 100).toFixed(0)}%` : '-';
  console.log(`${r.id.padEnd(24)} ${r.km.toFixed(2).padStart(11)} ${String(r.crashes).padStart(8)} ${r.perKm.toFixed(3).padStart(9)} ${rel.padStart(13)} ${r.terrainPerKm.toFixed(3).padStart(11)}  ${JSON.stringify(r.causes)}`);
}
if (args.out) { writeFileSync(args.out, JSON.stringify(report, null, 1)); console.log('wrote', args.out); }
