/**
 * STYLE DIVIDEND (rev 10): an ECONOMY upgrade track. It pays Data Shards per banked trick point in creditRun and is never
 * a sled upgrade: not in upgradeEffects, a run loadout, recorded ranks, a replay manifest or the Daily Draft.
 */
import { jest } from '@jest/globals';
import fs from 'node:fs';
import { defaultProfile } from '../../src/systems/Progression.js';
import { creditRun, sanitizeProfile } from '../../src/systems/ProfileStore.js';
import { UPGRADE_CATALOG, UPGRADE_IDS, UPGRADE_PREREQS, ECONOMY_UPGRADE_IDS, SLED_UPGRADE_IDS, emptyUpgradeRanks,
  activeUpgradeRanks, upgradeBenefit, upgradeEffects, upgradeLoadoutForRun, purchaseUpgrade, styleDividendShards,
  nextUpgradePrice, treeRanks } from '../../src/systems/PermanentUpgrades.js';
import { DRAFT_UPGRADES, DRAFT_RULES_VERSION, validDraftRanks, sanitizeDraftRanks, changeDraftRank, draftActiveRanks } from '../../src/systems/DailyDraft.js';
import { upgradeShopLayout } from '../../src/ui/ShopLayout.js';
import { draftEditorLayout } from '../../src/ui/DraftLayout.js';
import { RULESET_SOURCES } from '../../src/systems/replay/rulesetRegistry.js';

const levels = JSON.parse(fs.readFileSync(new URL('../../src/data/progression/levels.json', import.meta.url), 'utf8'));
const withRanks = (ranks, extra = {}) => ({ ...defaultProfile(), bank: 0, upgrades: { ...emptyUpgradeRanks(), ...ranks }, ...extra });
const OWNER = { hop: 3, flip: 3, flowKeeper: 3 };
const rec = (over = {}) => ({
  id: 'r1', seed: 's', dailyRuleId: 'none', startedAt: 0, endedAt: 1000, durationMs: 60000, score: 5000, distanceM: 900,
  trickPoints: 4200, tricks: { backflip: 2 }, bestCombo: 2, maxAirtimeMs: 1500, cause: 'crash', ledgerHash: 'h1', shards: 70, nearMisses: 1, ...over,
});

describe('catalogue and tree', () => {
  test('STYLE DIVIDEND is last, an economy track, behind FLOW KEEPER R3', () => {
    const last = UPGRADE_CATALOG[UPGRADE_CATALOG.length - 1];
    expect(last).toMatchObject({ id: 'styleDividend', label: 'STYLE DIVIDEND', basePrice: 40, priceScale: 6, curveK: 12, economy: true });
    expect(UPGRADE_CATALOG).toHaveLength(13);
    expect(ECONOMY_UPGRADE_IDS).toEqual(['styleDividend']);
    expect(SLED_UPGRADE_IDS).toHaveLength(12);
    expect(UPGRADE_PREREQS.styleDividend).toEqual({ id: 'flowKeeper', rank: 3 });
  });
  test('purchase follows the normal tree and price rules', () => {
    const p = withRanks({}, { bank: 1000 });
    expect(purchaseUpgrade(p, 'styleDividend')).toBe(p);
    const q = withRanks({ ...OWNER, speed: 0 }, { bank: 1000 });
    const bought = purchaseUpgrade(q, 'styleDividend');
    expect(bought.upgrades.styleDividend).toBe(1);
    expect(bought.bank).toBe(1000 - nextUpgradePrice('styleDividend', 0));
    expect(nextUpgradePrice('styleDividend', 0)).toBe(40);
  });
});

describe('styleDividendShards', () => {
  test('rate is upgradeBenefit shards per 1000 trick points, floored, never negative', () => {
    expect(styleDividendShards(0, 1e6)).toBe(0);
    expect(styleDividendShards(5, 0)).toBe(0);
    expect(styleDividendShards(5, -50)).toBe(0);
    expect(styleDividendShards(5, NaN)).toBe(0);
    expect(styleDividendShards(-1, 1000)).toBe(0);
    expect(styleDividendShards(1.5, 1000)).toBe(0);
    expect(styleDividendShards(10, 1000)).toBe(Math.floor(upgradeBenefit('styleDividend', 10)));
    expect(styleDividendShards(10, 4200)).toBe(Math.floor(upgradeBenefit('styleDividend', 10) * 4.2));
    for (const rank of [1, 3, 10, 40]) for (const tp of [1, 999, 1000, 12345]) {
      const n = styleDividendShards(rank, tp);
      expect(Number.isInteger(n) && n >= 0).toBe(true);
    }
    expect(styleDividendShards(3, 10)).toBe(0); // rounds down to nothing
  });
  test('calibration: rank 10 on a solid run (4200 trick points, 70 shards) pays about +50%', () => {
    const n = styleDividendShards(10, 4200);
    expect(n / 70).toBeGreaterThan(0.4);
    expect(n / 70).toBeLessThan(0.6);
  });
  test('it is not a sled effect', () => {
    const fx = upgradeEffects({ ...emptyUpgradeRanks(), styleDividend: 50 });
    expect(fx).toEqual(upgradeEffects({}));
    expect(JSON.stringify(Object.keys(fx))).not.toMatch(/style|dividend/i);
  });
});

describe('creditRun pays the dividend', () => {
  test('pays on the profile tree-valid rank, once; a duplicate record pays nothing', () => {
    const base = sanitizeProfile(withRanks({ ...OWNER, styleDividend: 10 }), levels);
    const r = rec();
    const a = creditRun(base, r, levels);
    const dividend = styleDividendShards(10, 4200);
    expect(dividend).toBeGreaterThan(0);
    expect(a.awards.styleDividend).toBe(dividend);
    expect(a.profile.bank).toBe(base.bank + 70 + dividend);
    expect(a.profile.lifetime.shards).toBe(70);
    expect(a.profile.lifetime.styleDividend).toBe(dividend);
    expect(creditRun(a.profile, r, levels)).toBeNull();
  });
  test('an orphaned rank (parent below R3) pays nothing; no rank pays nothing', () => {
    const orphan = sanitizeProfile(withRanks({ hop: 3, flip: 3, flowKeeper: 2, styleDividend: 10 }), levels);
    expect(treeRanks(orphan.upgrades).styleDividend).toBe(0);
    const a = creditRun(orphan, rec(), levels);
    expect(a.awards.styleDividend).toBe(0);
    expect(a.profile.bank).toBe(orphan.bank + 70);
    expect(creditRun(sanitizeProfile(defaultProfile(), levels), rec(), levels).awards.styleDividend).toBe(0);
  });
  test('it is an economy perk: it pays on Daily and Draft runs, and does not need UPGRADE MODE', () => {
    const base = sanitizeProfile(withRanks({ ...OWNER, styleDividend: 4 }, { upgradesEnabled: false }), levels);
    for (const over of [{ dailyRuleId: 'neon-rain', dailyOfficial: true }, { dailyMode: 'draft', dailyOfficial: true }, {}]) {
      const a = creditRun(base, rec({ ledgerHash: 'x' + JSON.stringify(over), ...over }), levels);
      expect(a.awards.styleDividend).toBe(styleDividendShards(4, 4200));
    }
  });
});

describe('economy ids never enter a run', () => {
  test('owning it does not enable UPGRADE MODE runs, nor appear in ranks', () => {
    const only = withRanks({ ...OWNER, styleDividend: 9 }, { upgradesEnabled: true });
    const lo = upgradeLoadoutForRun(only);
    expect(Object.keys(lo.ranks)).not.toContain('styleDividend');
    const solo = upgradeLoadoutForRun(withRanks({ styleDividend: 9 }, { upgradesEnabled: true }));
    expect(solo.enabled).toBe(false);
    expect(solo.ranks).toEqual({});
    expect(activeUpgradeRanks({ speed: 2, styleDividend: 9 })).toEqual({ speed: 2 });
    expect(Object.keys(activeUpgradeRanks(emptyUpgradeRanks())).length).toBe(0);
  });
  test('ECONOMY_UPGRADE_IDS is part of the ruleset identity', () => {
    const src = RULESET_SOURCES.find((s) => s.id === 'permanentUpgrades');
    expect(src.exports.ECONOMY_UPGRADE_IDS.at).toBeTruthy();
    expect(src.exports.UPGRADE_CATALOG.at).toBeTruthy();
  });
});

describe('Daily Draft excludes it', () => {
  test('twelve sled tracks, version 3, the editor still shows exactly twelve rows', () => {
    expect(DRAFT_RULES_VERSION).toBe(3);
    expect(DRAFT_UPGRADES).toHaveLength(12);
    expect(DRAFT_UPGRADES.map((u) => u.id)).not.toContain('styleDividend');
    expect(draftEditorLayout().rowCount).toBe(12);
  });
  test('a rank sheet holding styleDividend is rejected / ignored like any non-Draft id', () => {
    expect(validDraftRanks({ ...OWNER, styleDividend: 1 })).toBe(false);
    expect(validDraftRanks({ styleDividend: 1 })).toBe(false);
    expect(validDraftRanks({ ...emptyUpgradeRanks() })).toBe(true); // a zero is harmless
    const s = sanitizeDraftRanks({ ...OWNER, styleDividend: 5 });
    expect(Object.keys(s)).not.toContain('styleDividend');
    expect(s).toMatchObject(OWNER);
    expect(changeDraftRank(s, 'styleDividend', 1)).toMatchObject({ ok: false, reason: 'invalid-change' });
    expect(draftActiveRanks({ ...OWNER, styleDividend: 5 })).toEqual(OWNER);
    const c = changeDraftRank(s, 'speed', 1);
    expect(Object.keys(c.ranks)).not.toContain('styleDividend');
  });
});

describe('shop row', () => {
  const rowOf = (layout) => layout.rows.find((r) => r.kind === 'upgradeItem' && r.id === 'styleDividend');
  test('locked until FLOW KEEPER R3, then priced', () => {
    const locked = upgradeShopLayout({ profile: withRanks({ hop: 3, flip: 3, flowKeeper: 2 }, { bank: 500 }) });
    expect(rowOf(locked)).toMatchObject({ locked: true, disabled: true, state: 'NEEDS FLOW KEEPER R3', label: 'STYLE DIVIDEND R0' });
    const open = upgradeShopLayout({ profile: withRanks(OWNER, { bank: 500 }) });
    expect(rowOf(open)).toMatchObject({ locked: false, disabled: false, state: '40' });
  });
  test('the thirteen-row page fits the panel with no overlap, locked or not', () => {
    for (const ranks of [{}, OWNER, { ...OWNER, styleDividend: 12 }]) {
      const layout = upgradeShopLayout({ profile: withRanks(ranks, { bank: 500 }) });
      expect(layout.rows.filter((r) => r.kind === 'upgradeItem')).toHaveLength(13);
      expect(layout.h).toBeLessThanOrEqual(248);
      for (const t of layout.texts) { expect(t.x).toBeGreaterThanOrEqual(12); expect(t.x + t.w).toBeLessThanOrEqual(416 - 12); }
      for (let i = 0; i < layout.texts.length; i++) for (let j = i + 1; j < layout.texts.length; j++) {
        const a = layout.texts[i], b = layout.texts[j];
        expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
      }
    }
  });
});

describe('Game Over row', () => {
  test('STYLE DIVIDEND +N shows near SHARDS only when N > 0', async () => {
    const texts = [];
    const chain = (o) => new Proxy(o, { get: (t, k) => (k === 'then' ? undefined : k in t ? t[k] : typeof k === 'string' ? () => chain(o) : undefined) });
    class Obj { constructor() { return chain(this); } add() { return this; } }
    jest.unstable_mockModule('phaser', () => ({ default: { Scene: class {}, GameObjects: new Proxy({}, { get: () => Obj }) } }));
    jest.unstable_mockModule('../../src/data/index.js', () => ({ content: {}, loadContent: () => ({}) }));
    jest.unstable_mockModule('../../src/ui/Neon.js', () => ({
      NeonText: class { constructor(s, th, x, y, text) { texts.push(String(text)); return chain(this); } },
      glowRectPx: () => {},
    }));
    const { GameOverScene } = await import('../../src/scenes/GameOverScene.js');
    const build = (awards) => {
      texts.length = 0;
      const s = Object.create(GameOverScene.prototype);
      Object.assign(s, {
        scene: {}, add: new Proxy({}, { get: () => () => chain({}) }), tweens: { addCounter: () => chain({}), add: () => chain({}) },
        time: { delayedCall() {} }, input: { on() {}, keyboard: null }, events: { on() {}, off() {} },
        registry: { get: (k) => (String(k).toLowerCase().includes('award') || k === 'lastAwards' ? awards : undefined), set() {} },
        cameras: { main: chain({}) }, sys: { game: chain({}), settings: { data: {} } },
        theme: { pal: new Proxy({}, { get: () => 1 }), css: new Proxy({}, { get: () => '#fff' }), color: () => 1, bind: () => () => {}, refresh() {}, destroy() {} },
        alive: true,
        rec: { seed: 'a', biomeMask: 0, score: 5000, distanceM: 900, trickPoints: 4200, tricks: { backflip: 2 }, shards: 70, ledgerHash: 'ab', durationMs: 1000 },
      });
      try { s._buildStats(); } catch (e) { if (e instanceof ReferenceError) throw e; }
      return texts.slice();
    };
    const { REG } = await import('../../src/constants.js');
    const mk = (n) => ({ get: (k) => (k === REG.LAST_AWARDS ? { styleDividend: n } : undefined) });
    const run = (n) => { const out = []; texts.length = 0; const s = build(null); return s; };
    void run;
    const withN = (n) => {
      texts.length = 0;
      const s = Object.create(GameOverScene.prototype);
      Object.assign(s, {
        scene: {}, add: new Proxy({}, { get: () => () => chain({}) }), tweens: { addCounter: () => chain({}), add: () => chain({}) },
        time: { delayedCall() {} }, input: { on() {}, keyboard: null }, events: { on() {}, off() {} },
        registry: { ...mk(n), set() {} },
        cameras: { main: chain({}) }, sys: { game: chain({}), settings: { data: {} } },
        theme: { pal: new Proxy({}, { get: () => 1 }), css: new Proxy({}, { get: () => '#fff' }), color: () => 1, bind: () => () => {}, refresh() {}, destroy() {} },
        alive: true,
        rec: { seed: 'a', biomeMask: 0, score: 5000, distanceM: 900, trickPoints: 4200, tricks: { backflip: 2 }, shards: 70, ledgerHash: 'ab', durationMs: 1000 },
      });
      try { s._buildStats(); } catch (e) { if (e instanceof ReferenceError) throw e; }
      return texts.slice();
    };
    const shown = withN(35);
    expect(shown).toContain('STYLE DIVIDEND');
    expect(shown).toContain('+35');
    expect(shown.indexOf('SHARDS')).toBeGreaterThan(-1);
    expect(Math.abs(shown.indexOf('STYLE DIVIDEND') - shown.indexOf('SHARDS'))).toBeLessThanOrEqual(4);
    expect(withN(0)).not.toContain('STYLE DIVIDEND');
    expect(withN(undefined)).not.toContain('STYLE DIVIDEND');
  });
});
