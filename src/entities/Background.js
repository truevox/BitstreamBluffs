/**
 * OWNER: gameplay engineer.
 * Parallax neon backdrop: gradient sky, twinkling starfield, striped synthwave sun, two wireframe mountain ridges and a
 * faint data grid. One screen-space Graphics redrawn each frame from the camera scroll. All layer positions are pure
 * functions of (scrollX * factor) so nothing accumulates and it stays stable at any distance (no pooled objects).
 */
import { GAME_WIDTH, GAME_HEIGHT } from '../constants.js';
import { beesAt, beePrimitives } from '../systems/MicroBees.js';
import { biomeDanceStyle, sunDanceGeometry, visibleDanceStrength } from '../systems/WorldDance.js';
import { mixColor } from '../ui/MenuArt.js';
import { isReducedMotion } from '../ui/Motion.js';
import {
  Atmosphere, HORIZON_Y, skyLookFor, drawSkyBands, drawStripedSun, drawGlowSun, drawMoon, drawRaySun, drawHorizonGlow,
  drawGridFloor, drawLightShafts, drawCrystalGlow, drawHeatShimmer,
} from './Atmosphere.js';

/** Reduced motion for the sky; a stub scene (tests) or a missing service reads as not reduced. */
function reducedMotionOf(scene) {
  try { return !!isReducedMotion(scene); } catch { return false; }
}

const STAR_COUNT = 70;
/** The star pool the sky draws from. A preset draws its first `stars` entries, so the default 70 are unchanged. */
const STAR_POOL = 140;
const TILE = 960;

/**
 * W3 background motifs. Each biome names one in its JSON `background` field; the base/mask-0 backdrop
 * is `ridges`, which is the original two-ridge silhouette, so an ordinary run is unchanged.
 *
 * A motif only describes LAYER GEOMETRY (base Y, amplitude, parallax factor, seed, colour key, and a
 * shape tag). It never describes colour: colour comes from the palette, biome-tinted by `getPalette`,
 * so a motif cannot smuggle in a colour that ignores colour-blind mode.
 */
export const MOTIFS = [
  'ridges', 'drift', 'terraces', 'currents', 'facets',
  // Audit T1: the six W6 backdrops. Each has a silhouette shape AND a decor pass (motifDecor), because a
  // starfield, a jellyfish or a gear cannot be told apart by a ridgeline alone.
  'stars', 'candy-stripes', 'jellyfish', 'brass-pipes', 'dew-drops', 'vents',
];

/** Shapes whose profile already carries its own character, so _layer adds no crest-sharpening term. */
const CRESTLESS = new Set(['step', 'facet', 'crater', 'gumdrop', 'cloud', 'works', 'moss', 'cone']);

const MOTIF_DEFS = {
  // The pre-W3 backdrop: two sharp wireframe ridgelines.
  ridges: {
    shape: 'peak',
    layers: [
      { baseY: 0.5, amp: 62, factor: 0.1, seed: 1.3, color: 'magenta', fillAlpha: 0.12, lineAlpha: 0.55 },
      { baseY: 0.6, amp: 50, factor: 0.22, seed: 4.2, color: 'cyan', fillAlpha: 0.1, lineAlpha: 0.45 },
    ],
  },
  // Garbage Dump Glacier: long shallow drifts, slow parallax, low amplitude — slumped, not jagged.
  drift: {
    shape: 'swell',
    layers: [
      { baseY: 0.56, amp: 26, factor: 0.07, seed: 2.1, color: 'lime', fillAlpha: 0.1, lineAlpha: 0.4 },
      { baseY: 0.64, amp: 18, factor: 0.16, seed: 5.7, color: 'text', fillAlpha: 0.08, lineAlpha: 0.32 },
    ],
  },
  // Pyramid Peak: stepped benches. Few layers but a blocky, quantised profile.
  terraces: {
    shape: 'step',
    layers: [
      { baseY: 0.48, amp: 70, factor: 0.09, seed: 0.7, color: 'amber', fillAlpha: 0.12, lineAlpha: 0.5 },
      { baseY: 0.62, amp: 54, factor: 0.19, seed: 3.4, color: 'magenta', fillAlpha: 0.09, lineAlpha: 0.4 },
    ],
  },
  // Underwater Mountain: tall slow swells with a third, faster ripple layer — moving water.
  currents: {
    shape: 'sine',
    layers: [
      { baseY: 0.46, amp: 58, factor: 0.06, seed: 6.2, color: 'cyan', fillAlpha: 0.1, lineAlpha: 0.4 },
      { baseY: 0.58, amp: 40, factor: 0.13, seed: 2.9, color: 'cyan', fillAlpha: 0.09, lineAlpha: 0.36 },
      { baseY: 0.68, amp: 22, factor: 0.3, seed: 8.1, color: 'text', fillAlpha: 0.07, lineAlpha: 0.3 },
    ],
  },
  // Crystal Cavern: sharp angular facets, the most jagged profile and the fastest near layer.
  facets: {
    shape: 'facet',
    layers: [
      { baseY: 0.44, amp: 76, factor: 0.12, seed: 4.8, color: 'magenta', fillAlpha: 0.13, lineAlpha: 0.5 },
      { baseY: 0.6, amp: 48, factor: 0.26, seed: 7.3, color: 'cyan', fillAlpha: 0.1, lineAlpha: 0.42 },
    ],
  },
  // Space Mountain: a low crater horizon (bowls with raised rims) under a dense starfield and a ringed planet.
  stars: {
    shape: 'crater',
    layers: [
      { baseY: 0.62, amp: 52, factor: 0.06, seed: 2.6, color: 'magenta', fillAlpha: 0.1, lineAlpha: 0.45 },
      { baseY: 0.76, amp: 40, factor: 0.17, seed: 5.3, color: 'cyan', fillAlpha: 0.09, lineAlpha: 0.42 },
    ],
  },
  // Candy Cane Canyon: round gumdrop hills under a candy-striped sky, canes and lollipops on the ridges.
  'candy-stripes': {
    shape: 'gumdrop',
    layers: [
      { baseY: 0.52, amp: 60, factor: 0.09, seed: 1.9, color: 'magenta', fillAlpha: 0.12, lineAlpha: 0.5 },
      { baseY: 0.66, amp: 40, factor: 0.2, seed: 4.4, color: 'text', fillAlpha: 0.08, lineAlpha: 0.38 },
    ],
  },
  // Sky Jellyfish Mountain: billowing cloud banks with jellyfish drifting in the sky above them.
  jellyfish: {
    shape: 'cloud',
    layers: [
      { baseY: 0.58, amp: 44, factor: 0.05, seed: 3.1, color: 'cyan', fillAlpha: 0.09, lineAlpha: 0.38 },
      { baseY: 0.7, amp: 30, factor: 0.14, seed: 6.6, color: 'text', fillAlpha: 0.07, lineAlpha: 0.32 },
    ],
  },
  // Steampunk Slopes: a blocky factory skyline with chimneys, gears turning behind it, a brass pipe run.
  'brass-pipes': {
    shape: 'works',
    layers: [
      { baseY: 0.5, amp: 66, factor: 0.1, seed: 2.2, color: 'amber', fillAlpha: 0.12, lineAlpha: 0.5 },
      { baseY: 0.66, amp: 44, factor: 0.22, seed: 5.9, color: 'magenta', fillAlpha: 0.09, lineAlpha: 0.4 },
    ],
  },
  // Micro Mountain: soft moss lumps, giant grass blades, big dew drops that catch the light.
  'dew-drops': {
    shape: 'moss',
    layers: [
      { baseY: 0.6, amp: 40, factor: 0.07, seed: 1.1, color: 'lime', fillAlpha: 0.1, lineAlpha: 0.42 },
      { baseY: 0.72, amp: 30, factor: 0.18, seed: 7.7, color: 'cyan', fillAlpha: 0.08, lineAlpha: 0.36 },
    ],
  },
  // Vertigo Vents: flat-topped volcanic cones, each vent glowing amber with a smoke plume rising from it.
  vents: {
    shape: 'cone',
    layers: [
      { baseY: 0.6, amp: 70, factor: 0.08, seed: 3.7, color: 'magenta', fillAlpha: 0.12, lineAlpha: 0.48 },
      { baseY: 0.74, amp: 40, factor: 0.2, seed: 8.4, color: 'amber', fillAlpha: 0.09, lineAlpha: 0.4 },
    ],
  },
};

/**
 * Sky preset per motif: `bands` multiplies the magenta sky-band alpha (0 = no bands), `stars` is how many of the
 * twinkling stars draw, `sun` is 'striped' | 'none' | 'moon' | 'glow'. A motif with no entry gets
 * SKY_PRESET_DEFAULT, which is exactly the sky every backdrop drew before presets existed.
 */
export const SKY_PRESET_DEFAULT = Object.freeze({ bands: 1, stars: STAR_COUNT, sun: 'striped' });
export const SKY_PRESETS = Object.freeze({
  // Underwater: a faint, washed-out sky with no sun; cyan light shafts are drawn instead (see _lightShafts).
  currents: Object.freeze({ bands: 1, stars: 0, sun: 'none' }),
  // Space: no sky bands, a dense starfield and a moon in place of the sun.
  stars: Object.freeze({ bands: 0, stars: 140, sun: 'moon' }),
  // Volcano: a hotter sky with a plain amber glow where the sun would be.
  vents: Object.freeze({ bands: 1.3, stars: STAR_COUNT, sun: 'glow' }),
  'candy-stripes': Object.freeze({ bands: 1, stars: 20, sun: 'striped' }),
  'dew-drops': Object.freeze({ bands: 1, stars: 30, sun: 'rays' }),
  // A cave: there is no open sky to show.
  facets: Object.freeze({ bands: 1, stars: 0, sun: 'none' }),
  jellyfish: Object.freeze({ bands: 1, stars: 30, sun: 'striped' }),
});

/** The sky preset for a motif id. A null, unknown or unlisted motif gets the default (today's sky). */
export function skyPresetFor(motif) {
  const id = typeof motif === 'string' && MOTIFS.includes(motif) ? motif : null;
  return (id !== null && SKY_PRESETS[id]) || SKY_PRESET_DEFAULT;
}

/** Integer hash of (n, seed) to [0, 1). Pure, platform-stable (Math.imul), used for per-cell variety. */
function hash01(n, seed) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((seed | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Vent cone cell width (px of layer space); the plume decor finds cone tops from the same constant. */
const CONE_W = 230;

/**
 * One sample of a layer's height at a layer-space x, per shape. Pure. Every profile returns roughly
 * -1..1 (the W6 shapes 0..1) before amplitude, so section heights stay comparable between motifs.
 * @param {string} shape @param {number} wx @param {number} seed @returns {number}
 */
export function motifProfile(shape, wx, seed) {
  if (shape === 'step') {
    // Pyramid Peak: quantise a sine into benches, so the silhouette is blocky rather than smooth.
    const raw = Math.sin(wx * 0.009 + seed) * 0.6 + Math.sin(wx * 0.021 + seed * 2.1) * 0.4;
    return Math.round(raw * 3) / 3;
  }
  if (shape === 'facet') {
    // Crystal Cavern: alternating angular facets, sharpest profile of the five.
    const tri = Math.abs(((wx * 0.014 + seed) % 2) - 1) * 2 - 1;
    return tri * 0.7 + Math.sin(wx * 0.05 + seed * 3.3) * 0.3;
  }
  if (shape === 'swell') {
    // Garbage Dump Glacier: long shallow drifts, no high-frequency detail at all.
    return Math.sin(wx * 0.004 + seed) * 0.8 + Math.sin(wx * 0.011 + seed * 1.7) * 0.2;
  }
  if (shape === 'sine') {
    // Underwater Mountain: water-like, slightly phase-shifted ripples.
    return Math.sin(wx * 0.008 + seed) * 0.55 + Math.sin(wx * 0.019 + seed * 2.6) * 0.3 + Math.sin(wx * 0.043 + seed * 5.1) * 0.15;
  }
  if (shape === 'crater') {
    // Space Mountain: a flat plain cut by bowls with raised rims, one crater per 150 px cell at most.
    const f = (wx + seed * 97) / 150;
    const c = Math.floor(f);
    const u = f - c;
    let h = 0.45 + 0.03 * Math.sin(wx * 0.02 + seed);
    if (hash01(c, seed * 1000) < 0.8) {
      const r = 0.22 + 0.16 * hash01(c + 7919, seed * 1000);
      const t = (u - 0.5) / r;
      if (Math.abs(t) < 1) h -= 0.4 * (1 - t * t);
      h += 0.3 * Math.exp(-(((Math.abs(t) - 1) / 0.24) ** 2));
    }
    return clamp01(h);
  }
  if (shape === 'gumdrop') {
    // Candy Cane Canyon: broad round domes with pinched valleys (a root of |sin| flattens the tops).
    return Math.abs(Math.sin(wx * 0.0105 + seed)) ** 0.45 * 0.85 + Math.abs(Math.sin(wx * 0.031 + seed * 2)) * 0.1;
  }
  if (shape === 'cloud') {
    // Sky Jellyfish Mountain: scalloped billows, two |sin| octaves so every crest is a puff.
    return 0.25 + Math.abs(Math.sin(wx * 0.017 + seed)) * 0.45 + Math.abs(Math.sin(wx * 0.041 + seed * 1.9)) * 0.3;
  }
  if (shape === 'works') {
    // Steampunk Slopes: flat-roofed blocks at quantised heights, some with a chimney stack.
    const f = (wx + seed * 53) / 44;
    const c = Math.floor(f);
    const u = f - c;
    let h = 0.25 + 0.5 * (Math.round(hash01(c, seed * 1000) * 4) / 4);
    if (hash01(c + 104729, seed * 1000) > 0.62 && u > 0.3 && u < 0.56) h += 0.3;
    return clamp01(h);
  }
  if (shape === 'moss') {
    // Micro Mountain: soft lumpy moss, never sharp.
    return 0.42 + Math.sin(wx * 0.0065 + seed) * 0.22 + Math.abs(Math.sin(wx * 0.029 + seed * 1.3)) * 0.22;
  }
  if (shape === 'cone') {
    // Vertigo Vents: volcanic cones with a flat top and a small vent notch in the middle.
    const f = (wx + seed * 71) / CONE_W;
    const c = Math.floor(f);
    const d = Math.abs(2 * (f - c) - 1);
    const hv = 0.7 + 0.3 * hash01(c, seed * 1000);
    let h = 0.08 + Math.max(0, Math.min(1 - d * 1.5, 0.8)) * hv;
    if (d < 0.07) h -= 0.05;
    return clamp01(h);
  }
  // 'peak' — the original ridge profile, unchanged from pre-W3 so base terrain looks identical.
  return Math.sin(wx * 0.011 + seed) * 0.55 + Math.sin(wx * 0.027 + seed * 2.3) * 0.3 + Math.sin(wx * 0.061 + seed * 4.1) * 0.15;
}

/** Identical visual-only ridge offset for the silhouette and rooted decor.
 * No terrain/physics subsystem ever calls this helper.
 */
function horizonDanceOffset(scrollX, screenX, layer, dance = 0) {
  if (!(dance > 0)) return 0;
  const wx = screenX + scrollX * layer.factor;
  return dance * (-12 + 33 * Math.sin(wx * 0.02 + layer.seed));
}

/** Screen y of the background silhouette; decor roots track its tiny sway. */
function layerYAt(shape, layer, scrollX, sx, dance = 0) {
  const h = motifProfile(shape, sx + scrollX * layer.factor, layer.seed);
  const crest = CRESTLESS.has(shape) ? 0 : (h > 0 ? h * layer.amp * 0.2 : 0);
  return GAME_HEIGHT * layer.baseY - Math.abs(h) * layer.amp - crest +
    horizonDanceOffset(scrollX, sx, layer, dance);
}

/**
 * The layer geometry a motif draws. Pure function of (motif, scrollX), so a repaint at any scroll
 * position is stable and an unknown motif can fall back without a special case at the call site.
 *
 * `baseY`/`amp`/`factor` are returned in the same units the original backdrop used (fractions of
 * GAME_HEIGHT and px); only the shape tag tells the renderer which profile function to sample.
 * @param {string|null} motif
 * @param {number} scrollX
 * @returns {{shape:string, motif:string, layers:Array<Object>}}
 */
export function motifGeometry(motif, scrollX) {
  const id = typeof motif === 'string' && MOTIFS.includes(motif) ? motif : 'ridges';
  const def = MOTIF_DEFS[id];
  const x = Number.isFinite(scrollX) ? scrollX : 0;
  return {
    motif: id,
    shape: def.shape,
    layers: def.layers.map((l) => ({
      baseY: l.baseY, amp: l.amp, factor: l.factor, seed: l.seed,
      color: l.color, fillAlpha: l.fillAlpha, lineAlpha: l.lineAlpha,
      // A per-layer phase offset derived from scroll, so the check that geometry actually varies with
      // scroll is meaningful rather than trivially true.
      phase: (x * l.factor * 0.011) % (Math.PI * 2),
    })),
  };
}

/** mulberry32 - visual-only randomness, deterministic so the sky is stable between runs. */
function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Horizontal tile the decor items repeat over; wider than the screen so nothing pops at the seams. */
const DECOR_TILE = 960;
/** Original tile phase and default anchor cull. Never change the phase when extending the cull. */
const DECOR_MARGIN = 40;
// Conservative full-animation horizontal extents, including stroke:
// planet: 15*1.9*1.9 < 55; cane: 44px arc + 13px hook + stroke;
// grass: 18px lean + 25 + 100*.48 sway + 12px width + stroke.
// Keep the wider margin even while neutral, so an accent cannot change
// which tile copy is selected near the edge. The tile has ample space.
const DECOR_CULL = Object.freeze({
  planet: 60, cane: 64, blade: 112, vent: 60,
  // pyramid: 12 px half-width; obelisk: 2.5 px half-width; kelp: 3 px sway plus stroke; bubble: r <= 3 and 1.5 px wobble;
  // stalactite: 6 px half-width; floor crystal: 4.5 px half-width.
  pyramid: 24, obelisk: 12, kelp: 40, bubble: 8, stalactite: 12, crystal: 12,
});
/** Per-motif base seed for the decor layout (any fixed odd number; changing one re-lays that motif). */
const DECOR_SEEDS = {
  stars: 0x5ca7, 'candy-stripes': 0xc4d1, jellyfish: 0x1e11, 'brass-pipes': 0xb4a5, 'dew-drops': 0xde3d, vents: 0x7e57,
  terraces: 0x7a11, currents: 0x3c0d, facets: 0x6f2b,
};
const EMPTY_DECOR = Object.freeze([]);

/** Screen x of an item anchored at tile x `x0` scrolling at `factor`, or null if it is off screen. */
function tileX(x0, scrollX, factor, margin = DECOR_MARGIN) {
  let x = (x0 - scrollX * factor) % DECOR_TILE;
  if (x < 0) x += DECOR_TILE;
  x -= DECOR_MARGIN;
  // The original anchor phase is unchanged. Recover the previous tile
  // copy on the left when its animated geometry can still be on screen.
  if (x >= DECOR_TILE - margin) x -= DECOR_TILE;
  return x < -margin || x > GAME_WIDTH + margin ? null : x;
}

/**
 * Fixed per-(motif, seed) item layout from mulberry32 (never Math.random). Rebuilt on every call (about
 * 50 PRNG draws): no module-level cache, so the output cannot depend on what was drawn before.
 */
function decorLayout(motif, seed) {
  let lay;
  const rnd = mulberry32((DECOR_SEEDS[motif] ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0);
  const items = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  const span = (lo, hi) => lo + rnd() * (hi - lo);
  if (motif === 'stars') {
    lay = {
      stars: items(36, () => ({ x0: rnd() * DECOR_TILE, y: span(4, GAME_HEIGHT * 0.5), f: span(0.01, 0.05), tw: rnd() * 6.28, bright: rnd() < 0.2 })),
      planet: { x0: span(200, 700), y: span(GAME_HEIGHT * 0.16, GAME_HEIGHT * 0.26), r: span(11, 15), tilt: span(-0.45, -0.15) },
    };
  } else if (motif === 'candy-stripes') {
    lay = {
      canes: items(6, (i) => ({ x0: (i + rnd() * 0.7) * (DECOR_TILE / 6), h: span(30, 44), flip: rnd() < 0.5 })),
      pops: items(5, (i) => ({ x0: (i + rnd() * 0.7) * (DECOR_TILE / 5), r: span(8, 12), stick: span(18, 26), color: ['magenta', 'amber', 'lime'][i % 3], ph: rnd() * 6.28 })),
    };
  } else if (motif === 'jellyfish') {
    lay = {
      jellies: items(7, (i) => {
        const size = span(7, 14);
        return { x0: (i + rnd() * 0.6) * (DECOR_TILE / 7), y: span(GAME_HEIGHT * 0.15, GAME_HEIGHT * 0.4), s: size, f: 0.03 + ((size - 7) / 7) * 0.06, color: ['magenta', 'cyan', 'lime'][i % 3], ph: rnd() * 6.28 };
      }),
    };
  } else if (motif === 'brass-pipes') {
    lay = {
      gears: items(4, (i) => ({ x0: (i + rnd() * 0.6) * (DECOR_TILE / 4), y: span(GAME_HEIGHT * 0.2, GAME_HEIGHT * 0.28), r: span(15, 24), ph: rnd() * 6.28, dir: i % 2 ? -1 : 1 })),
      pipeY: GAME_HEIGHT * 0.555,
      drops: items(15, () => rnd() < 0.3),
    };
  } else if (motif === 'dew-drops') {
    const blade = (layer, lo, hi) => (i, n) => ({ layer, x0: (i + rnd() * 0.8) * (DECOR_TILE / n), h: span(lo, hi), w: span(5, 8) * (hi / 70), lean: span(-18, 18), drop: rnd() < 0.75, dt: span(0.45, 0.8), ph: rnd() * 6.28 });
    const far = blade(0, 34, 60);
    const near = blade(1, 62, 100);
    lay = { blades: [...items(6, (i) => far(i, 6)), ...items(5, (i) => near(i, 5))] };
  } else if (motif === 'vents') {
    lay = { ph: rnd() * 6.28, wind: span(0.6, 1.2) };
  } else if (motif === 'terraces') {
    lay = {
      pyramids: items(4, (i) => ({ x0: (i + rnd() * 0.6) * (DECOR_TILE / 4), w: span(16, 24), h: span(11, 17) })),
      obelisks: items(2, (i) => ({ x0: (i + 0.2 + rnd() * 0.5) * (DECOR_TILE / 2), h: span(20, 28), w: span(3, 5), ph: rnd() * 6.28 })),
    };
  } else if (motif === 'currents') {
    lay = {
      kelp: items(6, (i) => ({ x0: (i + rnd() * 0.6) * (DECOR_TILE / 6), h: span(26, 46), ph: rnd() * 6.28, sway: span(0.8, 1.2) })),
      bubbles: items(12, () => ({ x0: rnd() * DECOR_TILE, f: span(0.02, 0.08), period: span(3200, 5200), ph: rnd(), r: span(1, 3), wob: rnd() * 6.28 })),
    };
  } else if (motif === 'facets') {
    lay = {
      stalactites: items(8, (i) => ({ x0: (i + rnd() * 0.7) * (DECOR_TILE / 8), len: span(16, 42), hw: span(3, 6), ph: rnd() * 6.28 })),
      crystals: items(4, (i) => ({ x0: (i + rnd() * 0.7) * (DECOR_TILE / 4), h: span(8, 15), hw: span(2.5, 4.5) })),
    };
  } else {
    lay = null;
  }
  return lay;
}

/** Points of an ellipse (closed polygon) centred at (cx, cy), rotated by `rot`. */
function ellipsePts(cx, cy, rx, ry, rot, n) {
  const pts = [];
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const ex = Math.cos(a) * rx;
    const ey = Math.sin(a) * ry;
    pts.push({ x: cx + ex * cr - ey * sr, y: cy + ex * sr + ey * cr });
  }
  return pts;
}

/**
 * Audit T1: the decor a W6 motif draws on top of its silhouette — the things that make the backdrop read
 * as its biome (stars and a ringed planet, candy canes, jellyfish, gears and pipes, dew drops, vent smoke).
 * `ridges`, `drift` and the base backdrop have none, so their draw calls are unchanged (BiomeFx draws those two).
 *
 * Pure function of (motif, scrollX, timeMs, seed): the item layout comes from a seeded mulberry32 and all
 * animation from `timeMs` (scene time), never Math.random or Date.now, so a repaint is repeatable.
 * Like motifGeometry it never names a colour, only a palette KEY, and never `danger`: hazards must stay the
 * only thing on screen drawn in the hazard colour.
 *
 * Each primitive has `depth`: -1 = in the sky (before every layer), k = right after silhouette layer k.
 * Kinds: `poly` {pts, fillAlpha, lineAlpha}, `line` {pts (open polyline), alpha, width},
 * `circle` {x, y, r, fillAlpha, lineAlpha}, `rect` {x, y, w, h, alpha}; all carry `color` (a palette key).
 * @param {string|null} motif
 * @param {number} scrollX camera scroll X (world px)
 * @param {number} [timeMs=0] scene time
 * @param {number} [seed=0] layout seed (Background uses 0; any integer gives a different but stable layout)
 * @param {{bees?:boolean}} [o] Micro glow-up: `bees: false` leaves out the dew-drops bees (systems/MicroBees.js;
 *   the perf comparison switch). Default on. Bee primitives carry `bee: id`.
 * @returns {ReadonlyArray<Object>} primitives in draw order
 */
// Presentation-only audition tuning, in native pixels/radians.
const DECOR_DANCE = Object.freeze({
  gearRock: 1.4,
  ventLift: 56, ventExpansion: 1.45, ventMouth: 7,
  grassSwayBase: 25, grassSwayPerHeight: 0.48, grassBow: 0.19,
  caneSwingAngle: 2.1, caneSwingMs: 165, popLift: 39, popSway: 17, popGrow: 0.35, popSpin: 1.8,
  jellyLift: 42, jellySquash: 1.05, jellyTentacle: 0.24,
});

export function motifDecor(motif, scrollX, timeMs = 0, seed = 0, o = {}) {
  if (typeof motif !== 'string' || !DECOR_SEEDS[motif] || !MOTIFS.includes(motif)) return EMPTY_DECOR;
  const sx = Number.isFinite(scrollX) ? scrollX : 0;
  const t = Number.isFinite(timeMs) ? timeMs : 0;
  const lay = decorLayout(motif, Number.isFinite(seed) ? Math.trunc(seed) : 0);
  const def = MOTIF_DEFS[motif];
  const dance = Number.isFinite(o.dance) ? Math.min(1, Math.max(0, o.dance)) : 0;
  const horizonDance = Number.isFinite(o.horizonDance)
    ? Math.min(1, Math.max(0, o.horizonDance)) : 0;
  const out = [];
  const W = GAME_WIDTH;
  const H = GAME_HEIGHT;

  if (motif === 'stars') {
    for (const st of lay.stars) {
      const x = tileX(st.x0, sx, st.f);
      if (x === null || x < -2 || x > W + 2) continue;
      const alpha = 0.3 + 0.4 * (0.5 + 0.5 * Math.sin(t / 450 + st.tw));
      if (st.bright) {
        out.push({ kind: 'line', depth: -1, color: 'cyan', alpha, width: 1, pts: [{ x: x - 3, y: st.y }, { x: x + 3, y: st.y }] });
        out.push({ kind: 'line', depth: -1, color: 'cyan', alpha, width: 1, pts: [{ x, y: st.y - 3 }, { x, y: st.y + 3 }] });
      } else {
        out.push({ kind: 'rect', depth: -1, color: 'text', alpha, x: Math.floor(x), y: Math.floor(st.y), w: 1, h: 1 });
      }
    }
    const pl = lay.planet;
    const px = tileX(pl.x0, sx, 0.012, DECOR_CULL.planet);
    if (px !== null) {
      const r = pl.r * (1 + 0.9 * dance);
      const py=pl.y-28*dance;
      out.push({ kind: 'circle', depth: -1, color: 'lime', fillAlpha: 0.2, lineAlpha: 0.6, x: px, y: py, r });
      out.push({ kind: 'poly', depth: -1, color: 'amber', fillAlpha: 0, lineAlpha: 0.65, pts: ellipsePts(px, py, r * 1.9, r * 0.42, pl.tilt, 20) });
    }
  } else if (motif === 'candy-stripes') {
    // Candy-cane sky: slanted alternating bands across the upper sky, scrolling slowly.
    const P = 28;
    const yb = H * 0.5;
    const K = yb * 0.4;
    const off = sx * 0.04;
    // First band whose top edge reaches the screen; the last one must cover the bottom-right corner,
    // which the slant pushes K px to the left of its top edge.
    for (let k = Math.floor(off / P); ; k++) {
      const x = k * P - off;
      if (x > W + K) break;
      out.push({
        kind: 'poly', depth: -1, color: k % 2 === 0 ? 'magenta' : 'text', fillAlpha: 0.05, lineAlpha: 0,
        pts: [{ x, y: 0 }, { x: x + P, y: 0 }, { x: x + P - K, y: yb }, { x: x - K, y: yb }],
      });
    }
    // Candy canes standing on the far ridge: a striped stick and hook, drawn as alternating segments.
    const L0 = def.layers[0];
    for (const c of lay.canes) {
      const x = tileX(c.x0, sx, L0.factor, DECOR_CULL.cane);
      if (x === null) continue;
      const yB = layerYAt(def.shape, L0, sx, x, horizonDance) + 2;
      const dir = c.flip ? -1 : 1;
      // A springy, alternating bend. Arc length stays constant, and the hook
      // follows the tip tangent instead of stretching sideways with the stem.
      const theta = dance * DECOR_DANCE.caneSwingAngle *
        Math.sin(t / DECOR_DANCE.caneSwingMs + c.x0 * .019);
      const centre = (u) => Math.abs(theta) < 1e-8
        ? { x, y: yB - c.h * u }
        : { x: x + c.h * (1 - Math.cos(theta * u)) / theta,
            y: yB - c.h * Math.sin(theta * u) / theta };
      const tip = centre(1);
      const cs = Math.cos(theta), sn = Math.sin(theta);
      const hook = (dx, dy) => ({
        x: tip.x + dx * cs - dy * sn,
        y: tip.y + dx * sn + dy * cs,
      });
      const path = [];
      for (let y = yB; y > yB - c.h; y -= 5) {
        path.push(Math.abs(theta) < 1e-8 ? { x, y } : centre((yB - y) / c.h));
      }
      for (let i = 0; i <= 6; i++) {
        const a = Math.PI - (i / 6) * Math.PI;
        path.push(hook(dir * (6 + Math.cos(a) * 6), -Math.sin(a) * 6));
      }
      path.push(hook(dir * 12, 5));
      // One white stroke for the whole cane, then a red stripe on every other segment.
      out.push({ kind: 'line', depth: 0, color: 'text', alpha: 0.7, width: 3, pts: path });
      for (let i = 0; i < path.length - 1; i += 2) {
        out.push({ kind: 'line', depth: 0, color: 'magenta', alpha: 0.8, width: 3, pts: [path[i], path[i + 1]] });
      }
    }
    // Lollipops on the near ridge: stick, disc, and a slowly turning spiral.
    const L1 = def.layers[1];
    for (const lp of lay.pops) {
      const x = tileX(lp.x0, sx, L1.factor);
      if (x === null) continue;
      const yB = layerYAt(def.shape, L1, sx, x, horizonDance) + 2;
      const accent = dance * (0.85 + 0.15 * Math.sin(t / 240 + lp.ph));
      const sway = DECOR_DANCE.popSway * accent * Math.sin(lp.ph);
      const cx = x + sway;
      const cy = yB - lp.stick - lp.r - accent * DECOR_DANCE.popLift;
      const radius = lp.r * (1 + DECOR_DANCE.popGrow * accent);
      const stem = [{ x, y: yB }, { x: cx, y: cy + radius }];
      out.push({ kind: 'line', depth: 1, color: 'text', alpha: 0.55, width: 2, pts: stem });
      out.push({ kind: 'circle', depth: 1, color: lp.color, fillAlpha: 0.32, lineAlpha: 0.75, x: cx, y: cy, r: radius });
      const spiral = [];
      const spin = t * 0.001 + lp.ph + accent * DECOR_DANCE.popSpin;
      for (let i = 0; i <= 16; i++) {
        const a = spin + (i / 16) * Math.PI * 3.5;
        const rr = (i / 16) * radius * 0.85;
        spiral.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
      }
      out.push({ kind: 'line', depth: 1, color: 'text', alpha: 0.6, width: 1, pts: spiral });
    }
  } else if (motif === 'jellyfish') {
    for (const j of lay.jellies) {
      const x = tileX(j.x0, sx, j.f);
      if (x === null) continue;
      // Phase-varied accent gains keep the school from moving as one rigid sprite.
      const accent = dance * (0.83 + 0.17 * Math.sin(t / 230 + j.ph));
      const pulse = 1 + 0.08 * Math.sin(t / 520 + j.ph) + DECOR_DANCE.jellySquash * accent;
      const baseY = j.y + Math.sin(t / 1400 + j.ph) * 5;
      const y = baseY - Math.min(DECOR_DANCE.jellyLift * accent, Math.max(0, baseY - j.s * 0.8 - 4));
      const rx = j.s * pulse;
      const ry = (j.s * 0.8) / pulse;
      const bell = [];
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI + (i / 10) * Math.PI;
        bell.push({ x: x + Math.cos(a) * rx, y: y + Math.sin(a) * ry });
      }
      // Scalloped skirt along the bottom of the bell.
      for (let i = 1; i < 5; i++) bell.push({ x: x + rx - (i / 5) * 2 * rx, y: y + (i % 2 ? 2 : 0) });
      out.push({ kind: 'poly', depth: -1, color: j.color, fillAlpha: 0.22, lineAlpha: 0.6, pts: bell });
      for (let k = 0; k < 4; k++) {
        const bx = x - rx * 0.6 + (k / 3) * rx * 1.2;
        const len = j.s * 2.2 * (1 - DECOR_DANCE.jellyTentacle * accent);
        const tend = [];
        for (let i = 0; i <= 5; i++) {
          const u = i / 5;
          tend.push({ x: bx + Math.sin(t / 650 + j.ph + k * 0.7 + u * 3) * u * 3, y: y + 2 + u * len });
        }
        out.push({ kind: 'line', depth: -1, color: j.color, alpha: 0.45, width: 1, pts: tend });
      }
    }
  } else if (motif === 'brass-pipes') {
    // Gears turning behind the factory roofline (scene time drives the rotation).
    for (const gr of lay.gears) {
      const x = tileX(gr.x0, sx, 0.06);
      if (x === null) continue;
      const teeth = Math.max(6, Math.round(gr.r / 2.4));
      const rot = gr.ph + gr.dir * t * (0.012 / gr.r) + dance * DECOR_DANCE.gearRock * gr.dir;
      const pts = [];
      for (let i = 0; i < teeth; i++) {
        const a = rot + (i / teeth) * Math.PI * 2;
        const st = (Math.PI * 2) / teeth;
        pts.push({ x: x + Math.cos(a) * gr.r, y: gr.y + Math.sin(a) * gr.r });
        pts.push({ x: x + Math.cos(a + st * 0.15) * (gr.r + 4), y: gr.y + Math.sin(a + st * 0.15) * (gr.r + 4) });
        pts.push({ x: x + Math.cos(a + st * 0.45) * (gr.r + 4), y: gr.y + Math.sin(a + st * 0.45) * (gr.r + 4) });
        pts.push({ x: x + Math.cos(a + st * 0.6) * gr.r, y: gr.y + Math.sin(a + st * 0.6) * gr.r });
      }
      out.push({ kind: 'poly', depth: -1, color: 'amber', fillAlpha: 0.16, lineAlpha: 0.55, pts });
      out.push({ kind: 'circle', depth: -1, color: 'amber', fillAlpha: 0, lineAlpha: 0.55, x, y: gr.y, r: gr.r * 0.38 });
      // An asymmetric reference spoke makes the actual rotation readable:
      // identical teeth alone visually alias as the wheel rocks.
      for (const [offset, width] of [[0, 3], [Math.PI * 0.7, 1], [Math.PI * 1.35, 1]]) {
        const a = rot + offset;
        out.push({ kind: 'line', depth: -1, color: 'amber', alpha: 0.72, width,
          pts: [{ x: x + Math.cos(a) * gr.r * 0.38, y: gr.y + Math.sin(a) * gr.r * 0.38 },
            { x: x + Math.cos(a) * gr.r * 0.91, y: gr.y + Math.sin(a) * gr.r * 0.91 }] });
      }
    }
    // A brass pipe run in front of the far roofline: pipe, highlight, flanges, and some drop pipes.
    const L0 = def.layers[0];
    const py = lay.pipeY;
    out.push({ kind: 'line', depth: 0, color: 'amber', alpha: 0.5, width: 4, pts: [{ x: -4, y: py }, { x: W + 4, y: py }] });
    out.push({ kind: 'line', depth: 0, color: 'text', alpha: 0.22, width: 1, pts: [{ x: -4, y: py - 1 }, { x: W + 4, y: py - 1 }] });
    const FL = 64;
    const off = sx * L0.factor;
    const k0 = Math.floor(off / FL);
    for (let k = k0; ; k++) {
      const x = k * FL - off;
      if (x > W + 4) break;
      out.push({ kind: 'rect', depth: 0, color: 'amber', alpha: 0.6, x: x - 2, y: py - 4, w: 4, h: 8 });
      if (lay.drops[((k % 15) + 15) % 15]) {
        const yb = H * 0.68;
        out.push({ kind: 'line', depth: 0, color: 'amber', alpha: 0.45, width: 3, pts: [{ x: x + 10, y: py }, { x: x + 10, y: yb }] });
        out.push({ kind: 'circle', depth: 0, color: 'amber', fillAlpha: 0.4, lineAlpha: 0.6, x: x + 10, y: py, r: 3 });
      }
    }
  } else if (motif === 'dew-drops') {
    for (const b of lay.blades) {
      const L = def.layers[b.layer];
      const x = tileX(b.x0, sx, L.factor, DECOR_CULL.blade);
      if (x === null) continue;
      const yB = layerYAt(def.shape, L, sx, x, horizonDance) + 3;
      // Neighbouring blades share a travelling wave, with a local phase offset.
      // The envelope gates the entire movement, so OFF is exactly neutral.
      const wave = Math.sin(t / 330 - b.x0 / 105 + b.ph * .22);
      const beatSway = dance * (DECOR_DANCE.grassSwayBase + b.h * DECOR_DANCE.grassSwayPerHeight) * wave;
      const bow = dance * DECOR_DANCE.grassBow * b.h * (0.65 + 0.35 * Math.abs(wave));
      const centre = (u) => ({
        x: x + (b.lean + beatSway) * u * u,
        y: yB - b.h * u + bow * u * u,
      });
      const left = [];
      const right = [];
      for (let i = 0; i <= 5; i++) {
        const u = i / 5;
        const c = centre(u);
        const hw = b.w * (1 - u);
        left.push({ x: c.x - hw, y: c.y });
        right.push({ x: c.x + hw, y: c.y });
      }
      out.push({ kind: 'poly', depth: b.layer, color: 'lime', fillAlpha: 0.18, lineAlpha: 0.5, pts: [...left, ...right.reverse()] });
      if (b.drop) {
        const c = centre(b.dt);
        const r = 3.5 + b.h / 16;
        const dx = c.x + (b.lean >= 0 ? -1 : 1) * b.w * (1 - b.dt) * 0.4;
        const dy = c.y - r * 0.6;
        out.push({ kind: 'circle', depth: b.layer, color: 'cyan', fillAlpha: 0.3, lineAlpha: 0.75, x: dx, y: dy, r });
        out.push({ kind: 'circle', depth: b.layer, color: 'text', fillAlpha: 0.5 + 0.4 * Math.sin(t / 900 + b.ph), lineAlpha: 0, x: dx - r * 0.35, y: dy - r * 0.35, r: Math.max(1, r * 0.3) });
      }
    }
    // Micro glow-up: HUGE bees (they are ordinary bees; the rider is the micro one). After the near layer and its
    // blades, so a bee flies over the moss but under the terrain, the hazards and everything else in the run.
    if (!(o && o.bees === false)) {
      const seedI = Number.isFinite(seed) ? Math.trunc(seed) : 0;
      for (const d of beePrimitives(beesAt(sx, t, seedI), def.layers.length - 1)) out.push(d);
    }
  } else if (motif === 'vents') {
    // A plume over every active cone, on the same layer as its cone, so the near ridge hides far smoke.
    def.layers.forEach((L, li) => {
      const s71 = L.seed * 71;
      const off = sx * L.factor;
      const c0 = Math.floor((off - DECOR_CULL.vent + s71) / CONE_W);
      const c1 = Math.floor((off + W + DECOR_CULL.vent + s71) / CONE_W);
      const plumeH = li === 0 ? 58 : 44;
      for (let c = c0; c <= c1; c++) {
        if (hash01(c, L.seed * 1000 + 17) < 0.25) continue;
        const cx = (c + 0.5) * CONE_W - s71 - off;
        if (cx < -DECOR_CULL.vent || cx > W + DECOR_CULL.vent) continue;
        const top = layerYAt(def.shape, L, sx, cx, horizonDance) + 1;
        out.push({ kind: 'circle', depth: li, color: 'amber', fillAlpha: 0.35, lineAlpha: 0, x: cx, y: top, r: 4 + dance * DECOR_DANCE.ventMouth });
        const cell = hash01(c, 4242);
        // Steam expands as a column on accents, then contracts with the
        // envelope. Keep young puffs near the mouth; older puffs billow.
        const breath = dance * (0.85 + 0.15 * Math.sin(t / 320 + cell * Math.PI * 2));
        for (let k = 0; k < 6; k++) {
          const age = (((t / 3800 + k / 6 + cell) % 1) + 1) % 1;
          out.push({
            kind: 'circle', depth: li, color: 'text', fillAlpha: 0.3 * (1 - age), lineAlpha: 0,
            x: cx + age * 14 * lay.wind + Math.sin(age * 5 + lay.ph + c) * 3,
            y: top - 4 - age * (plumeH + DECOR_DANCE.ventLift * breath),
            r: (2.5 + age * 8) * (li === 0 ? 1 : 0.8) * (1 + DECOR_DANCE.ventExpansion * breath * (0.45 + 0.55 * age)),
          });
        }
      }
    });
  } else if (motif === 'terraces') {
    // Distant pyramids on the far bench line (outlined, with step lines), then obelisks on the near one. Each
    // obelisk's apex glint pulses on scene time and brightens with the dance accent.
    const L0 = def.layers[0];
    for (const p of lay.pyramids) {
      const x = tileX(p.x0, sx, L0.factor, DECOR_CULL.pyramid);
      if (x === null) continue;
      const yB = layerYAt(def.shape, L0, sx, x, horizonDance) + 2;
      const hw = p.w / 2;
      out.push({ kind: 'poly', depth: 0, color: 'amber', fillAlpha: 0.1, lineAlpha: 0.5,
        pts: [{ x, y: yB - p.h }, { x: x + hw, y: yB }, { x: x - hw, y: yB }] });
      // Step lines across the face; each sits at a third of the height and is narrower than the one below.
      for (let k = 1; k <= 2; k++) {
        const y = yB - p.h * (k / 3);
        const half = hw * (1 - k / 3);
        out.push({ kind: 'line', depth: 0, color: 'amber', alpha: 0.4, width: 1, pts: [{ x: x - half, y }, { x: x + half, y }] });
      }
    }
    const L1 = def.layers[1];
    for (const o of lay.obelisks) {
      const x = tileX(o.x0, sx, L1.factor, DECOR_CULL.obelisk);
      if (x === null) continue;
      const yB = layerYAt(def.shape, L1, sx, x, horizonDance) + 2;
      const hw = o.w / 2;
      const top = yB - o.h;
      out.push({ kind: 'poly', depth: 1, color: 'magenta', fillAlpha: 0.2, lineAlpha: 0.6,
        pts: [{ x: x - hw, y: yB }, { x: x + hw, y: yB }, { x: x + hw, y: top + o.w }, { x, y: top }, { x: x - hw, y: top + o.w }] });
      out.push({ kind: 'circle', depth: 1, color: 'text', fillAlpha: 0.3 + 0.3 * Math.sin(t / 600 + o.ph) + 0.3 * dance, lineAlpha: 0, x, y: top, r: 1.5 });
    }
  } else if (motif === 'currents') {
    // Kelp rooted on the seafloor (the near layer) and swaying on scene time, with bubbles rising past every layer.
    const L2 = def.layers[2];
    for (const k of lay.kelp) {
      const x = tileX(k.x0, sx, L2.factor, DECOR_CULL.kelp);
      if (x === null) continue;
      const yB = layerYAt(def.shape, L2, sx, x, horizonDance) + 4;
      // A small ambient sway always runs; the dance accent widens it. The tip moves most, the root not at all.
      const amp = (2 + 3 * dance) * k.sway;
      const blade = [];
      for (let i = 0; i <= 6; i++) {
        const u = i / 6;
        blade.push({ x: x + Math.sin(t / 900 + k.ph + u * 2.2) * amp * u, y: yB - k.h * u });
      }
      out.push({ kind: 'line', depth: 2, color: 'lime', alpha: 0.55, width: 2, pts: blade });
    }
    for (const b of lay.bubbles) {
      const x = tileX(b.x0, sx, b.f, DECOR_CULL.bubble);
      if (x === null) continue;
      // Each bubble climbs over its period and wraps back to the bottom; y stays within the screen.
      const rise = (((t / b.period + b.ph) % 1) + 1) % 1;
      const y = H * 0.92 * (1 - rise);
      out.push({ kind: 'circle', depth: 2, color: 'cyan', fillAlpha: 0.1, lineAlpha: 0.55, x: x + Math.sin(t / 500 + b.wob) * 1.5, y, r: b.r });
    }
  } else if (motif === 'facets') {
    // Stalactites hang from the top edge in the cave ceiling, each with a sparkling tip. Floor crystals stand on the near layer.
    for (const s of lay.stalactites) {
      const x = tileX(s.x0, sx, 0.03, DECOR_CULL.stalactite);
      if (x === null) continue;
      out.push({ kind: 'poly', depth: -1, color: 'cyan', fillAlpha: 0.12 + 0.3 * dance, lineAlpha: 0.5,
        pts: [{ x: x - s.hw, y: 0 }, { x: x + s.hw, y: 0 }, { x, y: s.len }] });
      out.push({ kind: 'circle', depth: -1, color: 'text', fillAlpha: 0.25 + 0.25 * Math.sin(t / 500 + s.ph), lineAlpha: 0, x, y: s.len, r: 1.2 });
    }
    const L1 = def.layers[1];
    for (const c of lay.crystals) {
      const x = tileX(c.x0, sx, L1.factor, DECOR_CULL.crystal);
      if (x === null) continue;
      const yB = layerYAt(def.shape, L1, sx, x, horizonDance) + 2;
      out.push({ kind: 'poly', depth: 1, color: 'magenta', fillAlpha: 0.25, lineAlpha: 0.6,
        pts: [{ x: x - c.hw, y: yB }, { x: x + c.hw, y: yB }, { x, y: yB - c.h }] });
    }
  }
  return out;
}

export class Background {
  /**
   * @param {Phaser.Scene} scene
   * @param {Object<string,number>} palette
   */
  constructor(scene, palette) {
    this.scene = scene;
    this.palette = palette;
    this.motif = null; // null = base backdrop ('ridges'), so pre-W3 runs are unchanged
    this.skin = null; // #65: 'pixel' = BiomeFx draws the sky and ridgelines (Debutmont's SVG art); null = drawn here
    this.decorSeed = 0; // layout seed for motifDecor; fixed so a biome's backdrop looks the same every run
    this.bees = true; // Micro glow-up: draw the dew-drops bees (false = the perf comparison baseline)
    this.danceStrength = 0; // frame-local presentation input for BiomeFx
    this.beeCount = 0; // bees drawn in the last frame (the built-game gate reads it)
    this.gfx = scene.add.graphics().setScrollFactor(0).setDepth(-100);
    this.atmo = new Atmosphere(scene); // #636 sky poster, speed tunnel and ambient motes (draw-only)
    this._lvlT = -1e9;
    this._reduced = false;
    const rnd = mulberry32(0xb175);
    this.stars = [];
    for (let i = 0; i < STAR_POOL; i++) {
      this.stars.push({ x: rnd() * TILE, y: rnd() * GAME_HEIGHT * 0.8, z: 0.02 + rnd() * 0.1, tw: rnd() * 6.28, s: rnd() < 0.15 ? 2 : 1 });
    }
  }

  /** @param {Object<string,number>} palette @returns {void} */
  setPalette(palette) {
    this.palette = palette;
  }

  /**
   * #65: hand the sky bands and the ridgelines to the pixel-art layers (BiomeFx) or take them back. Stars, sun and the
   * data grid stay here either way.
   * @param {string|null} skin 'pixel' | null
   * @returns {void}
   */
  setSkin(skin) {
    this.skin = skin === 'pixel' ? 'pixel' : null;
  }

  /**
   * W3: switch the background motif. Passing null/undefined returns to the base backdrop, which is what
   * the biome-exit path does — a motif must not outlive the sector that owns it.
   * @param {string|null} motif
   * @returns {void}
   */
  setMotif(motif) {
    this.motif = typeof motif === 'string' && MOTIFS.includes(motif) ? motif : null;
  }

  /**
   * One sample of a layer's height at a world x, per shape. Every profile returns -1..1 before amplitude
   * so section heights stay comparable between motifs.
   * @param {string} shape @param {number} wx @param {number} seed @returns {number}
   */
  _profile(shape, wx, seed) {
    return motifProfile(shape, wx, seed);
  }

  /**
   * Draw one motif layer. The pre-W3 `_ridge` is this function with shape 'peak', which is why base
   * terrain still looks identical: same profile, same sampling step, same fill/stroke alphas.
   * @param {Phaser.GameObjects.Graphics} g
   * @param {number} scrollX
   * @param {Object} layer a layer from motifGeometry()
   * @param {Object<string,number>} palette
   * @param {string} shape
   * @returns {void}
   */
  _layer(g, scrollX, layer, palette, shape, dance = 0, idx = 0, count = 1) {
    const step = 8;
    const off = scrollX * layer.factor;
    const baseY = GAME_HEIGHT * layer.baseY;
    let color = palette[layer.color] != null ? palette[layer.color] : palette.cyan;
    // value separation: the far layer is darker and cooler, the near layer a touch stronger
    const far = count > 1 && idx === 0;
    const near = count > 1 && idx === count - 1;
    if (far) color = mixColor(mixColor(color, palette.bgAlt, 0.45), palette.cyan, 0.12);
    const fa = far ? layer.fillAlpha * 0.8 : near ? Math.min(0.3, layer.fillAlpha * 1.2) : layer.fillAlpha;
    const la = far ? layer.lineAlpha * 0.75 : near ? Math.min(0.8, layer.lineAlpha * 1.15) : layer.lineAlpha;
    const pts = [{ x: 0, y: GAME_HEIGHT }];
    for (let sx = 0; sx <= GAME_WIDTH + step; sx += step) {
      const wx = sx + off;
      const h = this._profile(shape, wx, layer.seed);
      // Sharpen crests slightly (wireframe-mountain feel). Step/facet shapes already carry their own
      // character from _profile, so the extra crest term only applies to the smooth profiles.
      const crest = CRESTLESS.has(shape) ? 0 : (h > 0 ? h * layer.amp * 0.2 : 0);
      // Only the decorative horizon dances; the terrain mesh and collision
      // geometry are owned by separate systems and never use this offset.
      const sway = horizonDanceOffset(scrollX, sx, layer, dance);
      pts.push({ x: sx, y: baseY - Math.abs(h) * layer.amp - crest + sway });
    }
    pts.push({ x: GAME_WIDTH + step, y: GAME_HEIGHT });
    g.fillStyle(palette.bg, 1);
    g.fillPoints(pts, true);
    g.fillStyle(color, fa);
    g.fillPoints(pts, true);
    g.lineStyle(1, color, la);
    g.strokePoints(pts.slice(1, -1), false, false);
  }

  /**
   * Draw the decor primitives at one depth (see motifDecor). Colour keys resolve through the palette the
   * same way _layer's do, so colour-blind mode and biome tints apply to decor too.
   * @param {Phaser.GameObjects.Graphics} g
   * @param {ReadonlyArray<Object>} decor
   * @param {number} depth
   * @param {Object<string,number>} palette
   * @returns {void}
   */
  _decor(g, decor, depth, palette) {
    for (const d of decor) {
      if (d.depth !== depth) continue;
      const color = palette[d.color] != null ? palette[d.color] : palette.cyan;
      if (d.kind === 'rect') {
        g.fillStyle(color, d.alpha);
        g.fillRect(d.x, d.y, d.w, d.h);
      } else if (d.kind === 'line') {
        g.lineStyle(d.width, color, d.alpha);
        if (d.pts.length === 2) g.lineBetween(d.pts[0].x, d.pts[0].y, d.pts[1].x, d.pts[1].y);
        else g.strokePoints(d.pts, false, false);
      } else if (d.kind === 'circle') {
        if (d.fillAlpha > 0) {
          g.fillStyle(color, d.fillAlpha);
          g.fillCircle(d.x, d.y, d.r);
        }
        if (d.lineAlpha > 0) {
          g.lineStyle(1, color, d.lineAlpha);
          g.strokeCircle(d.x, d.y, d.r);
        }
      } else if (d.kind === 'poly') {
        if (d.fillAlpha > 0) {
          g.fillStyle(color, d.fillAlpha);
          g.fillPoints(d.pts, true);
        }
        if (d.lineAlpha > 0) {
          g.lineStyle(1, color, d.lineAlpha);
          g.strokePoints(d.pts, true, true);
        }
      }
    }
  }

  /**
   * Currents only: faint cyan light shafts slanting down from the surface. Alpha stays at or below 0.08.
   * @param {Phaser.GameObjects.Graphics} g
   * @param {Object<string,number>} p palette
   * @param {number} scrollX
   * @returns {void}
   */
  _lightShafts(g, p, scrollX) {
    const off = (scrollX * 0.03) % 110;
    const bottom = GAME_HEIGHT * 0.85;
    const slant = 70;
    for (let i = 0; i < 5; i++) {
      const x = i * 110 + 20 - off;
      const w = 26 + (i % 2) * 14;
      g.fillStyle(p.cyan, 0.06);
      g.fillPoints([{ x, y: 0 }, { x: x + w, y: 0 }, { x: x + w - slant, y: bottom }, { x: x - slant, y: bottom }], true);
    }
  }

  _ridge(g, scrollX, factor, baseY, amp, seed, color, fillAlpha, lineAlpha) {
    const step = 8;
    const off = scrollX * factor;
    const pts = [{ x: 0, y: GAME_HEIGHT }];
    for (let sx = 0; sx <= GAME_WIDTH + step; sx += step) {
      const wx = sx + off;
      const h = Math.sin(wx * 0.011 + seed) * 0.55 + Math.sin(wx * 0.027 + seed * 2.3) * 0.3 + Math.sin(wx * 0.061 + seed * 4.1) * 0.15;
      // sharpen peaks a little (wireframe-mountain feel)
      const y = baseY - Math.abs(h) * amp - (h > 0 ? h * amp * 0.2 : 0);
      pts.push({ x: sx, y });
    }
    pts.push({ x: GAME_WIDTH + step, y: GAME_HEIGHT });
    g.fillStyle(this.palette.bg, 1);
    g.fillPoints(pts, true);
    g.fillStyle(color, fillAlpha);
    g.fillPoints(pts, true);
    g.lineStyle(1, color, lineAlpha);
    g.strokePoints(pts.slice(1, -1), false, false);
  }

  /**
   * @param {number} scrollX camera scroll X (world px).
   * @param {number} timeMs
   * @param {number} speedPxS rider speed (streaks the grid at high speed).
   * @returns {void}
   */
  update(scrollX, timeMs, speedPxS = 0, danceStrength = 0) {
    const g = this.gfx;
    const p = this.palette;
    this.danceStrength = Number.isFinite(danceStrength) ? Math.max(0,Math.min(1,danceStrength)) : 0;
    const dance = biomeDanceStyle(this.motif,this.danceStrength);
    g.clear();
    const at = this.atmo;
    if (timeMs - this._lvlT > 1000 || timeMs < this._lvlT) { this._lvlT = timeMs; this._reduced = reducedMotionOf(this.scene); at.refreshLevel(this._reduced); }
    const lvl = at.level;
    const reduced = this._reduced;
    const motionOk = !reduced && lvl !== 'off';
    // Per-motif sky (SKY_PRESETS + SKY_LOOKS).
    const sky = skyPresetFor(this.motif);
    const look = skyLookFor(this.motif);
    const pixel = this.skin === 'pixel';
    const pal = at.derive(p, look, sky.bands);
    at.setAmbient(look.ambient);
    // beat pulse: a subtle one-step brighten per music accent (0..3), off with reduced motion / effects off
    const pulse = motionOk ? Math.round(visibleDanceStrength(this.danceStrength) * 3) : 0;
    // Screen-space graphics inherit camera rotation despite scrollFactor 0 (Pulp Drone needs horizontal overscan).
    const skyPad = Math.abs(this.scene?.cameras?.main?.rotation||0)>1e-7?16:0;
    if (!pixel) drawSkyBands(g, p, pal, sky.bands, skyPad);
    // stars: the first `sky.stars` of the pool, stepped twinkle, above the horizon only
    const starN = Math.min(sky.stars, this.stars.length);
    const tw = motionOk ? timeMs / 520 : 0;
    const yMax = HORIZON_Y - 8;
    for (let si = 0; si < starN; si++) {
      const s = this.stars[si];
      let x = (s.x - scrollX * s.z) % TILE;
      if (x < 0) x += TILE;
      if (x > GAME_WIDTH) continue;
      const lv = Math.floor((Math.sin(tw + s.tw) + 1) * 1.99); // 0..3
      const y = Math.floor(s.y / (GAME_HEIGHT * 0.8) * yMax);
      g.fillStyle(s.s > 1 ? p.cyan : p.text, [0.25, 0.5, 0.78, 1][lv]);
      g.fillRect(Math.floor(x), y, s.s, s.s);
      if (lv === 3 && s.s > 1) { g.fillStyle(p.text, 0.45); g.fillRect(Math.floor(x) - 2, y, 1, 1); g.fillRect(Math.floor(x) + 3, y, 1, 1); g.fillRect(Math.floor(x), y - 2, 1, 1); }
    }
    at.drawShootingStar(g, p, timeMs, reduced, look.shoot > 0 && sky.stars > 0);
    // sun: striped (default), a moon, a plain glow, rays, or none. It sways slowly with the camera (pure function).
    const sunX = Math.round(GAME_WIDTH * 0.7 + Math.sin(scrollX * 0.0006) * 22);
    const sunY = HORIZON_Y - 22 + (look.sunDy || 0);
    const R = 42;
    // Real-sound-transient response, NOT a verified beat grid: width/height squish around the same centre.
    const {widthRadius:rx,heightRadius:ry}=sunDanceGeometry(dance.sun,R);
    if (sky.sun !== 'none') drawHorizonGlow(g, p, pal, pulse);
    if (sky.sun === 'striped') drawStripedSun(g, pal, sunX, sunY, rx, ry, timeMs, !motionOk, pulse);
    else if (sky.sun === 'moon') drawMoon(g, p, pal, sunX, sunY - 30, pulse);
    else if (sky.sun === 'glow') drawGlowSun(g, pal, sunX, HORIZON_Y - 8, rx * 1.2, ry * 1.2, pulse);
    else if (sky.sun === 'rays') drawRaySun(g, p, pal, sunX, sunY - 6, timeMs, !motionOk, pulse);
    if (look.hero === 'heat') drawHeatShimmer(g, pal, timeMs, !motionOk);
    // perspective floor behind the far ridge (fills in the valleys); creeps slower under reduced motion / effects off
    if (pal.grid && !pixel) {
      const dt = at._gridT == null ? 0 : Math.max(0, Math.min(100, timeMs - at._gridT));
      at._gridT = timeMs;
      at.gridPhase = (at.gridPhase + dt / 1000 * (0.35 + Math.min(1.4, speedPxS / 700)) * (motionOk ? 1 : 0.12)) % 1;
      drawGridFloor(g, p, pal, sunX, scrollX, at.gridPhase, look.gridA, pulse, true);
    }
    if (look.hero === 'shafts') drawLightShafts(g, p, scrollX, timeMs, !motionOk, pulse);
    else if (look.hero === 'crystal') drawCrystalGlow(g, p, scrollX, timeMs, !motionOk, pulse);
    at.drawAmbient(g, 0, p, scrollX, timeMs, reduced);
    // ridges / biome motif
    const geom = motifGeometry(this.motif, scrollX);
    // Audit T1: W6 motifs add decor between/over their layers.
    const decor = this.motif ? motifDecor(this.motif, scrollX, timeMs, this.decorSeed,
      { bees: this.bees, dance: dance.decor,
        horizonDance: dance.horizon }) : EMPTY_DECOR;
    let beeMask = 0;
    for (const d of decor) if (d.bee !== undefined) beeMask |= 1 << d.bee;
    let bees = 0;
    for (; beeMask; beeMask &= beeMask - 1) bees += 1;
    this.beeCount = bees;
    if (decor.length) this._decor(g, decor, -1, p);
    const nl = pixel ? 0 : geom.layers.length;
    for (let i = 0; i < nl; i++) {
      this._layer(g, scrollX, geom.layers[i], p, geom.shape, dance.horizon, i, nl);
      if (decor.length) this._decor(g, decor, i, p);
    }
    // speed tunnel: tiered radial lines from the vanishing point (behind the terrain, so it frames the sky)
    at.drawTunnel(g, p, speedPxS, timeMs, reduced, GAME_WIDTH * 0.5, GAME_HEIGHT * 0.5);
  }

  /** @returns {void} */
  destroy() {
    if (this.gfx) this.gfx.destroy();
    this.gfx = null;
  }
}
