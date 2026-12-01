/**
 * Biome signature chunk templates (owner request 2026-12-01: every biome rides differently).
 * Each non-Debutmont biome owns two exclusive chunk defs (`biomes: [id]`, see biome-exclusive-chunks.test.js). They must
 * be listed in that biome's `chunks`, stay out of every other biome / mask 0, and actually be generated inside it.
 */
import { makeGen, readDir } from './_helpers.js';

const SIGNATURES = {
  'garbage-dump-glacier': ['trash-moguls', 'crevasse-step'],
  'pyramid-peak': ['terrace-stairs', 'apex-plunge'],
  'underwater-mountain': ['kelp-swells', 'trench-glide'],
  'crystal-cavern': ['facet-zigzag', 'geode-hollow'],
  'space-mountain': ['crater-bowl', 'orbit-ramp'],
  'candy-cane-canyon': ['sugar-plunge', 'gumdrop-run'],
  'sky-jellyfish-mountain': ['cloud-hops', 'drift-float'],
  'steampunk-slopes': ['piston-steps', 'gear-teeth'],
  'micro-mountain': ['pebble-field', 'root-hop'],
  'vertigo-vents': ['cliff-drop', 'chasm-launch'],
};
const biomes = readDir('biomes');
const chunks = readDir('chunks');
const SEEDS = ['sig-a', 'sig-b', 'sig-c', 'sig-d'];
const allSig = new Set(Object.values(SIGNATURES).flat());

describe('biome signature chunk templates', () => {
  test('every non-Debutmont biome is covered, Debutmont has none', () => {
    const ids = biomes.filter((b) => b.bit !== 1).map((b) => b.id).sort();
    expect(Object.keys(SIGNATURES).sort()).toEqual(ids);
    const debut = biomes.find((b) => b.bit === 1);
    expect(debut.terrain).toBeUndefined();
    expect(chunks.filter((c) => (c.biomes || []).includes(debut.id))).toEqual([]);
  });

  test.each(Object.entries(SIGNATURES))('%s: defs are exclusive to it and listed in its chunks', (id, sig) => {
    const b = biomes.find((x) => x.id === id);
    for (const s of sig) {
      const def = chunks.find((c) => c.id === s);
      expect(def && def.biomes).toEqual([id]);
      expect(b.chunks).toContain(s);
    }
    expect(b.terrain).toEqual(expect.any(Object));
  });

  test.each(Object.entries(SIGNATURES))('%s: both signature templates are generated inside it, and only there', (id, sig) => {
    const b = biomes.find((x) => x.id === id);
    const seen = new Set();
    for (const seed of SEEDS) {
      const g = makeGen(seed, { biomeMask: b.bit });
      for (let i = 0; i < 260; i++) {
        const c = g.getChunk(i);
        if (allSig.has(c.defId)) {
          expect(c.biome).toBe(id);
          expect(sig).toContain(c.defId);
        }
        if (c.biome === id && sig.includes(c.defId)) seen.add(c.defId);
      }
    }
    expect([...seen].sort()).toEqual([...sig].sort());
  });
});
