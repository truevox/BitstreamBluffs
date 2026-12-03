/**
 * In-run trick hint labels (pure, Phaser-free). UIScene draws the label; this decides the words.
 *
 * Keyboard names are derived from the control-layout key tables, so a remap there shows here. Gamepad and touch
 * labels are literals that mirror InputRouter's GP_TRICK_BINDINGS / GP_BINDINGS and TouchOverlay's TRICK_* clusters.
 * Classic keeps its original wording. Valley push hints for the Trick Deck are fixed strings: they must never name
 * the BSOD close-escape trick (see UIScene.onHint).
 */
import { hasOverrides, actionKeyLabel } from '../systems/KeyBindings.js';
import { CONTROL_LAYOUTS, TRICK_KEYS_RIGHT, TRICK_KEYS_LEFT, normalizeControlLayout } from '../systems/ControlLayouts.js';

const CLASSIC_HINTS = {
  keyboard: { push: 'W  PUSH', hop: 'SPACE  HOP', flip: 'IN AIR  HOLD A / D  FLIP', tuck: 'A+D  TUCK', boost: 'CLEAN LANDING = SPEED BOOST' },
  touch: { push: 'TAP PUSH', hop: 'TAP HOP', flip: 'IN AIR  HOLD TILT  FLIP', tuck: 'HOLD TUCK', boost: 'CLEAN LANDING = SPEED BOOST' },
  gamepad: { push: 'RT  PUSH', hop: 'A  HOP', flip: 'IN AIR  HOLD STICK L / R  FLIP', tuck: 'LT  TUCK', boost: 'CLEAN LANDING = SPEED BOOST' },
};

const KEY_GLYPH = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
/** Short on-screen name for a KeyboardEvent.code: arrows as glyphs, KeyW as W. */
const keyName = (code) => KEY_GLYPH[code] || code.replace(/^Key/, '');
/** First key code bound to `action` in a layout table (insertion order), or undefined. */
const keyOf = (table, action) => Object.keys(table).find((code) => table[code] === action);

const trickKeyboard = (table) => {
  const up = keyName(keyOf(table, 'tiltForward'));
  const down = keyName(keyOf(table, 'tiltBack'));
  const tuck = keyName(keyOf(table, 'tuck'));
  return {
    hop: 'SPACE  HOP',
    flip: `IN AIR  ${up} / ${down}  FLIP`,
    tuck: `${tuck}  TUCK`,
    boost: 'CLEAN LANDING = SPEED BOOST',
  };
};

const TRICK_GAMEPAD_HINTS = {
  hop: 'A  HOP',
  flip: 'IN AIR  R STICK ↑ / ↓  FLIP',
  tuck: 'L STICK RIGHT  TUCK',
  boost: 'CLEAN LANDING = SPEED BOOST',
};

const TRICK_TOUCH_HINTS = {
  hop: 'TAP HOP',
  flip: 'IN AIR  HOLD TILT  FLIP',
  tuck: 'HOLD TUCK',
  boost: 'CLEAN LANDING = SPEED BOOST',
};

const TABLES = Object.freeze({
  [CONTROL_LAYOUTS.CLASSIC]: CLASSIC_HINTS,
  [CONTROL_LAYOUTS.TRICKS_RIGHT]: {
    keyboard: trickKeyboard(TRICK_KEYS_RIGHT),
    touch: TRICK_TOUCH_HINTS,
    gamepad: TRICK_GAMEPAD_HINTS,
  },
  [CONTROL_LAYOUTS.TRICKS_LEFT]: {
    keyboard: trickKeyboard(TRICK_KEYS_LEFT),
    touch: TRICK_TOUCH_HINTS,
    gamepad: TRICK_GAMEPAD_HINTS,
  },
});

/** Valley-recovery push hint for swapped controls. Fixed text: the Trick Deck never teaches the BSOD escape. */
const VALLEY_KEYBOARD = Object.freeze({
  [CONTROL_LAYOUTS.TRICKS_LEFT]: 'STALLED? HOP + UP SAIL',
  [CONTROL_LAYOUTS.TRICKS_RIGHT]: 'STALLED? HOP + W SAIL',
});
const VALLEY_OTHER = 'STALLED? HOP + SAIL';

/**
 * Label for a trick hint. `id` is a HintScheduler id (push, hop, flip, tuck, boost), `mode` is keyboard, gamepad or
 * touch, `layout` is a control layout (unknown or missing values fall back to the Trick Deck default).
 * Returns '' when there is no label.
 */
export function hintLabel(id, mode, layout, keyBindings) {
  const lay = normalizeControlLayout(layout);
  if (mode === 'keyboard' && hasOverrides(keyBindings, lay)) {
    // Player remaps (Settings > KEYBOARD REMAP): name the keys they actually set.
    const k = (a) => actionKeyLabel(lay, keyBindings, a);
    if (id === 'hop') return `${k('hop')}  HOP`;
    if (id === 'push' && lay === CONTROL_LAYOUTS.CLASSIC) return `${k('push')}  PUSH`;
    if (id === 'push') return `STALLED? HOP + ${k('parachute')} SAIL`;
    if (id === 'flip') return lay === CONTROL_LAYOUTS.CLASSIC ? `IN AIR  HOLD ${k('tiltBack')} / ${k('tiltForward')}  FLIP` : `IN AIR  ${k('tiltForward')} / ${k('tiltBack')}  FLIP`;
    if (id === 'tuck') return lay === CONTROL_LAYOUTS.CLASSIC ? `${k('tiltBack')}+${k('tiltForward')}  TUCK` : `${k('tuck')}  TUCK`;
  }
  if (id === 'push' && lay !== CONTROL_LAYOUTS.CLASSIC) {
    return mode === 'keyboard' ? VALLEY_KEYBOARD[lay] : VALLEY_OTHER;
  }
  const table = TABLES[lay][mode];
  return (table && table[id]) || '';
}
