import { SCORING } from '../../src/constants.js';
import { TrickTracker } from '../../src/systems/TrickTracker.js';
import { ScoreManager, grabFactor, airtimeFactor, comboName } from '../../src/systems/ScoreManager.js';

const DT = 10;

/** Frame helper: airborne ticks with tuck held / released, then a flat landing. */
function rig() {
  const tracker = new TrickTracker();
  let t = 0;
  const frame = (o = {}) => {
    t += DT;
    return tracker.update({
      timeMs: t, dtMs: DT, x: 0, y: 0, vx: 400, vy: 0, angleDeg: 0, angularVelDegS: 0,
      grounded: !!o.grounded, groundAngleDeg: 0, crashed: false,
      input: { heli: 0, airBrake: false, parachute: false, tuck: !!o.tuck },
    });
  };
  const run = (ms, o) => { const out = []; for (let i = 0; i < ms / DT; i++) out.push(frame(o)); return out; };
  return { tracker, frame, run };
}
const grabs = (results) => results.flatMap((r) => r.tricks).filter((x) => x.type === 'tuckGrab');

describe('TrickTracker GRAB', () => {
  test('a continuous airborne tuck hold registers count 1, 2, 3 at 350 / 700 / 1050 ms and caps at 3', () => {
    const r = rig();
    r.frame({}); // takeoff tick
    expect(grabs(r.run(340, { tuck: true }))).toHaveLength(0);
    expect(grabs(r.run(20, { tuck: true })).map((g) => g.count)).toEqual([1]);
    expect(grabs(r.run(340, { tuck: true })).map((g) => g.count)).toEqual([2]);
    expect(grabs(r.run(350, { tuck: true })).map((g) => g.count)).toEqual([3]);
    expect(grabs(r.run(1000, { tuck: true }))).toHaveLength(0); // cap
  });

  test('releasing the tuck resets the continuous hold: two short holds never make a grab', () => {
    const r = rig();
    r.frame({});
    expect(grabs(r.run(300, { tuck: true }))).toHaveLength(0);
    r.run(50, { tuck: false });
    expect(grabs(r.run(300, { tuck: true }))).toHaveLength(0);
  });

  test('releasing early and landing clean keeps the grade; still holding at touchdown drops perfect -> good', () => {
    const clean = rig();
    clean.frame({});
    clean.run(400, { tuck: true });
    clean.run(300, { tuck: false });
    const landed = clean.frame({ grounded: true });
    expect(landed.landing.quality).toBe('perfect');
    expect(landed.landing.grabDowngrade).toBeUndefined();

    const held = rig();
    held.frame({});
    held.run(400, { tuck: true });
    const l2 = held.frame({ grounded: true, tuck: true });
    expect(l2.landing.quality).toBe('good');
    expect(l2.landing.grabDowngrade).toBe(true);
  });

  test('a release < 150 ms before touchdown still downgrades; >= 150 ms does not', () => {
    const late = rig();
    late.frame({});
    late.run(400, { tuck: true });
    late.run(100, { tuck: false });
    expect(late.frame({ grounded: true }).landing.quality).toBe('good');

    const early = rig();
    early.frame({});
    early.run(400, { tuck: true });
    early.run(160, { tuck: false });
    expect(early.frame({ grounded: true }).landing.quality).toBe('perfect');
  });

  test('without a registered grab, tucking at touchdown costs nothing', () => {
    const r = rig();
    r.frame({});
    r.run(200, { tuck: true });
    expect(r.frame({ grounded: true, tuck: true }).landing.quality).toBe('perfect');
  });

  test('a sloppy landing stays sloppy and never becomes a crash', () => {
    const r = rig();
    r.frame({});
    r.run(400, { tuck: true });
    const tracker = r.tracker;
    const l = tracker.update({
      timeMs: 10000, dtMs: DT, x: 0, y: 0, vx: 400, vy: 0, angleDeg: 40, angularVelDegS: 0, grounded: true,
      groundAngleDeg: 0, crashed: false, input: { heli: 0, airBrake: false, parachute: false, tuck: true },
    }).landing;
    expect(l.quality).toBe('sloppy');
  });

  test('grab state is cleared on touchdown and on reset', () => {
    const r = rig();
    r.frame({});
    r.run(400, { tuck: true });
    r.frame({ grounded: true });
    expect(r.tracker._grabDone).toBe(0);
    expect(r.tracker._tuckMs).toBe(0);
  });
});

describe('ScoreManager GRAB scoring', () => {
  const grab = (count, airtimeMs = 0, extra = {}) => ({ type: 'tuckGrab', count, rotationDeg: 0, airtimeMs, ...extra });

  test('worth = base x linear hold factor x airtime factor, pay-only-the-increase', () => {
    const s = new ScoreManager();
    const a = s.addTrick(grab(1));
    const b = s.addTrick(grab(2));
    const c = s.addTrick(grab(3));
    expect(a.value).toBe(SCORING.trickBase.tuckGrab);
    expect(a.value + b.value).toBe(SCORING.trickBase.tuckGrab * 2);
    expect(a.value + b.value + c.value).toBe(SCORING.trickBase.tuckGrab * 3);
    expect(grabFactor(9)).toBe(3);
    expect(s.addTrick(grab(3, 2500)).value).toBe(SCORING.trickBase.tuckGrab * 3 * airtimeFactor(2500) - SCORING.trickBase.tuckGrab * 3);
    expect(a.isNew).toBe(true); // a grab is a combo step
  });

  test('a grab is a combo step and feeds flow', () => {
    const s = new ScoreManager();
    s.addTrick(grab(1));
    expect(s.getMultiplier()).toBe(1.25);
    const r = s.onLanding({ quality: 'good' });
    expect(r.flowChange.reason).toBe('gain');
    expect(comboName([{ type: 'tuckGrab', count: 1 }])).toBe('GRAB');
  });
});
