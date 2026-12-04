import { DailyPatch } from '../../src/systems/DailyPatch.js';

const DAY = 86400000;
const LEGACY_N = 8; // RULES.length when the era table was introduced; pinned on purpose

describe('daily rule eras', () => {
  const ids = DailyPatch.RULES.map((r) => r.id);

  test('the first LEGACY_N rules and their order are frozen', () => {
    expect(ids.slice(0, LEGACY_N)).toEqual(['tuckBoost', 'heavyPackets', 'featherweight', 'slickLines',
      'stickyBits', 'airDancer', 'stiffNeck', 'turboTuck']);
  });

  test('~400 dates 2025-01-01..2027-12-31 match the legacy formula', () => {
    const start = Date.parse('2025-01-01T00:00:00Z');
    const end = Date.parse('2027-12-31T00:00:00Z');
    const step = Math.floor((end - start) / 400 / DAY) * DAY || DAY;
    let count = 0;
    for (let t = start; t <= end; t += step) {
      const dayNumber = Math.floor(t / DAY);
      const legacy = ids[((dayNumber % LEGACY_N) + LEGACY_N) % LEGACY_N];
      expect(DailyPatch.getDailyInfo(new Date(t + 12 * 3600e3)).rule.id).toBe(legacy);
      count++;
    }
    expect(count).toBeGreaterThanOrEqual(390);
  });

  test('a later era leaves earlier dates on their rule', () => {
    const saved = DailyPatch.RULE_ERAS;
    const rules = DailyPatch.RULES;
    const extra = { id: 'syntheticExtra', name: 'X', description: 'x', modifiers: {} };
    const cutoverDay = Math.floor(Date.parse('2030-01-01T00:00:00Z') / DAY);
    try {
      DailyPatch.RULES = [...rules, extra];
      DailyPatch.RULE_ERAS = [...saved, { fromDay: cutoverDay, count: rules.length + 1 }];
      for (let d = cutoverDay - 400; d < cutoverDay; d++) {
        expect(DailyPatch.ruleForDay(d).id).toBe(ids[((d % LEGACY_N) + LEGACY_N) % LEGACY_N]);
      }
      const after = new Set();
      for (let d = cutoverDay; d < cutoverDay + 9; d++) after.add(DailyPatch.ruleForDay(d).id);
      expect(after.has('syntheticExtra')).toBe(true);
      expect(DailyPatch.ruleForDay(cutoverDay).id).toBe(DailyPatch.RULES[cutoverDay % 9].id);
    } finally {
      DailyPatch.RULES = rules;
      DailyPatch.RULE_ERAS = saved;
    }
  });
});
