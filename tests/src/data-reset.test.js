import { ownedKeys, OWNED_IDB_NAMES, LS_PREFIX, EXPORT_LS, deleteAllGameData, runPendingWipe, WIPE_PENDING_KEY, TELEMETRY_OPTOUT_KEY } from '../../src/systems/DataReset.js';
import { buildExport } from '../../src/systems/DataExport.js';
import { STORAGE } from '../../src/constants.js';
import { GHOST_DB } from '../../src/systems/ghost/GhostLibrary.js';
import { ATTEMPT_HISTORY_DB } from '../../src/systems/ghost/AttemptHistory.js';
import { EVIDENCE_DB } from '../../src/systems/replay/evidenceStore.js';
import { SUSPEND_SLOT_DB } from '../../src/systems/savestate/localSuspendSlot.js';
import { LAB_CHECKPOINT_DB } from '../../src/systems/brain/localBrainCheckpoints.js';
import { PROFILE_KEY } from '../../src/systems/ProfileStore.js';
const QUEUE_KEY = 'bb.playtest.upload.v1';
const PLAYER_KEY = 'bb.playtest.player.v1';
import { DEV_MODE_KEY } from '../../src/systems/DevMode.js';

describe('delete-all key list', () => {
  test('the database list matches the constants that own each store', () => {
    expect([...OWNED_IDB_NAMES].sort()).toEqual([STORAGE.dbName, GHOST_DB, ATTEMPT_HISTORY_DB, EVIDENCE_DB, SUSPEND_SLOT_DB, LAB_CHECKPOINT_DB].sort());
  });
  test('every localStorage key the game writes is caught by the prefix, foreign keys are not', () => {
    for (const k of [STORAGE.settingsKey, PROFILE_KEY, 'bb.profile.bak.123', QUEUE_KEY, PLAYER_KEY, DEV_MODE_KEY, 'bb.tutorialDone', 'bb.tuckShows', 'bb.platform.v1.x', TELEMETRY_OPTOUT_KEY, 'bb.analytics.ph', 'bb.analytics.noticeSeen']) expect(LS_PREFIX.test(k)).toBe(true);
    expect(ownedKeys(['bb.settings', 'theme', 'bbx', 'other.bb.key', 'bb-lab'])).toEqual(['bb.settings', 'bb-lab']);
  });
  test('export never includes ids, backups or the dev flag', () => {
    expect(EXPORT_LS('bb.settings')).toBe(true);
    expect(EXPORT_LS('bb.profile')).toBe(true);
    for (const k of [PLAYER_KEY, DEV_MODE_KEY, 'bb.profile.bak.1', 'foo']) expect(EXPORT_LS(k)).toBe(false);
  });
});

function fakeIdb(blockNames = []) {
  const deleted = [];
  return { deleted, databases: async () => [{ name: 'bitstream-extra' }, { name: 'unrelated-db' }],
    deleteDatabase(name) {
      const req = {};
      setTimeout(() => { if (blockNames.includes(name)) req.onblocked?.(); else { deleted.push(name); req.onsuccess?.(); } }, 0);
      return req;
    } };
}

describe('deleteAllGameData', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  test('clears owned keys and databases only, then marks nothing pending', async () => {
    localStorage.setItem('bb.settings', '{}'); localStorage.setItem('bb.profile', '{}'); localStorage.setItem('keep.me', '1');
    sessionStorage.setItem('bb.playtest.upload.v1', '[]');
    const idb = fakeIdb();
    const r = await deleteAllGameData({ win: { localStorage, sessionStorage, indexedDB: idb }, timeoutMs: 200 });
    expect(Object.keys(localStorage)).toEqual(['keep.me']);
    expect(sessionStorage.length).toBe(0);
    expect(idb.deleted).toEqual(expect.arrayContaining([...OWNED_IDB_NAMES, 'bitstream-extra']));
    expect(idb.deleted).not.toContain('unrelated-db');
    expect(r.localKeys.sort()).toEqual(['bb.profile', 'bb.settings']);
    expect(sessionStorage.getItem(WIPE_PENDING_KEY)).toBeNull();
  });
  test('a blocked database leaves a pending marker that the next boot finishes', async () => {
    const idb = fakeIdb(['bitstream-ghosts']);
    const win = { localStorage, sessionStorage, indexedDB: idb };
    await deleteAllGameData({ win, timeoutMs: 200 });
    expect(sessionStorage.getItem(WIPE_PENDING_KEY)).toBe('1');
    const idb2 = fakeIdb();
    expect(await runPendingWipe({ sessionStorage, indexedDB: idb2 })).toBe(true);
    expect(idb2.deleted).toContain('bitstream-ghosts');
    expect(sessionStorage.getItem(WIPE_PENDING_KEY)).toBeNull();
    expect(await runPendingWipe({ sessionStorage, indexedDB: idb2 })).toBe(false);
  });
  test('a telemetry opt-out survives the wipe', async () => {
    localStorage.setItem('bb.settings', JSON.stringify({ telemetry: 'off' }));
    localStorage.setItem('bb.profile', '{}');
    await deleteAllGameData({ win: { localStorage, sessionStorage, indexedDB: fakeIdb() }, timeoutMs: 200 });
    expect(JSON.parse(localStorage.getItem('bb.settings'))).toEqual({ telemetry: 'off' });
    expect(localStorage.getItem(TELEMETRY_OPTOUT_KEY)).toBe('1');
    expect(localStorage.getItem('bb.profile')).toBeNull();
  });
  test('export carries settings, profile and runs', () => {
    localStorage.setItem('bb.settings', '{"a":1}'); localStorage.setItem(PLAYER_KEY, 'id');
    const out = JSON.parse(buildExport({ win: { localStorage }, runs: [{ id: 'r1' }], version: '9.9.9', now: new Date('2026-01-02T00:00:00Z') }));
    expect(out).toMatchObject({ format: 'bitstream-bluffs-save-export', version: '9.9.9', runs: [{ id: 'r1' }] });
    expect(Object.keys(out.localStorage)).toEqual(['bb.settings']);
  });
});
