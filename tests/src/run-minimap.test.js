import {
  bsodGauge, BSOD_GAUGE, minimapMarks, minimapJump, landingRisk, minimapRange, minimapTerrainProfile,
} from '../../src/ui/RunMinimap.js';
import { PIXELS_PER_METER } from '../../src/constants.js';
import { measureText, hasGlyph } from '../../src/ui/PixelFont.js';

const hz = (x, opts = {}) => ({
  cx: x, cy: opts.cy ?? 100, w: opts.w ?? 24, hit: !!opts.hit, shattered: !!opts.shattered, destroyed: false,
  def: { id: opts.id || 'spike', placement: opts.air ? 'air' : 'ground', onHit: opts.brace ? { effect: 'slow' } : { effect: 'crash' } },
});

describe('minimap BSOD gauge', () => {
  test('inactive wall: no gauge, no label', () => {
    expect(bsodGauge(null).active).toBe(false);
    expect(bsodGauge({ active: false, gapPx: 100 }).label).toBe('');
    expect(bsodGauge({ active: true, gapPx: null }).active).toBe(false);
  });
  test('distance in metres, fill grows as the wall closes, word and level by range', () => {
    const far = bsodGauge({ active: true, gapPx: 9000 });
    expect(far).toMatchObject({ active: true, meters: 9000 / PIXELS_PER_METER, frac: 0, level: 'calm', label: 'BSOD 450M' });
    const start = bsodGauge({ active: true, gapPx: 4500 });
    expect(start.level).toBe('calm');
    expect(start.frac).toBeCloseTo(1 - 4500 / BSOD_GAUGE.rangePx);
    const near = bsodGauge({ active: true, gapPx: BSOD_GAUGE.dangerPx - 1 });
    expect(near.level).toBe('near');
    expect(near.frac).toBeGreaterThan(start.frac);
    const crit = bsodGauge({ active: true, gapPx: 400 });
    expect(crit).toMatchObject({ level: 'critical', label: '!! BSOD 20M' });
    expect(bsodGauge({ active: true, gapPx: -50 })).toMatchObject({ meters: 0, frac: 1, level: 'critical' });
  });
  test('labels fit the header and use only pixel-font glyphs', () => {
    const widest = bsodGauge({ active: true, gapPx: 999999 }).label;
    expect(measureText(widest)).toBeLessThan(80);
    for (const ch of '!! BSOD 0123456789M AIR .') expect(hasGlyph(ch)).toBe(true);
  });
});

describe('minimap marks', () => {
  const chunks = [
    { startX: 0, endX: 1000, gaps: [{ x0: 600, x1: 700 }], launches: [{ x: 550 }] },
    { startX: 1000, endX: 2000, gaps: [{ x0: 1900, x1: 1990 }], launches: [{ x: 1500 }] },
  ];
  test('only live, in-span hazards, typed by response; gaps and lips from active chunks', () => {
    const m = minimapMarks({
      hazards: [hz(300), hz(350, { hit: true }), hz(360, { shattered: true }), hz(400, { brace: true }), hz(500, { air: true, cy: 40 }), hz(5000)],
      chunks,
    }, 100, 1600);
    expect(m.hazards.map((h) => [h.x, h.kind, h.air])).toEqual([[300, 'crash', false], [400, 'brace', false], [500, 'crash', true]]);
    expect(m.hazards[2].y).toBe(40);
    expect(m.gaps).toEqual([{ x0: 600, x1: 700 }]);
    expect(m.lips).toEqual([{ x: 550 }, { x: 1500 }]);
  });
  test('a ward-muted hazard is left off the map', () => {
    const m = minimapMarks({ hazards: [hz(300, { id: 'spike' }), hz(400, { id: 'log' })], isMuted: (h) => h.def.id === 'log' }, 0, 1000);
    expect(m.hazards.map((h) => h.x)).toEqual([300]);
  });
  test('bears: live ones in span, flagged while they threaten', () => {
    const m = minimapMarks({ bears: [
      { x: 200, phase: 'stalk' }, { x: 300, phase: 'lunge' }, { x: 400, done: true }, { x: 500, hit: true }, { x: 9000, phase: 'tele' },
    ] }, 0, 1000);
    expect(m.bears).toEqual([{ x: 200, threat: false }, { x: 300, threat: true }]);
  });
});

describe('minimap jump forecast', () => {
  const flat = () => 200;
  test('grounded: no jump', () => {
    expect(minimapJump({ x: 0, y: 186, vx: 300, vy: 0, grounded: true }, flat)).toBeNull();
  });
  test('airborne: an arc from the sled to a touchdown ahead, height above ground', () => {
    const j = minimapJump({ x: 0, y: 100, vx: 300, vy: -200, grounded: false }, flat, 900);
    expect(j.heightPx).toBe(100);
    expect(j.points[0]).toEqual({ x: 0, y: 100 });
    expect(j.landX).toBeGreaterThan(0);
    // apex above the take-off point, then down to the ground
    expect(Math.min(...j.points.map((p) => p.y))).toBeLessThan(100);
    expect(j.points.at(-1).y).toBe(200 - 14);
    // same touchdown rule as RunScene.airForecast: first 40 ms step where the sled bottom (y + 14) reaches the ground
    const t = j.landX / 300;
    expect(100 - 200 * t + 0.5 * 900 * t * t + 14).toBeGreaterThanOrEqual(200);
  });
  test('terrain that is not generated yet ends the arc without a touchdown', () => {
    const j = minimapJump({ x: 0, y: 0, vx: 300, vy: 0, grounded: false }, (x) => (x < 100 ? 500 : NaN));
    expect(j.landX).toBeNull();
  });
  test('landing risk: on a crash hazard or in a gap, not on a brace hazard or air hazard', () => {
    const marks = { gaps: [{ x0: 600, x1: 700 }], hazards: [
      { x: 300, kind: 'crash', air: false, w: 24 }, { x: 400, kind: 'brace', air: false, w: 24 }, { x: 500, kind: 'crash', air: true, w: 24 },
    ] };
    expect(landingRisk(310, marks)).toBe(true);
    expect(landingRisk(300 + 12 + 16 + 1, marks)).toBe(false);
    expect(landingRisk(650, marks)).toBe(true);
    expect(landingRisk(400, marks)).toBe(false);
    expect(landingRisk(500, marks)).toBe(false);
    expect(landingRisk(null, marks)).toBe(false);
  });
});

describe('minimap vertical range', () => {
  test('grows at once to fit, eases back when it can shrink', () => {
    const a = minimapRange({ min: 100, max: 300 }, null);
    expect(a).toEqual({ min: 100, max: 300 });
    const up = minimapRange({ min: 0, max: 300 }, a);
    expect(up.min).toBe(0);
    const back = minimapRange({ min: 100, max: 300 }, up, 0.25);
    expect(back.min).toBe(25);
    expect(minimapRange({ min: 10, max: 12 }, null).max).toBe(54); // never flatter than 44 px of range
  });
  test('profile spans behind and ahead and truncates at terrain that is not generated yet', () => {
    const p = minimapTerrainProfile((x) => (x < 900 ? x * 0.2 : NaN), 400, { behind: 160, ahead: 1000, steps: 10 });
    expect(p.lo).toBe(240);
    expect(p.hi).toBe(1400);
    expect(p.points.at(-1).x).toBeLessThan(900);
    expect(p.points.length).toBeGreaterThan(2);
  });
});
