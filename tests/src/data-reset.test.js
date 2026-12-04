import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ownedKeys, isOwnedKey, OWNED_LS_KEYS, OWNED_LS_PREFIXES, OWNED_IDB_NAMES, EXPORT_LS, deleteAllGameData, runPendingWipe, WIPE_PENDING_KEY, TELEMETRY_OPTOUT_KEY } from '../../src/systems/DataReset.js';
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

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
const DATA_RESET_FILE = path.join(SRC, 'systems', 'DataReset.js');

/** Every .js source under src/ except DataReset.js itself (its own list would otherwise trivially match). */
function sourceFiles(dir = SRC, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) sourceFiles(p, out);
    else if (ent.name.endsWith('.js') && p !== DATA_RESET_FILE) out.push(p);
  }
  return out;
}
const SOURCE_TEXT = sourceFiles().map((f) => fs.readFileSync(f, 'utf8')).join('\n');

/** Keys whose literal string never appears in src/, with the file and expression that really writes them. */
const DERIVED_OR_LOCAL_ONLY = {
  'bb.settings.bak': { file: 'systems/SaveStore.js', expr: "STORAGE.settingsKey + '.bak'" },
  'bb-wipe-pending': { file: 'systems/DataReset.js', expr: 'WIPE_PENDING_KEY', ownFile: true },
};

const storageError = () => Object.assign(new Error('storage blocked'), { name: 'SecurityError' });

describe('delete-all key list', () => {
  test('the database list matches the constants that own each store', () => {
    expect([...OWNED_IDB_NAMES].sort()).toEqual([STORAGE.dbName, GHOST_DB, ATTEMPT_HISTORY_DB, EVIDENCE_DB, SUSPEND_SLOT_DB, LAB_CHECKPOINT_DB].sort());
  });
  test('every exact key the game writes is owned, and the constants that own them are listed', () => {
    for (const k of [STORAGE.settingsKey, PROFILE_KEY, QUEUE_KEY, PLAYER_KEY, DEV_MODE_KEY, 'bb.tutorialDone', 'bb.tuckShows', TELEMETRY_OPTOUT_KEY, WIPE_PENDING_KEY]) {
      expect(OWNED_LS_KEYS).toContain(k);
      expect(isOwnedKey(k)).toBe(true);
    }
    for (const k of ['bb.profile.bak.123', 'bb.settings.bak.123', 'bb.platform.v1.x', 'bb.analytics.ph', 'bb.analytics.noticeSeen', 'bb.analytics.consent', 'bb.analytics.firstRun', 'ph_bb.analytics.ph', 'ph_bb.analytics.ph_window_id']) expect(isOwnedKey(k)).toBe(true);
    expect(isOwnedKey('ph_phc_other_game_posthog')).toBe(false);
    expect(ownedKeys(['bb.settings', 'theme', 'bbx', 'other.bb.key', 'bb-lab', 'bb.profile.bak.7'])).toEqual(['bb.settings', 'bb.profile.bak.7']);
  });
  test('every exact key is written by src/ (or documented as derived or local-only)', () => {
    for (const k of OWNED_LS_KEYS) {
      const doc = DERIVED_OR_LOCAL_ONLY[k];
      if (doc) {
        if (doc.ownFile) expect(fs.readFileSync(DATA_RESET_FILE, 'utf8')).toContain(doc.expr);
        else expect(fs.readFileSync(path.join(SRC, doc.file), 'utf8')).toContain(doc.expr);
      } else {
        expect({ key: k, written: SOURCE_TEXT.includes(`'${k}'`) || SOURCE_TEXT.includes(`"${k}"`) || SOURCE_TEXT.includes(`\`${k}\``) }).toEqual({ key: k, written: true });
      }
    }
  });
  test('every owned prefix is narrow and is written by src/', () => {
    for (const p of OWNED_LS_PREFIXES) {
      expect(p).toMatch(/^(ph_)?bb\.[^.]+\./);
      expect(SOURCE_TEXT).toContain(`'${p}'`);
    }
  });
  test('export never includes ids, backups or the dev flag', () => {
    expect(EXPORT_LS('bb.settings')).toBe(true);
    expect(EXPORT_LS('bb.profile')).toBe(true);
    for (const k of [PLAYER_KEY, DEV_MODE_KEY, 'bb.profile.bak.1', 'foo']) expect(EXPORT_LS(k)).toBe(false);
  });
});

function fakeIdb(blockNames = [], listed = ['bitstream-other', 'bb-other-db', ...OWNED_IDB_NAMES]) {
  const deleted = [];
  return { deleted, databases: async () => listed.map((name) => ({ name })),
    deleteDatabase(name) {
      const req = {};
      setTimeout(() => { if (blockNames.includes(name)) req.onblocked?.(); else { deleted.push(name); req.onsuccess?.(); } }, 0);
      return req;
    } };
}

describe('deleteAllGameData', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  test('clears owned keys and owned databases only, then marks nothing pending', async () => {
    localStorage.setItem('bb.settings', '{}'); localStorage.setItem('bb.profile', '{}'); localStorage.setItem('keep.me', '1');
    sessionStorage.setItem('bb.playtest.upload.v1', '[]');
    const idb = fakeIdb();
    const r = await deleteAllGameData({ win: { localStorage, sessionStorage, indexedDB: idb }, timeoutMs: 200 });
    expect(Object.keys(localStorage)).toEqual(['keep.me']);
    expect(sessionStorage.length).toBe(0);
    expect(idb.deleted.sort()).toEqual([...OWNED_IDB_NAMES].sort());
    expect(r.localKeys.sort()).toEqual(['bb.profile', 'bb.settings']);
    expect(sessionStorage.getItem(WIPE_PENDING_KEY)).toBeNull();
  });
  test('keys written by other games on the same origin survive, owned keys are removed', async () => {
    for (const k of ['bb.foo', 'bb-other', 'bbq', 'bitstream-other-ls']) { localStorage.setItem(k, '1'); sessionStorage.setItem(k, '1'); }
    localStorage.setItem('bb.settings', '{}'); localStorage.setItem('bb.profile.bak.5', 'x'); localStorage.setItem('bb.platform.v1.k', 'x');
    sessionStorage.setItem(WIPE_PENDING_KEY, '0');
    await deleteAllGameData({ win: { localStorage, sessionStorage, indexedDB: fakeIdb() }, timeoutMs: 200 });
    expect(Object.keys(localStorage).sort()).toEqual(['bb-other', 'bb.foo', 'bbq', 'bitstream-other-ls']);
    expect(Object.keys(sessionStorage).sort()).toEqual(['bb-other', 'bb.foo', 'bbq', 'bitstream-other-ls']);
  });
  test('only owned database names get deleteDatabase calls, never foreign ones', async () => {
    const idb = fakeIdb();
    await deleteAllGameData({ win: { localStorage, sessionStorage, indexedDB: idb }, timeoutMs: 200 });
    expect(idb.deleted).not.toContain('bitstream-other');
    expect(idb.deleted).not.toContain('bb-other-db');
    expect(idb.deleted.sort()).toEqual([...OWNED_IDB_NAMES].sort());
  });
  test('a window whose storage getters throw still resolves, and still deletes owned databases', async () => {
    const win = {
      get localStorage() { throw storageError(); },
      get sessionStorage() { throw storageError(); },
      indexedDB: fakeIdb(),
    };
    const r = await deleteAllGameData({ win, timeoutMs: 200 });
    expect(r).toEqual({ localKeys: [], sessionKeys: [], databases: expect.any(Object) });
    expect(Object.keys(r.databases).sort()).toEqual([...OWNED_IDB_NAMES].sort());
  });
  test('a window whose every storage getter throws resolves with an empty result', async () => {
    const win = {
      get localStorage() { throw storageError(); },
      get sessionStorage() { throw storageError(); },
      get indexedDB() { throw storageError(); },
    };
    await expect(deleteAllGameData({ win, timeoutMs: 200 })).resolves.toEqual({ localKeys: [], sessionKeys: [], databases: {} });
  });
  test('a blocked database leaves a pending marker that the next boot finishes', async () => {
    const idb = fakeIdb(['bitstream-ghosts']);
    const win = { localStorage, sessionStorage, indexedDB: idb };
    await deleteAllGameData({ win, timeoutMs: 200 });
    expect(sessionStorage.getItem(WIPE_PENDING_KEY)).toBe('1');
    const idb2 = fakeIdb();
    expect(await runPendingWipe({ sessionStorage, indexedDB: idb2 })).toBe(true);
    expect(idb2.deleted).toContain('bitstream-ghosts');
    expect(idb2.deleted).not.toContain('bitstream-other');
    expect(sessionStorage.getItem(WIPE_PENDING_KEY)).toBeNull();
    expect(await runPendingWipe({ sessionStorage, indexedDB: idb2 })).toBe(false);
  });
  test('runPendingWipe does not throw when sessionStorage is blocked', async () => {
    const win = { get sessionStorage() { throw storageError(); }, indexedDB: fakeIdb() };
    await expect(runPendingWipe(win)).resolves.toBe(false);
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
