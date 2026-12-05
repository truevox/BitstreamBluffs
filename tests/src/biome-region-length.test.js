/**
 * Package 4b (Marvin): biomes at least 2x as long, arcade bridges 3-4x as long.
 *   - biomes are assigned per BIOME_REGION_M region (not per 500 m sector);
 *   - a bridge is 300 m (run start) -> 440 m (from 5000 m), capped at x1.5, i.e. 300..660 m before chunk snapping;
 *   - the old layout gave a biome at most 500 - 83 = 417 m of its own content, so a biome run must now hold >= 2 x 417 m.
 */
import fs from 'fs';
import {
  BIOME_REGION_M, BASE_REGIONS, ARCADE_BRIDGE_MIN_M, ARCADE_BRIDGE_MAX_M, ARCADE_BRIDGE_CAP_MUL, ARCADE_BRIDGE_RAMP_M,
  arcadeBridgeLengthM, arcadeBridgeCapM, biomeForRegion, regionHasBridge, BASE_BIOME_ID, SECTOR_M,
} from '../../src/systems/TerrainGenerator.js';
import { makeGen, loadContent } from './_helpers.js';

const DEFS = Object.values(loadContent().biomes);
const ALL = DEFS.reduce((m, d) => m | d.bit, 0);
const PPM = 20;
const CHUNKS = 450;
const MIN_BRIDGE_M = 300;
const MAX_BRIDGE_M = ARCADE_BRIDGE_CAP_MUL * ARCADE_BRIDGE_MAX_M;
const MIN_BIOME_M = 2 * 417;

/** Runs of same-biome chunks: {biome|null, startM, endM}; `maxChunkM` = the longest chunk seen (the snapping slack). */
function runs(seed, mask) {
  const g = makeGen(seed, { biomeMask: mask });
  const out = [];
  let maxChunkM = 0;
  const chunks = [];
  for (let i = 0; i < CHUNKS; i++) {
    const c = g.getChunk(i);
    const biome = c.biome || null;
    const startM = c.startX / PPM;
    const endM = c.endX / PPM;
    maxChunkM = Math.max(maxChunkM, endM - startM);
    chunks.push({ biome, startM, endM });
    const last = out[out.length - 1];
    if (last && last.biome === biome) last.endM = endM;
    else out.push({ biome, startM, endM });
  }
  return { runs: out, maxChunkM, chunks };
}

describe('constants', () => {
  it('region and bridge numbers', () => {
    expect(BIOME_REGION_M).toBeGreaterThanOrEqual(1250);
    expect(BASE_REGIONS * BIOME_REGION_M).toBeGreaterThanOrEqual(1000);
    expect(SECTOR_M).toBe(500); // sectors still drive breathers and difficulty
    expect(arcadeBridgeLengthM(0)).toBe(300);
    expect(arcadeBridgeLengthM(ARCADE_BRIDGE_RAMP_M)).toBe(440);
    expect(arcadeBridgeLengthM(ARCADE_BRIDGE_RAMP_M / 2)).toBe(370);
    expect(arcadeBridgeLengthM(1e6)).toBe(440);
    expect(arcadeBridgeCapM(0)).toBe(450);
    expect(arcadeBridgeCapM(1e6)).toBe(660);
    expect(MAX_BRIDGE_M).toBe(660);
    // the longest capped bridge still leaves 2 x 417 m of biome inside one region
    expect(BIOME_REGION_M - MAX_BRIDGE_M).toBeGreaterThanOrEqual(MIN_BIOME_M);
    expect(ARCADE_BRIDGE_MIN_M).toBe(300);
  });

  it('biomeForRegion: region 0 is Debutmont for every mask; mask 0 never leaves it', () => {
    for (const seed of ['a', 'b', 'c']) {
      expect(biomeForRegion(seed, 0, ALL, DEFS)).toBe(BASE_BIOME_ID);
      for (let r = 0; r < 40; r++) {
        expect(biomeForRegion(seed, r, 0, DEFS)).toBe(BASE_BIOME_ID);
        expect(regionHasBridge(seed, r, 0, DEFS)).toBe(false);
      }
    }
  });
});

describe('generated layout', () => {
  const SEEDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];
  const MASKS = [ALL, 2 | 4 | 8, 1 << 10];

  it('mask 0: Debutmont only, no bridge chunk anywhere', () => {
    for (const seed of SEEDS) {
      const { runs: r } = runs(seed, 0);
      expect(r).toHaveLength(1);
      expect(r[0].biome).toBe(BASE_BIOME_ID);
    }
  });

  it('the first 1000 m are Debutmont whatever the mask', () => {
    for (const seed of SEEDS) {
      for (const mask of MASKS) {
        const { chunks } = runs(seed, mask);
        for (const c of chunks) if (c.startM < 1000) expect(c.biome).toBe(BASE_BIOME_ID);
      }
    }
  });

  it('every bridge spans 300-660 m (+- one chunk after snapping)', () => {
    let bridges = 0;
    for (const seed of SEEDS) {
      for (const mask of MASKS) {
        const { runs: r, maxChunkM } = runs(seed, mask);
        for (let i = 0; i < r.length - 1; i++) {
          if (r[i].biome !== null) continue;
          bridges++;
          const len = r[i].endM - r[i].startM;
          expect(len).toBeGreaterThanOrEqual(MIN_BRIDGE_M - maxChunkM);
          expect(len).toBeLessThanOrEqual(MAX_BRIDGE_M + maxChunkM);
        }
      }
    }
    expect(bridges).toBeGreaterThan(30);
  });

  it('every non-Debutmont biome run holds >= 2 x 417 m of biome content (+- one chunk)', () => {
    let seen = 0;
    for (const seed of SEEDS) {
      for (const mask of MASKS) {
        const { runs: r, maxChunkM } = runs(seed, mask);
        for (let i = 0; i < r.length - 1; i++) {
          if (r[i].biome === null || r[i].biome === BASE_BIOME_ID) continue;
          seen++;
          expect(r[i].endM - r[i].startM).toBeGreaterThanOrEqual(MIN_BIOME_M - maxChunkM);
        }
      }
    }
    expect(seen).toBeGreaterThan(30);
  });
});

describe('content sanity', () => {
  it('shots-biomes (seed, sector) pairs still land inside their biome', () => {
    const src = fs.readFileSync('tools/sim/shots-biomes.js', 'utf8');
    const re = /\{ bit: (\d+), id: '([^']+)', seed: '([^']+)', sector: (\d+) \}/g;
    let m;
    let n = 0;
    while ((m = re.exec(src))) {
      n++;
      const g = makeGen(m[3], { biomeMask: Number(m[1]) });
      const x = (Number(m[4]) + 0.6) * SECTOR_M * PPM;
      for (const dx of [-3000, 0, 3000]) expect(g.biomeAtX(x + dx)).toBe(m[2]);
    }
    expect(n).toBeGreaterThanOrEqual(5);
  });
});
