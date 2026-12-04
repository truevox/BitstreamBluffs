/**
 * One hint grammar for every text hint row (Title, Pause, Game Over, mod draft...):
 *   `KEY / PAD ACTION`, items separated by two spaces:  "ENTER / A CONFIRM  ESC / B BACK".
 * Pure string builder (no Phaser) so layouts and tests can use it. Keycap rows (ViewChrome Keycaps) draw the same
 * {keys,label} items graphically.
 */

/**
 * @param {Array<{keys:string|string[], label:string}|[string|string[], string]|null|false>} items
 * @returns {string}
 */
export function hintRow(items) {
  return items
    .filter(Boolean)
    .map((it) => {
      const keys = Array.isArray(it) ? it[0] : it.keys;
      const label = Array.isArray(it) ? it[1] : it.label;
      return `${[].concat(keys).join(' / ')} ${label}`;
    })
    .join('  ');
}

/** Device-neutral confirm-again prompt (never mouse-only wording). */
export const PRESS_AGAIN = 'PRESS AGAIN TO CONFIRM';
