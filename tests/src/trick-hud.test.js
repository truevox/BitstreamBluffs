import {
  stampGrade, stampTitleScale, pointsT, chainLabel, stampLayout, stampTimeline, stampPopScale, stampAlpha, POPUP_MAX_W,
  readAirRotation, rotationReadout, fmtTurns, completedTurnsFromTrick,
  potIntensity, potPulse, formatPot, mergeExtras, formatLine, lineRingFrac, overclockTier,
  flowGlowLayers, flowColor, flowFlash, crackPoints, crackVisible, FLOW_CRACK_MS,
} from '../../src/ui/TrickHud.js';
import { RIGHT_COLUMN, TRICK_SLOT, potBox, flowBarBox, rectsHit, stackY } from '../../src/ui/HudLayout.js';
import { measureText, hasGlyph } from '../../src/ui/PixelFont.js';
import { comboName } from '../../src/systems/ScoreManager.js';

describe('landing stamp', () => {
  test('grades: perfect lime, good cyan "CLEAN", sloppy amber; crash has no stamp', () => {
    expect(stampGrade('perfect')).toMatchObject({ label: 'PERFECT!', color: 'lime' });
    expect(stampGrade('good')).toMatchObject({ label: 'CLEAN', color: 'cyan' });
    expect(stampGrade('sloppy')).toMatchObject({ label: 'SLOPPY', color: 'amber' });
    expect(stampGrade('crash')).toBeNull();
    expect(stampLayout({ quality: 'crash', bankedPoints: 500 })).toBeNull();
  });

  test('size is small below 200 points, big from 2000, monotone and integer in between', () => {
    expect(stampTitleScale(0, 'good')).toBe(2);
    expect(stampTitleScale(199, 'good')).toBe(2);
    expect(stampTitleScale(2000, 'good')).toBe(4);
    expect(stampTitleScale(250000, 'good')).toBe(4);
    let prev = 0;
    for (const p of [0, 100, 200, 300, 600, 1000, 2000, 5000]) {
      const s = stampTitleScale(p, 'good');
      expect(Number.isInteger(s)).toBe(true);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
    expect(pointsT(200)).toBe(0);
    expect(pointsT(2000)).toBe(1);
    expect(stampTitleScale(0, 'perfect')).toBe(3); // a perfect is always a shout
  });

  test('combo chain uses the glyph the font can draw, and every stamp line fits POPUP_MAX_W', () => {
    expect(hasGlyph('▶')).toBe(true);
    expect(chainLabel('BACKFLIP + HELI + CORKSCREW')).toBe('BACKFLIP ▶ HELI ▶ CORKSCREW');
    expect(chainLabel('')).toBe('');
    const names = [comboName(['backflip', 'helicopterCW', 'corkscrew']), comboName([{ type: 'backflip', count: 4 }, { type: 'frontflip', count: 4 }, 'corkscrew', 'airBrake', 'parachute']), '12-TRICK COMBO'];
    for (const quality of ['perfect', 'good', 'sloppy']) {
      for (const bankedPoints of [0, 50, 450, 2500, 9999999]) {
        for (const comboName_ of names) {
          const l = stampLayout({ quality, bankedPoints, bonusPoints: 20, comboMult: 2.5, comboName: comboName_ });
          for (const line of [l.title, l.chain, l.pts].filter(Boolean)) expect(measureText(line.text) * line.scale).toBeLessThanOrEqual(POPUP_MAX_W);
          expect(l.w).toBeLessThanOrEqual(POPUP_MAX_W);
          // lines are stacked without overlap inside the box
          const lines = [l.title, l.chain, l.pts].filter(Boolean);
          for (let i = 1; i < lines.length; i++) expect(lines[i].y).toBeGreaterThanOrEqual(lines[i - 1].y + lines[i - 1].h);
          expect(l.h).toBe(lines[lines.length - 1].y + lines[lines.length - 1].h);
        }
      }
    }
  });

  test('a landing that banked nothing shows only the grade (plus a perfect bonus); banked tricks add chain and points', () => {
    const bare = stampLayout({ quality: 'good', bankedPoints: 0, bonusPoints: 0 });
    expect(bare.chain).toBeNull();
    expect(bare.pts).toBeNull();
    const perfect = stampLayout({ quality: 'perfect', bankedPoints: 0, bonusPoints: 20 });
    expect(perfect.pts.text).toBe('+20');
    const big = stampLayout({ quality: 'perfect', bankedPoints: 1200, bonusPoints: 20, comboName: 'BACKFLIP + HELI', comboMult: 1.5 });
    expect(big.chain.text).toBe('BACKFLIP ▶ HELI');
    expect(big.pts.text).toBe('+1,220 x1.5');
  });

  test('timeline: ~350 ms pop with overshoot then settle, faded out by ~900 ms; reduce motion has no pop', () => {
    const tl = stampTimeline(false);
    expect(tl.popMs).toBe(350);
    expect(tl.endMs).toBe(900);
    expect(stampPopScale(0, tl)).toBeLessThan(1);
    let peak = 0;
    for (let t = 0; t <= 350; t += 10) peak = Math.max(peak, stampPopScale(t, tl));
    expect(peak).toBeGreaterThan(1.1);
    expect(stampPopScale(350, tl)).toBe(1);
    expect(stampPopScale(600, tl)).toBe(1);
    expect(stampAlpha(0, tl)).toBe(1);
    expect(stampAlpha(tl.fadeStartMs, tl)).toBe(1);
    expect(stampAlpha(900, tl)).toBe(0);
    const r = stampTimeline(true);
    expect(stampPopScale(10, r)).toBe(1);
    expect(r.endMs).toBeLessThan(tl.endMs);
  });
});

describe('mid-air rotation counter', () => {
  const tr = (o) => ({ _air: true, _tiltNet: 0, _heliNet: 0, _corkscrewNet: 0, ...o });
  test('null on the ground or when the tracker is not readable', () => {
    expect(readAirRotation(null)).toBeNull();
    expect(readAirRotation({ _air: false, _tiltNet: 400 })).toBeNull();
    expect(readAirRotation({})).toBeNull();
  });
  test('half turns print as 0.5 / 1.0 / 1.5 and hide below a quarter turn', () => {
    expect(rotationReadout(readAirRotation(tr({ _tiltNet: -60 })))).toBeNull();
    expect(rotationReadout(readAirRotation(tr({ _tiltNet: -100 }))).text).toBe('BACK 0.5');
    expect(rotationReadout(readAirRotation(tr({ _tiltNet: 190 }))).text).toBe('FRONT 0.5');
    expect(rotationReadout(readAirRotation(tr({ _tiltNet: -540 }))).text).toBe('BACK 1.5');
    expect(rotationReadout(readAirRotation(tr({ _heliNet: 720 }))).text).toMatch(/^SPIN 2\.0/);
    expect(fmtTurns(4)).toBe('2.0');
    expect(fmtTurns(3)).toBe('1.5');
  });
  test('the stop-here tick shows inside the tolerance of a whole turn, with a credited colour', () => {
    const near = rotationReadout(readAirRotation(tr({ _tiltNet: -350 })));
    expect(near.onTurn).toBe(true);
    expect(near.credited).toBe(1);
    expect(near.color).toBe('lime');
    expect(near.text).toContain('✓');
    const mid = rotationReadout(readAirRotation(tr({ _tiltNet: -540 })));
    expect(mid.onTurn).toBe(false);
    expect(mid.color).toBe('amber');
    expect(rotationReadout(readAirRotation(tr({ _tiltNet: -170 }))).color).toBe('cyan');
    expect(hasGlyph('✓')).toBe(true);
  });
  test('the biggest rotating family wins', () => {
    const r = readAirRotation(tr({ _tiltNet: 100, _heliNet: -400 }));
    expect(r).toEqual({ kind: 'spin', deg: 400, dir: -1 });
  });
  test('fallback counts completed turns from EVT.TRICK', () => {
    expect(completedTurnsFromTrick(0, { type: 'backflip', count: 2 })).toBe(2);
    expect(completedTurnsFromTrick(2, { type: 'frontflip', count: 1 })).toBe(2);
    expect(completedTurnsFromTrick(1, { type: 'airBrake', count: 1 })).toBe(1);
  });
});

describe('AT RISK pot', () => {
  test('intensity grows on a log scale from 100 to 10,000 points', () => {
    expect(potIntensity(0)).toBe(0);
    expect(potIntensity(100)).toBe(0);
    expect(potIntensity(1000)).toBeCloseTo(0.5, 5);
    expect(potIntensity(10000)).toBe(1);
    expect(potIntensity(1e9)).toBe(1);
  });
  test('bigger pots pulse faster, harder and get a thicker frame; reduced motion is steady', () => {
    const period = (pot) => {
      let crossings = 0;
      let prev = potPulse(0, pot, false).k - 0.5;
      for (let t = 1; t <= 1000; t++) {
        const k = potPulse(t, pot, false).k - 0.5;
        if (prev < 0 && k >= 0) crossings++;
        prev = k;
      }
      return crossings;
    };
    expect(period(10000)).toBeGreaterThan(period(150));
    expect(potPulse(0, 20000, false).frame).toBe(2);
    expect(potPulse(0, 120, false).frame).toBe(1);
    const a = potPulse(0, 5000, true);
    const b = potPulse(333, 5000, true);
    expect(a).toEqual(b);
  });
  test('format', () => {
    expect(formatPot(0)).toBe('');
    expect(formatPot(1234.4)).toBe('+1,234');
  });
  test('LINE pot / OVERCLOCK extras render only when provided and never invent fields', () => {
    expect(formatLine({})).toBe('');
    expect(lineRingFrac({})).toBeNull();
    expect(overclockTier({})).toBe(0);
    expect(overclockTier({ overclockTier: undefined })).toBe(0);
    let ex = mergeExtras({}, { total: 5 });
    expect(ex).toEqual({});
    ex = mergeExtras(ex, { linePot: 1200, lineMul: 1.5, lineBankFrac: 0.4, overclockTier: 2 });
    expect(formatLine(ex)).toBe('LINE +1,200 x1.5');
    expect(lineRingFrac(ex)).toBe(0.4);
    expect(overclockTier(ex)).toBe(2);
    expect(mergeExtras(ex, { total: 1 })).toBe(ex); // absent fields keep their value
    ex = mergeExtras(ex, { linePot: null, overclockTier: 0 });
    expect(formatLine(ex)).toBe('');
    expect(overclockTier(ex)).toBe(0);
    expect(overclockTier({ overclockTier: 99 })).toBe(3);
    expect(lineRingFrac({ lineBankFrac: 7 })).toBe(1);
  });
});

describe('flow hot-bar', () => {
  test('glow rings at x2, x2.5 and the x3 cap', () => {
    expect([1.2, 1.99, 2, 2.4, 2.5, 2.9, 3].map(flowGlowLayers)).toEqual([0, 0, 1, 1, 2, 2, 3]);
    expect([1.1, 1.5, 2, 2.5].map(flowColor)).toEqual(['cyan', 'lime', 'amber', 'magenta']);
  });
  test('gain flash decays to zero', () => {
    expect(flowFlash(0)).toBe(1);
    expect(flowFlash(130)).toBeCloseTo(0.5, 1);
    expect(flowFlash(260)).toBe(0);
    expect(flowFlash(-5)).toBe(0);
  });
  test('crack is a deterministic zig-zag inside the bar and flickers out by FLOW_CRACK_MS', () => {
    const pts = crackPoints(64, 5, 0.5);
    expect(pts).toEqual(crackPoints(64, 5, 0.5));
    for (const q of pts) { expect(q.x).toBeGreaterThanOrEqual(0); expect(q.x).toBeLessThan(64); expect(q.y).toBeGreaterThanOrEqual(0); expect(q.y).toBeLessThanOrEqual(5); }
    expect(crackVisible(100, false)).toBe(true);
    expect(crackVisible(FLOW_CRACK_MS, false)).toBe(false);
    expect(crackVisible(300, true)).toBe(true);
    expect(crackVisible(FLOW_CRACK_MS - 10, true)).toBe(false);
  });
});

describe('top-right column and centre slot layout', () => {
  const { right, pot, flow, line, overclock } = RIGHT_COLUMN;
  const widestPot = potBox(measureText('AT RISK'), measureText('+2,999,970'));
  const bar = flowBarBox();
  const lineBox = { x: right - measureText('LINE +2,999,970 x3') - 14, y: line.y, w: measureText('LINE +2,999,970 x3') + 14, h: line.h };
  const ocBox = { x: right - 22 - 4 - measureText('OVERCLOCK'), y: overclock.y, w: 22 + 4 + measureText('OVERCLOCK'), h: overclock.h };
  const flowText = { x: right - measureText('FLOW x3.00') * 2.6, y: flow.y, w: measureText('FLOW x3.00') * 2.6, h: 8 }; // worst-case pop

  test('rows are pairwise disjoint and stay on screen', () => {
    const rows = [['pot', widestPot], ['flow bar', bar], ['line', lineBox], ['overclock', ocBox]];
    for (const [n, r] of rows) { expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(480); expect(n).toBeTruthy(); }
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) expect(rectsHit(rows[i][1], rows[j][1])).toBe(false);
    expect(widestPot.y + widestPot.h).toBeLessThanOrEqual(flow.y);
    expect(rectsHit({ ...flowText, h: 8 }, bar)).toBe(false);
    expect(rectsHit({ ...flowText, h: 8 }, widestPot)).toBe(false);
  });
  test('the pot sits under the COMBO info row (y 31..39) and the column stays top-right, clear of the bottom touch pads', () => {
    expect(pot.y).toBeGreaterThan(39);
    expect(overclock.y + overclock.h).toBeLessThan(135); // thumb pads float in the lower half of the screen
  });
  test('the stamp slot stacks below BOOST and above the trick popups without overlapping, around the right column', () => {
    const keep = [widestPot, bar, lineBox, ocBox];
    const items = [
      { w: measureText('BOOST +1,234') * 3, h: 24, pref: 24 },
      { w: 224, h: 76, pref: TRICK_SLOT.stamp },
      { w: measureText('NEW BACKFLIP X2 +150'), h: 8, pref: 100 },
    ];
    const ys = stackY(items, { cx: 240, gap: 3, keepOuts: keep });
    items.forEach((it, i) => {
      const box = { x: 240 - it.w / 2, y: ys[i], w: it.w, h: it.h };
      for (const k of keep) expect(rectsHit(box, k)).toBe(false);
      if (i) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1] + items[i - 1].h);
    });
  });
});
