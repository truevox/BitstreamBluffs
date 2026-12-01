/**
 * re-pinned for #65 (on the #121 portable-math build): Debutmont base + arcade bridges. Every digest below was re-recorded at that change, which
 * deliberately moved every mask's terrain: Debutmont is now the base biome (mask 0 is pure Debutmont, so mask 1 hashes
 * the same as mask 0), and each biome change is bridged by arcade chunks. The isolation claim below still holds and is
 * still what these pins prove: a later change that reaches terrain outside Micro (512) moves a digest.
 *
 * T2 isolation pin: the Micro Mountain swell fix (audit T2) may change ONLY biomeMask 512 terrain.
 *
 * Every digest below was first recorded at main @ e080803 (v2.6.0), before the swell was moved into the chunk
 * points. Each one hashes JSON.stringify of chunks 0..299 (points, zones, hazards, power-ups, shards, pads,
 * launches) for one seed and one single-biome mask. Mask 512 is left out on purpose: it is the one mask the
 * fix is meant to change. Mask 0 is also pinned by terrain-golden-mask0.test.js; it is repeated here so this
 * file alone proves the claim 'nothing but Micro moved'.
 *
 * WHEN THIS FAILS, do not re-pin. A change outside Micro reached terrain that has no business changing.
 *
 * re-pinned 2026-12-01 by owner decision (Marvin: "each biome should have a distinct slope-FEEL"; "biomes need to be at
 * least 2x as long, and the arcade section between them 3-4x"): every non-Debutmont biome got its own terrain profile and
 * signature chunks, biome regions grew to 1500 m and bridges to 300-440 m, so masks 2..1024 moved on purpose. Masks 0
 * and 1 (pure Debutmont, geometry frozen) did NOT move and were not re-pinned. The claim from here on: nothing outside
 * those decisions moves these digests.
 */
import crypto from 'crypto';
import { makeGen, loadContent } from './_helpers.js';

const CHUNKS = 300;
const PINNED = {
  '0': {
    'alpha': '14a3e138ca0e0b5c',
    'beta': 'c3b5c86bad2a1efb',
    'swell': '8133b77519002d2b'
  },
  '1': {
    'alpha': '14a3e138ca0e0b5c',
    'beta': 'c3b5c86bad2a1efb',
    'swell': '8133b77519002d2b'
  },
  '2': {
    'alpha': '0c0b8a827aecbaff',
    'beta': '2e2a7ee7143802cc',
    'swell': '4658870016000313'
  },
  '4': {
    'alpha': 'dfb06c12a40dc6d0',
    'beta': '24ce47ec41d7d451',
    'swell': '5edc75fa86b3f9d0'
  },
  '8': {
    'alpha': '6031c1c039e40840',
    'beta': '1d1304aed0702934',
    'swell': '9b1d527f3471e52a'
  },
  '16': {
    'alpha': 'e6c8e69fecc3c8ac',
    'beta': 'b9d6fb346fe053fb',
    'swell': 'ddcfd1fde0e051f5'
  },
  '32': {
    'alpha': 'd99d95552af86c64',
    'beta': 'e1e70611fc6dd416',
    'swell': '32b4879f97a91cc4'
  },
  '64': {
    'alpha': 'fc68e9082ad07ee1',
    'beta': 'c7ac86c845768b16',
    'swell': '73cb1f58808cc57e'
  },
  '128': {
    'alpha': '3036305f4cd9fb42',
    'beta': 'fe1a6810b8b03c24',
    'swell': '240725e8b86d2d54'
  },
  '256': {
    'alpha': '7be0dab1f4f51785',
    'beta': '3de37f4afbb95012',
    'swell': '2261dde3103db08b'
  },
  '1024': {
    'alpha': '74ae2e833bc5b92d',
    'beta': '06f47d63bacdcb02',
    'swell': 'e92086e51f2594d0'
  }
};

/**
 * Biome content that landed AFTER e080803 on purpose (spec §4: a biome batch changes its own masks' spawns). Its defs are
 * left out of the digest so this pin keeps proving its own claim (the swell fix and everything else moved nothing outside
 * Micro) without being re-pinned. Only these biome-tagged defs are dropped; base defs and every earlier biome def stay in.
 * B2 "Sight" (2026-11-15): Crystal Cavern (16) and Vertigo Vents (1024). Their own determinism and mask-0 isolation are
 * pinned in biome-b2-presence.test.js and terrain-golden-mask0.test.js. B3 "Motion": Pyramid Peak, Steampunk Slopes and
 * Micro Mountain (see LATER_BIOMES).
 */
const LATER_BIOMES = new Set([
  'crystal-cavern', 'vertigo-vents',
  // B3 "Motion" (2026-11-15): Pyramid Peak (4), Steampunk Slopes (256), Micro Mountain (512). Pinned in
  // biome-b3-presence.test.js (determinism, placement rules) and terrain-golden-mask0.test.js (mask 0).
  'pyramid-peak', 'steampunk-slopes', 'micro-mountain',
  // B4 "Air" (2026-11-16): Space Mountain (32), Sky Jellyfish Mountain (128). Pinned in biome-b4-presence.test.js
  // (determinism, presence) and terrain-golden-mask0.test.js (mask 0).
  'space-mountain', 'sky-jellyfish-mountain',
]);
const c = loadContent();
const without = (o) => Object.fromEntries(Object.entries(o).filter(([, d]) => !LATER_BIOMES.has(d.biome)));

function digest(seed, mask) {
  const g = makeGen(seed, { biomeMask: mask, hazardDefs: without(c.hazards), powerupDefs: without(c.powerups) });
  const h = crypto.createHash('sha256');
  for (let i = 0; i < CHUNKS; i++) h.update(JSON.stringify(g.getChunk(i)));
  return h.digest('hex').slice(0, 16);
}

describe('T2 isolation: terrain of every mask except Micro (512) is unchanged since e080803', () => {
  for (const mask of Object.keys(PINNED)) {
    test(`mask ${mask}`, () => {
      const got = {};
      for (const seed of Object.keys(PINNED[mask])) got[seed] = digest(seed, Number(mask));
      expect(got).toEqual(PINNED[mask]);
    });
  }
});
