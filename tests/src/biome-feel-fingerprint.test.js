/**
 * BIOME FEEL FINGERPRINT — every biome must RIDE differently, not just look different.
 *
 * Owner ask (Marvin, 2026-12-01): "each biome should have a distinct slope-FEEL (cliffs, dips, steepness, jumps, odd
 * features)". Palette and backdrop are not evidence of that; geometry is. This test builds the real generator per biome
 * (mask = Debutmont + that biome only), collects the chunks the generator says belong to the biome, and measures the
 * shape a rider actually meets: steepness, roughness, flats, steep runs, launches and airtime.
 *
 * Acceptance (locked by the foreman; tune CONTENT to pass it, never loosen these numbers):
 *   - every pair of biomes differs by >= MIN_REL on at least MIN_DIFFERING metrics;
 *   - every biome still obeys the generator's hard ceilings (no segment steeper than TERRAIN.maxSlopeDeg either way (the post-swell absolute;
 *     the <= 46 deg per-biome profile clamp is unit-tested at the generator),
 *     and no kink sharper than the 17 deg noise turn limit plus the MAX_TURN_DEG a dewSwell may add (micro-swell.test.js)));
 *   - Debutmont is the frozen baseline (its geometry is pinned separately by terrain-golden-mask0).
 */
import { makeGen, readDir, segAngle, inGap } from './_helpers.js';
import { TERRAIN } from '../../src/constants.js';
import { MAX_TURN_DEG } from '../../src/systems/TerrainGenerator.js';

const MIN_REL = 0.2;
const MIN_DIFFERING = 2;
const TARGET_SEGMENTS = 6000;
const MAX_CHUNKS_PER_SEED = 260;
const SEEDS = ['feel-a', 'feel-b', 'feel-c', 'feel-d', 'feel-e', 'feel-f'];
const PPM = 20;

const biomes = readDir('biomes');
const DEBUT = biomes.find((b) => b.bit === 1);

function collect(biome) {
  const angles = [];
  let lengthPx = 0;
  let launches = 0;
  let airSum = 0;
  let maxDrop = 0;
  let maxKink = 0;
  for (const seed of SEEDS) {
    const mask = biome.bit === 1 ? 0 : biome.bit;
    const gen = makeGen(seed, { biomeMask: mask });
    for (let i = 1; i < MAX_CHUNKS_PER_SEED && angles.length < TARGET_SEGMENTS; i++) {
      const c = gen.getChunk(i);
      if (c.biome !== biome.id || c.kind === 'bridge') continue;
      const p = c.points;
      let run = 0;
      let prev = null;
      for (let k = 0; k < p.length - 1; k++) {
        if (inGap(c, k)) { prev = null; continue; }
        const a = segAngle(p, k);
        if (prev !== null) maxKink = Math.max(maxKink, Math.abs(a - prev));
        prev = a;
        angles.push(a);
        run = a > 25 ? run + (p[k + 1].y - p[k].y) : 0;
        if (run > maxDrop) maxDrop = run;
      }
      lengthPx += c.endX - c.startX;
      for (const l of c.launches) { launches++; airSum += l.airS; }
    }
    if (angles.length >= TARGET_SEGMENTS) break;
  }
  return { angles, lengthPx, launches, airSum, maxDrop, maxKink };
}

function metrics(s) {
  const n = s.angles.length;
  const mean = s.angles.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(s.angles.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  let rough = 0;
  for (let i = 1; i < n; i++) rough += Math.abs(s.angles[i] - s.angles[i - 1]);
  return {
    meanSlope: mean,
    slopeSd: sd,
    roughness: rough / (n - 1),
    flatFrac: s.angles.filter((a) => a < 6).length / n,
    steepFrac: s.angles.filter((a) => a > 30).length / n,
    launchesPerKm: s.launches / (s.lengthPx / PPM / 1000),
    meanAirS: s.launches ? s.airSum / s.launches : 0,
    maxDropPx: s.maxDrop,
  };
}

/** Floors so near-zero metrics (e.g. steepFrac 0.001 vs 0.002) never count as "different". */
const FLOOR = { meanSlope: 2, slopeSd: 1.5, roughness: 0.3, flatFrac: 0.03, steepFrac: 0.03, launchesPerKm: 1, meanAirS: 0.1, maxDropPx: 30 };

function differing(a, b) {
  const out = [];
  for (const k of Object.keys(FLOOR)) {
    const d = Math.abs(a[k] - b[k]);
    if (d < FLOOR[k]) continue;
    if (d / Math.max(Math.abs(a[k]), Math.abs(b[k]), 1e-9) >= MIN_REL) out.push(k);
  }
  return out;
}

const table = {};
const samples = {};

beforeAll(() => {
  for (const b of biomes) {
    samples[b.id] = collect(b);
    table[b.id] = metrics(samples[b.id]);
  }
  // Printed so a tuning pass can see where each biome sits.
  // eslint-disable-next-line no-console
  console.log('biome feel fingerprint\n' + Object.entries(table).map(([id, m]) =>
    `${id.padEnd(24)} ${Object.entries(m).map(([k, v]) => `${k}=${v.toFixed(2)}`).join(' ')}`).join('\n'));
}, 120000);

describe('biome feel fingerprint', () => {
  test('every biome yields enough terrain to measure', () => {
    for (const b of biomes) expect([b.id, samples[b.id].angles.length >= 1500]).toEqual([b.id, true]);
  });

  test('Debutmont exists and is the base biome', () => {
    expect(DEBUT && DEBUT.id).toBe('debutmont');
  });

  test('no biome breaks the hard slope ceilings', () => {
    for (const b of biomes) {
      const s = samples[b.id].angles;
      expect([b.id, Math.max(...s) < TERRAIN.maxSlopeDeg]).toEqual([b.id, true]);
      expect([b.id, Math.min(...s) > -TERRAIN.maxSlopeDeg]).toEqual([b.id, true]);
      expect([b.id, samples[b.id].maxKink <= 17.01 + MAX_TURN_DEG]).toEqual([b.id, true]);
    }
  });

  test(`every pair of biomes differs by >= ${MIN_REL * 100}% on >= ${MIN_DIFFERING} feel metrics`, () => {
    const same = [];
    for (let i = 0; i < biomes.length; i++) {
      for (let j = i + 1; j < biomes.length; j++) {
        const d = differing(table[biomes[i].id], table[biomes[j].id]);
        if (d.length < MIN_DIFFERING) same.push(`${biomes[i].id} ~ ${biomes[j].id} [${d.join(',')}]`);
      }
    }
    expect(same).toEqual([]);
  });
});
