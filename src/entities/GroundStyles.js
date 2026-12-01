/**
 * Per-biome GROUND styles for TerrainMesh._drawChunk. Draw-only: nothing here touches physics, the generator, the
 * replay, or any RNG. Decoration positions come from `hash32` of an integer world-x (plus a per-style salt), so a
 * redraw (palette toggle) and a fresh draw paint identical pixels.
 *
 * What a style may change: the contour pattern, the grid/tick motif, and a decoration layer along/under the edge.
 * What it may not change (they telegraph gameplay): the dark body fill, zone tints, the zone-coloured edge stroke,
 * zone markers, wireless gaps and bounce pads. Colours are palette keys only (never `danger`), alpha stays <= 0.6.
 * Budget: roughly 200 extra primitives per chunk; every layer batches with strokePoints where it can.
 * The style table lives in code on purpose (not in biome JSON).
 */

/** Deterministic 32-bit integer hash of two ints. @param {number} a @param {number} [b] @returns {number} uint32 */
export function hash32(a, b = 0) {
  let h = Math.imul((a | 0) ^ 0x9e3779b1, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Unit-interval value from the hash. @param {number} a @param {number} b @returns {number} [0,1) */
const unit = (a, b) => hash32(a, b) / 4294967296;

/**
 * World-x-aligned samples along a run (x = k * pitch), with the interpolated surface y and slope (dy/dx).
 * @param {{x:number,y:number}[]} run @param {number} pitch integer px
 * @returns {{x:number,y:number,slope:number,k:number}[]}
 */
export function sampleRun(run, pitch) {
  const out = [];
  if (run.length < 2) return out;
  const x1 = run[run.length - 1].x;
  let i = 0;
  for (let k = Math.ceil(run[0].x / pitch); k * pitch <= x1; k++) {
    const x = k * pitch;
    while (i < run.length - 2 && run[i + 1].x < x) i++;
    const a = run[i];
    const b = run[i + 1];
    const dx = b.x - a.x || 1;
    out.push({ x, y: a.y + ((b.y - a.y) * (x - a.x)) / dx, slope: (b.y - a.y) / dx, k });
  }
  return out;
}

/** Surface y of a run at x (null outside it). @param {{x:number,y:number}[]} run @param {number} x */
function runY(run, x) {
  for (let i = 0; i < run.length - 1; i++) {
    const a = run[i];
    const b = run[i + 1];
    if (x >= a.x && x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x || 1);
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ contours

/** The original look: contours parallel to the surface, one strokePoints per run per offset. */
function contoursSurface(gfx, pal, runs, spec) {
  for (const r of runs) {
    for (const [off, al] of spec.offsets) {
      gfx.lineStyle(1, pal[spec.colour || 'cyan'], al);
      gfx.strokePoints(r.map((p) => ({ x: p.x, y: p.y + off })), false, false);
    }
  }
}

/** Contours chopped into short pieces with hashed dropouts (rubble, broken lines). */
function contoursBroken(gfx, pal, runs, spec, salt) {
  for (const r of runs) {
    for (const [off, al] of spec.offsets) {
      gfx.lineStyle(1, pal[spec.colour || 'cyan'], al);
      for (let i = 0; i + 1 < r.length; i += 3) {
        if (hash32(Math.round(r[i].x), salt + off) % 3 === 0) continue; // dropout
        const piece = r.slice(i, Math.min(r.length, i + 4)).map((p) => ({ x: p.x, y: p.y + off }));
        gfx.strokePoints(piece, false, false);
      }
    }
  }
}

/** Horizontal brick courses at fixed world-y levels, clipped to the band just under the surface. */
function contoursStrata(gfx, pal, runs, spec) {
  const step = spec.course;
  const depth = spec.depth;
  gfx.lineStyle(1, pal[spec.colour], spec.alpha);
  for (const r of runs) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of r) { if (p.y < lo) lo = p.y; if (p.y > hi) hi = p.y; }
    for (let n = Math.floor(lo / step); n * step <= hi + depth; n++) {
      const Y = n * step;
      let cur = null;
      const flush = () => { if (cur) gfx.lineBetween(cur[0], Y, cur[1], Y); cur = null; };
      for (let i = 0; i + 1 < r.length; i++) {
        const a = r[i];
        const b = r[i + 1];
        const d = b.y - a.y;
        let t0 = 0;
        let t1 = 1;
        if (Math.abs(d) < 1e-9) {
          if (!(Y - a.y > 3 && Y - a.y < depth)) { flush(); continue; }
        } else {
          const ta = (Y - a.y - 3) / d;
          const tb = (Y - a.y - depth) / d;
          t0 = Math.max(0, Math.min(ta, tb));
          t1 = Math.min(1, Math.max(ta, tb));
          if (t1 - t0 < 1e-6) { flush(); continue; }
        }
        const xa = a.x + (b.x - a.x) * t0;
        const xb = a.x + (b.x - a.x) * t1;
        if (cur && Math.abs(cur[1] - xa) < 0.01) cur[1] = xb;
        else { flush(); cur = [xa, xb]; }
      }
      flush();
    }
  }
}

/** Sine-offset contours (water). */
function contoursWave(gfx, pal, runs, spec) {
  for (const r of runs) {
    spec.offsets.forEach(([off, al], j) => {
      gfx.lineStyle(1, pal[spec.colour], al);
      gfx.strokePoints(r.map((p) => ({ x: p.x, y: p.y + off + Math.sin(p.x * 0.045 + j * 1.7) * spec.amp })), false, false);
    });
  }
}

/** Dotted contours: 1x1 dots on a world-aligned pitch (one per spec offset). */
function contoursDotted(gfx, pal, runs, spec) {
  for (const r of runs) {
    for (const [off, al, pitch] of spec.offsets) {
      gfx.fillStyle(pal[spec.colour], al);
      for (const s of sampleRun(r, pitch)) gfx.fillRect(s.x, s.y + off, 1.5, 1.5);
    }
  }
}

/** Cloud-puff contours: |sin| bumps along the surface. */
function contoursPuff(gfx, pal, runs, spec) {
  for (const r of runs) {
    for (const [off, al] of spec.offsets) {
      gfx.lineStyle(1, pal[spec.colour], al);
      gfx.strokePoints(r.map((p) => ({ x: p.x, y: p.y + off - Math.abs(Math.sin((p.x * Math.PI) / 32)) * 6 })), false, false);
    }
  }
}

const CONTOURS = { surface: contoursSurface, broken: contoursBroken, strata: contoursStrata, wave: contoursWave, dotted: contoursDotted, puff: contoursPuff };

// ------------------------------------------------------------------------------------------------ grid (before the edge)

/** The original vertical data lines on every 2nd polyline point. @param {{every:number}} spec */
function gridLines(gfx, pal, ctx, spec) {
  gfx.lineStyle(1, pal.cyan, spec.alpha);
  const pts = ctx.pts;
  for (let i = 0; i < pts.length; i += spec.every) {
    const p = pts[i];
    gfx.lineBetween(p.x, p.y + 4, p.x, p.y + 200);
  }
}

/** Vertical plate seams on a fixed world pitch, short and rivet-fed (steampunk). */
function gridSeams(gfx, pal, ctx, spec) {
  gfx.lineStyle(1, pal[spec.colour], spec.alpha);
  for (const r of ctx.runs) for (const s of sampleRun(r, spec.pitch)) gfx.lineBetween(s.x, s.y + 3, s.x, s.y + 64);
}

/** Facet triangles in the fill (crystal): outline plus one inner line each. */
function gridFacets(gfx, pal, ctx, spec, salt) {
  gfx.lineStyle(1, pal[spec.colour], spec.alpha);
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, spec.pitch)) {
      const w = 12 + Math.floor(unit(s.k, salt) * 10);
      const y = s.y + 26 + Math.floor(unit(s.k, salt + 1) * 60);
      gfx.strokeTriangle(s.x - w, y + w, s.x, y - w, s.x + w, y + w);
      gfx.lineBetween(s.x, y - w, s.x, y + w);
    }
  }
}

/** Craters: dark floor disc plus a faint rim ellipse in the fill (space). */
function gridCraters(gfx, pal, ctx, spec, salt) {
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, spec.pitch)) {
      const w = 20 + Math.floor(unit(s.k, salt) * 16);
      const h = 7 + Math.floor(unit(s.k, salt + 1) * 5);
      const y = s.y + 34 + Math.floor(unit(s.k, salt + 2) * 70);
      gfx.fillStyle(pal.bg, 0.4);
      gfx.fillEllipse(s.x, y, w, h);
      gfx.lineStyle(1, pal[spec.colour], spec.alpha);
      gfx.strokeEllipse(s.x, y, w, h);
    }
  }
}

/** Bubbles rising in the fill (underwater): small circle outlines. */
function gridBubbles(gfx, pal, ctx, spec, salt) {
  gfx.lineStyle(1, pal[spec.colour], spec.alpha);
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, spec.pitch)) {
      const h = hash32(s.k, salt);
      gfx.strokeCircle(s.x + (h % 15) - 7, s.y + 22 + ((h >>> 8) % 100), 1.5 + ((h >>> 20) % 3));
      if ((h >>> 4) % 2 === 0) gfx.strokeCircle(s.x + 6 + (h % 9), s.y + 10 + ((h >>> 12) % 60), 1);
    }
  }
}

const GRIDS = { lines: gridLines, seams: gridSeams, facets: gridFacets, craters: gridCraters, bubbles: gridBubbles };

// ------------------------------------------------------------------------------------------------ decor (before the edge)

/** Snow cap: a thick text band hugging the top few px, plus occasional drift lumps. */
function decorSnow(gfx, pal, ctx, salt) {
  for (const r of ctx.runs) {
    gfx.lineStyle(3, pal.text, 0.42);
    gfx.strokePoints(r.map((p) => ({ x: p.x, y: p.y + 2.5 })), false, false);
    gfx.fillStyle(pal.text, 0.5);
    for (const s of sampleRun(r, 40)) {
      if (hash32(s.k, salt) % 3 !== 0) continue;
      gfx.fillEllipse(s.x, s.y + 2, 10 + (hash32(s.k, salt + 1) % 9), 5);
    }
  }
}

/** Debris specks and bits just under the edge (lime / amber / text). */
function decorDebris(gfx, pal, ctx, salt) {
  const keys = ['lime', 'amber', 'text'];
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, 14)) {
      const h = hash32(s.k, salt);
      if (h % 4 === 0) continue;
      gfx.fillStyle(pal[keys[(h >>> 3) % 3]], 0.45 + ((h >>> 9) % 3) * 0.05);
      gfx.fillRect(s.x + (h % 5) - 2, s.y + 3 + ((h >>> 5) % 12), 1 + ((h >>> 11) % 3), 1 + ((h >>> 14) % 2));
    }
  }
}

/** Joints between brick courses, staggered row to row, only in the first few courses under the surface. */
function decorBrickJoints(gfx, pal, ctx, salt, spec) {
  const course = spec.course;
  gfx.lineStyle(1, pal[spec.colour], spec.jointAlpha);
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, spec.jointPitch / 2)) {
      const parity = s.k & 1;
      const r0 = Math.ceil((s.y + 4) / course);
      for (let row = r0; row < r0 + 4; row++) {
        if ((row & 1) !== parity) continue;
        gfx.lineBetween(s.x, row * course, s.x, (row + 1) * course);
      }
    }
  }
}

/** Crystal spikes poking up from the edge at hashed intervals. */
function decorSpikes(gfx, pal, ctx, salt) {
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, 36)) {
      const h = hash32(s.k, salt);
      if (h % 5 === 0) continue;
      const w = 2.5 + (h % 3);
      const ht = 4 + ((h >>> 4) % 5);
      const lean = ((h >>> 9) % 5) - 2;
      gfx.fillStyle(pal[(h >>> 13) % 2 ? 'cyan' : 'text'], 0.5);
      gfx.fillTriangle(s.x - w, s.y + 1, s.x + lean, s.y - ht, s.x + w, s.y + 1);
    }
  }
}

/** Diagonal candy stripes in the top band (magenta / text alternating). Skipped inside zones so tints stay readable. */
function decorCandy(gfx, pal, ctx, salt, spec) {
  const w = spec.width;
  const depth = spec.depth;
  const lean = spec.lean;
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, w)) {
      const xr = s.x + w;
      if (ctx.zoneAt(s.x + w / 2) || ctx.zoneAt(xr)) continue;
      const yr = runY(r, xr);
      const yl = runY(r, s.x + lean);
      const yr2 = runY(r, xr + lean);
      if (yr == null || yl == null || yr2 == null) continue;
      gfx.fillStyle(pal[s.k & 1 ? 'text' : 'magenta'], s.k & 1 ? 0.14 : 0.2);
      gfx.fillPoints([{ x: s.x, y: s.y }, { x: xr, y: yr }, { x: xr + lean, y: yr2 + depth }, { x: s.x + lean, y: yl + depth }], true);
    }
  }
}

/** Soft scallops: small hanging arcs under the edge. */
function decorScallops(gfx, pal, ctx, salt) {
  gfx.lineStyle(1, pal.magenta, 0.35);
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, 28)) {
      const rad = 8 + (hash32(s.k, salt) % 4);
      const arc = [];
      for (let i = 0; i <= 6; i++) {
        const a = (Math.PI * i) / 6;
        arc.push({ x: s.x + Math.cos(a) * rad, y: s.y + 4 + Math.sin(a) * (rad * 0.7) });
      }
      gfx.strokePoints(arc, false, false);
    }
  }
}

/** Rivets at a regular pitch just under the edge. */
function decorRivets(gfx, pal, ctx) {
  gfx.fillStyle(pal.amber, 0.6);
  for (const r of ctx.runs) for (const s of sampleRun(r, 16)) gfx.fillCircle(s.x, s.y + 5, 1.2);
}

/** Short grass blades rising from the edge, denser on flats. */
function decorGrass(gfx, pal, ctx, salt) {
  gfx.lineStyle(1, pal.lime, 0.55);
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, 7)) {
      const flat = Math.abs(s.slope) < 0.15;
      if (!flat && (s.k & 1)) continue;
      const h = hash32(s.k, salt);
      gfx.lineBetween(s.x, s.y + 1, s.x + ((h % 5) - 2), s.y - 3 - ((h >>> 5) % 4));
    }
  }
}

/** Zig-zag ember cracks descending from the edge into the fill (amber / magenta). */
function decorCracks(gfx, pal, ctx, salt) {
  for (const r of ctx.runs) {
    for (const s of sampleRun(r, 56)) {
      const h = hash32(s.k, salt);
      if (h % 4 === 0) continue;
      const steps = 4 + ((h >>> 3) % 3);
      const pts = [{ x: s.x, y: s.y + 3 }];
      let x = s.x;
      let y = s.y + 3;
      for (let i = 0; i < steps; i++) {
        x += (i & 1 ? -1 : 1) * (3 + ((h >>> (6 + i)) % 4));
        y += 8 + ((h >>> (10 + i)) % 3);
        pts.push({ x, y });
      }
      gfx.lineStyle(1, pal[(h >>> 15) & 1 ? 'amber' : 'magenta'], 0.55);
      gfx.strokePoints(pts, false, false);
    }
  }
}

const DECORS = {
  snow: decorSnow, debris: decorDebris, brickJoints: decorBrickJoints, spikes: decorSpikes, candy: decorCandy,
  scallops: decorScallops, rivets: decorRivets, grass: decorGrass, cracks: decorCracks,
};

// ------------------------------------------------------------------------------------------------ ticks (after the edge)

/** The original small tick marks below the edge. */
function ticksArcade(gfx, pal, ctx) {
  gfx.lineStyle(1, pal.text, 0.35);
  const pts = ctx.pts;
  for (let i = 0; i < pts.length; i += 3) {
    const p = pts[i];
    gfx.lineBetween(p.x, p.y + 3, p.x, p.y + 7);
  }
}

const TICKS = { arcade: ticksArcade };

// ------------------------------------------------------------------------------------------------ the table

const deepFreeze = (o) => {
  Object.freeze(o);
  for (const v of Object.values(o)) if (v && typeof v === 'object' && !Object.isFrozen(v)) deepFreeze(v);
  return o;
};

const ARCADE_OFFSETS = [[22, 0.2], [52, 0.12], [100, 0.07], [170, 0.04]];

/**
 * @typedef {{id:string, salt:number,
 *   contours:{kind:string}&Record<string,any>|null, grid:{kind:string}&Record<string,any>|null,
 *   decor:{kind:string}&Record<string,any>|null, ticks:string|null}} GroundStyle
 */

/** Arcade bridge chunks (no biome): the look the game has always had. */
export const ARCADE_STYLE = {
  id: 'arcade', salt: 0,
  contours: { kind: 'surface', offsets: ARCADE_OFFSETS, colour: 'cyan' },
  grid: { kind: 'lines', every: 2, alpha: 0.07 },
  decor: null,
  ticks: 'arcade',
};

/** @type {Readonly<Record<string, GroundStyle>>} */
export const GROUND_STYLES = deepFreeze({
  debutmont: {
    id: 'debutmont', salt: 101,
    contours: { kind: 'surface', offsets: [[22, 0.16], [60, 0.08]], colour: 'cyan' },
    grid: { kind: 'lines', every: 4, alpha: 0.06 },
    decor: { kind: 'snow' }, ticks: null,
  },
  'garbage-dump-glacier': {
    id: 'garbage-dump-glacier', salt: 202,
    contours: { kind: 'broken', offsets: [[22, 0.22], [66, 0.12]], colour: 'cyan' },
    grid: { kind: 'lines', every: 5, alpha: 0.05 },
    decor: { kind: 'debris' }, ticks: null,
  },
  'pyramid-peak': {
    id: 'pyramid-peak', salt: 303,
    contours: { kind: 'strata', course: 18, depth: 150, colour: 'amber', alpha: 0.14 },
    grid: null,
    decor: { kind: 'brickJoints', course: 18, jointPitch: 64, colour: 'amber', jointAlpha: 0.12 }, ticks: null,
  },
  'underwater-mountain': {
    id: 'underwater-mountain', salt: 404,
    contours: { kind: 'wave', offsets: [[22, 0.22], [58, 0.13], [110, 0.07]], amp: 3, colour: 'cyan' },
    grid: { kind: 'bubbles', pitch: 56, colour: 'cyan', alpha: 0.35 },
    decor: null, ticks: null,
  },
  'crystal-cavern': {
    id: 'crystal-cavern', salt: 505,
    contours: { kind: 'surface', offsets: [[38, 0.1]], colour: 'cyan' },
    grid: { kind: 'facets', pitch: 96, colour: 'cyan', alpha: 0.13 },
    decor: { kind: 'spikes' }, ticks: null,
  },
  'space-mountain': {
    id: 'space-mountain', salt: 606,
    contours: { kind: 'dotted', offsets: [[20, 0.3, 12], [60, 0.18, 24]], colour: 'text' },
    grid: { kind: 'craters', pitch: 120, colour: 'text', alpha: 0.16 },
    decor: null, ticks: null,
  },
  'candy-cane-canyon': {
    id: 'candy-cane-canyon', salt: 707,
    contours: { kind: 'surface', offsets: [[60, 0.1], [110, 0.06]], colour: 'cyan' },
    grid: { kind: 'lines', every: 2, alpha: 0.07 },
    decor: { kind: 'candy', width: 12, depth: 26, lean: 10 }, ticks: null,
  },
  'sky-jellyfish-mountain': {
    id: 'sky-jellyfish-mountain', salt: 808,
    contours: { kind: 'puff', offsets: [[40, 0.14], [88, 0.08]], colour: 'text' },
    grid: null,
    decor: { kind: 'scallops' }, ticks: null,
  },
  'steampunk-slopes': {
    id: 'steampunk-slopes', salt: 909,
    contours: { kind: 'surface', offsets: [[60, 0.14]], colour: 'text' },
    grid: { kind: 'seams', pitch: 96, colour: 'amber', alpha: 0.25 },
    decor: { kind: 'rivets' }, ticks: null,
  },
  'micro-mountain': {
    id: 'micro-mountain', salt: 1010,
    contours: { kind: 'surface', offsets: [[26, 0.12], [64, 0.06]], colour: 'cyan' },
    grid: { kind: 'lines', every: 3, alpha: 0.05 },
    decor: { kind: 'grass' }, ticks: 'arcade',
  },
  'vertigo-vents': {
    id: 'vertigo-vents', salt: 1111,
    contours: { kind: 'surface', offsets: [[14, 0.18], [44, 0.1]], colour: 'amber' },
    grid: { kind: 'lines', every: 3, alpha: 0.06 },
    decor: { kind: 'cracks' }, ticks: null,
  },
});

/** @param {string|null|undefined} biomeId @returns {GroundStyle} the style for a biome, or the arcade look when unknown/absent. */
export function groundStyleFor(biomeId) {
  return (biomeId && Object.prototype.hasOwnProperty.call(GROUND_STYLES, biomeId) && GROUND_STYLES[biomeId]) || ARCADE_STYLE;
}

/**
 * Layer 1, before the grid and edge: contour pattern.
 * @param {*} gfx @param {Object<string,number>} pal @param {{x:number,y:number}[][]} runs gap-free polyline runs @param {GroundStyle} style
 */
export function drawGroundContours(gfx, pal, runs, style) {
  if (style.contours) CONTOURS[style.contours.kind](gfx, pal, runs, style.contours, style.salt);
}

/** Layer 2, before the edge: the grid motif. @param {*} gfx @param {Object<string,number>} pal @param {{pts:any[],runs:any[],zoneAt:Function}} ctx @param {GroundStyle} style */
export function drawGroundGrid(gfx, pal, ctx, style) {
  if (style.grid) GRIDS[style.grid.kind](gfx, pal, ctx, style.grid, style.salt);
}

/** Layer 3, before the edge so the zone-coloured edge stroke stays on top: the decoration. */
export function drawGroundDecor(gfx, pal, ctx, style) {
  if (style.decor) DECORS[style.decor.kind](gfx, pal, ctx, style.salt, style.decor);
}

/** Layer 4, after the edge: tick motif. */
export function drawGroundTicks(gfx, pal, ctx, style) {
  if (style.ticks) TICKS[style.ticks](gfx, pal, ctx);
}
