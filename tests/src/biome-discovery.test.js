/**
 * Marvin decision 3 (audit ACH-3 / ACH-6): a biome is ENCOUNTERED when the sled actually reaches one of its
 * regions (package 4b: BIOME_REGION_M metres, was 500 m sectors), and COMPLETED when the sled rides one of its regions from start to end without its run-ending
 * crash inside it. Pure detection lives in src/systems/BiomeDiscovery.js; these tests pin it against the
 * real generator's `biomeForRegion`, so detection and the drawn terrain can never disagree. Debutmont is the base
 * biome (#65): encountered from region 0 at any mask; arcade bridges are never recorded.
 */
import fs from 'fs';
import path from 'path';
import {
  BIOME_IDS, sectorOfX, detectBiomeVisits, sanitizeBiomeProgress, mergeBiomeVisits,
} from '../../src/systems/BiomeDiscovery.js';
import { biomeForRegion, regionHasBridge, BASE_BIOME_ID, SECTOR_M, BIOME_REGION_M, BASE_REGIONS } from '../../src/systems/TerrainGenerator.js';
import { loadContent, makeGen } from './_helpers.js';

const CONTENT = loadContent();
const DEFS = Object.values(CONTENT.biomes);
const PPM = 20;
const SECTOR_PX = SECTOR_M * PPM;
const REGION_PX = BIOME_REGION_M * PPM;
const LEVELS = JSON.parse(fs.readFileSync(path.resolve('src/data/progression/levels.json'), 'utf8'));

/** First seed whose 0-based biome region 1 (the first non-base region) is `id` at mask `bit`, searched deterministically. */
function seedWithRegion1(id, bit, region = BASE_REGIONS) {
  for (let i = 0; i < 500; i++) {
    const seed = `d3-${id}-${i}`;
    if (biomeForRegion(seed, region, bit, DEFS) === id) return seed;
  }
  throw new Error(`no seed puts ${id} at region ${region}`);
}

describe('BIOME_IDS: the known biome id list', () => {
  test('is exactly the shipped biome JSON ids, in the level table biomeOrder', () => {
    const shipped = fs.readdirSync(path.resolve('src/data/biomes')).filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(fs.readFileSync(path.resolve('src/data/biomes', f), 'utf8')).id).sort();
    expect([...BIOME_IDS].sort()).toEqual(shipped);
    expect([...BIOME_IDS]).toEqual(LEVELS.biomeOrder);
  });
});

describe('sectorOfX: the same 0-based sector rule as TerrainGenerator._sectorOf', () => {
  test('boundaries at every SECTOR_M metres', () => {
    expect(sectorOfX(0, PPM)).toBe(0);
    expect(sectorOfX(SECTOR_PX - 1, PPM)).toBe(0);
    expect(sectorOfX(SECTOR_PX, PPM)).toBe(1);
    expect(sectorOfX(2 * SECTOR_PX + 5, PPM)).toBe(2);
  });
});

/** detectBiomeVisits fed by a real generator's own answer, as RunScene feeds it. */
function detect(seed, mask, o) {
  const gen = makeGen(seed, { biomeMask: mask });
  return detectBiomeVisits({ biomeAt: (x) => gen.biomeAtX(x), pxPerMeter: PPM, ...o });
}

describe('detectBiomeVisits', () => {
  // Region 0 is Debutmont (the home biome), region 1 is Crystal Cavern, so a bridge opens region 1 (#65, package 4b).
  const seed = seedWithRegion1('crystal-cavern', 16);
  const MASK = 16;
  const HOME = BASE_BIOME_ID;
  const run = (o) => detect(o.seed || seed, o.biomeMask === undefined ? MASK : o.biomeMask, o);

  test('the home biome is encountered from sector 0, even at mask 0 (arcade is never recorded)', () => {
    const v0 = run({ biomeMask: 0, furthestX: 10, crashX: 10 });
    expect(v0).toEqual({ encountered: [HOME], completed: [] });
    const v1 = run({ biomeMask: 0, furthestX: 14 * REGION_PX, crashX: 14 * REGION_PX });
    expect(v1).toEqual({ encountered: [HOME], completed: [HOME] });
  });

  test('a run that never reaches region 1 encounters only the home biome', () => {
    // package 4b: region 0 is the only region the sled has ridden, and it is the last one, so nothing is completed yet
    // (the old 500 m layout completed Debutmont here because sector 0 had been crossed)
    const v = run({ furthestX: REGION_PX - 1, crashX: REGION_PX - 1 });
    expect(v).toEqual({ encountered: [HOME], completed: [] });
    // one step into region 1 (still the bridge): region 0 is now crossed, so Debutmont completes
    expect(run({ furthestX: REGION_PX + 10, crashX: REGION_PX + 10 })).toEqual({ encountered: [HOME], completed: [HOME] });
  });

  test('still inside the arcade bridge that opens the biome region: the biome is not encountered yet', () => {
    expect(regionHasBridge(seed, 1, 16, DEFS)).toBe(true);
    const gen = makeGen(seed, { biomeMask: MASK });
    // The generator's own bridge edge: the first chunk of region 1 that is the biome.
    let edge = REGION_PX;
    while (gen.biomeAtX(edge) !== 'crystal-cavern') edge += 16;
    expect(gen.biomeAtX(edge - 1)).toBeNull();
    expect(run({ furthestX: REGION_PX + 10, crashX: REGION_PX + 10 }).encountered).toEqual([HOME]);
    expect(run({ furthestX: edge - 1, crashX: edge - 1 }).encountered).toEqual([HOME]);
    expect(run({ furthestX: edge, crashX: edge }).encountered).toEqual([HOME, 'crystal-cavern']);
  });

  test('discovery matches gen.biomeAtX at every bridge edge: never credits a biome not yet reached, never misses one reached', () => {
    // Independent of the probe rule: sample the generator every 5 m up to x and union the answers.
    const sampled = (gen, x) => {
      const ids = new Set();
      for (let px = 0; px <= x; px += 100) { const id = gen.biomeAtX(px); if (id) ids.add(id); }
      const last = gen.biomeAtX(x);
      if (last) ids.add(last);
      return ids;
    };
    let edges = 0;
    for (const sd of ['edge-a', 'edge-b', 'edge-c', 'edge-d']) {
      const mask = 0x7ff;
      const gen = makeGen(sd, { biomeMask: mask });
      for (let s = 1; s < 14; s++) {
        if (!regionHasBridge(sd, s, mask, DEFS)) continue;
        const want = biomeForRegion(sd, s, mask, DEFS);
        let edge = s * REGION_PX;
        while (gen.biomeAtX(edge) !== want) edge += 16;
        for (const x of [edge - 1, edge]) {
          const v = detect(sd, mask, { furthestX: x, crashX: x });
          expect(new Set(v.encountered)).toEqual(sampled(gen, x));
        }
        expect(new Set(detect(sd, mask, { furthestX: edge - 1 }).encountered).has(want)).toBe(
          sampled(gen, edge - 1).has(want),
        );
        edges++;
      }
    }
    expect(edges).toBeGreaterThan(20);
  });

  test('past the bridge the biome is encountered; crashing inside it does not complete it', () => {
    const x = REGION_PX + REGION_PX / 2;
    const v = run({ furthestX: x, crashX: x });
    expect(v).toEqual({ encountered: [HOME, 'crystal-cavern'], completed: [HOME] });
  });

  test('riding the whole region through to its end completes it', () => {
    const x = 2 * REGION_PX + 10;
    const v = run({ furthestX: x, crashX: x });
    expect(v.encountered).toContain('crystal-cavern');
    expect(v.completed).toContain('crystal-cavern');
  });

  test('a run-ending crash back inside an earlier biome region voids that region (respawned behind)', () => {
    // The sled reached region 2 before, but its fatal crash is in region 1.
    const v = run({ furthestX: 2 * REGION_PX + 10, crashX: REGION_PX + 50 });
    expect(v.encountered).toContain('crystal-cavern');
    expect(v.completed).not.toContain('crystal-cavern');
  });

  test('every region up to the furthest x is checked, matching biomeForRegion one by one', () => {
    const seed2 = 'd3-scan';
    const mask = 1 | 2 | 4 | 8;
    const furthestX = 12 * REGION_PX + REGION_PX / 2; // past any bridge into region 12
    const v = detect(seed2, mask, { furthestX, crashX: furthestX });
    const enc = new Set();
    const comp = new Set();
    for (let s = 0; s <= 12; s++) {
      const id = biomeForRegion(seed2, s, mask, DEFS);
      enc.add(id); if (s < 12) comp.add(id);
    }
    expect(new Set(v.encountered)).toEqual(enc);
    expect(new Set(v.completed)).toEqual(comp);
    expect(enc.size).toBeGreaterThan(1); // the scan is not vacuous
  });

  test('arcade (null) is never recorded, whatever the mask or distance', () => {
    for (const mask of [0, 2, 0x7ff]) {
      const v = detect('d3-arcade', mask, { furthestX: 20 * REGION_PX, crashX: 20 * REGION_PX });
      for (const id of [...v.encountered, ...v.completed]) expect(BIOME_IDS).toContain(id);
    }
  });

  test('output is in canonical BIOME_IDS order, deduplicated', () => {
    const v = detect('d3-order', 0x7ff, { furthestX: 20 * REGION_PX, crashX: 20 * REGION_PX });
    const order = (list) => list.map((id) => BIOME_IDS.indexOf(id));
    expect(order(v.encountered)).toEqual([...order(v.encountered)].sort((a, b) => a - b));
    expect(new Set(v.encountered).size).toBe(v.encountered.length);
    expect(v.completed.every((id) => v.encountered.includes(id))).toBe(true);
  });

  test('junk input degrades to empty rather than throwing', () => {
    expect(detectBiomeVisits()).toEqual({ encountered: [], completed: [] });
    expect(detectBiomeVisits({ biomeAt: () => 'debutmont', furthestX: NaN })).toEqual({ encountered: [], completed: [] });
    expect(detectBiomeVisits({ furthestX: 100 })).toEqual({ encountered: [], completed: [] }); // no terrain answer
  });
});

describe('sanitizeBiomeProgress / mergeBiomeVisits', () => {
  test('keeps only known ids, dedupes, canonical order, completed is a subset of encountered', () => {
    const p = sanitizeBiomeProgress({ encountered: ['pyramid-peak', 'nope', 'debutmont', 'debutmont', 7], completed: ['vertigo-vents', 'bogus'] });
    expect(p).toEqual({ encountered: ['debutmont', 'pyramid-peak', 'vertigo-vents'], completed: ['vertigo-vents'] });
  });

  test('anything that is not an object reads as empty sets', () => {
    for (const raw of [undefined, null, 'x', 3, []]) expect(sanitizeBiomeProgress(raw)).toEqual({ encountered: [], completed: [] });
  });

  test('merge is a union and never removes what was already recorded', () => {
    const a = { encountered: ['debutmont'], completed: ['debutmont'] };
    const m = mergeBiomeVisits(a, { encountered: ['pyramid-peak'], completed: [] });
    expect(m).toEqual({ encountered: ['debutmont', 'pyramid-peak'], completed: ['debutmont'] });
    expect(a).toEqual({ encountered: ['debutmont'], completed: ['debutmont'] }); // input untouched
  });
});
