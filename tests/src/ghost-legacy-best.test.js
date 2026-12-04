import { GhostLibrary, courseGhostRuns } from '../../src/systems/ghost/GhostLibrary.js';

const tape = (id, simRevision, distanceM, over = {}) => ({
  runId: id, seed: 'hill', biomeMask: 0, mode: 'normal', simRevision, distanceM, endedAt: 1000 + distanceM,
  trace: 'T' + id, inputs: [], ...over,
});

test('newer-revision shorter run takes Best but never lowers bestDistanceM; old Best kept as legacyBest', async () => {
  const lib = new GhostLibrary();
  await lib.saveRun(tape('old', 12, 900));
  await lib.saveRun(tape('new', 13, 300));
  const c = lib.course('hill', 0);
  expect(c.best).toBe('new');
  expect(c.legacyBest).toBe('old');
  expect(c.bestDistanceM).toBe(900);
  const runs = courseGhostRuns(c);
  expect(runs.find((r) => r.runId === 'old').roles).toEqual(['legacyBest']);
  expect(await lib.getTape('old')).not.toBeNull();
  await lib.saveRun(tape('new2', 13, 400));
  expect(lib.course('hill', 0).best).toBe('new2');
  expect(lib.course('hill', 0).bestDistanceM).toBe(900);
  expect(lib.course('hill', 0).legacyBest).toBe('old');
  await lib.saveRun(tape('new3', 13, 350));
  expect(lib.course('hill', 0).best).toBe('new2');
});

test('legacy Best is never raced', async () => {
  const lib = new GhostLibrary();
  await lib.saveRun(tape('old', 12, 900));
  await lib.saveRun(tape('new', 13, 300));
  expect(lib.course('hill', 0).legacyBest).toBe('old');
  const ghosts = await lib.ghostsFor('hill', 0, {});
  expect(ghosts.every((g) => !g.roles.includes('legacyBest'))).toBe(true);
});

test('legacy tape survives role churn until the course is deleted', async () => {
  const lib = new GhostLibrary();
  await lib.saveRun(tape('old', 12, 900));
  await lib.saveRun(tape('new', 13, 300));
  for (let i = 0; i < 4; i++) await lib.saveRun(tape('n' + i, 13, 100 + i));
  expect(await lib.getTape('old')).not.toBeNull();
  await lib.deleteArchiveCourse(lib.course('hill', 0).key);
  expect(await lib.getTape('old')).toBeNull();
});

test('same-revision behavior unchanged', async () => {
  const lib = new GhostLibrary();
  await lib.saveRun(tape('a', 13, 500));
  await lib.saveRun(tape('b', 13, 300));
  await lib.saveRun(tape('c', 13, 500));
  let c = lib.course('hill', 0);
  expect(c.best).toBe('a');
  expect(c.legacyBest).toBeNull();
  await lib.saveRun(tape('d', 13, 600));
  c = lib.course('hill', 0);
  expect([c.best, c.bestDistanceM, c.legacyBest]).toEqual(['d', 600, null]);
});

test('onversionchange closes the db and falls back to memory', async () => {
  const db = {
    closed: false,
    close() { this.closed = true; },
    transaction() {
      return { objectStore: () => ({ getAll: () => {
        const r = { result: [] };
        setTimeout(() => r.onsuccess && r.onsuccess(), 0);
        return r;
      } }) };
    },
  };
  const prev = globalThis.indexedDB;
  globalThis.indexedDB = { open() { const req = {}; setTimeout(() => { req.result = db; req.onsuccess(); }, 0); return req; } };
  try {
    const lib = new GhostLibrary();
    await lib.init();
    expect(lib.backend).toBe('idb');
    db.onversionchange();
    expect(db.closed).toBe(true);
    expect(lib.backend).toBe('memory');
    expect(lib._db).toBeNull();
  } finally { globalThis.indexedDB = prev; }
});
