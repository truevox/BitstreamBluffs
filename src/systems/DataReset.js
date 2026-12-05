/**
 * Everything the game keeps in this browser, and how to erase it (Settings > DATA > DELETE ALL DATA).
 * Presentation / housekeeping only: nothing in the simulation reads this module.
 *
 * The game may share one origin with other HTML5 games (e.g. a shared itch.io host), so a wipe deletes ONLY names the
 * game owns: exact localStorage/sessionStorage keys, narrow prefixes for families with dynamic suffixes, and the
 * IndexedDB databases listed in OWNED_IDB_NAMES. It never sweeps by a broad pattern.
 *
 * Names are repeated here (not imported) so this stays out of lazy chunks; tests/src/data-reset.test.js checks that each
 * one is written by the source file that owns it, so a renamed store cannot silently escape the wipe.
 * A NEW key or database must be added here in the same change that introduces it.
 */

/** Exact localStorage / sessionStorage keys the game writes (a few live in sessionStorage). */
export const OWNED_LS_KEYS = Object.freeze([
  'bb.settings', // STORAGE.settingsKey (SaveStore)
  'bb.settings.bak', // SaveStore: previous settings blob, kept before an overwrite
  'bb.profile', // PROFILE_KEY (ProfileStore)
  'bb.devMode', // DEV_MODE_KEY (DevMode)
  'bb.tutorialDone', // RunScene tutorial progress
  'bb.tuckShows', // RunScene tuck-show counter
  'bb.playtest.disabled.v1', // TELEMETRY_OPTOUT_KEY: legacy opt-out, still honoured by analytics
  'bb.playtest.player.v1', // legacy playtest player id (erased on boot by analytics install)
  'bb.playtest.upload.v1', // legacy playtest upload queue, sessionStorage (erased on boot)
  'bb.playtest.telemetry.v1', // legacy playtest buffer, sessionStorage (erased on boot)
  'bb.playtest.geo.v1', // legacy geo key, no longer written but may linger
  'bb.lab.checkpoint.v1.ever-saved', // legacy raw marker for the lab checkpoint store (read-only now)
  'bb-wipe-pending', // WIPE_PENDING_KEY, sessionStorage marker written by DataReset itself
]);

/**
 * Narrow owned prefixes, ONLY for families whose suffix is dynamic. Each must be `bb.<name>.` or more specific.
 * 'bb.profile.bak.' - quarantined unreadable profile blobs, suffixed with an epoch ms.
 * 'bb.platform.v1.' - the platform adapter namespace, suffixed with the adapter key.
 */
export const OWNED_LS_PREFIXES = Object.freeze([
  'bb.profile.bak.', // ProfileStore quarantine / import backups
  'bb.settings.bak.', // DataImport: settings backup written before an import
  'bb.platform.v1.', // platform adapter namespace
  'bb.analytics.', // analytics: consent, notice and first-run markers
  'ph_bb.analytics.', // posthog-js persistence ('ph_' + persistence_name): the anonymous ID; also its session keys
]);

/** The IndexedDB databases the game owns. The only databases a wipe deletes. */
export const OWNED_IDB_NAMES = Object.freeze([
  'bitstream-bluffs', // SaveStore runs
  'bitstream-ghosts', // GhostLibrary tapes
  'bitstream-attempt-history', // Cemetery Montage history
  'bitstream-replay-evidence', // evidence store
  'bb-single-use-suspend-v1', // suspended run slot
  'bb-lab-checkpoint-v1', // brain lab checkpoints
]);

/** Legacy telemetry opt-out marker, still honoured by analytics. A wipe must never turn an opt-out back into an opt-in. */
export const TELEMETRY_OPTOUT_KEY = 'bb.playtest.disabled.v1';
/** sessionStorage marker: some databases were still open, so the rest of the wipe runs on the next boot, before anything opens them. */
export const WIPE_PENDING_KEY = 'bb-wipe-pending';
/** localStorage keys that are copied into EXPORT SAVE (never ids, never the dev flag). */
export const EXPORT_LS = (key) => /^bb\.(settings|profile|tutorialDone|tuckShows|platform\.v1\.)/.test(key) && !/^bb\.profile\.bak\./.test(key);

/** @param {unknown} k @returns {boolean} true when the game owns this storage key (exact name or owned prefix). */
export function isOwnedKey(k) {
  return typeof k === 'string' && (OWNED_LS_KEYS.includes(k) || OWNED_LS_PREFIXES.some((p) => k.startsWith(p)));
}

/** @param {string[]} keys @returns {string[]} the keys the game owns */
export function ownedKeys(keys) {
  return keys.filter(isOwnedKey);
}

/** Reading `win.localStorage` itself can throw when storage is blocked; a throwing store counts as absent. */
function storeOf(win, name) {
  try { return win[name] || null; } catch { return null; }
}

function storageKeys(store) {
  const out = [];
  try { for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k !== null) out.push(k); } } catch { /* blocked */ }
  return out;
}

function deleteDb(idb, name, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const timer = setTimeout(() => finish('timeout'), timeoutMs);
    try {
      const req = idb.deleteDatabase(name);
      req.onsuccess = () => { clearTimeout(timer); finish('deleted'); };
      req.onerror = () => { clearTimeout(timer); finish('error'); };
      req.onblocked = () => finish('blocked'); // another tab holds it; the reload below releases our own handles
    } catch { clearTimeout(timer); finish('error'); }
  });
}

/**
 * Erase every key and database the game owns. Never throws; always resolves with the result object.
 * @param {{win?:Window, keepTelemetryOptOut?:boolean, timeoutMs?:number}} [o]
 * @returns {Promise<{localKeys:string[], sessionKeys:string[], databases:Object<string,string>}>}
 */
export async function deleteAllGameData(o = {}) {
  const result = { localKeys: [], sessionKeys: [], databases: {} };
  try {
    const win = o.win || window;
    const timeoutMs = o.timeoutMs ?? 2500;
    const local = storeOf(win, 'localStorage');
    const session = storeOf(win, 'sessionStorage');
    let telemetryOff = false;
    try {
      const raw = JSON.parse(local?.getItem('bb.settings') || 'null');
      telemetryOff = raw?.telemetry === 'off' || local?.getItem(TELEMETRY_OPTOUT_KEY) === '1';
    } catch { /* unreadable */ }
    for (const [store, list] of [[local, result.localKeys], [session, result.sessionKeys]]) {
      if (!store) continue;
      for (const k of ownedKeys(storageKeys(store))) {
        try { store.removeItem(k); list.push(k); } catch { /* blocked */ }
      }
    }
    const idb = storeOf(win, 'indexedDB');
    if (idb) {
      await Promise.all(OWNED_IDB_NAMES.map(async (n) => { result.databases[n] = await deleteDb(idb, n, timeoutMs); }));
    }
    // Databases the running game still holds open cannot be deleted until they close; finish the job on the next boot.
    if (Object.values(result.databases).some((v) => v === 'blocked' || v === 'timeout')) {
      try { session?.setItem(WIPE_PENDING_KEY, '1'); } catch { /* blocked */ }
    }
    // An opt-out is a privacy choice, not progress: keep it across the wipe.
    if (telemetryOff && o.keepTelemetryOptOut !== false) {
      try {
        local?.setItem('bb.settings', JSON.stringify({ telemetry: 'off' }));
        local?.setItem(TELEMETRY_OPTOUT_KEY, '1');
      } catch { /* blocked */ }
    }
  } catch { /* unexpected: report what was done so far */ }
  return result;
}

/**
 * Boot hook (services.createServices, before any store opens a database): finish a wipe that was left pending.
 * @returns {Promise<boolean>} true when it did work
 */
export async function runPendingWipe(win = window) {
  try {
    if (storeOf(win, 'sessionStorage')?.getItem(WIPE_PENDING_KEY) !== '1') return false;
  } catch { return false; }
  const idb = storeOf(win, 'indexedDB');
  if (idb) await Promise.all(OWNED_IDB_NAMES.map((n) => deleteDb(idb, n, 2500)));
  try { storeOf(win, 'sessionStorage')?.removeItem(WIPE_PENDING_KEY); } catch { /* blocked */ }
  return true;
}
