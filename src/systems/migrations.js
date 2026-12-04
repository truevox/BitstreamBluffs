/**
 * Save-data migration runner. Pure, synchronous, never throws.
 *
 * Players' saves MUST survive updates. When a persisted shape changes incompatibly:
 *  1. Bump the version constant that owns the shape (PROFILE_VERSION in Progression.js).
 *  2. Append ONE step to the matching list below: `{ from: N, to: N + 1, up(raw) { ...; return raw2; } }`.
 *     `up` receives a deep-cloned plain object at version N and must return an object that is valid for N + 1
 *     (the runner stamps `v: N + 1`). Keep every old step forever; steps chain (1 -> 2 -> 3).
 *  3. Add a golden fixture for the NEW version under tests/fixtures/save/ and never delete older fixtures
 *     (tests/src/golden-save.test.js fails when a fixture cannot reach the current version).
 * A missing step, a step that throws, or a step that returns a non-object yields `invalid`, so a half-written
 * migration can never silently erase a save: the caller quarantines the raw data and stays read-only.
 */

/**
 * @typedef {{from:number, to:number, up:(raw:Object)=>Object}} MigrationStep
 * @typedef {{status:'current'|'migrated'|'future'|'invalid', value:*}} MigrationResult
 */

/**
 * Profile migrations (bb.profile). Empty today: v1 is the current version.
 * @type {MigrationStep[]}
 */
export const PROFILE_MIGRATIONS = [];

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

/**
 * @param {*} raw parsed JSON (never mutated)
 * @param {MigrationStep[]} steps ordered list of steps
 * @param {number} currentVersion the version the running build understands
 * @returns {MigrationResult} `value` is the (migrated) object for current/migrated, else the untouched input
 */
export function migrate(raw, steps, currentVersion) {
  try {
    if (!isObj(raw)) return { status: 'invalid', value: raw };
    const v = raw.v;
    if (!Number.isInteger(v) || v < 1) return { status: 'invalid', value: raw };
    if (v > currentVersion) return { status: 'future', value: raw };
    if (v === currentVersion) return { status: 'current', value: raw };
    let cur = JSON.parse(JSON.stringify(raw));
    let at = v;
    while (at < currentVersion) {
      const step = (Array.isArray(steps) ? steps : []).find((s) => s && s.from === at && s.to === at + 1 && typeof s.up === 'function');
      if (!step) return { status: 'invalid', value: raw };
      const next = step.up(cur);
      if (!isObj(next)) return { status: 'invalid', value: raw };
      cur = { ...next, v: at + 1 };
      at += 1;
    }
    return { status: 'migrated', value: cur };
  } catch (e) {
    return { status: 'invalid', value: raw };
  }
}
