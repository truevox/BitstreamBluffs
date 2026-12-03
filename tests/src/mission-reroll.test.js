/**
 * Mission reroll: the pure rule (MissionReroll.js), the atomic store path (ProfileStore.buyMissionReroll) and the
 * sanitize path that lets an old save load with the new fields defaulted.
 */
import { rerollMissionSlot, rerollQuote, MISSION_REROLL_COST } from '../../src/systems/MissionReroll.js';
import { ProfileStore, PROFILE_KEY } from '../../src/systems/ProfileStore.js';
import { missionSeed } from '../../src/systems/Missions.js';
import missionsData from '../../src/data/missions/missions.json';

const TEMPLATES = missionsData.templates;
const UNLOCK = missionsData.tierUnlock;
const DAY = '2026-12-02';
const NEXT_DAY = '2026-12-03';
const byId = new Map(TEMPLATES.map((t) => [t.id, t]));

const memStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    get writes() { return m.size; },
    dump: () => [...m.entries()],
  };
};

/** Three distinct tier-1 templates that the default profile can be offered. */
function tier1Ids(n = 3) {
  return TEMPLATES.filter((t) => t.tier === 1 && !t.biome && !t.needsBridges).slice(0, n).map((t) => t.id);
}

function profileWith(over = {}) {
  return {
    v: 1,
    level: 1,
    bank: 40,
    missions: { counter: 4, active: tier1Ids(), progress: {}, rerolls: 0, freeRerollDay: null },
    ...over,
  };
}

const opts = (todayUtc = DAY) => ({ templates: TEMPLATES, tierUnlock: UNLOCK, biomeDefs: [], todayUtc });

describe('rerollQuote', () => {
  test('the first reroll of a UTC day is free, later ones cost MISSION_REROLL_COST', () => {
    expect(MISSION_REROLL_COST).toBe(15);
    expect(rerollQuote(profileWith(), DAY)).toEqual({ free: true, cost: 0 });
    const spent = profileWith({ missions: { ...profileWith().missions, freeRerollDay: DAY } });
    expect(rerollQuote(spent, DAY)).toEqual({ free: false, cost: 15 });
    expect(rerollQuote(spent, NEXT_DAY)).toEqual({ free: true, cost: 0 });
  });
});

describe('rerollMissionSlot', () => {
  test('free reroll: swaps only the chosen slot, stamps the day, keeps the shards', () => {
    const p = profileWith();
    const before = p.missions.active.slice();
    const tx = rerollMissionSlot(p, 1, opts());
    expect(tx.ok).toBe(true);
    expect(tx.free).toBe(true);
    expect(tx.cost).toBe(0);
    expect(tx.profile.bank).toBe(40);
    expect(tx.profile.missions.freeRerollDay).toBe(DAY);
    expect(tx.profile.missions.rerolls).toBe(1);
    expect(tx.profile.missions.active[0]).toBe(before[0]);
    expect(tx.profile.missions.active[2]).toBe(before[2]);
    expect(tx.profile.missions.active[1]).toBe(tx.templateId);
    expect(tx.replacedId).toBe(before[1]);
  });

  test('the replacement never duplicates a mission in another slot or the one being rerolled', () => {
    const p = profileWith();
    for (let r = 0; r < 40; r++) {
      const q = profileWith({ missions: { ...p.missions, rerolls: r } });
      const tx = rerollMissionSlot(q, r % 3, opts());
      expect(tx.ok).toBe(true);
      const ids = tx.profile.missions.active;
      expect(new Set(ids).size).toBe(ids.length);
      expect(tx.templateId).not.toBe(tx.replacedId);
    }
  });

  test('second reroll on the same day is paid: 15 shards out of the bank', () => {
    const once = rerollMissionSlot(profileWith(), 0, opts());
    const paid = rerollMissionSlot(once.profile, 0, opts());
    expect(paid.ok).toBe(true);
    expect(paid.free).toBe(false);
    expect(paid.profile.bank).toBe(40 - MISSION_REROLL_COST);
    expect(paid.profile.missions.freeRerollDay).toBe(DAY);
    expect(paid.profile.missions.rerolls).toBe(2);
  });

  test('the next UTC day the free reroll is back', () => {
    const once = rerollMissionSlot(profileWith(), 0, opts(DAY));
    const nextDay = rerollMissionSlot(once.profile, 0, opts(NEXT_DAY));
    expect(nextDay.free).toBe(true);
    expect(nextDay.profile.bank).toBe(40);
    expect(nextDay.profile.missions.freeRerollDay).toBe(NEXT_DAY);
  });

  test('insufficient shards are refused and hand back the same object (byte-identical profile)', () => {
    const spent = profileWith({ bank: 14, missions: { ...profileWith().missions, freeRerollDay: DAY } });
    const json = JSON.stringify(spent);
    const tx = rerollMissionSlot(spent, 0, opts());
    expect(tx.ok).toBe(false);
    expect(tx.reason).toBe('insufficient-shards');
    expect(tx.profile).toBe(spent);
    expect(JSON.stringify(tx.profile)).toBe(json);
  });

  test('bad slot and bad day are refused with no change', () => {
    const p = profileWith();
    expect(rerollMissionSlot(p, 3, opts()).reason).toBe('no-such-slot');
    expect(rerollMissionSlot(p, -1, opts()).reason).toBe('no-such-slot');
    expect(rerollMissionSlot(p, 0.5, opts()).reason).toBe('no-such-slot');
    const bad = rerollMissionSlot(p, 0, { ...opts(), todayUtc: 'today' });
    expect(bad.reason).toBe('bad-day');
    expect(bad.profile).toBe(p);
  });

  test('deterministic: the same profile state draws the same replacement, and a different reroll count can differ', () => {
    const p = profileWith();
    const a = rerollMissionSlot(p, 0, opts());
    const b = rerollMissionSlot(JSON.parse(JSON.stringify(p)), 0, opts());
    expect(a.templateId).toBe(b.templateId);
    // the seed is the counter plus the reroll count, so the stream is the one documented in Missions.js
    expect(missionSeed(4, 'reroll:0')).toBe('missions:4:reroll:0');
  });

  test('tier unlocks are respected: a level-1 profile never gets a tier above 1', () => {
    for (let r = 0; r < 60; r++) {
      const p = profileWith({ level: 1, missions: { ...profileWith().missions, rerolls: r } });
      const tx = rerollMissionSlot(p, r % 3, opts());
      expect(tx.ok).toBe(true);
      expect(byId.get(tx.templateId).tier).toBeLessThanOrEqual(1);
    }
  });

  test('progress on the rerolled slot resets; other slots keep theirs', () => {
    const ids = tier1Ids();
    const p = profileWith({ missions: { ...profileWith().missions, progress: { [ids[0]]: 2, [ids[1]]: 7 } } });
    const tx = rerollMissionSlot(p, 0, opts());
    expect(tx.profile.missions.progress[ids[0]]).toBeUndefined();
    expect(tx.profile.missions.progress[ids[1]]).toBe(7);
  });

  test('no candidate at all is refused before anything is charged', () => {
    const p = profileWith({ bank: 0 });
    const tx = rerollMissionSlot(p, 0, { ...opts(), templates: TEMPLATES.slice(0, 3) });
    expect(tx.ok).toBe(false);
    expect(tx.reason).toBe('no-candidate');
    expect(tx.profile).toBe(p);
  });
});

describe('ProfileStore: sanitize and the atomic path', () => {
  test('an old save with no reroll fields loads with the defaults', () => {
    const storage = memStorage();
    const old = { v: 1, bank: 5, missions: { counter: 2, active: tier1Ids(), progress: {} } };
    storage.setItem(PROFILE_KEY, JSON.stringify(old));
    const store = new ProfileStore({ storage });
    store.load();
    expect(store.profile.missions.rerolls).toBe(0);
    expect(store.profile.missions.freeRerollDay).toBeNull();
    expect(store.profile.missions.active).toEqual(tier1Ids());
  });

  test('a malformed day string sanitizes to null and a negative count to 0', () => {
    const store = new ProfileStore({ storage: memStorage() });
    store.load();
    store.save({ ...store.profile, missions: { ...store.profile.missions, rerolls: -4, freeRerollDay: 'yesterday' } });
    expect(store.profile.missions.rerolls).toBe(0);
    expect(store.profile.missions.freeRerollDay).toBeNull();
  });

  test('a successful reroll is saved, and the stored profile matches the in-memory one', () => {
    const storage = memStorage();
    const store = new ProfileStore({ storage });
    store.load();
    store.save(profileWith());
    const tx = store.buyMissionReroll((p) => rerollMissionSlot(p, 0, opts()));
    expect(tx.ok).toBe(true);
    expect(tx.free).toBe(true);
    const stored = JSON.parse(storage.dump().find(([k]) => k === PROFILE_KEY)[1]);
    expect(stored.missions.active).toEqual(store.profile.missions.active);
    expect(stored.missions.freeRerollDay).toBe(DAY);
  });

  test('a refused reroll writes nothing and leaves the serialized profile byte-identical', () => {
    const storage = memStorage();
    const store = new ProfileStore({ storage });
    store.load();
    store.save(profileWith({ bank: 3, missions: { ...profileWith().missions, freeRerollDay: DAY } }));
    const before = JSON.stringify(store.profile);
    const storedBefore = storage.dump();
    const writes = storage.writes;
    const tx = store.buyMissionReroll((p) => rerollMissionSlot(p, 0, opts()));
    expect(tx.ok).toBe(false);
    expect(tx.reason).toBe('insufficient-shards');
    expect(tx.profile).toBe(store.profile);
    expect(JSON.stringify(store.profile)).toBe(before);
    expect(storage.dump()).toEqual(storedBefore);
    expect(storage.writes).toBe(writes);
  });

  test('a storage failure refuses the reroll and keeps the old profile', () => {
    const storage = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem() {} };
    const store = new ProfileStore({ storage });
    store.load();
    store.save(profileWith());
    const before = store.profile;
    const tx = store.buyMissionReroll((p) => rerollMissionSlot(p, 0, opts()));
    expect(tx.ok).toBe(false);
    expect(tx.reason).toBe('storage-unavailable');
    expect(store.profile).toBe(before);
  });

  test('a finished run keeps the reroll state (applyMissions carries rerolls and the free day)', () => {
    const store = new ProfileStore({ storage: memStorage() });
    store.load();
    store.save(profileWith({ missions: { ...profileWith().missions, rerolls: 3, freeRerollDay: DAY } }));
    store.applyMissions({ active: tier1Ids(), counter: 5, progress: {}, completed: [], xp: 0, shards: 0, setCleared: false });
    expect(store.profile.missions.rerolls).toBe(3);
    expect(store.profile.missions.freeRerollDay).toBe(DAY);
    expect(store.profile.missions.counter).toBe(5);
  });
});

describe('Title reroll view wording (pure helpers)', () => {
  // imported lazily: the view module pulls in Phaser-backed UI, which only these two helpers need to reach
  test('the cost tag reads FREE when the day is unspent, the shard price otherwise', async () => {
    const { rerollCostLabel, rerollNotice } = await import('../../src/ui/MissionRerollView.js');
    expect(rerollCostLabel({ free: true, cost: 0 })).toBe('FREE');
    expect(rerollCostLabel({ free: false, cost: 15 })).toBe('15');
    expect(rerollNotice({ ok: true, free: true })).toBe('REROLLED: FREE TODAY');
    expect(rerollNotice({ ok: true, free: false })).toBe('REROLLED: 15 SHARDS SPENT');
    expect(rerollNotice({ ok: false, reason: 'insufficient-shards' })).toBe('NOT ENOUGH SHARDS');
    expect(rerollNotice({ ok: false, reason: 'no-candidate' })).toBe('NO OTHER MISSION FITS YET');
    expect(rerollNotice({ ok: false, reason: 'something-new' })).toBe('REROLL REFUSED');
    expect(rerollNotice(null)).toBe('PICK A MISSION, THEN REROLL');
  });
});
