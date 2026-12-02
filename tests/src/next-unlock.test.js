/**
 * NEXT UNLOCK teaser: which reward the next level names (NextUnlock.js) and how the line is cut.
 */
import { nextUnlockReward, nextUnlockLine, nextLevelRow } from '../../src/systems/NextUnlock.js';
import { shopItem } from '../../src/systems/ProfileStore.js';
import { BOOST_DEFS } from '../../src/systems/Boosts.js';
import { measureText, ellipsize } from '../../src/ui/PixelFont.js';
import levels from '../../src/data/progression/levels.json';
import biomesGlacier from '../../src/data/biomes/garbage-dump-glacier.json';

const ROWS = levels.levels;
const row = (n) => ROWS.find((r) => r.level === n);
const names = {
  biome: (id) => (id === 'garbage-dump-glacier' ? biomesGlacier.name : id),
  cosmetic: (id) => { const it = shopItem(id); return it ? it.name : id; },
  boost: (id) => (BOOST_DEFS[id] ? BOOST_DEFS[id].name : id),
};
const measure = measureText;
const cut = (s) => ellipsize(s, 9999); // identity-width helper for the shape assertions

describe('nextUnlockReward priority: biome > cosmetic > boost > title', () => {
  test('a biome level names the biome (level 4, GARBAGE DUMP GLACIER)', () => {
    expect(nextUnlockReward(row(4), names)).toEqual({ kind: 'biome', label: 'GARBAGE DUMP GLACIER' });
  });

  test('a cosmetic level names the level and the shop display name (level 5, LIME GLOW)', () => {
    expect(nextUnlockReward(row(5), names)).toEqual({ kind: 'cosmetic', label: 'LVL 5: LIME GLOW' });
  });

  test('a boost level names the boost (level 8, HEAD START)', () => {
    expect(nextUnlockReward(row(8), names)).toEqual({ kind: 'boost', label: 'LVL 8: HEAD START' });
  });

  test('a level with nothing but a title names the title (level 3, PACKET JOCKEY)', () => {
    expect(nextUnlockReward(row(3), names)).toEqual({ kind: 'title', label: 'LVL 3: PACKET JOCKEY' });
  });

  test('when several rewards share a level, the biome wins over the cosmetic', () => {
    const both = { level: 9, title: 'X', biome: 'garbage-dump-glacier', cosmetic: 'rider-amber', boost: null };
    expect(nextUnlockReward(both, names).kind).toBe('biome');
    const cos = { level: 9, title: 'X', biome: null, cosmetic: 'rider-amber', boost: 'headStart' };
    expect(nextUnlockReward(cos, names).kind).toBe('cosmetic');
  });

  test('every shipped level names something (the title is the floor), and every name is non-empty', () => {
    for (const r of ROWS) {
      const got = nextUnlockReward(r, names);
      expect(got).not.toBeNull();
      expect(got.label.length).toBeGreaterThan(0);
      expect(got.label).toBe(got.label.toUpperCase());
    }
  });
});

describe('nextUnlockLine', () => {
  const base = { names, measure, ellipsize };

  test('biome example reads as "<N> XP TO <BIOME>"', () => {
    expect(nextUnlockLine({ ...base, xpToNext: 340, next: row(4) })).toBe('340 XP TO GARBAGE DUMP GLACIER');
  });

  test('cosmetic example reads as "<N> XP TO LVL <n>: <COSMETIC>"', () => {
    expect(nextUnlockLine({ ...base, xpToNext: 120, next: row(5) })).toBe('120 XP TO LVL 5: LIME GLOW');
  });

  test('a thousands separator is applied to the XP figure', () => {
    expect(nextUnlockLine({ ...base, xpToNext: 1500, next: row(5) })).toMatch(/^1,500 XP TO /);
  });

  test('no XP left (max Sync Level) gives an empty string so the caller shows MAX SYNC', () => {
    expect(nextUnlockLine({ ...base, xpToNext: 0, next: row(30) })).toBe('');
  });

  test('with no next row it falls back to the plain "<N> XP TO NEXT"', () => {
    expect(nextUnlockLine({ ...base, xpToNext: 50, next: null })).toBe('50 XP TO NEXT');
  });

  test('a long reward is cut at the end (the ".." of the font), and the XP figure always survives', () => {
    const longNames = { ...names, cosmetic: () => 'AN EXTREMELY LONG COSMETIC NAME THAT CANNOT POSSIBLY FIT' };
    const maxPx = 120;
    const line = nextUnlockLine({ names: longNames, measure, ellipsize, xpToNext: 77, next: row(5), maxPx });
    expect(line.startsWith('77 XP TO ')).toBe(true);
    expect(measure(line)).toBeLessThanOrEqual(maxPx);
    expect(line.endsWith('..')).toBe(true);
  });

  test('a line that fits is returned whole, never cut', () => {
    const line = nextUnlockLine({ ...base, xpToNext: 340, next: row(4), maxPx: 280 });
    expect(line).toBe('340 XP TO GARBAGE DUMP GLACIER');
    expect(measure(line)).toBeLessThanOrEqual(280);
  });

  test('too little room for a name keeps the XP figure and NEXT', () => {
    const line = nextUnlockLine({ ...base, xpToNext: 340, next: row(4), maxPx: measure('340 XP TO NEXT') });
    expect(line).toBe('340 XP TO NEXT');
  });

  test('cut is measured in real font pixels, so every shipped teaser fits the 280 px line', () => {
    for (const r of ROWS.slice(0, -1)) {
      const line = nextUnlockLine({ ...base, xpToNext: 9999, next: r, maxPx: 280 });
      expect(measure(line)).toBeLessThanOrEqual(280);
      expect(cut(line)).toBe(line);
    }
  });
});

describe('nextLevelRow', () => {
  test('the next row is the current level plus one', () => {
    expect(nextLevelRow(4, ROWS).level).toBe(5);
    expect(nextLevelRow(1, ROWS).level).toBe(2);
  });

  test('at the cap there is no next row', () => {
    expect(nextLevelRow(30, ROWS)).toBeNull();
  });

  test('a missing table or a junk level yields null', () => {
    expect(nextLevelRow(3, null)).toBeNull();
    // an unknown level reads as 0, so the next row is level 1
    expect(nextLevelRow(undefined, ROWS).level).toBe(1);
  });
});
