/**
 * Game Over upgrade nudge text selection (pure): "NEXT: <TRACK> R<n> - <cost> SHARDS" when the bank covers the
 * cheapest valid next rank, "<short> SHARDS TO <TRACK> R<n>" within 50%, otherwise nothing. Tree rules: a
 * child track needs its parent at R3 (PermanentUpgrades.UPGRADE_PREREQS).
 */
import { jest } from '@jest/globals';

jest.unstable_mockModule('phaser', () => ({ default: { Scene: class {}, GameObjects: new Proxy({}, { get: () => class {} }) } }));
jest.unstable_mockModule('../../src/data/index.js', () => ({ content: {}, loadContent: () => ({}) }));
const { defaultProfile } = await import('../../src/systems/Progression.js');
const { UPGRADE_CATALOG, emptyUpgradeRanks, nextUpgradePrice } = await import('../../src/systems/PermanentUpgrades.js');
const { upgradeNudge, cheapestNextUpgrade, NUDGE_CLOSE_FRACTION } = await import('../../src/systems/UpgradeNudge.js');
const { measureText } = await import('../../src/ui/PixelFont.js');
const GL = await import('../../src/ui/GameOverLayout.js');

const prof = (bank, ranks = {}) => ({ ...defaultProfile(), bank, upgrades: { ...emptyUpgradeRanks(), ...ranks } });
// roots (no prerequisite) on a fresh profile: speed 28, hop 26, magnetMagnitude 32 -> cheapest is HOP HEIGHT
const HOP1 = nextUpgradePrice('hop', 0);

describe('cheapestNextUpgrade', () => {
  test('on a fresh profile only root tracks are valid; the cheapest wins', () => {
    const n = cheapestNextUpgrade(prof(0));
    expect(n).toMatchObject({ id: 'hop', label: 'HOP HEIGHT', rank: 1, cost: HOP1 });
    const roots = UPGRADE_CATALOG.filter((u) => ['speed', 'hop', 'magnetMagnitude'].includes(u.id)).map((u) => nextUpgradePrice(u.id, 0));
    expect(HOP1).toBe(Math.min(...roots));
  });

  test('a child track unlocks only at parent R3: FLIP CONTROL appears after HOP HEIGHT R3', () => {
    const before = cheapestNextUpgrade(prof(0, { hop: 2 }));
    expect(before.id).not.toBe('flip');
    // with hop at 3 the cheapest can be FLIP / DIVEBOMB; assert they are at least candidates by raising the others
    const all = prof(0, { hop: 3, speed: 14, magnetMagnitude: 14 });
    const n = cheapestNextUpgrade(all);
    expect(['flip', 'divebomb']).toContain(n.id);
  });
});

describe('upgradeNudge', () => {
  test('affordable -> NEXT: <TRACK> R<n> - <cost> SHARDS', () => {
    const n = upgradeNudge(prof(HOP1));
    expect(n.kind).toBe('next');
    expect(n.text).toBe(`NEXT: HOP HEIGHT R1 - ${HOP1} SHARDS`);
    expect(n.short).toBe(0);
    expect(upgradeNudge(prof(10 * HOP1)).text).toBe(`NEXT: HOP HEIGHT R1 - ${HOP1} SHARDS`);
  });

  test('close (within 50%) -> <cost - bank> SHARDS TO <TRACK> R<n>', () => {
    const bank = Math.ceil(HOP1 * (1 - NUDGE_CLOSE_FRACTION)); // exactly the edge: short <= 50% of cost
    const n = upgradeNudge(prof(bank));
    expect(n.kind).toBe('close');
    expect(n.text).toBe(`${HOP1 - bank} SHARDS TO HOP HEIGHT R1`);
    expect(upgradeNudge(prof(HOP1 - 1)).text).toBe('1 SHARDS TO HOP HEIGHT R1');
  });

  test('far (more than 50% short) or broke -> nothing', () => {
    expect(upgradeNudge(prof(0))).toBeNull();
    expect(upgradeNudge(prof(Math.floor(HOP1 * 0.4)))).toBeNull();
  });

  test('R number follows the bought ranks', () => {
    const p = prof(10000, { hop: 4, speed: 20, magnetMagnitude: 20 });
    const n = upgradeNudge(p);
    expect(n.text).toMatch(/^NEXT: [A-Z ]+ R\d+ - \d+ SHARDS$/);
    expect(n.rank).toBe((p.upgrades[n.id] || 0) + 1);
    expect(n.cost).toBe(nextUpgradePrice(n.id, p.upgrades[n.id]));
  });

  test('junk profiles never throw', () => {
    for (const v of [null, undefined, {}, { bank: 'x' }, { bank: -5, upgrades: 7 }]) expect(() => upgradeNudge(v)).not.toThrow();
    expect(upgradeNudge({ bank: -5 })).toBeNull();
  });

  test('the longest possible line fits the offer slot beside its B / LB SHOP key without ellipsis', () => {
    // widest label x a 4-digit cost x 2-digit rank, plus the key the slot appends (#495: GameOverLayout.OFFER)
    const widest = UPGRADE_CATALOG.map((u) => `NEXT: ${u.label} R12 - 1234 SHARDS`).sort((a, b) => measureText(b) - measureText(a))[0];
    const room = GL.OFFER.w - 16 - measureText('  B / LB SHOP');
    expect(measureText(widest)).toBeLessThanOrEqual(room);
  });
});
