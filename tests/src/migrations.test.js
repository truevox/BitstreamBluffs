import { migrate, PROFILE_MIGRATIONS } from '../../src/systems/migrations.js';

const steps = [
  { from: 1, to: 2, up: (r) => ({ ...r, xp2: r.xp * 2 }) },
  { from: 2, to: 3, up: (r) => { const { xp2, ...rest } = r; return { ...rest, bank3: xp2 + 1 }; } },
];

describe('migrate', () => {
  test('PROFILE_MIGRATIONS is empty while v1 is current', () => expect(PROFILE_MIGRATIONS).toEqual([]));
  test('current is returned untouched', () => {
    const raw = { v: 3, xp: 1 };
    expect(migrate(raw, steps, 3)).toEqual({ status: 'current', value: raw });
  });
  test('chains v1 -> v2 -> v3 without mutating the input', () => {
    const raw = { v: 1, xp: 5 };
    const r = migrate(raw, steps, 3);
    expect(r.status).toBe('migrated');
    expect(r.value).toEqual({ v: 3, xp: 5, bank3: 11 });
    expect(raw).toEqual({ v: 1, xp: 5 });
  });
  test('a single hop from v2', () => expect(migrate({ v: 2, xp: 1, xp2: 4 }, steps, 3).value).toEqual({ v: 3, xp: 1, bank3: 5 }));
  test('a missing step is invalid, not a silent default', () => {
    expect(migrate({ v: 1 }, [steps[1]], 3).status).toBe('invalid');
    expect(migrate({ v: 1 }, [], 2).status).toBe('invalid');
  });
  test('future version', () => expect(migrate({ v: 4 }, steps, 3).status).toBe('future'));
  test('bad versions and non-objects are invalid', () => {
    for (const x of [null, undefined, 5, 'x', [], [1], {}, { v: '1' }, { v: 0 }, { v: 1.5 }, { v: null }, { v: NaN }]) {
      expect(migrate(x, steps, 3).status).toBe('invalid');
    }
  });
  test('a throwing or non-object step is invalid and never throws', () => {
    expect(migrate({ v: 1 }, [{ from: 1, to: 2, up() { throw new Error('x'); } }], 2).status).toBe('invalid');
    expect(migrate({ v: 1 }, [{ from: 1, to: 2, up: () => null }], 2).status).toBe('invalid');
    expect(migrate({ v: 1 }, 'nope', 2).status).toBe('invalid');
  });
});
