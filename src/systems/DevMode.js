/**
 * Single source of truth for "developer surfaces are visible" (Music Lab, Museum chip, Kodiak playtest switch, QA hooks).
 * Presentation/tooling only: nothing in the simulation may read this.
 *
 * Dev mode is on when ANY of:
 *   - a Vite dev build (import.meta.env.DEV),
 *   - the URL has ?dev=1 (also persisted to localStorage 'bb.devMode'); ?dev=0 clears the persisted flag,
 *   - unlockDevMode() was called (a UI gesture wired by another module; it persists the same flag).
 */
export const DEV_MODE_KEY = 'bb.devMode';

let sessionUnlocked = false;

function readParam(search) {
  try {
    const s = search ?? (typeof location !== 'undefined' ? location.search : '');
    const v = new URLSearchParams(s).get('dev');
    return v === '1' ? 1 : v === '0' ? 0 : null;
  } catch { return null; }
}

function store() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

/** @param {{search?:string}} [o] test seam: override the query string */
export function isDevMode(o = {}) {
  let dev = false;
  try { dev = import.meta.env?.DEV === true; } catch { dev = false; }
  if (dev) return true;
  const p = readParam(o.search);
  const ls = store();
  if (p === 0) {
    sessionUnlocked = false;
    try { ls?.removeItem(DEV_MODE_KEY); } catch { /* storage blocked */ }
    return false;
  }
  if (p === 1) {
    sessionUnlocked = true;
    try { ls?.setItem(DEV_MODE_KEY, '1'); } catch { /* storage blocked */ }
    return true;
  }
  if (sessionUnlocked) return true;
  try { return ls?.getItem(DEV_MODE_KEY) === '1'; } catch { return false; }
}

/** Turn dev mode on for this session and persist it. Wired to a UI gesture elsewhere (e.g. tap the version 7 times). */
export function unlockDevMode() {
  sessionUnlocked = true;
  try { store()?.setItem(DEV_MODE_KEY, '1'); } catch { /* storage blocked */ }
  return true;
}

/** Test helper. */
export function _resetDevModeForTests() {
  sessionUnlocked = false;
  try { store()?.removeItem(DEV_MODE_KEY); } catch { /* ignore */ }
}

/**
 * window.__bbGame exposure. Dev builds and dev mode always; ?qa=1 always; otherwise only when the build was not made for a
 * shipping surface (BB_HIDE_QA_HOOK=1 -> __BB_HIDE_QA_HOOK__ true), so every QA tool that builds its own dist keeps working.
 */
export function qaHookAllowed(search) {
  let hide = false;
  try { hide = typeof __BB_HIDE_QA_HOOK__ !== 'undefined' && __BB_HIDE_QA_HOOK__ === true; } catch { hide = false; }
  if (!hide) return true;
  try { if (new URLSearchParams(search ?? (typeof location !== 'undefined' ? location.search : '')).get('qa') === '1') return true; } catch { /* no URL */ }
  return isDevMode({ search });
}
