/**
 * Two boards (Marvin, 2026-12-02): OPEN holds every ordinary run, PURE only stock-sled runs. A pure run is on
 * BOTH boards, a modded run only on OPEN. The rule lives in Ranking.js and nowhere else (modded-ranking.test.js
 * greps the tree). Replaces the old ranked/unranked-modded split.
 */
import {
  BOARD_OPEN, BOARD_PURE, boardsFor, competingBoard, isModdedOnly, isRankable, onBoard, rankableOnly, sameBoardAs,
} from '../../src/systems/Ranking.js';
import { SaveStore } from '../../src/systems/SaveStore.js';

const rec = (o) => ({
  version: 1, id: o.id || 'r1', score: 1000, distanceM: 500, initials: 'AAA',
  endedAt: 1000, seed: 's', tricks: {}, ...o,
});

describe('board membership', () => {
  test('a pure run is on BOTH boards; a modded run only on OPEN', () => {
    expect(boardsFor(rec({}))).toEqual([BOARD_OPEN, BOARD_PURE]);
    expect(boardsFor(rec({ modded: false }))).toEqual([BOARD_OPEN, BOARD_PURE]);
    expect(boardsFor(rec({ modded: true }))).toEqual([BOARD_OPEN]);
    expect(isModdedOnly(rec({ modded: true }))).toBe(true);
    expect(isRankable(rec({ modded: true }))).toBe(false);
  });

  test('legacy entries map without migration: no modded field = pure (both boards), modded:true = OPEN only', () => {
    const old = rec({});
    delete old.modded;
    expect(onBoard(old, BOARD_PURE)).toBe(true);
    expect(onBoard(old, BOARD_OPEN)).toBe(true);
    const oldModded = rec({ modded: true, boosts: ['headStart'] });
    expect(onBoard(oldModded, BOARD_PURE)).toBe(false);
    expect(onBoard(oldModded, BOARD_OPEN)).toBe(true);
  });

  test('Daily Draft and junk are on neither board; daily (official, pure) is unchanged', () => {
    for (const v of [null, undefined, 42, 'x', [], rec({ dailyMode: 'draft' }), rec({ hashV: 4 })]) {
      expect(boardsFor(v)).toEqual([]);
    }
    expect(isModdedOnly(rec({ dailyMode: 'draft', modded: true }))).toBe(false);
  });

  test('PURE is a strict subset of OPEN', () => {
    const rows = [rec({ id: 'c' }), rec({ id: 'm', modded: true }), rec({ id: 'm2', modded: true, score: 2000 })];
    const pure = rows.filter((r) => onBoard(r, BOARD_PURE)).map((r) => r.id);
    const open = rows.filter((r) => onBoard(r, BOARD_OPEN)).map((r) => r.id);
    expect(pure).toEqual(['c']);
    expect(open).toEqual(['c', 'm', 'm2']);
    expect(rankableOnly(rows).map((r) => r.id)).toEqual(pure);
  });

  test('an unknown board name holds nothing', () => {
    expect(onBoard(rec({}), 'modded')).toBe(false);
  });
});

describe('which board a run competes on (and so which best it chases)', () => {
  test('a pure run chases PURE, a modded run chases OPEN, a draft run neither', () => {
    expect(competingBoard({ modded: false })).toBe(BOARD_PURE);
    expect(competingBoard({})).toBe(BOARD_PURE);
    expect(competingBoard({ modded: true })).toBe(BOARD_OPEN);
    expect(competingBoard({ dailyMode: 'draft', modded: true })).toBe(null);
  });

  test('sameBoardAs: a pure run never chases a modded distance; a modded run chases everything', () => {
    const rows = [rec({ id: 'c' }), rec({ id: 'm', modded: true })];
    expect(rows.filter(sameBoardAs({ modded: false })).map((r) => r.id)).toEqual(['c']);
    expect(rows.filter(sameBoardAs({ modded: true })).map((r) => r.id)).toEqual(['c', 'm']);
  });
});

/** A store with no IndexedDB: the in-memory mirror is what reads are served from. */
function makeStore(runs) {
  const s = new SaveStore();
  s.runs = runs;
  return s;
}

describe('SaveStore boards and qualifiesForTop10', () => {
  const runs = [
    rec({ id: 'pure-1', score: 3000, endedAt: 1 }),
    rec({ id: 'mod-1', score: 5000, endedAt: 2, modded: true }),
    rec({ id: 'pure-2', score: 1000, endedAt: 3 }),
  ];

  test('OPEN lists every run by score; PURE only the stock ones (the default board)', async () => {
    const store = makeStore(runs);
    expect((await store.getLeaderboard(10, { board: 'open' })).map((r) => r.id)).toEqual(['mod-1', 'pure-1', 'pure-2']);
    expect((await store.getLeaderboard(10, { board: 'pure' })).map((r) => r.id)).toEqual(['pure-1', 'pure-2']);
    expect((await store.getLeaderboard(10)).map((r) => r.id)).toEqual(['pure-1', 'pure-2']);
  });

  test('a run without initials is on no leaderboard (but is never deleted)', async () => {
    const store = makeStore([rec({ id: 'x', initials: undefined }), ...runs]);
    expect((await store.getLeaderboard(10, { board: 'open' })).map((r) => r.id)).not.toContain('x');
    expect(store.runs).toHaveLength(4);
  });

  test('a modded candidate is judged on OPEN, a pure candidate on PURE', async () => {
    const full = [];
    for (let i = 0; i < 10; i++) full.push(rec({ id: `mod-${i}`, score: 1000 + i * 100, endedAt: i + 1, modded: true }));
    const store = makeStore(full);
    // OPEN is full of 1000..1900: 500 does not make it, 5000 does.
    expect(await store.qualifiesForTop10(500, { modded: true })).toBe(false);
    expect(await store.qualifiesForTop10(5000, { modded: true })).toBe(true);
    // ... but those modded runs are not on PURE, so a pure 500 still has a free PURE slot.
    expect(await store.qualifiesForTop10(500, { modded: false })).toBe(true);
    expect(await store.qualifiesForTop10(500, {})).toBe(true);
  });

  test('a Daily Draft candidate never qualifies for OPEN or PURE', async () => {
    expect(await makeStore([]).qualifiesForTop10(500, { dailyMode: 'draft', modded: true })).toBe(false);
  });

  test('seed best compares within the requested board', () => {
    const store = makeStore([rec({ id: 'p', score: 100, seed: 'z' }), rec({ id: 'm', score: 900, seed: 'z', modded: true })]);
    expect(store.getSeedStats('z').bestScore).toBe(100); // default: PURE
    expect(store.getSeedStats('z', { board: 'pure' }).bestScore).toBe(100);
    expect(store.getSeedStats('z', { board: 'open' }).bestScore).toBe(900);
  });

  test('exportSharecode carries the whole OPEN board', async () => {
    const payload = JSON.parse(Buffer.from((await makeStore(runs).exportSharecode()).replace(/^BB1:/, ''), 'base64').toString('utf8'));
    expect(payload.runs.map((r) => r.id).sort()).toEqual(['mod-1', 'pure-1', 'pure-2']);
  });
});
