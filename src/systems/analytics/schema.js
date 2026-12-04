/**
 * Fixed analytics event schema + whitelist validator. NO imports, no Phaser.
 * Anything not listed here is dropped: no seeds, run IDs, initials, ghost codes, free text, raw error messages.
 */
const BIOME = /^[a-z0-9_-]{1,32}$/;
const MODES = new Set(['normal', 'daily', 'gym', 'practice', 'takeover']);
const CAUSES = new Set(['hazard', 'terrain', 'badLanding', 'chasm', 'quit', 'other']);
const DIST = ['0-100', '100-250', '250-500', '500-1000', '1000-2000', '2000+'];
const DUR = ['0-30', '30-60', '60-120', '120-300', '300+'];

/** @type {Record<string, Record<string, function(*):boolean>>} event -> prop -> validator. Every listed prop is required. */
export const SCHEMA = Object.freeze({
  run_start: { biome: (v) => typeof v === 'string' && BIOME.test(v), mode: (v) => MODES.has(v) },
  run_end: {
    distance_bucket: (v) => DIST.includes(v), cause: (v) => CAUSES.has(v),
    biome: (v) => typeof v === 'string' && BIOME.test(v), duration_bucket: (v) => DUR.includes(v),
  },
  first_run_complete: {},
  settings_changed: { key: (v) => typeof v === 'string' && /^[a-zA-Z0-9]{1,32}$/.test(v) },
  error: { hash: (v) => typeof v === 'string' && /^[0-9a-f]{8}$/.test(v) },
});

export const EVENT_NAMES = Object.freeze(Object.keys(SCHEMA));

/** @returns {Object<string,*>|null} only the schema's props for a known event whose required props all validate, else null */
export function validateEvent(name, props) {
  if (typeof name !== 'string' || !Object.hasOwn(SCHEMA, name)) return null;
  const spec = SCHEMA[name];
  const out = {};
  for (const k of Object.keys(spec)) {
    const v = props && typeof props === 'object' ? props[k] : undefined;
    if (!spec[k](v)) return null;
    out[k] = v;
  }
  return out;
}

const bucket = (n, edges, labels) => {
  const x = Number.isFinite(n) && n > 0 ? n : 0;
  for (let i = 0; i < edges.length; i++) if (x < edges[i]) return labels[i];
  return labels[labels.length - 1];
};
export const distanceBucket = (m) => bucket(m, [100, 250, 500, 1000, 2000], DIST);
export const durationBucket = (ms) => bucket((Number(ms) || 0) / 1000, [30, 60, 120, 300], DUR);

/** Short non-reversible hash (FNV-1a, 8 hex) of a message plus its top stack frame; the raw text never leaves the device. */
export function errorHash(err) {
  let msg = 'unknown';
  let frame = '';
  try {
    if (typeof err === 'string') msg = err;
    else if (err && typeof err === 'object') {
      msg = String(err.message ?? err.name ?? 'unknown');
      const lines = String(err.stack || '').split('\n');
      frame = (lines.find((l) => /^\s*at /.test(l)) || lines[1] || '').replace(/https?:\/\/[^/\s)]+/g, '');
    }
  } catch { /* hash what we have */ }
  const s = `${msg.slice(0, 200)}|${frame.slice(0, 200)}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
