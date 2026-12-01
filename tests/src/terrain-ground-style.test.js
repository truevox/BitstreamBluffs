/**
 * Per-biome ground styles (src/entities/GroundStyles.js): draw-only variation of contours, grid motif and edge
 * decoration. Bridge/arcade chunks keep today's draw calls; zone tint, edge, markers, gaps and pads are unchanged.
 */
import { jest } from '@jest/globals';

const FakeMatter = {
  Bodies: {
    fromVertices: (x, y, [verts]) => ({ vertices: verts, position: { x, y } }),
    rectangle: (x, y) => ({ position: { x, y } }),
  },
  Vertices: { centre: (vs) => ({ x: vs[0].x, y: vs[0].y }) },
};
jest.unstable_mockModule('phaser', () => ({ default: { Physics: { Matter: { Matter: FakeMatter } } } }));

const { TerrainMesh } = await import('../../src/entities/TerrainMesh.js');
const { GROUND_STYLES, ARCADE_STYLE, groundStyleFor, hash32 } = await import('../../src/entities/GroundStyles.js');

const BIOMES = [
  'debutmont', 'garbage-dump-glacier', 'pyramid-peak', 'underwater-mountain', 'crystal-cavern', 'space-mountain',
  'candy-cane-canyon', 'sky-jellyfish-mountain', 'steampunk-slopes', 'micro-mountain', 'vertigo-vents',
];
const PAL = { bg: 0x10, bgAlt: 0x20, cyan: 0x30, magenta: 0x40, lime: 0x50, amber: 0x60, text: 0x70, danger: 0x99 };
const ALLOWED = new Set(Object.entries(PAL).filter(([k]) => k !== 'danger').map(([, v]) => v));
const MODS = { highBandwidth: { colorKey: 'lime' }, wirelessBridge: { colorKey: 'magenta' } };
const STYLE_ONLY = ['clear', 'setVisible', 'setActive', 'setDepth'];

function spyGfx() {
  const log = [];
  const g = new Proxy({}, {
    get(t, k) {
      if (k === 'then') return undefined;
      if (k === 'log') return log;
      return (...a) => { log.push([k, a]); return g; };
    },
  });
  return g;
}
function mesh() {
  const gfx = [];
  const scene = { matter: { world: { add() {}, remove() {} } }, add: { graphics: () => { const g = spyGfx(); gfx.push(g); return g; } } };
  return { m: new TerrainMesh(scene, PAL, MODS), gfx };
}
/** n points, 16 px apart, gentle wobble, a gap and a zone in the middle, one bounce pad. */
function chunk(index, biome, { n = 64, drop = 3, withGap = true } = {}) {
  const points = [];
  for (let i = 0; i <= n; i++) points.push({ x: index * 2000 + i * 16, y: 100 + i * drop + Math.round(Math.sin(i / 3) * 6) });
  const c = {
    index, startX: points[0].x, endX: points.at(-1).x, points,
    gaps: withGap ? [{ x0: points[40].x, x1: points[41].x }] : [],
    zones: [{ modId: 'highBandwidth', x0: points[8].x, x1: points[24].x }],
    bouncePads: [{ x: points[50].x, y: points[50].y, width: 40, boost: 500 }],
  };
  if (biome) c.biome = biome;
  return c;
}
function draw(c) {
  const { m, gfx } = mesh();
  m.addChunk(c);
  return gfx[0].log.filter(([k]) => !STYLE_ONLY.includes(k));
}
const PRIMS = new Set(['lineBetween', 'strokePoints', 'fillPoints', 'fillCircle', 'strokeCircle', 'fillRect', 'strokeRect',
  'fillEllipse', 'strokeEllipse', 'fillTriangle', 'strokeTriangle']);
const prims = (log) => log.filter(([k]) => PRIMS.has(k)).length;
const sig = (log) => JSON.stringify(log);

describe('ground styles table', () => {
  test('every biome id has its own frozen style; the arcade style is separate', () => {
    for (const id of BIOMES) {
      expect(GROUND_STYLES[id]).toBeDefined();
      expect(GROUND_STYLES[id].id).toBe(id);
      expect(Object.isFrozen(GROUND_STYLES[id])).toBe(true);
      expect(groundStyleFor(id)).toBe(GROUND_STYLES[id]);
    }
    expect(Object.isFrozen(GROUND_STYLES)).toBe(true);
    expect(Object.keys(GROUND_STYLES).sort()).toEqual([...BIOMES].sort());
  });
  test('unknown / absent / null biome -> arcade style (also for Object.prototype names)', () => {
    for (const b of [undefined, null, '', 'nope', 'constructor', 'toString']) expect(groundStyleFor(b)).toBe(ARCADE_STYLE);
  });
  test('hash32 is a pure integer function', () => {
    expect(hash32(1234, 5)).toBe(hash32(1234, 5));
    expect(hash32(1234, 5)).not.toBe(hash32(1235, 5));
    expect(Number.isInteger(hash32(-7, 3))).toBe(true);
  });
});

describe('TerrainMesh ground style drawing', () => {
  test('a chunk with no biome (arcade bridge) draws the original calls; unknown biome draws the same', () => {
    const base = draw(chunk(1, undefined));
    expect(sig(draw(chunk(1, 'not-a-biome')))).toBe(sig(base));
    // spot-check the original motif: 4 contours per run, grid lines every 2nd point, ticks every 3rd
    const strokes = base.filter(([k]) => k === 'strokePoints' && base).length;
    expect(strokes).toBeGreaterThanOrEqual(8); // 2 runs x 4 contours (+ zone markers)
    expect(base.some(([k, a]) => k === 'lineStyle' && a[1] === PAL.text && a[2] === 0.35)).toBe(true);
  });

  test('each biome draws a call sequence different from every other biome and from arcade', () => {
    const seen = new Map([['arcade', sig(draw(chunk(1, undefined)))]]);
    for (const id of BIOMES) seen.set(id, sig(draw(chunk(1, id))));
    expect(new Set(seen.values()).size).toBe(BIOMES.length + 1);
  });

  test('deterministic: drawing the same chunk twice (fresh meshes) gives identical calls', () => {
    for (const id of BIOMES) expect(sig(draw(chunk(2, id)))).toBe(sig(draw(chunk(2, id))));
  });

  test('decoration depends on world x only: a shifted chunk draws different decoration but is still stable', () => {
    expect(sig(draw(chunk(3, 'crystal-cavern')))).not.toBe(sig(draw(chunk(4, 'crystal-cavern'))));
  });

  test('only palette values (never danger) reach lineStyle / fillStyle', () => {
    for (const id of [undefined, ...BIOMES]) {
      for (const c of [chunk(5, id), chunk(6, id, { withGap: false, drop: -2 })]) {
        for (const [k, a] of draw(c)) {
          if (k === 'lineStyle') {
            expect(ALLOWED.has(a[1])).toBe(true);
            expect(a[2]).toBeLessThanOrEqual(1);
          }
          if (k === 'fillStyle') expect(ALLOWED.has(a[0])).toBe(true);
        }
      }
    }
  });

  test('decoration layers stay subtle: at most the main edge/markers/pads draw at alpha above 0.6', () => {
    const mainEdge = (a) => a[0] === 1.6 && a[2] === 1;
    for (const id of BIOMES) {
      const log = draw(chunk(7, id));
      const first = log.findIndex(([k, a]) => k === 'lineStyle' && mainEdge(a));
      const before = log.slice(0, first);
      // everything the style paints before the edge: fills/lines alpha <= 0.6 except the body fill (bgAlt) it never touches
      for (const [k, a] of before) {
        if (k === 'lineStyle') expect(a[2]).toBeLessThanOrEqual(0.6);
        if (k === 'fillStyle' && a[0] !== PAL.bgAlt) expect(a[1]).toBeLessThanOrEqual(0.6);
      }
    }
  });

  test('gameplay telegraphs are untouched: body fill + zone tints, edge strokes, markers, gaps and pads match arcade', () => {
    const edgeOf = (log) => log.filter(([k, a], i) => k === 'lineStyle' && [7, 3.5, 1.6].includes(a[0]) && log[i + 1][0] === 'lineBetween');
    const tailOf = (log) => log.slice(log.findIndex(([k, a]) => k === 'lineStyle' && a[0] === 1.5)); // zone markers on
    const headOf = (log) => { // body fill + zone tints: the leading fillStyle/fillPoints pairs
      let i = 0;
      while (i < log.length && (log[i][0] === 'fillStyle' || log[i][0] === 'fillPoints')) i++;
      return log.slice(0, i);
    };
    const arc = draw(chunk(8, undefined));
    expect(headOf(arc).length).toBeGreaterThan(10);
    for (const id of BIOMES) {
      const bio = draw(chunk(8, id));
      expect(sig(edgeOf(bio))).toBe(sig(edgeOf(arc)));
      expect(sig(tailOf(bio))).toBe(sig(tailOf(arc)));
      expect(sig(headOf(bio).slice(0, headOf(arc).length))).toBe(sig(headOf(arc)));
    }
  });

  test('primitive budget: <= 200 extra primitives per chunk vs arcade, on long and steep chunks', () => {
    for (const shape of [{ n: 64 }, { n: 64, drop: 12 }, { n: 64, drop: -6 }, { n: 64, withGap: false }, { n: 90, drop: 5 }]) {
      const arcade = prims(draw(chunk(9, undefined, shape)));
      for (const id of BIOMES) {
        const extra = prims(draw(chunk(9, id, shape))) - arcade;
        expect(extra).toBeLessThanOrEqual(200);
      }
    }
  });

  test('one Graphics per chunk, and redrawChunk repaints exactly what addChunk drew', () => {
    for (const id of [undefined, ...BIOMES]) {
      const { m, gfx } = mesh();
      const c = chunk(10, id);
      m.addChunk(c);
      const viaAdd = gfx[0].log.filter(([k]) => !STYLE_ONLY.includes(k));
      gfx[0].log.length = 0;
      expect(m.redrawChunk(c)).toBe(true);
      expect(gfx).toHaveLength(1);
      expect(gfx[0].log[0][0]).toBe('clear');
      expect(sig(gfx[0].log.slice(1))).toBe(sig(viaAdd));
    }
  });
});
