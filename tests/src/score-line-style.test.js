import { SCORING } from '../../src/constants.js';
import { ScoreManager, trickFamilyCount } from '../../src/systems/ScoreManager.js';

const trick = (type, count = 1, airtimeMs = 0, extra = {}) => ({ type, count, rotationDeg: count * 360, airtimeMs, ...extra });
/** one jump: a backflip landed with the given quality */
const jump = (s, q = 'good', type = 'backflip') => { s.addTrick(trick(type)); return s.onLanding({ quality: q }); };
const groundTicks = (s, ms, step = 10) => { let last; for (let t = 0; t < ms; t += step) last = s.tick(step, { grounded: true }); return last; };

describe('combo depth: corkscrew + families', () => {
  test('corkscrew is a combo step', () => {
    const s = new ScoreManager();
    s.addTrick(trick('corkscrew'));
    expect(s.getMultiplier()).toBe(1.25);
  });

  test('STYLE MIX: >= 3 distinct families adds one extra step; 2 families do not', () => {
    const s = new ScoreManager();
    s.addTrick(trick('backflip'));
    s.addTrick(trick('helicopterCW'));
    expect(s.getMultiplier()).toBe(1.5);
    s.addTrick(trick('corkscrew'));
    expect(s.getMultiplier()).toBe(1 + 0.25 * 3 + 0.25);
    const r = s.onLanding({ quality: 'good' });
    expect(r.styleMix).toBe(true);
    expect(r.multiplierUsed).toBe(2);
    // backflip + frontflip is ONE family
    expect(trickFamilyCount(['backflip', 'frontflip', 'helicopterCW', 'helicopterCCW'])).toBe(2);
    expect(trickFamilyCount(['airBrake', 'parachute', 'backflip'])).toBe(1);
  });

  test('STYLE MIX counts a grab as a family and is false otherwise', () => {
    const s = new ScoreManager();
    s.addTrick(trick('backflip'));
    s.addTrick(trick('helicopterCW'));
    s.addTrick({ type: 'tuckGrab', count: 1, rotationDeg: 0, airtimeMs: 0 });
    expect(s.onLanding({ quality: 'good' }).styleMix).toBe(true);
    expect(jump(s).styleMix).toBe(false);
  });
});

describe('LAST SECOND', () => {
  test('a rotation increment <= 150 ms before a clean landing is paid again x0.5', () => {
    const s = new ScoreManager();
    const r1 = s.addTrick(trick('backflip', 1, 0, { timeMs: 1000 }));
    const plain = new ScoreManager();
    plain.addTrick(trick('backflip', 1, 0, { timeMs: 1000 }));
    const base = plain.onLanding({ quality: 'good' }, { timeMs: 1400 });
    expect(base.lastSecond).toBe(0);
    const ls = s.onLanding({ quality: 'good' }, { timeMs: 1150 });
    expect(ls.lastSecond).toBe(Math.round(r1.value * 0.5));
    expect(ls.banked).toBe(Math.round((r1.value + ls.lastSecond) * 1.25 * ls.flowUsed));
  });

  test('151 ms is too early, sloppy never qualifies, and it needs the landing time', () => {
    const mk = () => { const s = new ScoreManager(); s.addTrick(trick('backflip', 1, 0, { timeMs: 1000 })); return s; };
    expect(mk().onLanding({ quality: 'good' }, { timeMs: 1151 }).lastSecond).toBe(0);
    expect(mk().onLanding({ quality: 'sloppy' }, { timeMs: 1100 }).lastSecond).toBe(0);
    expect(mk().onLanding({ quality: 'good' }).lastSecond).toBe(0);
  });

  test('only the most recent rotation increment counts, not an air brake', () => {
    const s = new ScoreManager();
    s.addTrick(trick('backflip', 1, 0, { timeMs: 1000 }));
    const second = s.addTrick(trick('helicopterCW', 1, 0, { timeMs: 1090 }));
    s.addTrick(trick('airBrake', 1, 0, { timeMs: 1100 }));
    const r = s.onLanding({ quality: 'perfect' }, { timeMs: 1200 });
    expect(r.lastSecond).toBe(Math.round(second.value * 0.5));
  });
});

describe('THE LINE', () => {
  test('a clean landing fills the pot, not the total; the perfect +20 pays at once', () => {
    const s = new ScoreManager();
    const r = jump(s, 'perfect');
    expect(s.trickPoints).toBe(20);
    expect(s.linePot).toBe(r.banked);
    expect(s.lineLandings).toBe(1);
    expect(s.getTotal()).toBe(20);
    expect(s.getSnapshot()).toMatchObject({ linePot: r.banked, lineMul: 1, lineBankFrac: 0 });
  });

  test('banks after 1.5 s grounded at pot x lineMul; a bump keeps the timer, real air resets it', () => {
    const s = new ScoreManager();
    const a = jump(s, 'good');
    const b = jump(s, 'good');
    groundTicks(s, 1000);
    expect(s.getSnapshot().lineBankFrac).toBeCloseTo(1000 / 1500, 2);
    // a washboard bump (air within SCORING.lineAirGraceMs) keeps counting toward the bank
    for (let t = 0; t < 100; t += 10) s.tick(10, { grounded: false });
    expect(s.lineGroundMs).toBeCloseTo(1100, 5);
    s.tick(10, { grounded: true });
    // real air (longer than the grace) restarts the bank timer
    for (let t = 0; t < 200; t += 10) s.tick(10, { grounded: false });
    expect(s.lineGroundMs).toBe(0);
    expect(s.trickPoints).toBe(0);
    const pot = a.banked + b.banked;
    let ev;
    for (let t = 0; t < 1500; t += 10) { const c = s.tick(10, { grounded: true }); if (c.lineBanked) ev = c.lineBanked; }
    expect(ev).toEqual({ points: Math.round(pot * 1.1), lineMul: 1.1, landings: 2 });
    expect(s.trickPoints).toBe(Math.round(pot * 1.1));
    expect(s.linePot).toBe(0);
    expect(s.lineLandings).toBe(0);
  });

  test('no grounded flag means no bank progress', () => {
    const s = new ScoreManager();
    jump(s, 'good');
    for (let t = 0; t < 3000; t += 10) s.tick(10);
    expect(s.linePot).toBeGreaterThan(0);
    expect(s.trickPoints).toBe(0);
  });

  test('lineMul = 1 + 0.1 x (landings - 1), capped at 2.0', () => {
    const s = new ScoreManager();
    for (let i = 0; i < 4; i++) jump(s, 'good');
    expect(s.getLineMul()).toBe(1.3);
    for (let i = 0; i < 20; i++) jump(s, 'good');
    expect(s.getLineMul()).toBe(SCORING.lineMulMax);
    expect(s.getSnapshot().lineMul).toBe(2);
  });

  test('a sloppy landing adds its own points to the pot then banks the whole pot immediately', () => {
    const s = new ScoreManager();
    const a = jump(s, 'good');
    const b = jump(s, 'sloppy');
    const pot = a.banked + b.banked;
    expect(b.lineBanked).toEqual({ points: Math.round(pot * 1.1), lineMul: 1.1, landings: 2 });
    expect(s.trickPoints).toBe(Math.round(pot * 1.1));
    expect(s.linePot).toBe(0);
    expect(b.flowChange.lineBanked).toBeDefined();
  });

  test('a crash (onCrash or a crash landing) loses the pot; the total never included it', () => {
    const s = new ScoreManager();
    const a = jump(s, 'good');
    const c = s.onCrash();
    expect(c.lineLost).toEqual({ points: a.banked, landings: 1 });
    expect(s.linePot).toBe(0);
    expect(s.getTotal()).toBe(0);
    const t = new ScoreManager();
    const b = jump(t, 'perfect');
    t.addTrick(trick('frontflip'));
    const r = t.onLanding({ quality: 'crash' });
    expect(r.flowChange.lineLost).toEqual({ points: b.banked, landings: 1 });
    expect(t.getTotal()).toBe(20);
  });

  test('a shield-absorbed mid-air hit banks the pot; a wreck respawn (dropCombo) and Shift reset lose it', () => {
    const s = new ScoreManager();
    const a = jump(s, 'good');
    const ch = s.onShieldHit(false);
    expect(ch.lineBanked).toEqual({ points: a.banked, lineMul: 1, landings: 1 });
    expect(s.trickPoints).toBe(a.banked);

    const w = new ScoreManager();
    const b = jump(w, 'good');
    expect(w.onShieldHit(true).lineLost).toEqual({ points: b.banked, landings: 1 });
    expect(w.trickPoints).toBe(0);

    const r = new ScoreManager();
    const c = jump(r, 'good');
    expect(r.penalizeReset().flowChange.lineLost.points).toBe(c.banked);
    expect(r.linePot).toBe(0);
  });

  test('bankLine() (non-crash run end) banks the pot; empty pot returns null', () => {
    const s = new ScoreManager();
    expect(s.bankLine()).toBeNull();
    const a = jump(s, 'good');
    jump(s, 'good');
    const ev = s.bankLine();
    expect(ev.landings).toBe(2);
    expect(s.getTotal()).toBe(ev.points);
    expect(ev.points).toBeGreaterThan(a.banked);
  });

  test('a trickless clean landing leaves the line untouched', () => {
    const s = new ScoreManager();
    jump(s, 'good');
    s.onLanding({ quality: 'good' });
    expect(s.lineLandings).toBe(1);
  });

  test('reset() clears every new field', () => {
    const s = new ScoreManager();
    for (let i = 0; i < 7; i++) jump(s, 'perfect');
    groundTicks(s, 300);
    s.reset();
    expect(s).toMatchObject({ linePot: 0, lineLandings: 0, lineGroundMs: 0, perfectStreak: 0, perfectTrickLandings: 0, lastRotAtMs: -1 });
  });
});

describe('perfect streak and STYLE SHIELD cadence', () => {
  test('consecutive perfect-with-trick landings count; trickless perfect is neutral; good / sloppy / crash break it', () => {
    const s = new ScoreManager();
    expect(jump(s, 'perfect').perfectStreak).toBe(1);
    expect(jump(s, 'perfect').perfectStreak).toBe(2);
    expect(s.onLanding({ quality: 'perfect' }).perfectStreak).toBe(2); // trickless: neither
    expect(jump(s, 'perfect').perfectStreak).toBe(3);
    expect(jump(s, 'good').perfectStreak).toBe(0);
    jump(s, 'perfect');
    expect(jump(s, 'sloppy').perfectStreak).toBe(0);
    jump(s, 'perfect');
    s.addTrick(trick('backflip'));
    expect(s.onLanding({ quality: 'crash' }).perfectStreak).toBe(0);
    jump(s, 'perfect');
    s.onCrash();
    expect(s.perfectStreak).toBe(0);
  });

  test('a perfect landing that only carried an air brake does not count', () => {
    const s = new ScoreManager();
    s.addTrick(trick('airBrake'));
    expect(s.onLanding({ quality: 'perfect' }).perfectStreak).toBe(0);
  });

  test('every 6th perfect-with-trick landing in the run (cumulative, streak breaks do not reset it) raises styleShield', () => {
    const s = new ScoreManager();
    const flags = [];
    for (let i = 0; i < 13; i++) {
      flags.push(jump(s, 'perfect').styleShield);
      if (i === 2) jump(s, 'good'); // breaks the streak, not the cadence
    }
    expect(flags.map((f, i) => (f ? i + 1 : 0)).filter(Boolean)).toEqual([6, 12]);
    expect(s.perfectTrickLandings).toBe(13);
  });
});
