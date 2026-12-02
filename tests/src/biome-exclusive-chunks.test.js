/**
 * Exclusive chunk defs: a chunk def with `"biomes": [ids]` is removed from the global spline/noise/bridge pools and is
 * offered only inside those biomes. Adding such defs must never move mask-0, arcade or other-biome output.
 */
import fs from 'fs';
import { makeGen, loadContent } from './_helpers.js';

const real = JSON.parse(fs.readFileSync('src/data/biomes/vertigo-vents.json', 'utf8'));
const other = JSON.parse(fs.readFileSync('src/data/biomes/crystal-cavern.json', 'utf8'));
const debut = JSON.parse(fs.readFileSync('src/data/biomes/debutmont.json', 'utf8'));
const { chunks } = loadContent();
const tmpl = (id) => chunks.find((c) => c.id === id);

const X_SPLINE = { ...tmpl('whoops'), id: 'zz-x-spline', weight: 40, minDistanceM: 0, biomes: [real.id] };
const X_NOISE = { ...tmpl('noise-glitch-field'), id: 'zz-x-noise', weight: 40, minDistanceM: 0, biomes: [real.id] };
const X_BRIDGE = { ...tmpl('wireless-bridge'), id: 'zz-x-bridge', weight: 40, minDistanceM: 0, biomes: [real.id] };
const EXCL = [X_SPLINE, X_NOISE, X_BRIDGE];
const XIDS = new Set(EXCL.map((d) => d.id));
const N = 260;

const stream = (g) => {
  const out = [];
  for (let i = 0; i < N; i++) out.push(JSON.parse(JSON.stringify(g.getChunk(i))));
  return out;
};
const run = (seed, opts = {}) => stream(makeGen(seed, { chunkDefs: [...chunks, ...EXCL], ...opts }));
const plain = (seed, opts = {}) => stream(makeGen(seed, opts));

describe('exclusive chunk defs', () => {
  it('never appear at mask 0 and leave mask-0 output byte-identical', () => {
    for (const seed of ['alpha', 'ex-2', '42']) {
      const a = run(seed, { biomeMask: 0 });
      expect(a.some((c) => XIDS.has(c.defId))).toBe(false);
      expect(JSON.stringify(a)).toBe(JSON.stringify(plain(seed, { biomeMask: 0 })));
    }
  });

  it('never appear in other biomes or in arcade (null biome) chunks', () => {
    const opts = { biomeMask: real.bit | other.bit, biomeDefs: [debut, { ...real, weight: 1000 }, { ...other, weight: 1000 }] };
    for (const seed of ['ex-1', 'ex-3', 'ex-4']) {
      const a = run(seed, opts);
      for (const c of a) {
        if (XIDS.has(c.defId)) expect(c.biome).toBe(real.id);
        if (c.biome !== real.id) expect(XIDS.has(c.defId)).toBe(false);
      }
      // up to the first chunk of the owning biome the stream is identical to a generator without the exclusive defs
      const b = plain(seed, opts);
      const first = a.findIndex((c) => c.biome === real.id);
      expect(JSON.stringify(a.slice(0, first))).toBe(JSON.stringify(b.slice(0, first)));
    }
  });

  it('do appear inside their biome (spline, noise and bridge kinds)', () => {
    // a spline def is a preference: the biome must list it in `chunks` (noise/bridge are offered to the biome directly)
    const opts = { biomeMask: real.bit, biomeDefs: [debut, { ...real, weight: 1000, chunks: [...real.chunks, X_SPLINE.id] }] };
    const seen = new Set();
    for (const seed of ['in-1', 'in-2', 'in-3', 'in-4']) {
      for (const c of run(seed, opts)) if (XIDS.has(c.defId)) { seen.add(c.defId); expect(c.biome).toBe(real.id); }
    }
    expect([...seen].sort()).toEqual([...XIDS].sort());
  });

  it('are deterministic', () => {
    const opts = { biomeMask: real.bit, biomeDefs: [debut, { ...real, weight: 1000 }] };
    expect(JSON.stringify(run('det', opts))).toBe(JSON.stringify(run('det', opts)));
  });

  it('are kept out of the global pools', () => {
    const g = makeGen('pool', { chunkDefs: [...chunks, ...EXCL] });
    for (const list of [g.splineDefs, g.noiseDefs, g.bridgeDefs]) expect(list.some((d) => XIDS.has(d.id))).toBe(false);
    expect(Object.keys(g).some((k) => /excl/i.test(k))).toBe(false); // no new instance fields (savestate inventory)
  });
});
