/**
 * IMPORT SAVE: the inverse of DataExport. Parses an EXPORT SAVE file with the same sanitizers the game uses on its own
 * storage, and applies it only after backing up what is there. Pure parse + a small applier; no UI, no reload.
 *
 * Trust model: the file is untrusted text. Settings go through sanitizeSettings, the profile through migrate +
 * sanitizeProfile (a profile from a NEWER build is refused, never downgraded), runs through sanitizeRun and the real
 * ledger-hash verifier (records that fail verification are dropped). Runs from a genuine export are NOT marked
 * `imported`: that flag is for leaderboard sharecodes, and these are the player's own history.
 * Restored localStorage keys: bb.settings, bb.profile, bb.tutorialDone, bb.tuckShows. Platform ids (bb.platform.v1.*)
 * are deliberately not restored.
 */
import { EXPORT_FORMAT } from './DataExport.js';
import { STORAGE } from '../constants.js';
import { sanitizeSettings, sanitizeRun, verifyLedgerHash } from './SaveStore.js';
import { sanitizeProfile, ProfileStore, PROFILE_KEY } from './ProfileStore.js';
import { migrate, PROFILE_MIGRATIONS } from './migrations.js';
import { PROFILE_VERSION } from './Progression.js';

/** Settings backups written before an import (DataReset owns this prefix). */
export const SETTINGS_BACKUP_PREFIX = 'bb.settings.bak.';

export const IMPORT_MAX_BYTES = 64 * 1024 * 1024;
export const IMPORT_MAX_RUNS = 50000;
const PLAIN_KEYS = ['bb.tutorialDone', 'bb.tuckShows'];

const fail = (reason) => ({ ok: false, reason });

/**
 * @param {string} text file contents
 * @param {{levels?:*}} [o]
 * @returns {{ok:false, reason:string} | {ok:true, settings:Object|null, profile:Object|null, runs:Object[],
 *   droppedRuns:number, plainKeys:Object<string,string>, summary:{level:number, bank:number, xp:number, runs:number, droppedRuns:number, version:string}}}
 */
export function parseExport(text, o = {}) {
  if (typeof text !== 'string' || !text.trim()) return fail('EMPTY FILE');
  if (text.length > IMPORT_MAX_BYTES) return fail('FILE TOO LARGE');
  let doc;
  try { doc = JSON.parse(text); } catch { return fail('NOT A SAVE FILE'); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc) || doc.format !== EXPORT_FORMAT) return fail('NOT A BITSTREAM BLUFFS SAVE');
  if (doc.v !== 1) return fail(Number.isInteger(doc.v) && doc.v > 1 ? 'SAVE FILE IS FROM A NEWER GAME VERSION' : 'UNSUPPORTED SAVE FILE');
  const ls = doc.localStorage && typeof doc.localStorage === 'object' && !Array.isArray(doc.localStorage) ? doc.localStorage : {};

  let settings = null;
  if (typeof ls[STORAGE.settingsKey] === 'string') {
    try { settings = sanitizeSettings(JSON.parse(ls[STORAGE.settingsKey])); } catch { return fail('SETTINGS IN FILE ARE DAMAGED'); }
  }

  let profile = null;
  if (typeof ls[PROFILE_KEY] === 'string') {
    let rawProfile;
    try { rawProfile = JSON.parse(ls[PROFILE_KEY]); } catch { return fail('PROFILE IN FILE IS DAMAGED'); }
    const m = migrate(rawProfile, PROFILE_MIGRATIONS, PROFILE_VERSION);
    if (m.status === 'future') return fail('SAVE IS FROM A NEWER GAME VERSION - UPDATE THE GAME FIRST');
    if (m.status === 'invalid') return fail('PROFILE IN FILE IS NOT READABLE');
    profile = sanitizeProfile(m.value, o.levels);
  }

  const list = Array.isArray(doc.runs) ? doc.runs : [];
  const runs = [];
  const seen = new Set();
  let droppedRuns = Math.max(0, list.length - IMPORT_MAX_RUNS);
  for (const raw of list.slice(0, IMPORT_MAX_RUNS)) {
    const rec = sanitizeRun(raw);
    if (!rec || seen.has(rec.id) || !verifyLedgerHash(rec)) { droppedRuns++; continue; }
    seen.add(rec.id);
    delete rec.imported; // provenance of a sharecode, never of the player's own export (and never trusted from a file)
    runs.push(rec);
  }

  const plainKeys = {};
  for (const k of PLAIN_KEYS) if (typeof ls[k] === 'string' && ls[k].length <= 1024) plainKeys[k] = ls[k];

  if (!settings && !profile && !runs.length) return fail('FILE HAS NOTHING TO IMPORT');
  return {
    ok: true, settings, profile, runs, droppedRuns, plainKeys,
    summary: { level: profile?.level ?? 0, bank: profile?.bank ?? 0, xp: profile?.xp ?? 0, runs: runs.length, droppedRuns, version: typeof doc.version === 'string' ? doc.version.slice(0, 32) : '' },
  };
}

/**
 * Back up the current settings/profile, then replace them and merge the runs (by run id; existing runs win).
 * Nothing is written unless every backup succeeded. Never throws.
 * @param {ReturnType<typeof parseExport>} parsed a successful parse
 * @param {{localStorage:Storage, saveStore?:{runs?:Object[], saveRun:(r:Object)=>Promise<string>}, now?:number}} deps
 * @returns {Promise<{ok:boolean, reason?:string, backups:string[], runsAdded:number, runsSkipped:number, runsSessionOnly:number, profileReplaced:boolean, settingsReplaced:boolean}>}
 */
export async function applyImport(parsed, { localStorage: ls, saveStore, now = Date.now() } = {}) {
  const out = { ok: false, backups: [], runsAdded: 0, runsSkipped: 0, runsSessionOnly: 0, profileReplaced: false, settingsReplaced: false };
  if (!parsed || parsed.ok !== true || !ls) return { ...out, reason: 'NOTHING TO APPLY' };
  try {
    // 1. Backups first. Profile reuses ProfileStore's timestamped, pruned .bak scheme; settings get their own timestamped copy.
    const curProfile = parsed.profile ? ls.getItem(PROFILE_KEY) : null;
    const curSettings = parsed.settings ? ls.getItem(STORAGE.settingsKey) : null;
    if (curProfile) {
      const key = new ProfileStore({ storage: ls })._quarantine(curProfile);
      if (!key) return { ...out, reason: 'COULD NOT BACK UP YOUR CURRENT SAVE - NOTHING CHANGED' };
      out.backups.push(key);
    }
    if (curSettings) {
      const key = `${SETTINGS_BACKUP_PREFIX}${now}`;
      ls.setItem(key, curSettings);
      out.backups.push(key);
    }
    // 2. Replace.
    if (parsed.settings) { ls.setItem(STORAGE.settingsKey, JSON.stringify(parsed.settings)); out.settingsReplaced = true; }
    if (parsed.profile) { ls.setItem(PROFILE_KEY, JSON.stringify(parsed.profile)); out.profileReplaced = true; }
    for (const [k, v] of Object.entries(parsed.plainKeys || {})) ls.setItem(k, v);
    // 3. Merge runs.
    const have = new Set((saveStore?.runs || []).map((r) => r.id));
    for (const rec of parsed.runs || []) {
      if (!saveStore || have.has(rec.id)) { out.runsSkipped++; continue; }
      const r = await saveStore.saveRun(rec);
      if (r === 'committed') out.runsAdded++;
      else if (r === 'session-only') { out.runsAdded++; out.runsSessionOnly++; }
      else out.runsSkipped++;
    }
    out.ok = true;
    return out;
  } catch (e) {
    return { ...out, reason: 'IMPORT FAILED PART WAY - YOUR OLD SAVE IS IN A BACKUP' };
  }
}
