#!/usr/bin/env node
/**
 * Crash-hazard density per biome, straight from the generator (deterministic, no sim noise). LOCAL QA ONLY.
 *
 *   node tools/sim/biome-hazard-density.mjs [repoRoot]      (default: the current directory)
 *
 * For each biome: build the real generator at mask = that biome's bit (Debutmont = mask 0) on 8 fixed seeds, take the
 * chunks the generator assigns to that biome, and report hazards per km. Prints JSON. Pass another checkout's root to
 * compare before/after a content change (each root uses its own src/data and generator).
 */
import path from 'node:path';
const root = path.resolve(process.argv[2] || process.cwd());
const { makeGen, readDir, loadContent } = await import(path.join(root, 'tests/src/_helpers.js'));
const c = loadContent();
const isCrash = (h) => { const d = c.hazards[h.defId || h.id || h.type]; return !d || !d.effect || d.effect === 'crash' || (d.onHit && d.onHit.kind === 'crash'); };
const out = {};
for (const b of readDir('biomes')) {
  let km = 0, haz = 0, crash = 0;
  for (const seed of ['hz-a','hz-b','hz-c','hz-d','hz-e','hz-f','hz-g','hz-h']) {
    const g = makeGen(seed, { biomeMask: b.bit === 1 ? 0 : b.bit });
    for (let i = 1; i < 320; i++) { const ch = g.getChunk(i); if (ch.biome !== b.id) continue; km += (ch.endX - ch.startX) / 20000; haz += ch.hazards.length; }
  }
  out[b.id] = { km: +km.toFixed(1), hazPerKm: +(haz / km).toFixed(2) };
}
console.log(JSON.stringify(out));
