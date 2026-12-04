import { SaveStore, sanitizeRun } from '../../src/systems/SaveStore.js';

const RID = 'sha256:' + 'a'.repeat(64);
const base = () => ({
  version: 1, id: 'r1', seed: 's', dailyRuleId: 'tuckBoost', startedAt: 1, endedAt: 2, durationMs: 1,
  score: 10, distanceM: 5, trickPoints: 0, tricks: {}, bestCombo: 1, maxAirtimeMs: 0, cause: 'crash', ledgerHash: '',
});

describe('run record provenance stamps', () => {
  test('absent stamps stay absent, record not rejected', () => {
    const r = sanitizeRun(base());
    expect(r).not.toBeNull();
    expect('simRevision' in r).toBe(false);
    expect('rulesetId' in r).toBe(false);
  });
  test('valid stamps survive, invalid ones are dropped', () => {
    expect(sanitizeRun({ ...base(), simRevision: 13, rulesetId: RID })).toMatchObject({ simRevision: 13, rulesetId: RID });
    for (const bad of [0, -1, 1.5, '13', NaN, null]) expect('simRevision' in sanitizeRun({ ...base(), simRevision: bad })).toBe(false);
    for (const bad of ['sha256:xyz', 7, '', 'sha256:' + 'A'.repeat(64)]) expect('rulesetId' in sanitizeRun({ ...base(), rulesetId: bad })).toBe(false);
  });
  test('stamps are unhashed: hashes identical with and without, for every hashV', () => {
    for (const hashV of [undefined, 2, 3, 4]) {
      const r = { ...base(), ...(hashV ? { hashV } : {}), ...(hashV === 4 ? { dailyMode: 'draft', draftRulesVersion: 1, draftBudget: 1 } : {}) };
      expect(SaveStore.computeLedgerHash({ ...r, simRevision: 13, rulesetId: RID })).toBe(SaveStore.computeLedgerHash(r));
    }
  });
});
