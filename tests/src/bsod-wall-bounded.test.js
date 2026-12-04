/**
 * Cosmetic pass #636 regression (#636 OOM): BsodWall.update must stay bounded for a degenerate view rectangle. A camera with
 * zoom 0 (or a headless stub camera) makes the view +-Infinity or NaN; `_place` used to grow its pooled image stack with
 * `while (imgs.length < Math.ceil(h / th) + 1)`, which never ends for h = Infinity and ate the heap (RunScene replay suites).
 */
import { jest } from '@jest/globals';

const FakePhaser = {
  Scene: class {},
  GameObjects: { Container: class {}, Graphics: class {}, BitmapText: class {}, Image: class {} },
  BlendModes: { ADD: 1 },
  Math: { Between: (a) => a, Clamp: (v, a, b) => Math.min(b, Math.max(a, v)) },
};
jest.unstable_mockModule('phaser', () => ({ default: FakePhaser }));

const { BsodWall } = await import('../../src/entities/BsodWall.js');

let created = 0;
const chain = () => {
  const o = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => o) });
  return o;
};
const image = () => { created++; return chain(); };

function fakeScene() {
  const textures = { exists: () => true, remove() {}, addDynamicTexture: () => ({ draw() {} }) };
  return {
    textures,
    make: { graphics: chain, bitmapText: chain },
    add: { graphics: chain, image },
    registry: { get: () => ({}) },
  };
}

const PAL = { bg: 1, bgAlt: 2, magenta: 3, cyan: 4, text: 5, danger: 6 };
const opts = (view) => ({ view, wallX: 500, sledX: 600, tMs: 1000, reduced: false, palette: PAL, heightFn: () => 300, caught: false });

describe('BsodWall with a degenerate view', () => {
  const views = {
    'infinite top/bottom (zoom 0)': { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity },
    'NaN view': { left: NaN, right: NaN, top: NaN, bottom: NaN },
    'huge finite view': { left: -1e9, right: 1e9, top: -1e9, bottom: 1e9 },
    'inverted view': { left: 100, right: 0, top: 100, bottom: 0 },
  };
  for (const [name, view] of Object.entries(views)) {
    test(`${name}: update returns and pools a small bounded number of images`, () => {
      created = 0;
      const wall = new BsodWall(fakeScene());
      const before = created;
      wall.update(0, opts(view));
      wall.update(0, opts(view));
      expect(created - before).toBeLessThan(200);
    });
  }

  test('a normal view still builds only a few strip images', () => {
    created = 0;
    const wall = new BsodWall(fakeScene());
    const before = created;
    wall.update(0, opts({ left: 300, right: 780, top: 0, bottom: 270 }));
    expect(created - before).toBeGreaterThan(0);
    expect(created - before).toBeLessThan(40);
  });
});
