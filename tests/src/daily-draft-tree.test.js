import { DRAFT_BUDGET, DRAFT_RULES_VERSION, DRAFT_UPGRADES, changeDraftRank, draftActiveRanks,
  sanitizeDraftRanks, validDraftRanks } from '../../src/systems/DailyDraft.js';
import { UPGRADE_CATALOG, UPGRADE_IDS, UPGRADE_PREREQS, UPGRADE_PREREQ_RANK, ECONOMY_UPGRADE_IDS, emptyUpgradeRanks } from '../../src/systems/PermanentUpgrades.js';
import { RULESET_SOURCES } from '../../src/systems/replay/rulesetRegistry.js';
import { DRAFT_PANEL_H, DRAFT_PANEL_Y, draftEditorLayout } from '../../src/ui/DraftLayout.js';
import { GAME_HEIGHT } from '../../src/constants.js';

// A Draft sheet carries the twelve sled ids only (economy tracks are not Draft tracks).
const draftZero = () => sanitizeDraftRanks({});
const sheet = (o) => ({ ...draftZero(), ...o });
// The ranks a child needs to be legal: every ancestor at exactly UPGRADE_PREREQ_RANK, root first.
const chainBase = (id, out = {}) => {
  const parent = UPGRADE_PREREQS[id]?.id;
  if (!parent) return out;
  chainBase(parent, out);
  out[parent] = UPGRADE_PREREQ_RANK;
  return out;
};

describe('Daily Draft rules v3', () => {
  test('all twelve base tracks, version 3, budget unchanged', () => {
    expect(DRAFT_RULES_VERSION).toBe(3);
    expect(DRAFT_BUDGET).toBe(1200);
    expect(DRAFT_UPGRADES).toHaveLength(12);
    expect(DRAFT_UPGRADES.map((u) => u.id)).toEqual(UPGRADE_CATALOG.filter((u) => !u.economy).map((u) => u.id));
    expect(DRAFT_UPGRADES.map((u) => u.id)).not.toContain('styleDividend');
    expect(DRAFT_UPGRADES.map((u) => u.id)).toEqual(expect.arrayContaining(['afterburner', 'flowKeeper']));
    expect(UPGRADE_CATALOG.some((u) => 'draft' in u)).toBe(false);
  });

  test('validDraftRanks enforces the tree for every child, and still accepts a full zero sheet', () => {
    expect(validDraftRanks(draftZero())).toBe(true);
    for (const [child, { id: parent }] of Object.entries(UPGRADE_PREREQS).filter(([id]) => !ECONOMY_UPGRADE_IDS.includes(id))) {
      expect(validDraftRanks(sheet({ [child]: 1 }))).toBe(false);
      expect(validDraftRanks(sheet({ [parent]: UPGRADE_PREREQ_RANK - 1, [child]: 1 }))).toBe(false);
      // the parent may itself be gated (flip needs hop, canopy needs airbrake needs flip): satisfy the whole chain
      expect(validDraftRanks(sheet({ ...chainBase(child), [child]: 1 }))).toBe(true);
    }
    expect(validDraftRanks({ divebomb: 5 })).toBe(false);
    expect(validDraftRanks({ hop: 3, divebomb: 5 })).toBe(true);
  });

  test('sanitizeDraftRanks drops children of a clamped or missing parent (catalogue order)', () => {
    expect(sanitizeDraftRanks({ divebomb: 5, afterburner: 2 })).toEqual(draftZero());
    expect(sanitizeDraftRanks({ hop: 2, flip: 5, flowKeeper: 4 })).toEqual(sheet({ hop: 2 }));
    expect(sanitizeDraftRanks({ hop: 3, flip: 3, flowKeeper: 2 })).toEqual(sheet({ hop: 3, flip: 3, flowKeeper: 2 }));
    expect(validDraftRanks(sanitizeDraftRanks({ speed: 1e7, afterburner: 1e7, hop: 1e7, flip: 1e7, flowKeeper: 1e7 }))).toBe(true);
    expect(draftActiveRanks({ divebomb: 5, speed: 3 })).toEqual({ speed: 3 });
    // canopy precedes its parent airbrake in UPGRADE_CATALOG; sanitizing must not depend on that order
    expect(sanitizeDraftRanks({ hop: 3, flip: 2, airbrake: 3, canopy: 5 })).toEqual(sheet({ hop: 3, flip: 2 }));
    expect(sanitizeDraftRanks({ hop: 3, flip: 3, airbrake: 3, canopy: 5 })).toEqual(sheet({ hop: 3, flip: 3, airbrake: 3, canopy: 5 }));
  });

  test('changeDraftRank: +1 on a locked child is refused with reason locked and the parent named', () => {
    const r = changeDraftRank(sheet({ hop: 2 }), 'divebomb', 1);
    expect(r).toMatchObject({ ok: false, reason: 'locked', needs: { id: 'hop', rank: 3 } });
    expect(r.ranks).toEqual(sheet({ hop: 2 }));
    expect(changeDraftRank(sheet({ hop: 3 }), 'divebomb', 1)).toMatchObject({ ok: true, cleared: [] });
  });

  test('changeDraftRank: flip 3->2 cascades through airbrake to canopy and reports all three cleared', () => {
    const cur = sheet({ hop: 3, flip: 3, flowKeeper: 2, airbrake: 3, canopy: 1 });
    const r = changeDraftRank(cur, 'flip', -1);
    expect(r).toMatchObject({ ok: true });
    expect(r.ranks).toEqual(sheet({ hop: 3, flip: 2 }));
    expect(r.cleared.sort()).toEqual(['airbrake', 'canopy', 'flowKeeper']);
    expect(validDraftRanks(r.ranks)).toBe(true);
    // airbrake and canopy stay when flip is still at rank 3 after the -1 (nothing cascades)
    expect(changeDraftRank(sheet({ hop: 3, flip: 4, airbrake: 3, canopy: 1 }), 'flip', -1))
      .toMatchObject({ ok: true, cleared: [] });
  });

  test('changeDraftRank: +1 on canopy is refused with reason locked and airbrake named', () => {
    expect(changeDraftRank(sheet({ hop: 3, flip: 3, airbrake: 2 }), 'canopy', 1))
      .toMatchObject({ ok: false, reason: 'locked', needs: { id: 'airbrake', rank: 3 } });
  });

  test('changeDraftRank: -1 taking a parent below 3 clears its descendants (cascading) and reports them', () => {
    const cur = sheet({ hop: 3, flip: 3, flowKeeper: 2, airbrake: 1, divebomb: 4, speed: 5 });
    const r = changeDraftRank(cur, 'hop', -1);
    expect(r.ok).toBe(true);
    expect(r.ranks).toEqual(sheet({ hop: 2, speed: 5 }));
    expect(r.cleared.sort()).toEqual(['airbrake', 'divebomb', 'flip', 'flowKeeper']);
    expect(validDraftRanks(r.ranks)).toBe(true);
    // dropping a parent that stays >= 3 clears nothing
    const keep = changeDraftRank(sheet({ hop: 4, divebomb: 2 }), 'hop', -1);
    expect(keep).toMatchObject({ ok: true, cleared: [] });
    expect(keep.ranks.divebomb).toBe(2);
    // a childless -1 and at-zero behave as before
    expect(changeDraftRank(draftZero(), 'speed', -1)).toMatchObject({ ok: false, reason: 'at-zero' });
    expect(changeDraftRank(draftZero(), 'nope', 1)).toMatchObject({ ok: false, reason: 'invalid-change' });
  });

  test('all twelve tracks can be bought together within 1200 credits only up to the budget', () => {
    let r = draftZero();
    for (const id of UPGRADE_IDS.filter((x) => !ECONOMY_UPGRADE_IDS.includes(x))) for (let i = 0; i < 3; i++) { const c = changeDraftRank(r, id, 1); if (c.ok) r = c.ranks; }
    expect(Object.values(r).filter((n) => n > 0).length).toBeGreaterThan(6);
    expect(validDraftRanks(r)).toBe(true);
  });
});

describe('ruleset classification (Draft legality and run loadouts depend on the tree)', () => {
  test('UPGRADE_PREREQS and UPGRADE_PREREQ_RANK are included, not excluded', () => {
    const src = RULESET_SOURCES.find((s) => s.id === 'permanentUpgrades');
    expect(src.exports.UPGRADE_PREREQS.at).toBeTruthy();
    expect(src.exports.UPGRADE_PREREQ_RANK.at).toBeTruthy();
  });
});

describe('Daily Draft editor vertical fit', () => {
  test('twelve rows, header and footer fit the 270 px game without overlap', () => {
    const l = draftEditorLayout();
    expect(l.rowCount).toBe(12);
    expect(l.rowGap).toBeGreaterThanOrEqual(15);            // the 15 px row band never overlaps its neighbour
    expect(l.firstRowTop).toBeGreaterThanOrEqual(46);       // below the budget gauge (26..33) and hint line (36..44)
    expect(l.lastRowBottom).toBeLessThanOrEqual(l.footY);   // above RESET / PLAY / BACK
    expect(DRAFT_PANEL_Y + DRAFT_PANEL_H).toBeLessThanOrEqual(GAME_HEIGHT);
    expect(l.footY + 16).toBeLessThanOrEqual(DRAFT_PANEL_H);
  });
});

describe('shared locked-row wording', () => {
  test('the Draft editor and the shop use one helper for NEEDS <PARENT LABEL> R3', async () => {
    const { upgradeLockText, upgradeShopLayout } = await import('../../src/ui/ShopLayout.js');
    const rows = upgradeShopLayout({ profile: { bank: 0, upgrades: emptyUpgradeRanks() } }).rows.filter((r) => r.kind === 'upgradeItem' && r.locked);
    expect(rows.length).toBe(Object.keys(UPGRADE_PREREQS).length);
    for (const r of rows) expect(r.state).toBe(upgradeLockText(r.id));
    expect(upgradeLockText('speed')).toBe('');
    expect(upgradeLockText('flowKeeper')).toBe('NEEDS FLIP CONTROL R3');
  });
});
