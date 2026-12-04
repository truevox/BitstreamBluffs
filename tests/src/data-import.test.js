import fs from 'fs';
import { parseExport, applyImport } from '../../src/systems/DataImport.js';
import { buildExport, EXPORT_FORMAT } from '../../src/systems/DataExport.js';
import { ProfileStore, PROFILE_KEY, PROFILE_BACKUP_PREFIX } from '../../src/systems/ProfileStore.js';
import { ProgressionService } from '../../src/systems/ProgressionService.js';
import { SaveStore } from '../../src/systems/SaveStore.js';
import { REG } from '../../src/constants.js';

const levels = () => JSON.parse(fs.readFileSync('src/data/progression/levels.json', 'utf8'));
const FIXTURE = fs.readFileSync('tests/fixtures/save/v1-2.33.0.json', 'utf8');

function fakeLS(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m,
  };
}
function fakeSaveStore(runs = []) {
  return { runs: [...runs], async saveRun(r) { if (this.runs.some((x) => x.id === r.id)) return 'committed'; this.runs.push(r); return 'committed'; } };
}
const edit = (fn) => { const d = JSON.parse(FIXTURE); fn(d); return JSON.stringify(d); };

describe('parseExport', () => {
  test('accepts a real export and summarises it', () => {
    const r = parseExport(FIXTURE, { levels: levels() });
    expect(r.ok).toBe(true);
    expect(r.summary).toMatchObject({ level: 14, bank: 640, runs: 3, droppedRuns: 0 });
    expect(r.runs.every((x) => x.imported === undefined)).toBe(true);
    expect(r.settings.keyBindings.tricksRight.hop).toBe('KeyJ');
  });

  test('rejects non-saves with a reason', () => {
    for (const t of ['', 'nope', '[]', '{}', JSON.stringify({ format: 'other', v: 1 })]) {
      const r = parseExport(t);
      expect(r.ok).toBe(false);
      expect(typeof r.reason).toBe('string');
    }
    expect(parseExport(JSON.stringify({ format: EXPORT_FORMAT, v: 9 })).reason).toMatch(/NEWER/);
  });

  test('refuses a profile from a future version', () => {
    const t = edit((d) => { d.localStorage['bb.profile'] = JSON.stringify({ v: 99, xp: 1 }); });
    const r = parseExport(t, { levels: levels() });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/NEWER/);
  });

  test('refuses an unreadable profile instead of defaulting it', () => {
    expect(parseExport(edit((d) => { d.localStorage['bb.profile'] = '{x'; })).ok).toBe(false);
    expect(parseExport(edit((d) => { d.localStorage['bb.profile'] = JSON.stringify({ xp: 5 }); })).ok).toBe(false);
  });

  test('drops tampered, duplicate and malformed runs but keeps good ones', () => {
    const t = edit((d) => { d.runs[0].score += 1; d.runs.push({ ...d.runs[1] }, { nope: 1 }); });
    const r = parseExport(t, { levels: levels() });
    expect(r.ok).toBe(true);
    expect(r.runs.map((x) => x.id)).toEqual(['run-golden-1', 'run-golden-2']);
    expect(r.droppedRuns).toBe(3);
  });

  test('an imported flag inside the file is never trusted', () => {
    const r = parseExport(edit((d) => { d.runs[0].imported = true; }), { levels: levels() });
    expect(r.runs[0].imported).toBeUndefined();
  });

  test('restores a settings-only file', () => {
    const t = edit((d) => { delete d.localStorage['bb.profile']; d.runs = []; });
    const r = parseExport(t);
    expect(r.ok).toBe(true);
    expect(r.profile).toBeNull();
  });
});

describe('applyImport', () => {
  test('backs up first, replaces settings and profile, merges runs by id', async () => {
    const oldProfile = JSON.stringify({ v: 1, xp: 5, bank: 1 });
    const ls = fakeLS({ 'bb.profile': oldProfile, 'bb.settings': '{"musicVolume":0.1}' });
    const existing = JSON.parse(FIXTURE).runs[1];
    const saveStore = fakeSaveStore([existing]);
    const res = await applyImport(parseExport(FIXTURE, { levels: levels() }), { localStorage: ls, saveStore, now: 1234 });
    expect(res).toMatchObject({ ok: true, runsAdded: 2, runsSkipped: 1, profileReplaced: true, settingsReplaced: true });
    const bakKeys = [...ls._m.keys()].filter((k) => k.startsWith(PROFILE_BACKUP_PREFIX));
    expect(bakKeys).toHaveLength(1);
    expect(ls.getItem(bakKeys[0])).toBe(oldProfile);
    expect(ls.getItem('bb.settings.bak.1234')).toBe('{"musicVolume":0.1}');
    const p = JSON.parse(ls.getItem(PROFILE_KEY));
    expect(p.bank).toBe(640);
    expect(JSON.parse(ls.getItem('bb.settings')).keyBindings.classic.brake).toBeNull();
    expect(saveStore.runs).toHaveLength(3);
    // the imported profile loads as a normal, writable v1 profile
    const ps = new ProfileStore({ storage: ls, levels: levels() });
    ps.load();
    expect(ps.readOnly).toBe(false);
    expect(ps.profile.bank).toBeGreaterThanOrEqual(640); // load() may stamp newly qualified achievements
  });

  test('imports into an empty browser (no backups needed)', async () => {
    const ls = fakeLS();
    const res = await applyImport(parseExport(FIXTURE, { levels: levels() }), { localStorage: ls, saveStore: fakeSaveStore() });
    expect(res.ok).toBe(true);
    expect(res.backups).toEqual([]);
    expect(res.runsAdded).toBe(3);
  });

  test('writes nothing when the backup cannot be made', async () => {
    const ls = fakeLS({ 'bb.profile': '{"v":1}' });
    const real = ls.setItem;
    ls.setItem = (k, v) => { if (k.startsWith(PROFILE_BACKUP_PREFIX)) throw new Error('quota'); real(k, v); };
    const res = await applyImport(parseExport(FIXTURE, { levels: levels() }), { localStorage: ls, saveStore: fakeSaveStore() });
    expect(res.ok).toBe(false);
    expect(ls.getItem('bb.profile')).toBe('{"v":1}');
    expect(ls.getItem('bb.settings')).toBeNull();
  });

  test('round trip: export then import reproduces the profile', async () => {
    const doc = JSON.parse(FIXTURE);
    const src = fakeLS({ 'bb.profile': doc.localStorage['bb.profile'], 'bb.settings': doc.localStorage['bb.settings'] });
    const text = buildExport({ win: { localStorage: src }, runs: doc.runs, version: 'x' });
    const dst = fakeLS();
    const store = fakeSaveStore();
    await applyImport(parseExport(text, { levels: levels() }), { localStorage: dst, saveStore: store });
    expect(JSON.parse(dst.getItem('bb.profile'))).toEqual(JSON.parse(src.getItem('bb.profile')));
    expect(store.runs).toHaveLength(3);
  });

  test('rejects an unsuccessful parse', async () => {
    const res = await applyImport({ ok: false, reason: 'x' }, { localStorage: fakeLS() });
    expect(res.ok).toBe(false);
  });
});

describe('ProgressionService backfill guard', () => {
  test('does not backfill (or save) over a read-only newer-version profile', async () => {
    const blob = JSON.stringify({ v: 99, xp: 5000 });
    const ls = fakeLS({ 'bb.profile': blob });
    const store = new ProfileStore({ storage: ls, levels: levels() });
    const saveStore = new SaveStore();
    saveStore.runs.push(JSON.parse(FIXTURE).runs[0]);
    const reg = new Map([[REG.SAVE_STORE, saveStore]]);
    const game = { registry: { get: (k) => reg.get(k), set: (k, v) => reg.set(k, v) }, events: { on() {}, off() {}, once() {} } };
    const svc = new ProgressionService(game, { levels: levels(), store });
    await svc.init();
    expect(store.profile.lifetime.runs).toBe(0);
    expect(ls.getItem('bb.profile')).toBe(blob);
  });
});
