/**
 * EXPORT SAVE: one JSON file with the player's settings, profile and run history, so a wipe or a browser change
 * does not have to lose them. Ghost tapes and the evidence archive are large and are NOT included (the DATA tab says so).
 * Reuses the explicit-download helper written for the suspend-save backup.
 */
import { EXPORT_LS } from './DataReset.js';
import { requestSuspendBackupDownload } from './savestate/suspendBackupDownload.js';

export const EXPORT_FORMAT = 'bitstream-bluffs-save-export';

/**
 * @param {{win?:Window, runs?:object[], version?:string, now?:Date}} o
 * @returns {string} JSON text
 */
export function buildExport({ win = window, runs = [], version = '', now = new Date() } = {}) {
  const local = {};
  try {
    for (let i = 0; i < win.localStorage.length; i++) {
      const k = win.localStorage.key(i);
      if (k !== null && EXPORT_LS(k)) local[k] = win.localStorage.getItem(k);
    }
  } catch { /* blocked: export what we have */ }
  return JSON.stringify({ format: EXPORT_FORMAT, v: 1, game: 'Bitstream Bluffs', version, exportedAt: now.toISOString(), localStorage: local, runs }, null, 1);
}

export const exportFileName = (now = new Date()) => 'bitstream-bluffs-save-' + now.toISOString().slice(0, 10) + '.json';

/** @returns {{ok:boolean, bytes?:number}} */
export function downloadExport(o = {}) {
  const now = o.now || new Date();
  const bytes = new TextEncoder().encode(buildExport({ ...o, now }));
  const r = requestSuspendBackupDownload(bytes, { filename: exportFileName(now), mime: 'application/json' });
  return r.ok ? { ok: true, bytes: bytes.length } : { ok: false };
}
