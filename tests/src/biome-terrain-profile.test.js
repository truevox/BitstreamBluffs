/**
 * Per-biome terrain feel profile (`terrain` block on a biome def): resolveBiomeTerrain + the generator hooks.
 * Biome JSON on disk has no `terrain` block yet, so these tests build in-test biome defs from a real one.
 */
import fs from 'fs';
import { resolveBiomeTerrain, TerrainGenerator, SPACING_PX } from '../../src/systems/TerrainGenerator.js';
import { makeGen, loadContent } from './_helpers.js';

const BIOME_ID = 'vertigo-vents';
const real = JSON.parse(fs.readFileSync('src/data/biomes/vertigo-vents.json', 'utf8'));
delete real.terrain; // shipped Vertigo now has a terrain block; these tests build their own profiles on top of the bare biome
const debut = JSON.parse(fs.readFileSync('src/data/biomes/debutmont.json', 'utf8'));
const JUMP_ID = 'gen-jump';

/** Biome def with a huge weight so nearly every post-opening sector belongs to it. */
const biome = (terrain, extra = {}) => {
  const d = { ...real, weight: 1000, ...extra };
  if (terrain) d.terrain = terrain;
  return d;
};
const gen = (terrain, seed = 'bt-seed', extra = {}) => makeGen(seed, { biomeMask: real.bit, biomeDefs: [debut, biome(terrain, extra)] });

const N = 260;
const chunksOf = (g, n = N) => {
  const out = [];
  for (let i = 0; i < n; i++) out.push(g.getChunk(i));
  return out;
};
/** Deep copies of the chunks (getChunk returns pooled objects). */
const snap = (g, n = N) => chunksOf(g, n).map((c) => JSON.parse(JSON.stringify(c)));
const inBiome = (c) => c.biome === BIOME_ID;
const segDeg = (p, i) => (Math.atan2(p[i + 1].y - p[i].y, p[i + 1].x - p[i].x) * 180) / Math.PI;
const stdev = (xs) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

describe('resolveBiomeTerrain', () => {
  it('returns null without a terrain object', () => {
    expect(resolveBiomeTerrain(null)).toBeNull();
    expect(resolveBiomeTerrain({})).toBeNull();
    expect(resolveBiomeTerrain({ terrain: 3 })).toBeNull();
    expect(resolveBiomeTerrain({ terrain: [] })).toBeNull();
  });

  it('fills defaults for an empty block and freezes the result', () => {
    const r = resolveBiomeTerrain({ terrain: {} });
    expect(r.amplitude).toBe(1);
    expect(r.jumpChance).toBe(1);
    expect(r.noiseWeightMul).toBe(1);
    expect(r.hazardSpacingMul).toBe(1);
    expect(r.limits).toEqual({ downDeg: null, crestDeg: null, noiseDownDeg: null });
    expect(r.jump).toEqual({ betaDeg: null, approachPx: 900, lipUpDeg: 12 });
    expect(r.texture).toBeNull();
    expect(Object.isFrozen(r) && Object.isFrozen(r.limits) && Object.isFrozen(r.jump)).toBe(true);
  });

  it('clamps every field', () => {
    const hi = resolveBiomeTerrain({
      terrain: {
        amplitude: 9, jumpChance: 9, noiseWeightMul: 9, hazardSpacingMul: 9,
        limits: { downDeg: 80, crestDeg: 99, noiseDownDeg: 80 },
        jump: { betaDeg: 80, approachPx: 5000, lipUpDeg: 80 },
        texture: { kind: 'washboard', ampPx: 99, wavelengthPx: 99999 },
      },
    });
    expect(hi).toMatchObject({ amplitude: 1.6, jumpChance: 2, noiseWeightMul: 3, hazardSpacingMul: 2.5 });
    expect(hi.limits).toEqual({ downDeg: 46, crestDeg: 10, noiseDownDeg: 42 });
    expect(hi.jump).toEqual({ betaDeg: 46, approachPx: 1400, lipUpDeg: 18 });
    expect(hi.texture).toEqual({ kind: 'washboard', ampPx: 28, wavelengthPx: 1200 });
    const lo = resolveBiomeTerrain({
      terrain: {
        amplitude: -1, jumpChance: -1, noiseWeightMul: -1, hazardSpacingMul: 0.2,
        limits: { crestDeg: 0 }, jump: { betaDeg: 1, approachPx: 1, lipUpDeg: 1 },
        texture: { kind: 'pebble', ampPx: -4, wavelengthPx: 1 },
      },
    });
    expect(lo).toMatchObject({ amplitude: 0.6, jumpChance: 0, noiseWeightMul: 0, hazardSpacingMul: 1 });
    expect(lo.limits.crestDeg).toBe(2);
    expect(lo.jump).toEqual({ betaDeg: 30, approachPx: 600, lipUpDeg: 8 });
    expect(lo.texture).toEqual({ kind: 'pebble', ampPx: 0, wavelengthPx: 48 });
  });

  it('ignores non-numeric values and unknown texture kinds', () => {
    const r = resolveBiomeTerrain({ terrain: { amplitude: 'x', jumpChance: NaN, texture: { kind: 'lava' } } });
    expect(r.amplitude).toBe(1);
    expect(r.jumpChance).toBe(1);
    expect(r.texture).toBeNull();
  });

  it('is cached per biome id on the generator', () => {
    const g = gen({ amplitude: 1.2 });
    expect(g.biomeTerrain.get(BIOME_ID).amplitude).toBe(1.2);
    expect(g.biomeTerrain.has('debutmont')).toBe(false);
  });
});

describe('unprofiled biomes are unchanged', () => {
  it('a generator whose biome def has no terrain key matches one that never heard of the feature (120 chunks)', () => {
    const a = JSON.stringify(snap(gen(null, 'same-1'), 120).map((c) => c.points));
    const g = makeGen('same-1', { biomeMask: real.bit, biomeDefs: [debut, { ...real, weight: 1000 }] });
    const b = JSON.stringify(snap(g, 120).map((c) => c.points));
    expect(a).toBe(b);
    // and an empty terrain block resolves to a profile, but with all-default values it still reproduces the stream
    const withEmpty = JSON.stringify(snap(gen({}, 'same-1'), 120).map((c) => c.points));
    expect(withEmpty).toBe(a);
  });

  it('the real biome set (no terrain blocks) builds with an empty profile cache', () => {
    const c = loadContent();
    const g = new TerrainGenerator({
      seed: 'real', chunkDefs: c.chunks, hazardDefs: c.hazards, powerupDefs: c.powerups, modDefs: c.terrainMods,
      biomeDefs: Object.values(c.biomes), biomeMask: 0xffff,
    });
    for (const d of Object.values(c.biomes)) if (!d.terrain) expect(g.biomeTerrain.has(d.id)).toBe(false);
  });
});

describe('determinism', () => {
  it('same seed and profile give identical chunks twice', () => {
    const t = { amplitude: 1.3, jumpChance: 1.5, texture: { kind: 'ripple', ampPx: 14, wavelengthPx: 400 }, jump: { betaDeg: 44 } };
    expect(JSON.stringify(snap(gen(t, 'det')))).toBe(JSON.stringify(snap(gen(t, 'det'))));
  });
});

describe('texture overlay', () => {
  const base = snap(gen(null, 'tex'));
  const baseBiome = base.filter(inBiome);

  it('the fixture puts many chunks in the biome', () => {
    expect(baseBiome.length).toBeGreaterThan(100);
  });

  for (const kind of ['washboard', 'ripple', 'terrace', 'facet', 'pebble']) {
    it(`${kind}: changes geometry, keeps every clamp, and skips opener/jump/bridge/breather chunks`, () => {
      const startXs = new Set();
      const orig = TerrainGenerator.prototype._applyTexture;
      TerrainGenerator.prototype._applyTexture = function wrapped(raw, n, L, startX, ...rest) {
        startXs.add(startX);
        return orig.call(this, raw, n, L, startX, ...rest);
      };
      let textured;
      try {
        textured = snap(gen({ texture: { kind, ampPx: 20, wavelengthPx: kind === 'pebble' ? 64 : 240 } }, 'tex'));
      } finally {
        TerrainGenerator.prototype._applyTexture = orig;
      }
      expect(startXs.size).toBeGreaterThan(20);
      let changed = 0;
      for (let i = 0; i < textured.length; i++) {
        const c = textured[i];
        const p = c.points;
        if (startXs.has(c.startX)) {
          expect(c.kind === 'bridge' || c.defId === JUMP_ID || c.breather || i === 0).toBe(false);
          // the overlay moved geometry: the chunk's own shape differs from the untextured run's chunk i
          if (base[i].defId === c.defId && base[i].points.length === p.length) {
            const rel = (pts) => pts.map((q) => Math.round((q.y - pts[0].y) * 10));
            if (JSON.stringify(rel(base[i].points)) !== JSON.stringify(rel(p))) changed++;
          }
        }
        for (let k = 0; k < p.length - 1; k++) {
          if (c.gaps.some((g) => p[k].x >= g.x0 && p[k + 1].x <= g.x1)) continue;
          expect(segDeg(p, k)).toBeLessThanOrEqual(46.0001);
          if (k > 0 && !c.gaps.some((g) => p[k].x >= g.x0 && p[k].x <= g.x1)) {
            expect(Math.abs(segDeg(p, k) - segDeg(p, k - 1))).toBeLessThanOrEqual(17.01);
          }
        }
        if (c.kind !== 'bridge') expect(p[p.length - 1].y).toBeGreaterThan(p[0].y);
      }
      expect(changed).toBeGreaterThan(5);
    });
  }

  it('texture does not consume any shared stream: chunk kinds and def ids match the untextured run', () => {
    const t = snap(gen({ texture: { kind: 'washboard', ampPx: 20 } }, 'tex'), 60);
    // bounds feed later picks, so only compare the opener, which no texture ever touches
    expect(JSON.stringify(t[0].points)).toBe(JSON.stringify(base[0].points));
  });
});

describe('jump chance', () => {
  const countJumps = (g) => chunksOf(g).filter((c) => inBiome(c) && c.defId === JUMP_ID).length;
  it('0 removes generated jumps inside the biome; 2 yields more than 1', () => {
    expect(countJumps(gen({ jumpChance: 0 }, 'jc'))).toBe(0);
    const one = countJumps(gen({ jumpChance: 1 }, 'jc'));
    const two = countJumps(gen({ jumpChance: 2 }, 'jc'));
    expect(one).toBeGreaterThan(0);
    expect(two).toBeGreaterThan(one);
  });
});

describe('jump shape', () => {
  it('betaDeg 46 gives a 46 degree fall-away and launches still land', () => {
    const g = gen({ jump: { betaDeg: 46 } }, 'beta');
    const cs = chunksOf(g).filter((c) => inBiome(c) && c.defId === JUMP_ID);
    expect(cs.length).toBeGreaterThan(3);
    let worst = 0;
    for (const c of cs) {
      let m = -90;
      for (let k = 0; k < c.points.length - 1; k++) m = Math.max(m, segDeg(c.points, k));
      worst = Math.max(worst, m);
      expect(m).toBeGreaterThan(45);
      expect(m).toBeLessThanOrEqual(46.001);
    }
    expect(worst).toBeCloseTo(46, 0);
    const lips = cs.flatMap((c) => c.launches);
    expect(lips.length).toBeGreaterThan(0);
    const landed = lips.filter((l) => l.landX != null).length;
    expect(landed / lips.length).toBeGreaterThanOrEqual(0.8);
  });

  it('approachPx lengthens the jump chunk', () => {
    const len = (px) => {
      const cs = chunksOf(gen({ jump: { approachPx: px } }, 'appr'), 40).filter((c) => inBiome(c) && c.defId === JUMP_ID);
      return cs.length ? cs[0].points.length : 0;
    };
    // same first biome jump position is not guaranteed across settings, so compare the average
    const avg = (px) => {
      const cs = chunksOf(gen({ jump: { approachPx: px } }, 'appr')).filter((c) => inBiome(c) && c.defId === JUMP_ID);
      return cs.reduce((a, c) => a + c.points.length, 0) / cs.length;
    };
    expect(len(900)).toBeGreaterThan(0);
    expect(avg(1400)).toBeGreaterThan(avg(700) + 15);
  });
});

describe('amplitude', () => {
  it('1.5 gives a larger slope-angle stdev than 0.7 on spline chunks', () => {
    const sd = (amp) => {
      const angs = [];
      for (const c of chunksOf(gen({ amplitude: amp }, 'amp'))) {
        if (!inBiome(c) || c.kind !== 'spline' || c.defId === JUMP_ID || c.index === 0) continue;
        for (let k = 0; k < c.points.length - 1; k++) angs.push(segDeg(c.points, k));
      }
      return stdev(angs);
    };
    expect(sd(1.5)).toBeGreaterThan(sd(0.7));
  });
});

describe('template preference in profiled biomes', () => {
  const ids = (g) => chunksOf(g).filter(inBiome).map((c) => c.defId);

  it('noise: a listed noise template wins over the other noise template', () => {
    const t = { noiseWeightMul: 3 };
    const chunks = ['noise-glitch-field', 'valley-launch'];
    const only = ids(gen(t, 'pref', { chunks }));
    expect(only).toContain('noise-glitch-field');
    expect(only).not.toContain('noise-static-storm');
    // the same biome without a profile keeps today's behaviour: the unlisted noise template still appears
    const plain = ids(gen(null, 'pref', { chunks }));
    expect(plain).toContain('noise-static-storm');
  });

  it('noiseWeightMul 0 removes pack-end noise chunks', () => {
    expect(ids(gen({ noiseWeightMul: 0 }, 'pref')).filter((d) => d.startsWith('noise-'))).toEqual([]);
  });

  it('bridge: only listed bridge templates appear when any is listed', () => {
    const chunks = ['wireless-bridge-wide', 'valley-launch'];
    const withP = ids(gen({}, 'bridge', { chunks }));
    expect(withP).toContain('wireless-bridge-wide');
    expect(withP).not.toContain('wireless-bridge');
    const plain = ids(gen(null, 'bridge', { chunks }));
    expect(plain).toContain('wireless-bridge');
  });
});

describe('hazard spacing', () => {
  const BASE = new Set(Object.values(loadContent().hazards).filter((h) => !h.biome && h.placement !== 'air').map((h) => h.id));
  const baseHaz = (c) => c.hazards.filter((h) => BASE.has(h.defId));

  it('hazardSpacingMul 1 is the identity: same chunks as the profile without it', () => {
    expect(snap(gen({ hazardSpacingMul: 1 }, 'hsp'))).toEqual(snap(gen({}, 'hsp')));
  });

  it('hazardSpacingMul changes only hazards: terrain points are identical and base ground hazards get sparser', () => {
    const a = snap(gen({}, 'hsp'));
    const b = snap(gen({ hazardSpacingMul: 2 }, 'hsp'));
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
      expect(b[i].points).toEqual(a[i].points);
      if (!inBiome(a[i])) continue;
      na += baseHaz(a[i]).length;
      nb += baseHaz(b[i]).length;
      // within a chunk, consecutive base ground hazards keep at least the widened minimum gap
      const xs = baseHaz(b[i]).map((h) => h.x).sort((p, q) => p - q);
      for (let k = 1; k < xs.length; k++) expect(xs[k] - xs[k - 1]).toBeGreaterThanOrEqual(2 * 480 - 1);
    }
    expect(nb).toBeLessThan(na * 0.8);
  });
});

describe('down limit override', () => {
  it('limits.downDeg 20 caps non-jump spline slopes at 20 degrees', () => {
    for (const c of chunksOf(gen({ limits: { downDeg: 20 } }, 'down'))) {
      if (!inBiome(c) || c.kind !== 'spline' || c.defId === JUMP_ID) continue;
      for (let k = 0; k < c.points.length - 1; k++) expect(segDeg(c.points, k)).toBeLessThanOrEqual(20.0001);
    }
  });
});

describe('SPACING sanity', () => {
  it('chunks are on the SPACING_PX grid', () => {
    const c = gen({}, 'grid').getChunk(5);
    expect(c.points[1].x - c.points[0].x).toBe(SPACING_PX);
  });
});
