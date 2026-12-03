// Achievement shard rewards: every achievement without a reward pays a tiered shard amount exactly once, at the
// moment it is stamped. Real ProfileStore + the shipped catalogue; no Phaser.
import fs from 'fs';
import {
  ProfileStore, creditRun, sanitizeProfile, unlockAchievementsFor, grantAchievementReward,
} from '../../src/systems/ProfileStore.js';
import { defaultProfile } from '../../src/systems/Progression.js';
import { ACHIEVEMENTS } from '../../src/systems/Achievements.js';

const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const LEVELS = read('src/data/progression/levels.json');
const JSON_CATALOGUE = read('src/data/achievements/achievements.json').achievements;
const TIERS = [10, 20, 35, 50, 75];

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

const rec = (o = {}) => ({
  id: 'r1', seed: 's', dailyRuleId: 'none', startedAt: 0, endedAt: 1000, durationMs: 1000,
  score: 0, distanceM: 0, trickPoints: 0, tricks: {}, bestCombo: 0, maxAirtimeMs: 0,
  cause: 'crash', ledgerHash: 'h1', shards: 0, nearMisses: 0, ...o,
});

describe('catalogue rewards', () => {
  test('every achievement without a reward now pays shards; the three biome rewards keep theirs', () => {
    for (const a of JSON_CATALOGUE) {
      if (a.reward && a.reward.cosmetic) continue;
      if (a.reward && a.reward.title) continue;
      // The BSOD secrets pay nothing: their unlock path must never touch the bank (secret-bsod-achievements).
      if (a.hiddenUntilEarned || a.revealAfter) { expect(a.reward).toBeUndefined(); continue; }
      expect({ id: a.id, shards: a.reward && a.reward.shards }).toEqual({ id: a.id, shards: expect.any(Number) });
      expect(a.reward.shards).toBeGreaterThan(0);
    }
    const biome = JSON_CATALOGUE.filter((a) => a.metric === 'biomesDiscovered');
    expect(biome.map((a) => a.reward)).toEqual([
      { cosmetic: 'trail-hue-aurora' }, { title: 'CARTOGRAPHER' }, { title: 'OMNISCIENT' },
    ]);
  });

  test('amount by tier: each ladder climbs 10, 20, 35, 50, then 75 by target', () => {
    const ladders = new Map();
    for (const a of JSON_CATALOGUE) {
      if (!a.reward || a.reward.shards === undefined) continue;
      const k = `${a.group}|${a.metric}`;
      if (!ladders.has(k)) ladders.set(k, []);
      ladders.get(k).push(a);
    }
    expect(ladders.size).toBeGreaterThan(10);
    for (const list of ladders.values()) {
      list.sort((x, y) => x.target - y.target);
      list.forEach((a, i) => expect({ id: a.id, shards: a.reward.shards })
        .toEqual({ id: a.id, shards: TIERS[Math.min(i, TIERS.length - 1)] }));
    }
  });

  test('built-in catalogue and achievements.json agree on every shard reward', () => {
    const byId = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
    for (const j of JSON_CATALOGUE) {
      const b = byId.get(j.id);
      expect(b).toBeDefined();
      expect({ id: j.id, reward: b.reward ?? null }).toEqual({ id: j.id, reward: j.reward ?? null });
    }
  });
});

describe('granting', () => {
  test('a first run pays the first-descent shards once, into the bank and not into lifetime shards', () => {
    const { profile, awards } = creditRun(defaultProfile(), rec(), LEVELS) || {};
    expect(awards.achievements.map((a) => a.id)).toEqual(['first-descent']);
    expect(profile.achievements).toHaveProperty('first-descent');
    expect(profile.bank).toBe(10);
    expect(profile.lifetime.shards).toBe(0);
  });

  test('a replayed run pays nothing more', () => {
    const first = creditRun(defaultProfile(), rec(), LEVELS);
    expect(creditRun(first.profile, rec(), LEVELS)).toBeNull();
    expect(first.profile.bank).toBe(10);
  });

  test('reloading a saved profile and re-evaluating never re-grants', () => {
    const first = creditRun(defaultProfile(), rec(), LEVELS).profile;
    const reloaded = sanitizeProfile(JSON.parse(JSON.stringify(first)), LEVELS);
    const again = unlockAchievementsFor(reloaded, null, { at: 5000 });
    expect(again.added).toEqual([]);
    expect(again.profile.bank).toBe(10);
    expect(again.profile.achievements['first-descent']).toBe(first.achievements['first-descent']);
  });

  test('the tiers add up: 500 runs stamps the whole runs ladder for 265 shards, once', () => {
    const p = { ...defaultProfile(), lifetime: { ...defaultProfile().lifetime, runs: 500 } };
    const out = unlockAchievementsFor(p, null, { at: 1 });
    expect(out.added.map((a) => a.id)).toEqual(['first-descent', 'ten-runs', 'fifty-runs', 'runs-100', 'runs-250', 'runs-500']);
    expect(out.profile.bank).toBe(10 + 20 + 35 + 50 + 75 + 75);
    const twice = unlockAchievementsFor(out.profile, null, { at: 2 });
    expect(twice.profile.bank).toBe(265);
  });

  test('grantAchievementReward adds shards without touching lifetime.shards', () => {
    const p = { ...defaultProfile(), bank: 3 };
    const lifetimeBefore = JSON.stringify(p.lifetime);
    grantAchievementReward(p, { reward: { shards: 20 } });
    expect(p.bank).toBe(23);
    expect(JSON.stringify(p.lifetime)).toBe(lifetimeBefore);
  });

  test('the BSOD secrets stamp without touching the bank', () => {
    const store = new ProfileStore({ levels: LEVELS, storage: memStorage() });
    const a = store.recordBsodBluff(1, 1000);
    expect(a.added.map((d) => d.id)).toEqual(['bluff-the-bsod']);
    expect(store.profile.bank).toBe(0);
    const c = store.recordBsodBluff(2, 3000);
    expect(c.added.map((d) => d.id)).toEqual(['surfing-the-void']);
    expect(store.profile.bank).toBe(0);
  });
});
