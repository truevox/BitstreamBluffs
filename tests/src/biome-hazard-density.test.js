/**
 * Hazards per km by biome, straight from the generator (2026-12-01 owner bound: Vertigo Vents, Pyramid Peak and Candy
 * Cane Canyon may be genuinely harder; every other biome only moderately). A flat, low-jump biome fills nearly every
 * base hazard slot (the flat-enough test passes everywhere), which doubled Steampunk and Underwater; their profiles'
 * `hazardSpacingMul` brings them back. Gate: no moderate biome carries more hazards per km than Debutmont on the same seeds.
 * Same measurement as tools/sim/biome-hazard-density.mjs.
 */
import { makeGen, readDir } from './_helpers.js';

const SPICY = new Set(['vertigo-vents', 'pyramid-peak', 'candy-cane-canyon']);
const SEEDS = ['hz-a', 'hz-b', 'hz-c', 'hz-d'];

function hazPerKm(b) {
  let km = 0;
  let haz = 0;
  for (const seed of SEEDS) {
    const g = makeGen(seed, { biomeMask: b.bit === 1 ? 0 : b.bit });
    for (let i = 1; i < 320; i++) {
      const ch = g.getChunk(i);
      if (ch.biome !== b.id) continue;
      km += (ch.endX - ch.startX) / 20000;
      haz += ch.hazards.length;
    }
  }
  return haz / km;
}

describe('biome hazard density', () => {
  const biomes = readDir('biomes');
  const rate = Object.fromEntries(biomes.map((b) => [b.id, hazPerKm(b)]));

  test.each(biomes.filter((b) => b.id !== 'debutmont' && !SPICY.has(b.id)).map((b) => b.id))(
    '%s carries no more hazards per km than Debutmont',
    (id) => {
      expect(rate[id]).toBeLessThanOrEqual(rate.debutmont);
    },
  );
});
