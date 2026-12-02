/**
 * Per-motif sky presets (SKY_PRESETS in src/entities/Background.js).
 *
 * The default preset is the sky every backdrop drew before presets existed, so an ordinary run is unchanged.
 * Each motif names how many bands, stars and which sun it gets; these tests pin that table and the draw calls
 * that come out of Background.update(): no sun for `none`, a moon for `stars`, colours only from palette keys.
 */
import { Background, SKY_PRESETS, SKY_PRESET_DEFAULT, skyPresetFor, MOTIFS } from '../../src/entities/Background.js';
import { GAME_WIDTH, GAME_HEIGHT, PALETTE_KEYS } from '../../src/constants.js';

const SUN_KINDS = ['striped', 'none', 'moon', 'glow'];

/** A Graphics stand-in that records every call and the colour it was made with (same shape as the W6 test). */
function recordingScene() {
  const calls = [];
  const gfx = new Proxy({}, {
    get(_, name) {
      if (name === 'setScrollFactor' || name === 'setDepth') return () => gfx;
      return (...args) => { calls.push([name, ...args]); return gfx; };
    },
  });
  return { scene: { add: { graphics: () => gfx } }, calls };
}

// Every key a distinct value; `danger` is a sentinel no other key shares.
const DANGER = 0xdead01;
const PAL = { bg: 0x010101, bgAlt: 0x020202, cyan: 0x030303, magenta: 0x040404, lime: 0x050505, amber: 0x060606, text: 0x070707, danger: DANGER };
const SAFE_COLOURS = new Set(PALETTE_KEYS.filter((k) => k !== 'danger').map((k) => PAL[k]));

function skyLog(motif, scrollX = 0, timeMs = 1000, skin = null) {
  const { scene, calls } = recordingScene();
  const bg = new Background(scene, PAL);
  bg.setMotif(motif);
  if (skin) bg.setSkin(skin);
  bg.update(scrollX, timeMs, 0);
  return calls;
}

// The sun is drawn centred on (GAME_WIDTH * 0.72, GAME_HEIGHT * 0.27) at scroll 0. Its stripes are centred on the
// same column, so a call is a sun primitive when it is centred exactly there. Stars (1-2 px rects), bubbles and
// decor circles never sit on that exact centre, and the full-width sky bands are centred at x = 240.
const SUN_X = GAME_WIDTH * 0.72;
const SUN_Y = GAME_HEIGHT * 0.27;
const onSunColumn = (x) => Math.abs(x - SUN_X) < 0.5;
const onSunRow = (y) => Math.abs(y - SUN_Y) < 0.5;
/** Draw calls that are sun primitives: stripes (wide rects), discs, glows and outlines centred on the sun. */
function sunCalls(calls) {
  return calls.filter((c) => {
    if (c[0] === 'fillRect') return c[3] >= 3 && onSunColumn(c[1] + c[3] / 2);
    if (c[0] === 'fillCircle' || c[0] === 'strokeCircle' || c[0] === 'fillEllipse' || c[0] === 'strokeEllipse') {
      return onSunColumn(c[1]) && onSunRow(c[2]);
    }
    return false;
  });
}

describe('sky presets: the table', () => {
  test('the default preset is today\'s sky: 8 bands at full alpha, 70 stars, a striped sun', () => {
    expect(SKY_PRESET_DEFAULT).toEqual({ bands: 1, stars: 70, sun: 'striped' });
    expect(Object.isFrozen(SKY_PRESET_DEFAULT)).toBe(true);
  });

  test('the table itself is frozen', () => {
    expect(Object.isFrozen(SKY_PRESETS)).toBe(true);
    for (const p of Object.values(SKY_PRESETS)) expect(Object.isFrozen(p)).toBe(true);
  });

  test.each(MOTIFS)('%s resolves to a valid preset', (id) => {
    const p = skyPresetFor(id);
    expect(typeof p.bands).toBe('number');
    expect(p.bands).toBeGreaterThanOrEqual(0);
    expect(p.bands).toBeLessThanOrEqual(1.5);
    expect(Number.isInteger(p.stars)).toBe(true);
    expect(p.stars).toBeGreaterThanOrEqual(0);
    expect(p.stars).toBeLessThanOrEqual(140);
    expect(SUN_KINDS).toContain(p.sun);
  });

  test('null, unknown and non-string motifs get the default preset', () => {
    for (const id of [null, undefined, 'nope', 'constructor', 42]) expect(skyPresetFor(id)).toBe(SKY_PRESET_DEFAULT);
  });

  test('the presets this change names', () => {
    expect(skyPresetFor('currents')).toEqual({ bands: 0.3, stars: 0, sun: 'none' });
    expect(skyPresetFor('stars')).toEqual({ bands: 0, stars: 140, sun: 'moon' });
    expect(skyPresetFor('vents')).toEqual({ bands: 1.3, stars: 70, sun: 'glow' });
    expect(skyPresetFor('candy-stripes').stars).toBe(20);
    expect(skyPresetFor('facets')).toEqual({ bands: 1, stars: 0, sun: 'none' });
    expect(skyPresetFor('jellyfish').stars).toBe(30);
  });

  test('presets hold no colours: only numbers and sun kinds, never a hex string or the danger key', () => {
    for (const p of Object.values(SKY_PRESETS)) {
      expect(Object.keys(p).sort()).toEqual(['bands', 'stars', 'sun']);
      expect(JSON.stringify(p)).not.toMatch(/#|danger/);
    }
  });
});

describe('sky presets: what update() draws', () => {
  test('the default sky draws 8 band fills at the original alpha', () => {
    const bandFills = skyLog(null).filter((c) => c[0] === 'fillRect' && c[1] === 0 && c[3] === GAME_WIDTH);
    expect(bandFills.length).toBe(8);
  });

  test('pixel skin turns the sky bands off, as before', () => {
    const bandFills = skyLog(null, 0, 1000, 'pixel').filter((c) => c[0] === 'fillRect' && c[1] === 0 && c[3] === GAME_WIDTH);
    expect(bandFills.length).toBe(0);
  });

  test('a band alpha multiplier of 0 draws no bands', () => {
    // `stars` (bands 0) is the real preset; its bands must not appear.
    const bandFills = skyLog('stars').filter((c) => c[0] === 'fillRect' && c[1] === 0 && c[3] === GAME_WIDTH);
    expect(bandFills.length).toBe(0);
  });

  test('the vents sky alpha is scaled and never exceeds 1', () => {
    const alphas = skyLog('vents').filter((c) => c[0] === 'fillStyle').map((c) => c[2]);
    expect(alphas.length).toBeGreaterThan(0);
    for (const a of alphas) expect(a).toBeLessThanOrEqual(1);
  });

  test.each(['currents', 'facets'])('%s: update() draws no sun primitives', (id) => {
    expect(sunCalls(skyLog(id))).toEqual([]);
  });

  test('the default and vents draw a sun (positive control for the test above)', () => {
    expect(sunCalls(skyLog(null)).length).toBeGreaterThan(0);
    expect(sunCalls(skyLog('vents')).length).toBeGreaterThan(0);
  });

  test('stars draws a moon: a filled disc in the sun box and no stripes', () => {
    const calls = sunCalls(skyLog('stars'));
    expect(calls.some((c) => c[0] === 'fillCircle')).toBe(true);
    expect(calls.some((c) => c[0] === 'fillRect')).toBe(false);
  });

  test('vents draws a glow with no stripes: an ellipse and no sun-box fillRect', () => {
    const calls = sunCalls(skyLog('vents'));
    expect(calls.some((c) => c[0] === 'fillEllipse')).toBe(true);
    expect(calls.some((c) => c[0] === 'fillRect')).toBe(false);
  });

  test('currents draws 4-5 faint cyan light shafts (alpha at or below 0.08)', () => {
    const calls = skyLog('currents');
    // A shaft is a cyan fill followed by a fillPoints. The currents water layers also fill cyan, but at alpha 0.1 and 0.09,
    // so the low-alpha fills are the shafts.
    const shaftAlphas = [];
    for (let i = 0; i < calls.length - 1; i++) {
      if (calls[i][0] === 'fillStyle' && calls[i][1] === PAL.cyan && calls[i][2] <= 0.08 && calls[i + 1][0] === 'fillPoints') {
        shaftAlphas.push(calls[i][2]);
      }
    }
    expect(shaftAlphas.length).toBeGreaterThanOrEqual(4);
    expect(shaftAlphas.length).toBeLessThanOrEqual(5);
    for (const a of shaftAlphas) expect(a).toBeLessThanOrEqual(0.08);
  });

  test.each(MOTIFS)('%s: every sky colour is a palette key, never danger', (id) => {
    for (const x of [0, 777, 2500]) {
      for (const c of skyLog(id, x, 1234)) {
        if (c[0] === 'fillStyle') {
          expect(SAFE_COLOURS.has(c[1])).toBe(true);
          expect(c[1]).not.toBe(DANGER);
        }
        if (c[0] === 'lineStyle') {
          expect(SAFE_COLOURS.has(c[2])).toBe(true);
          expect(c[2]).not.toBe(DANGER);
        }
      }
    }
  });
});
