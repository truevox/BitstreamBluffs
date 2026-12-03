/**
 * Everything the game keeps in this browser, and how to erase it (Settings > DATA > DELETE ALL DATA).
 * Presentation / housekeeping only: nothing in the simulation reads this module.
 *
 * Names are repeated here (not imported) so this stays out of lazy chunks; tests/src/data-reset.test.js pins each one
 * to the constant that owns it, so a renamed store cannot silently escape the wipe.
 */
export const LS_PREFIX = /^bb[.-]/;
/** The IndexedDB databases the game owns. */
export const OWNED_IDB_NAMES = Object.freeze([
  'bitstream-bluffs', // SaveStore runs
  'bitstream-ghosts', // GhostLibrary tapes
  'bitstream-attempt-history', // Cemetery Montage history
  'bitstream-replay-evidence', // evidence store
  'bb-single-use-suspend-v1', // suspended run slot
  'bb-lab-checkpoint-v1', // brain lab checkpoints
]);
const IDB_PATTERN = /^(bitstream-|bb-)/;
/** Telemetry opt-out marker (PlaytestTelemetry). A wipe must never turn an opt-out back into an opt-in. */
export const TELEMETRY_OPTOUT_KEY = 'bb.playtest.disabled.v1';
/** sessionStorage marker: some databases were still open, so the rest of the wipe runs on the next boot, before anything opens them. */
export const WIPE_PENDING_KEY = 'bb-wipe-pending';
/** localStorage keys that are copied into EXPORT SAVE (never ids, never the dev flag). */
export const EXPORT_LS = (key) => /^bb\.(settings|profile|tutorialDone|tuckShows|platform\.v1\.)/.test(key) && !/^bb\.profile\.bak\./.test(key);

/** @param {string[]} keys @returns {string[]} the keys the game owns */
export function ownedKeys(keys) {
  return keys.filter((k) => typeof k === 'string' && LS_PREFIX.test(k));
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
 * Erase every key and database the game owns. Never throws.
 * @param {{win?:Window, keepTelemetryOptOut?:boolean, timeoutMs?:number}} [o]
 * @returns {Promise<{localKeys:string[], sessionKeys:string[], databases:Object<string,string>}>}
 */
export async function deleteAllGameData(o = {}) {
  const win = o.win || window;
  const timeoutMs = o.timeoutMs ?? 2500;
  const result = { localKeys: [], sessionKeys: [], databases: {} };
  let telemetryOff = false;
  try {
    const raw = JSON.parse(win.localStorage.getItem('bb.settings') || 'null');
    telemetryOff = raw?.telemetry === 'off' || win.localStorage.getItem(TELEMETRY_OPTOUT_KEY) === '1';
  } catch { /* unreadable */ }
  for (const [store, list] of [[win.localStorage, result.localKeys], [win.sessionStorage, result.sessionKeys]]) {
    if (!store) continue;
    for (const k of ownedKeys(storageKeys(store))) {
      try { store.removeItem(k); list.push(k); } catch { /* blocked */ }
    }
  }
  const idb = win.indexedDB;
  if (idb) {
    const names = new Set(OWNED_IDB_NAMES);
    try {
      const listed = typeof idb.databases === 'function' ? await idb.databases() : [];
      for (const d of listed || []) if (d && IDB_PATTERN.test(d.name || '')) names.add(d.name);
    } catch { /* not supported */ }
    await Promise.all([...names].map(async (n) => { result.databases[n] = await deleteDb(idb, n, timeoutMs); }));
  }
  // Databases the running game still holds open cannot be deleted until they close; finish the job on the next boot.
  if (Object.values(result.databases).some((v) => v === 'blocked' || v === 'timeout')) {
    try { win.sessionStorage.setItem(WIPE_PENDING_KEY, '1'); } catch { /* blocked */ }
  }
  // An opt-out is a privacy choice, not progress: keep it across the wipe.
  if (telemetryOff && o.keepTelemetryOptOut !== false) {
    try {
      win.localStorage.setItem('bb.settings', JSON.stringify({ telemetry: 'off' }));
      win.localStorage.setItem(TELEMETRY_OPTOUT_KEY, '1');
    } catch { /* blocked */ }
  }
  return result;
}

/**
 * Boot hook (services.createServices, before any store opens a database): finish a wipe that was left pending.
 * @returns {Promise<boolean>} true when it did work
 */
export async function runPendingWipe(win = window) {
  try { if (win.sessionStorage.getItem(WIPE_PENDING_KEY) !== '1') return false; } catch { return false; }
  const idb = win.indexedDB;
  if (idb) await Promise.all(OWNED_IDB_NAMES.map((n) => deleteDb(idb, n, 2500)));
  try { win.sessionStorage.removeItem(WIPE_PENDING_KEY); } catch { /* blocked */ }
  return true;
}
