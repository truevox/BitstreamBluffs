/**
 * GOLDEN SAVES. Each file in tests/fixtures/save/ is a real EXPORT SAVE produced by a shipped build. They pin that
 * players' saves keep loading, field for field, after every update.
 *
 * WHEN YOU BUMP PROFILE_VERSION (or change any persisted shape incompatibly): add a migration step to
 * src/systems/migrations.js AND add a new fixture for the new version. NEVER delete or edit old fixtures:
 * the guard at the bottom fails CI if any old fixture can no longer reach the current PROFILE_VERSION.
 */
import fs from 'fs';
import path from 'path';
import { sanitizeProfile } from '../../src/systems/ProfileStore.js';
import { sanitizeSettings, sanitizeRun, verifyLedgerHash } from '../../src/systems/SaveStore.js';
import { migrate, PROFILE_MIGRATIONS } from '../../src/systems/migrations.js';
import { PROFILE_VERSION } from '../../src/systems/Progression.js';
import { parseExport } from '../../src/systems/DataImport.js';

const DIR = 'tests/fixtures/save';
const levels = () => JSON.parse(fs.readFileSync('src/data/progression/levels.json', 'utf8'));
const fixtures = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => [f, JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]);

describe('golden save v1-2.33.0', () => {
  const doc = JSON.parse(fs.readFileSync(path.join(DIR, 'v1-2.33.0.json'), 'utf8'));
  const rawProfile = JSON.parse(doc.localStorage['bb.profile']);

  test('(a) profile loads as current and loses no field', () => {
    const m = migrate(rawProfile, PROFILE_MIGRATIONS, PROFILE_VERSION);
    expect(m.status).toBe('current');
    const p = sanitizeProfile(m.value, levels());
    // Whole-object equality: sanitizing a shipped profile is the identity, so no field was dropped or rewritten.
    expect(p).toEqual(rawProfile);
    for (const k of Object.keys(rawProfile)) expect(p).toHaveProperty(k);
    expect(p.bank).toBe(640);
    expect(p.upgrades).toMatchObject({ speed: 3, hop: 2, flip: 1, canopy: 4, styleDividend: 2 });
    expect(p.courseArchive).toEqual({ v: 1, included: 8, purchased: 3, migrated: true });
    expect(p.unlocked.titles).toEqual(['PIONEER']);
    expect(Object.keys(p.achievements).length).toBeGreaterThan(5);
    expect(p.lifetime.runs).toBe(3);
  });

  test('(b) settings load with no key dropped, keybindings intact', () => {
    const raw = JSON.parse(doc.localStorage['bb.settings']);
    const s = sanitizeSettings(raw);
    expect(s).toEqual(raw);
    expect(s.keyBindings).toEqual({ tricksRight: { hop: 'KeyJ', reset: 'KeyR' }, classic: { push: 'KeyP', brake: null } });
  });

  test('(c) run records sanitize unchanged and their ledger hashes verify', () => {
    expect(doc.runs).toHaveLength(3);
    for (const r of doc.runs) {
      expect(sanitizeRun(r)).toEqual(r);
      expect(verifyLedgerHash(r)).toBe(true);
    }
  });

  test('the whole file is accepted by IMPORT SAVE with nothing dropped', () => {
    const r = parseExport(JSON.stringify(doc), { levels: levels() });
    expect(r.ok).toBe(true);
    expect(r.droppedRuns).toBe(0);
    expect(r.runs).toHaveLength(3);
    expect(r.profile).toEqual(rawProfile);
  });
});

describe('fixture guard', () => {
  test('at least one fixture exists', () => expect(fixtures.length).toBeGreaterThan(0));
  test.each(fixtures)('%s migrates to the current PROFILE_VERSION', (name, d) => {
    const m = migrate(JSON.parse(d.localStorage['bb.profile']), PROFILE_MIGRATIONS, PROFILE_VERSION);
    expect(['current', 'migrated']).toContain(m.status);
    expect(m.value.v).toBe(PROFILE_VERSION);
    expect(sanitizeProfile(m.value, levels()).v).toBe(PROFILE_VERSION);
  });
});
