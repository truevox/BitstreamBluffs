/**
 * UPGRADE MODE defaults ON (Marvin, 2026-12-02). A profile where the player never chose gets
 * `upgradesEnabled: true`; only an explicit choice (`upgradesChosen: true`) can keep it off. Legacy saves
 * (written when OFF was the default) carry `upgradesEnabled: false` with no marker and migrate to ON, because
 * the old default is indistinguishable from a deliberate OFF; once the player flips the toggle the choice flag
 * is persisted and survives every reload. Nothing else in the saved profile is touched.
 */
import fs from 'node:fs';
import { defaultProfile, PROFILE_VERSION } from '../../src/systems/Progression.js';
import { sanitizeProfile, ProfileStore } from '../../src/systems/ProfileStore.js';
import { upgradeLoadoutForRun, purchaseUpgrade } from '../../src/systems/PermanentUpgrades.js';

const levels = JSON.parse(fs.readFileSync(new URL('../../src/data/progression/levels.json', import.meta.url), 'utf8'));
const raw = (over = {}) => ({ ...defaultProfile(), v: PROFILE_VERSION, bank: 321, xp: 77, ...over });
const clean = (o) => { const r = raw(o); if (!('upgradesEnabled' in o)) delete r.upgradesEnabled; if (!('upgradesChosen' in o)) delete r.upgradesChosen; return r; };

describe('default-on migration', () => {
  test('a fresh default profile is ON and has not "chosen"', () => {
    const p = defaultProfile();
    expect(p.upgradesEnabled).toBe(true);
    expect(p.upgradesChosen).toBe(false);
    expect(sanitizeProfile(null, levels).upgradesEnabled).toBe(true);
    expect(sanitizeProfile({ junk: 1 }, levels).upgradesEnabled).toBe(true);
  });

  test('field absent (the player never chose) -> ON', () => {
    const p = sanitizeProfile(clean({}), levels);
    expect(p.upgradesEnabled).toBe(true);
    expect(p.upgradesChosen).toBe(false);
  });

  test('legacy saved false with no marker -> ON (it was only ever the old default)', () => {
    const p = sanitizeProfile(raw({ upgradesEnabled: false }), levels);
    expect(p.upgradesEnabled).toBe(true);
    expect(p.upgradesChosen).toBe(false);
  });

  test('legacy saved true stays ON', () => {
    expect(sanitizeProfile(raw({ upgradesEnabled: true }), levels).upgradesEnabled).toBe(true);
  });

  test('an explicit choice of OFF stays OFF; an explicit ON stays ON', () => {
    const off = sanitizeProfile(raw({ upgradesEnabled: false, upgradesChosen: true }), levels);
    expect(off.upgradesEnabled).toBe(false);
    expect(off.upgradesChosen).toBe(true);
    const on = sanitizeProfile(raw({ upgradesEnabled: true, upgradesChosen: true }), levels);
    expect(on.upgradesEnabled).toBe(true);
    expect(on.upgradesChosen).toBe(true);
  });

  test('a garbage marker is not a choice', () => {
    for (const bad of ['true', 1, {}, null]) {
      const p = sanitizeProfile(raw({ upgradesEnabled: false, upgradesChosen: bad }), levels);
      expect(p.upgradesEnabled).toBe(true);
      expect(p.upgradesChosen).toBe(false);
    }
  });

  test('the migration never drops saved data: bank, xp and bought ranks survive', () => {
    const p = sanitizeProfile(raw({ upgradesEnabled: false, upgrades: { speed: 3 } }), levels);
    expect(p.bank).toBe(321);
    expect(p.xp).toBe(77);
    expect(p.upgrades.speed).toBe(3);
  });

  test('the explicit choice survives a real save/load round trip', () => {
    const disk = new Map();
    const storage = { getItem: (k) => (disk.has(k) ? disk.get(k) : null), setItem: (k, v) => { disk.set(k, String(v)); }, removeItem: (k) => { disk.delete(k); } };
    const store = new ProfileStore({ levels, storage });
    store.load();
    expect(store.profile.upgradesEnabled).toBe(true);
    store.save({ ...store.profile, upgradesEnabled: false, upgradesChosen: true });
    const again = new ProfileStore({ levels, storage }).load();
    expect(again.upgradesEnabled).toBe(false);
    expect(again.upgradesChosen).toBe(true);
  });
});

describe('what ON means for a run', () => {
  const bought = purchaseUpgrade({ ...defaultProfile(), bank: 500 }, 'speed');

  test('a bought rank applies by default, so the run is modded (OPEN board)', () => {
    expect(upgradeLoadoutForRun(bought).enabled).toBe(true);
  });

  test('a player with no ranks is NOT modded just because the toggle is on (stays pure)', () => {
    expect(upgradeLoadoutForRun(defaultProfile()).enabled).toBe(false);
  });

  test('the official Daily still refuses every upgrade', () => {
    expect(upgradeLoadoutForRun(bought, { daily: true }).enabled).toBe(false);
  });

  test('an explicit OFF disables them', () => {
    expect(upgradeLoadoutForRun({ ...bought, upgradesEnabled: false, upgradesChosen: true }).enabled).toBe(false);
  });
});
