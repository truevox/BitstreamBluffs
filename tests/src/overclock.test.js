import { OVERCLOCK } from '../../src/constants.js';
import {
  createOverclock, onLanding, tick, onCrash, reachPx, boostMuls, dragMul, familyMask, selectShatterTargets, shatterKick,
} from '../../src/systems/Overclock.js';

const land = (st, quality, types) => onLanding(st, { quality, families: types });

describe('familyMask', () => {
  test('flip / heli / cork / grab are families; air brake and parachute are not', () => {
    expect(familyMask(['backflip', 'frontflip'])).toBe(familyMask(['frontflip']));
    expect(familyMask(['helicopterCW'])).toBe(familyMask(['helicopterCCW']));
    const masks = ['backflip', 'helicopterCW', 'corkscrew', 'tuckGrab'].map((t) => familyMask([t]));
    expect(new Set(masks).size).toBe(4);
    expect(familyMask(['airBrake', 'parachute', 'nonsense'])).toBe(0);
    expect(familyMask(undefined)).toBe(0);
  });
});

describe('tier transitions', () => {
  test('a PERFECT landing with a family the last family landing lacked adds a tier, capped at 3', () => {
    const st = createOverclock();
    let r = land(st, 'perfect', ['backflip']);
    expect(r).toMatchObject({ tier: 1, previousTier: 0, changed: true, reason: 'family', newFamily: true });
    land(st, 'perfect', ['corkscrew']);
    land(st, 'perfect', ['backflip']); // flip is "new" again vs the previous (cork) landing
    expect(st.tier).toBe(3);
    r = land(st, 'perfect', ['helicopterCW']);
    expect(st.tier).toBe(3);
    expect(r).toMatchObject({ changed: false, reason: 'cap', shockwave: true });
  });

  test('repeating the same family refreshes the timer only', () => {
    const st = createOverclock();
    land(st, 'perfect', ['backflip']);
    tick(st, 4000);
    const r = land(st, 'perfect', ['frontflip']); // same family (flip)
    expect(st.tier).toBe(1);
    expect(r).toMatchObject({ changed: false, reason: 'refresh', newFamily: false });
    expect(st.idleMs).toBe(0);
    // a superset adds a NEW family: tier up
    land(st, 'perfect', ['frontflip', 'corkscrew']);
    expect(st.tier).toBe(2);
  });

  test('a GOOD landing with a family refreshes but never advances; a landing without a family changes nothing', () => {
    const st = createOverclock({ startTier: 1 });
    tick(st, 5000);
    land(st, 'good', ['corkscrew']);
    expect(st.tier).toBe(1);
    expect(st.idleMs).toBe(0);
    tick(st, 5000);
    const r = land(st, 'perfect', []);
    expect(r.changed).toBe(false);
    expect(st.idleMs).toBe(5000);
    expect(r.shockwave).toBe(false);
  });

  test('a plain hop between two flips does not reset the family memory', () => {
    const st = createOverclock();
    land(st, 'perfect', ['backflip']);
    land(st, 'perfect', []);
    land(st, 'perfect', ['backflip']);
    expect(st.tier).toBe(1);
  });

  test('airBrake / parachute only jumps never advance a tier, however perfect', () => {
    const st = createOverclock();
    for (let i = 0; i < 6; i++) land(st, 'perfect', i % 2 ? ['airBrake'] : ['parachute', 'airBrake']);
    expect(st.tier).toBe(0);
    land(st, 'perfect', ['backflip']);
    for (let i = 0; i < 4; i++) land(st, 'perfect', ['parachute']);
    expect(st.tier).toBe(1);
  });

  test('a SLOPPY landing drops one tier (never below 0) and restarts the timer', () => {
    const st = createOverclock({ startTier: 2 });
    tick(st, 3000);
    const r = land(st, 'sloppy', ['backflip']);
    expect(r).toMatchObject({ tier: 1, changed: true, reason: 'sloppy', shockwave: false });
    expect(st.idleMs).toBe(0);
    land(st, 'sloppy', []);
    expect(st.tier).toBe(0);
    expect(land(st, 'sloppy', []).changed).toBe(false);
  });

  test('decay: one tier per 6000 ms without a refreshing landing, then the timer restarts', () => {
    const st = createOverclock({ startTier: 3 });
    let steps = 0;
    const seen = [];
    for (let ms = 0; ms < 20000; ms += 100) {
      const r = tick(st, 100);
      if (r.changed) { steps++; seen.push([ms + 100, r.tier, r.reason]); }
    }
    expect(seen).toEqual([[6000, 2, 'decay'], [12000, 1, 'decay'], [18000, 0, 'decay']]);
    expect(steps).toBe(3);
    expect(st.idleMs).toBe(0);
    expect(tick(st, 99999).changed).toBe(false); // tier 0 never decays
  });

  test('decayMul scales the decay window (Glitch Mods hook); startTier is clamped', () => {
    const st = createOverclock({ startTier: 9, decayMul: 2 });
    expect(st.tier).toBe(OVERCLOCK.maxTier);
    expect(tick(st, 11999).changed).toBe(false);
    expect(tick(st, 1).changed).toBe(true);
    expect(createOverclock({ decayMul: -3 }).decayMul).toBe(1);
    expect(createOverclock()).toEqual({ tier: 0, idleMs: 0, prevMask: 0, decayMul: 1 });
  });

  test('a crash (any kind) or Shift reset sets tier 0 and clears the family memory', () => {
    const st = createOverclock();
    land(st, 'perfect', ['backflip']);
    land(st, 'perfect', ['corkscrew']);
    expect(onCrash(st)).toMatchObject({ changed: true, tier: 0, reason: 'crash' });
    expect(st).toEqual({ tier: 0, idleMs: 0, prevMask: 0, decayMul: 1 });
    expect(onCrash(st).changed).toBe(false);
  });
});

describe('shockwave trigger, reach, boost and drag', () => {
  test('only a PERFECT landing with a family at tier >= 1 fires, with the reach of the tier AFTER the update', () => {
    const st = createOverclock();
    expect(land(st, 'perfect', ['backflip'])).toMatchObject({ shockwave: true, reach: 200, tier: 1 });
    expect(land(st, 'perfect', ['corkscrew'])).toMatchObject({ shockwave: true, reach: 275, tier: 2 });
    expect(land(st, 'perfect', ['tuckGrab'])).toMatchObject({ shockwave: true, reach: 350, tier: 3 });
    expect(land(st, 'good', ['tuckGrab']).shockwave).toBe(false);
    expect(land(st, 'perfect', []).shockwave).toBe(false);
    expect(land(createOverclock(), 'perfect', ['airBrake']).shockwave).toBe(false);
  });

  test('a perfect repeat at tier 0 (no tier gained) does not fire', () => {
    const st = createOverclock({ startTier: 0 });
    st.prevMask = familyMask(['backflip']);
    expect(land(st, 'perfect', ['backflip'])).toMatchObject({ shockwave: false, tier: 0 });
  });

  test('reachPx by tier', () => {
    expect([0, 1, 2, 3].map(reachPx)).toEqual([0, 200, 275, 350]);
    expect(reachPx(99)).toBe(350);
    expect(reachPx(-4)).toBe(0);
  });

  test('boost amount x(1+0.12 tier), cap x(1+0.15 tier)', () => {
    expect(boostMuls(0)).toEqual({ amount: 1, cap: 1 });
    expect(boostMuls(2).amount).toBeCloseTo(1.24, 12);
    expect(boostMuls(2).cap).toBeCloseTo(1.3, 12);
    expect(boostMuls(3).amount).toBeCloseTo(1.36, 12);
    expect(boostMuls(3).cap).toBeCloseTo(1.45, 12);
  });

  test('drag relief only from tier 2: x(1 - 0.06 (tier-1))', () => {
    expect(dragMul(0)).toBe(1);
    expect(dragMul(1)).toBe(1);
    expect(dragMul(2)).toBeCloseTo(0.94, 12);
    expect(dragMul(3)).toBeCloseTo(0.88, 12);
  });

  test('shatterKick: 30 per hazard, max 90 per wave', () => {
    expect([0, 1, 2, 3, 4, 9].map(shatterKick)).toEqual([0, 30, 60, 90, 90, 90]);
  });
});

describe('selectShatterTargets', () => {
  const hz = (hid, id, cx, extra = {}) => ({ hid, cx, def: { id, placement: 'ground' }, hit: false, ...extra });

  test('whitelist only, ground only, inside [x, x + reach], already hit / shattered excluded', () => {
    const list = [
      hz('1:0', 'packetSpike', 150),
      hz('1:1', 'glitchChasm', 160),
      hz('1:2', 'meteor', 170, { def: { id: 'meteor', placement: 'air' } }),
      hz('1:3', 'rollingBoulder', 100),
      hz('1:4', 'dewDrop', 99.9), // behind the landing
      hz('1:5', 'groomerCat', 300), // exactly x + reach
      hz('1:6', 'shatterWall', 300.1), // beyond
      hz('1:7', 'seaweedTangle', 120, { hit: true }),
      hz('1:8', 'chocolateRiver', 130, { shattered: true }),
      hz('1:9', 'gustFront', 140, { def: { id: 'gustFront', placement: 'air' } }),
      hz('2:0', 'roguePacket', 150, { def: { id: 'roguePacket', placement: 'air' } }),
      hz('2:1', 'ashCloud', 150, { def: { id: 'ashCloud', placement: 'air' } }),
      hz('2:2', 'seagullDive', 150, { def: { id: 'seagullDive', placement: 'air' } }),
      hz('2:3', 'overflowFirewall', 210),
      hz('2:4', 'garbageDataVent', 220, { destroyed: true }),
    ];
    expect(selectShatterTargets(list, 100, 200)).toEqual(['1:3', '1:0', '2:3', '1:5']);
  });

  test('every whitelisted id is shatterable, in deterministic order independent of input order', () => {
    const ids = [...OVERCLOCK.shatterWhitelist];
    const list = ids.map((id, i) => hz(`${i}:0`, id, 500 + (i % 3) * 10));
    const a = selectShatterTargets(list, 400, 350);
    const b = selectShatterTargets([...list].reverse(), 400, 350);
    expect(a).toHaveLength(ids.length);
    expect(b).toEqual(a);
    // equal cx: stable id order (chunk then ordinal, numerically)
    const tie = [hz('10:1', 'packetSpike', 50), hz('2:11', 'packetSpike', 50), hz('2:2', 'packetSpike', 50)];
    expect(selectShatterTargets(tie, 0, 100)).toEqual(['2:2', '2:11', '10:1']);
  });

  test('a glitchChasm and the open Gear Gate are never targets; a closed gate is', () => {
    expect(selectShatterTargets([hz('1:0', 'glitchChasm', 10)], 0, 350)).toEqual([]);
    expect(selectShatterTargets([hz('1:0', 'gearGate', 10, { open: true })], 0, 350)).toEqual([]);
    expect(selectShatterTargets([hz('1:0', 'gearGate', 10, { open: false })], 0, 350)).toEqual(['1:0']);
  });

  test('reach 0 or tier 0 selects nothing; the input is not mutated', () => {
    const list = [hz('1:0', 'packetSpike', 10)];
    expect(selectShatterTargets(list, 0, 0)).toEqual([]);
    selectShatterTargets(list, 0, 200);
    expect(list[0].hit).toBe(false);
    expect(list[0].shattered).toBeUndefined();
  });

  test('the constant whitelist never names an air hazard, the chasm, the gust front or the BSOD wall', () => {
    for (const bad of ['glitchChasm', 'meteor', 'roguePacket', 'seagullDive', 'ashCloud', 'gustFront', 'bsod']) {
      expect(OVERCLOCK.shatterWhitelist).not.toContain(bad);
    }
  });
});

describe('whitelist matches the shipped hazard defs', () => {
  test('every id exists in src/data/hazards and is ground-placed; the excluded ones are air / chasm / gust', async () => {
    const fsm = await import('fs');
    const pathm = await import('path');
    const dir = pathm.resolve('src/data/hazards');
    const defs = Object.fromEntries(fsm.readdirSync(dir).filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(fsm.readFileSync(pathm.join(dir, f), 'utf8'))).map((d) => [d.id, d]));
    for (const id of OVERCLOCK.shatterWhitelist) {
      expect([id, !!defs[id], defs[id] && defs[id].placement]).toEqual([id, true, 'ground']);
    }
    for (const id of ['meteor', 'roguePacket', 'seagullDive', 'ashCloud', 'gustFront']) expect(defs[id].placement).toBe('air');
  });
});
