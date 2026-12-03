import { ProfileStore, PROFILE_KEY, PROFILE_BACKUP_PREFIX } from '../../src/systems/ProfileStore.js';
import { storageNoticeLayout } from '../../src/ui/StorageNoticeLayout.js';
import { TITLE_BANDS } from '../../src/ui/MissionsLayout.js';
import { asciiCaps, buildReport, createBurstCounter, describeError } from '../../src/platform/crashGuard.js';
import { detectWebGL } from '../../src/platform/webglSupport.js';

class MemStorage {
  constructor(o = {}) { this.m = new Map(Object.entries(o)); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
const backups = (s) => [...s.m.keys()].filter((k) => k.startsWith(PROFILE_BACKUP_PREFIX));

describe('ProfileStore corrupt data', () => {
  test('corrupt JSON is preserved in a backup and flagged, defaults in memory', () => {
    const bad = '{"v":1,"xp":12,broken';
    const storage = new MemStorage({ [PROFILE_KEY]: bad });
    const ps = new ProfileStore({ storage });
    const p = ps.load();
    expect(p.v).toBeDefined();
    expect(ps.recovery).toMatchObject({ status: 'corrupt', backedUp: true });
    expect(storage.getItem(PROFILE_KEY)).toBe(bad); // not overwritten by load()
    expect(storage.getItem(ps.recovery.backupKey)).toBe(bad);
    expect(ps.persistent).toBe(true);
  });
  test('non-object JSON counts as unreadable', () => {
    const storage = new MemStorage({ [PROFILE_KEY]: '"hello"' });
    const ps = new ProfileStore({ storage }); ps.load();
    expect(ps.recovery).not.toBeNull();
    expect(backups(storage)).toHaveLength(1);
  });
  test('keeps only the newest 3 backups', () => {
    const storage = new MemStorage();
    for (let i = 0; i < 5; i++) {
      storage.setItem(PROFILE_KEY, `{bad${i}`);
      new ProfileStore({ storage }).load();
    }
    const keys = backups(storage);
    expect(keys).toHaveLength(3);
    expect(keys.map((k) => storage.getItem(k)).sort()).toEqual(['{bad2', '{bad3', '{bad4']);
  });
  test('empty storage writes defaults and reports no recovery', () => {
    const storage = new MemStorage();
    const ps = new ProfileStore({ storage }); ps.load();
    expect(ps.recovery).toBeNull();
    expect(storage.getItem(PROFILE_KEY)).toBeTruthy();
  });
  test('memory-only (no storage) reports not persistent', () => {
    const ps = new ProfileStore({ storage: null }); ps.load();
    expect(ps.persistent).toBe(false);
  });
});

describe('boot helpers', () => {
  test('storage notice rects do not overlap and clear the logo', () => {
    const r = storageNoticeLayout(['corrupt', 'memory']);
    for (const a of r) { expect(a.x + a.w).toBeLessThanOrEqual(TITLE_BANDS.logo.x); expect(a.x).toBeGreaterThanOrEqual(0); }
    expect(r[0].y + r[0].h).toBeLessThan(r[1].y);
  });
  test('asciiCaps strips non-ASCII and uppercases', () => {
    expect(asciiCaps('a — b… ×')).toBe('A - B... ?');
  });
  test('report has version, ua, error and scene', () => {
    const t = buildReport({ version: '9.9.9', userAgent: 'UA', error: new Error('boom'), scene: 'TitleScene' });
    expect(t).toMatch(/VERSION: 9\.9\.9/); expect(t).toMatch(/UA/); expect(t).toMatch(/boom/); expect(t).toMatch(/TitleScene/);
    expect(describeError(null)).toBe('UNKNOWN ERROR');
  });
  test('burst counter trips at the limit inside the window only', () => {
    const b = createBurstCounter(3, 1000);
    expect(b.hit(0)).toBe(false); expect(b.hit(100)).toBe(false); expect(b.hit(200)).toBe(true);
    const c = createBurstCounter(3, 1000);
    c.hit(0); c.hit(2000); expect(c.hit(4000)).toBe(false);
  });
  test('detectWebGL handles missing context and a good one', () => {
    expect(detectWebGL({ createElement: () => ({ getContext: () => null }) }).ok).toBe(false);
    expect(detectWebGL({ createElement: () => ({ getContext: () => ({ getExtension: () => null }) }) }).ok).toBe(true);
    expect(detectWebGL({ createElement: () => { throw new Error('x'); } }).ok).toBe(false);
  });
});
