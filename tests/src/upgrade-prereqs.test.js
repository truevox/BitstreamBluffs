import { SHOP_PANEL, upgradeShopLayout } from '../../src/ui/ShopLayout.js';
import { defaultProfile } from '../../src/systems/Progression.js';
import { ProfileStore, PROFILE_KEY } from '../../src/systems/ProfileStore.js';
import fs from 'node:fs';
import {
  UPGRADE_CATALOG, UPGRADE_IDS, UPGRADE_PREREQS, UPGRADE_PREREQ_RANK, emptyUpgradeRanks,
  nextUpgradePrice, purchaseUpgrade, treeRanks, upgradeEffects, upgradeLoadoutForRun, upgradePrereq, upgradePrereqMet,
} from '../../src/systems/PermanentUpgrades.js';
import { DRAFT_UPGRADES, validDraftRanks } from '../../src/systems/DailyDraft.js';

const levels = JSON.parse(fs.readFileSync(new URL('../../src/data/progression/levels.json', import.meta.url), 'utf8'));
const EXPECTED = Object.freeze({
  afterburner: 'speed', bsodGrace: 'speed',
  flip: 'hop', divebomb: 'hop',
  airbrake: 'flip', canopy: 'airbrake',
  flowKeeper: 'flip', styleDividend: 'flowKeeper',
  magnetMeasure: 'magnetMagnitude', magnetMyriad: 'magnetMagnitude',
});
const ROOTS = ['speed', 'hop', 'magnetMagnitude'];
const PAD = 12;

/** A profile with the bank and rank sheet set explicitly. */
const withRanks = (ranks, bank = 100000) => ({ ...defaultProfile(), bank, upgrades: { ...emptyUpgradeRanks(), ...ranks } });

describe('upgrade prerequisite tree (data)', () => {
  test('exact tree: child -> parent at rank 3, frozen', () => {
    expect(Object.isFrozen(UPGRADE_PREREQS)).toBe(true);
    expect(UPGRADE_PREREQ_RANK).toBe(3);
    expect(Object.keys(UPGRADE_PREREQS).sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const [child, parent] of Object.entries(EXPECTED)) {
      expect(UPGRADE_PREREQS[child]).toEqual({ id: parent, rank: 3 });
      expect(Object.isFrozen(UPGRADE_PREREQS[child])).toBe(true);
    }
  });

  test('every prerequisite parent and child exists in UPGRADE_CATALOG', () => {
    for (const [child, { id: parent }] of Object.entries(UPGRADE_PREREQS)) {
      expect(UPGRADE_IDS).toContain(child);
      expect(UPGRADE_IDS).toContain(parent);
    }
  });

  test('no cycles: every chain of parents reaches a root', () => {
    for (const id of UPGRADE_IDS) {
      const seen = new Set();
      let cur = id;
      while (cur !== null) {
        expect(seen.has(cur)).toBe(false);
        seen.add(cur);
        cur = upgradePrereq(cur)?.id ?? null;
      }
      expect(seen.size).toBeLessThanOrEqual(UPGRADE_IDS.length);
    }
  });

  test('roots are exactly speed, hop and magnetMagnitude', () => {
    const roots = UPGRADE_IDS.filter((id) => upgradePrereq(id) === null);
    expect(roots.sort()).toEqual([...ROOTS].sort());
    for (const id of ROOTS) expect(upgradePrereq(id)).toBeNull();
  });

  test('upgradePrereq returns a copy, null for roots and unknown ids', () => {
    expect(upgradePrereq('divebomb')).toEqual({ id: 'hop', rank: 3 });
    expect(upgradePrereq('divebomb')).not.toBe(UPGRADE_PREREQS.divebomb);
    expect(upgradePrereq('nope')).toBeNull();
    expect(upgradePrereq('constructor')).toBeNull();
    expect(upgradePrereq(undefined)).toBeNull();
  });

  test('UPGRADE_CATALOG itself carries no prerequisite fields (ruleset identity unchanged)', () => {
    for (const spec of UPGRADE_CATALOG) {
      expect(Object.keys(spec)).not.toEqual(expect.arrayContaining(['prereq', 'parent', 'requires']));
    }
  });
});

describe('upgradePrereqMet', () => {
  test('roots and unknown tracks are always met', () => {
    expect(upgradePrereqMet('speed', {})).toBe(true);
    expect(upgradePrereqMet('hop', emptyUpgradeRanks())).toBe(true);
    expect(upgradePrereqMet('canopy', emptyUpgradeRanks())).toBe(false);
    expect(upgradePrereqMet('unknown', {})).toBe(true);
  });

  test('met only at the parent rank 3, judged on sanitized ranks', () => {
    expect(upgradePrereqMet('divebomb', { hop: 2 })).toBe(false);
    expect(upgradePrereqMet('divebomb', { hop: 3 })).toBe(true);
    expect(upgradePrereqMet('divebomb', { hop: 4 })).toBe(true);
    expect(upgradePrereqMet('divebomb', { hop: 'lots' })).toBe(false);
    expect(upgradePrereqMet('divebomb', null)).toBe(false);
    expect(upgradePrereqMet('flowKeeper', { hop: 9 })).toBe(false);
    expect(upgradePrereqMet('flowKeeper', { flip: 3 })).toBe(true);
  });
});

describe('purchase gating', () => {
  test('refused below parent rank 3: same object returned, bank and ranks untouched', () => {
    for (const [child, parent] of Object.entries(EXPECTED)) {
      const below = withRanks({ [parent]: 2 });
      const out = purchaseUpgrade(below, child);
      expect(out).toBe(below);
      expect(out.bank).toBe(below.bank);
      expect(out.upgrades[child]).toBe(0);
    }
  });

  test('refused from scratch for every child track, with no parent owned at all', () => {
    const p = withRanks({});
    for (const child of Object.keys(EXPECTED)) expect(purchaseUpgrade(p, child)).toBe(p);
  });

  test('allowed at exactly parent rank 3, charging the child price and raising only the child', () => {
    const p = withRanks({ hop: 3 });
    const out = purchaseUpgrade(p, 'divebomb');
    expect(out).not.toBe(p);
    expect(out.upgrades.divebomb).toBe(1);
    expect(out.upgrades.hop).toBe(3);
    expect(out.bank).toBe(p.bank - nextUpgradePrice('divebomb', 0));
  });

  test('a parent above rank 3 also unlocks the child', () => {
    expect(purchaseUpgrade(withRanks({ speed: 7 }), 'afterburner').upgrades.afterburner).toBe(1);
  });

  test('roots still buy from scratch', () => {
    for (const root of ROOTS) expect(purchaseUpgrade(withRanks({}), root).upgrades[root]).toBe(1);
  });

  test('a track is judged on its parent, never on its own rank', () => {
    const own = withRanks({ flip: 5 }); // flip owns 5 ranks but hop (its parent) has none
    expect(purchaseUpgrade(own, 'flip')).toBe(own);
    expect(purchaseUpgrade(withRanks({ hop: 3 }), 'flip').upgrades.flip).toBe(1);
    // flowKeeper's parent is flip, so flip at rank 5 satisfies it while hop is still 0
    expect(purchaseUpgrade(own, 'flowKeeper').upgrades.flowKeeper).toBe(1);
  });

  test('ProfileStore.buyUpgrade refuses a locked track and writes nothing', () => {
    let data = null;
    const storage = { getItem: () => data, setItem: (k, v) => { if (k === PROFILE_KEY) data = v; } };
    const store = new ProfileStore({ levels, storage });
    store.load();
    store.save({ ...store.profile, bank: 5000 });
    const before = store.profile;
    const snapshot = data;
    const tx = store.buyUpgrade('airbrake');
    expect(tx.ok).toBe(false);
    expect(store.profile).toBe(before);
    expect(data).toBe(snapshot);
    store.save({ ...store.profile, upgrades: { ...store.profile.upgrades, hop: 3 } });
    expect(store.buyUpgrade('airbrake').ok).toBe(false); // flip still at 0
    store.save({ ...store.profile, upgrades: { ...store.profile.upgrades, flip: 3 } });
    expect(store.buyUpgrade('airbrake').ok).toBe(true);
  });
});

describe('one tree rule everywhere: runs and Daily Draft obey the prerequisites', () => {
  test('raw effects still read the sheet they are handed (treeRanks is applied before it)', () => {
    expect(upgradeEffects({ divebomb: 4 }).divebombMul).toBeGreaterThan(1);
  });

  test('upgradeLoadoutForRun drops orphaned ranks and keeps satisfied ones', () => {
    const p = { ...defaultProfile(), bank: 0, upgradesEnabled: true, upgrades: { ...emptyUpgradeRanks(), divebomb: 4, flowKeeper: 2, speed: 3, afterburner: 2 } };
    const loadout = upgradeLoadoutForRun(p);
    expect(loadout.enabled).toBe(true);
    expect(loadout.ranks).toEqual({ speed: 3, afterburner: 2 });
    expect(loadout.effects.divebombMul).toBe(1);
    expect(loadout.effects.flowTimeoutMul).toBe(1);
    expect(loadout.effects.landingBoostMul).toBeGreaterThan(1);
    const onlyOrphans = upgradeLoadoutForRun({ ...p, upgrades: { ...emptyUpgradeRanks(), divebomb: 4 } });
    expect(onlyOrphans.enabled).toBe(false);
    expect(onlyOrphans.ranks).toEqual({});
  });

  test('treeRanks cascades through a grandchild chain and leaves valid sheets alone', () => {
    expect(treeRanks({ hop: 2, flip: 5, flowKeeper: 4 })).toMatchObject({ hop: 2, flip: 0, flowKeeper: 0 });
    expect(treeRanks({ hop: 3, flip: 2, flowKeeper: 4 })).toMatchObject({ hop: 3, flip: 2, flowKeeper: 0 });
    const ok = { ...emptyUpgradeRanks(), hop: 3, flip: 3, flowKeeper: 4, airbrake: 3, canopy: 9, speed: 9, bsodGrace: 1 };
    expect(treeRanks(ok)).toEqual(ok);
    expect(treeRanks(null)).toEqual(emptyUpgradeRanks());
  });

  test('treeRanks is order-independent: canopy (catalogue index before airbrake) is still dropped with its chain', () => {
    // canopy sits BEFORE its parent airbrake in UPGRADE_CATALOG: the resolver must not depend on that order.
    expect(UPGRADE_IDS.indexOf('canopy')).toBeLessThan(UPGRADE_IDS.indexOf('airbrake'));
    expect(treeRanks({ flip: 2, airbrake: 5, canopy: 9 })).toMatchObject({ flip: 0, airbrake: 0, canopy: 0 });
    expect(treeRanks({ hop: 3, flip: 3, airbrake: 2, canopy: 9 })).toMatchObject({ hop: 3, flip: 3, airbrake: 2, canopy: 0 });
    expect(treeRanks({ hop: 3, flip: 3, airbrake: 3, canopy: 9 })).toMatchObject({ airbrake: 3, canopy: 9 });
    // cascade through the whole chain from the root
    expect(treeRanks({ hop: 1, flip: 3, airbrake: 3, canopy: 3 })).toMatchObject({ hop: 1, flip: 0, airbrake: 0, canopy: 0 });
  });

  test('every track is parented by an id, and the tree has no cycle (checked independently of order)', () => {
    for (const id of UPGRADE_IDS) {
      const parent = upgradePrereq(id);
      if (parent) expect(UPGRADE_IDS).toContain(parent.id);
    }
    expect(UPGRADE_IDS.every((id) => upgradePrereq(id) === null || upgradePrereq(id).id !== id)).toBe(true);
  });

  test('Daily Draft is the twelve sled tracks and refuses gated ids without their parents', () => {
    expect(DRAFT_UPGRADES.map((u) => u.id)).toEqual(UPGRADE_IDS.filter((id) => id !== 'styleDividend'));
    expect(validDraftRanks({ ...emptyUpgradeRanks(), divebomb: 5 })).toBe(false);
    expect(validDraftRanks({ ...emptyUpgradeRanks(), hop: 0, flip: 1 })).toBe(false);
    expect(validDraftRanks({ ...emptyUpgradeRanks(), hop: 3, divebomb: 5 })).toBe(true);
  });
});

describe('shop rows for locked and unlocked tracks', () => {
  const rowOf = (layout, id) => layout.rows.find((r) => r.kind === 'upgradeItem' && r.id === id);
  const textOf = (layout, row, suffix) => layout.texts.find((t) => t.key === `${row.key}-${suffix}`);

  test('a locked child is shown, disabled, locked, and names the parent instead of a price', () => {
    const layout = upgradeShopLayout({ profile: withRanks({ hop: 2 }) });
    const row = rowOf(layout, 'divebomb');
    expect(row).toMatchObject({ locked: true, disabled: true, state: 'NEEDS HOP HEIGHT R3', note: '' });
    expect(row.label).toBe('DIVEBOMB POWER R0');
    expect(textOf(layout, row, 'state').text).toBe('NEEDS HOP HEIGHT R3');
    expect(layout.rows.filter((r) => r.kind === 'upgradeItem')).toHaveLength(13);
  });

  test('canopy is locked behind AIRBRAKE LIFT R3 and the shop row names it', () => {
    const layout = upgradeShopLayout({ profile: withRanks({ flip: 3, airbrake: 2 }) });
    const row = rowOf(layout, 'canopy');
    expect(row).toMatchObject({ locked: true, disabled: true, state: 'NEEDS AIRBRAKE LIFT R3', note: '' });
    expect(textOf(layout, row, 'state').text).toBe('NEEDS AIRBRAKE LIFT R3');
    const open = rowOf(upgradeShopLayout({ profile: withRanks({ flip: 3, airbrake: 3 }) }), 'canopy');
    expect(open).toMatchObject({ locked: false, disabled: false, state: String(nextUpgradePrice('canopy', 0)) });
  });

  test('locked rows use the catalogue label of the parent, including the longest one', () => {
    const layout = upgradeShopLayout({ profile: withRanks({}) });
    expect(rowOf(layout, 'airbrake').state).toBe('NEEDS FLIP CONTROL R3');
    expect(rowOf(layout, 'magnetMeasure').state).toBe('NEEDS MAGNET MAGNITUDE R3');
    expect(rowOf(layout, 'magnetMyriad').state).toBe('NEEDS MAGNET MAGNITUDE R3');
    expect(rowOf(layout, 'flowKeeper').state).toBe('NEEDS FLIP CONTROL R3');
    expect(rowOf(layout, 'afterburner').state).toBe('NEEDS RACE SPEED R3');
    expect(rowOf(layout, 'canopy').state).toBe('NEEDS AIRBRAKE LIFT R3');
  });

  test('a locked row is unlocked the moment the parent reaches rank 3', () => {
    const locked = rowOf(upgradeShopLayout({ profile: withRanks({ hop: 2 }) }), 'divebomb');
    const open = rowOf(upgradeShopLayout({ profile: withRanks({ hop: 3 }) }), 'divebomb');
    expect(locked.locked).toBe(true);
    expect(open).toMatchObject({ locked: false, disabled: false, state: String(nextUpgradePrice('divebomb', 0)) });
  });

  test('every locked row fits the panel: label, gap and note inside the width, no overlaps', () => {
    const layout = upgradeShopLayout({ profile: withRanks({ speed: 0, hop: 0, flip: 0, magnetMagnitude: 0 }) });
    const locked = layout.rows.filter((r) => r.kind === 'upgradeItem' && r.locked);
    expect(locked.map((r) => r.id).sort()).toEqual(Object.keys(EXPECTED).sort());
    const canopyState = textOf(layout, rowOf(layout, 'canopy'), 'state');
    expect(canopyState.text).toBe('NEEDS AIRBRAKE LIFT R3');
    expect(canopyState.x + canopyState.w).toBeLessThanOrEqual(SHOP_PANEL.w - PAD);
    for (const row of locked) {
      const label = textOf(layout, row, 'label');
      const state = textOf(layout, row, 'state');
      expect(label.x + label.w + 6).toBeLessThanOrEqual(state.x);
      expect(state.x).toBeGreaterThanOrEqual(PAD);
      expect(state.x + state.w).toBeLessThanOrEqual(SHOP_PANEL.w - PAD);
    }
    const overlaps = [];
    for (let i = 0; i < layout.texts.length; i++) {
      for (let j = i + 1; j < layout.texts.length; j++) {
        const a = layout.texts[i];
        const b = layout.texts[j];
        if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) overlaps.push([a.key, b.key]);
      }
    }
    expect(overlaps).toEqual([]);
    expect(layout.h).toBeLessThanOrEqual(SHOP_PANEL.h);
  });

  test('unlocked and root rows are unchanged: price, milestone note and enabled state', () => {
    const layout = upgradeShopLayout({ profile: withRanks({ hop: 3 }) });
    const speed = rowOf(layout, 'speed');
    expect(speed).toMatchObject({ locked: false, disabled: false, label: 'RACE SPEED R0', state: String(nextUpgradePrice('speed', 0)) });
    const flip = rowOf(layout, 'flip');
    expect(flip).toMatchObject({ locked: false, disabled: false, state: String(nextUpgradePrice('flip', 0)) });
    expect(rowOf(layout, 'airbrake').locked).toBe(true);
    expect(rowOf(upgradeShopLayout({ profile: withRanks({ flip: 3 }) }), 'airbrake').locked).toBe(false);
    const afterburner = rowOf(layout, 'afterburner');
    expect(afterburner.locked).toBe(true);
    expect(rowOf(layout, 'magnetMyriad').locked).toBe(true);
    expect(rowOf(upgradeShopLayout({ profile: withRanks({ magnetMagnitude: 3 }) }), 'magnetMyriad'))
      .toMatchObject({ locked: false, disabled: false });
  });

  test('a locked row is never pressed-through: the store refuses the purchase even if the row is selected', () => {
    const profile = withRanks({ hop: 0 }, 9999);
    expect(purchaseUpgrade(profile, 'flip')).toBe(profile);
    expect(upgradeShopLayout({ profile }).rows.find((r) => r.id === 'flip').disabled).toBe(true);
  });
});
