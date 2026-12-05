import { PhysicsTuner, steadyCruiseSpeed } from '../../src/systems/PhysicsTuner.js';

const eff = (ctx) => new PhysicsTuner().getEffective({ zones: [], ...ctx });

describe('grounded vs airborne tuck (SIM_REVISION 13)', () => {
  test('grounded tuck keeps gravity, trims drag, runner resistance and quadratic drag', () => {
    const open = eff({ tucked: false, airborne: false });
    const tuck = eff({ tucked: true, airborne: false });
    expect(tuck.gravityPxS2).toBe(open.gravityPxS2);
    expect(tuck.frictionAir).toBeLessThan(open.frictionAir);
    expect(tuck.groundResist).toBeLessThan(open.groundResist);
    expect(tuck.quadDrag).toBeLessThan(open.quadDrag);
  });

  test('airborne tuck keeps the float: gravity x0.85, drag x0.5, resistance and quad drag untouched', () => {
    const open = eff({ tucked: false, airborne: true });
    const tuck = eff({ tucked: true, airborne: true });
    expect(tuck.gravityPxS2).toBeCloseTo(open.gravityPxS2 * 0.85, 6);
    expect(tuck.frictionAir).toBeCloseTo(open.frictionAir * 0.5, 9);
    expect(tuck.groundResist).toBe(open.groundResist);
    expect(tuck.quadDrag).toBe(open.quadDrag);
  });

  test.each([10, 15, 20])('steady cruise gain is about +8..16 percent on a %i degree slope', (deg) => {
    const open = steadyCruiseSpeed(deg, eff({ tucked: false, airborne: false }));
    const tuck = steadyCruiseSpeed(deg, eff({ tucked: true, airborne: false }));
    const gain = tuck / open - 1;
    expect(gain).toBeGreaterThan(0.08);
    expect(gain).toBeLessThan(0.16);
  });

  test('the old grounded tuck (gravity x0.85) gained far less than the new one', () => {
    const open = eff({ tucked: false, airborne: false });
    const oldTuck = { ...open, gravityPxS2: open.gravityPxS2 * 0.85, frictionAir: open.frictionAir * 0.5 };
    const oldGain = steadyCruiseSpeed(15, oldTuck) / steadyCruiseSpeed(15, open) - 1;
    const newGain = steadyCruiseSpeed(15, eff({ tucked: true, airborne: false })) / steadyCruiseSpeed(15, open) - 1;
    expect(newGain).toBeGreaterThan(oldGain);
  });
});
