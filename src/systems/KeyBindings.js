/**
 * Keyboard remapping for the core run actions. PURE (no Phaser, no DOM).
 *
 * Where it sits: InputRouter turns a KeyboardEvent.code into a VirtualPad button name (the "key -> action" layer);
 * the run then reads the pad, and ghost tapes / replays record the pad (GhostTape.encodePad packs the normalized
 * pad booleans, never key codes). So changing which key sets which pad button is NON-CAUSAL: the simulation only
 * ever sees the same pad state it always saw. ControlLayouts already works exactly this way for TRICKS LEFT/RIGHT.
 *
 * Model: a control layout has a default table (code -> action). The player's overrides are
 * `{ [layout]: { [action]: code | null } }` (null = unbound). `effectiveBindings` applies them.
 * Menu navigation never uses this table; only the in-run binding does (InputRouter._binding).
 */
import { CONTROL_LAYOUTS, TRICK_KEYS_RIGHT, TRICK_KEYS_LEFT, normalizeControlLayout } from './ControlLayouts.js';

/** Codes that can never be bound: they carry menu / pause / browser meaning. */
const RESERVED = new Set(['Escape', 'Enter', 'NumpadEnter', 'Backspace', 'Tab', 'ContextMenu', 'CapsLock', 'NumLock', 'ScrollLock', 'PrintScreen', 'Pause']);
const RESERVED_PREFIX = /^(Control|Alt|Meta|OS|Fn|F\d{1,2}$)/;

/** @param {any} code @returns {boolean} true when the code may be bound to a run action. */
export function isBindableCode(code) {
  return typeof code === 'string' && code.length > 0 && code.length <= 24 && /^[A-Za-z0-9]+$/.test(code)
    && !RESERVED.has(code) && !RESERVED_PREFIX.test(code);
}

/** Classic table: the legacy keyboard map (InputRouter KEYMAP pads for the gameplay keys). */
const CLASSIC_KEYS = Object.freeze({
  KeyW: 'push', KeyA: 'tiltBack', KeyD: 'tiltForward', KeyS: 'brake',
  ArrowLeft: 'heliLeft', ArrowRight: 'heliRight', ArrowUp: 'airBrake', ArrowDown: 'parachute',
});
const COMMON_KEYS = Object.freeze({ Space: 'hop', ShiftLeft: 'reset', ShiftRight: 'reset' });

/** Player-facing action names (HOW TO PLAY uses the same words). */
export const ACTION_LABELS = Object.freeze({
  hop: 'HOP', reset: 'RESET', tiltForward: 'TILT FWD', tiltBack: 'TILT BACK', heliRight: 'HELI SPIN', heliLeft: 'HELI LEFT',
  corkscrew: 'CORKSCREW', parachute: 'CHUTE', airBrake: 'AIR/GND BRAKE', divebomb: 'DIVEBOMB', tuck: 'TUCK',
  push: 'PUSH', brake: 'BRAKE',
});

/** Remappable actions per layout, in list order. */
const ACTIONS = Object.freeze({
  [CONTROL_LAYOUTS.TRICKS_RIGHT]: ['hop', 'tiltForward', 'tiltBack', 'heliRight', 'corkscrew', 'parachute', 'airBrake', 'divebomb', 'tuck', 'reset'],
  [CONTROL_LAYOUTS.TRICKS_LEFT]: ['hop', 'tiltForward', 'tiltBack', 'heliRight', 'corkscrew', 'parachute', 'airBrake', 'divebomb', 'tuck', 'reset'],
  [CONTROL_LAYOUTS.CLASSIC]: ['hop', 'push', 'tiltBack', 'tiltForward', 'brake', 'heliLeft', 'heliRight', 'airBrake', 'parachute', 'reset'],
});

/** Extra INPUT_ACTION names (and the confirm latch) that ride along with an action, as in InputRouter KEYMAP. */
const EXTRAS = Object.freeze({
  hop: { actions: ['hop', 'confirm'], confirm: true },
  reset: { actions: ['reset'] },
  airBrake: { actions: ['airBrake'] },
  parachute: { actions: ['parachute'] },
});
/** @returns {{actions:string[], confirm?:boolean}} */
export const actionExtras = (action) => EXTRAS[action] || { actions: [] };

/** @param {string} layout @returns {string[]} action ids in list order */
export function layoutActions(layout) {
  return ACTIONS[normalizeControlLayout(layout)].slice();
}

/** @param {string} layout @returns {Object<string,string>} default code -> action */
export function defaultTable(layout) {
  const l = normalizeControlLayout(layout);
  const keys = l === CONTROL_LAYOUTS.TRICKS_RIGHT ? TRICK_KEYS_RIGHT : l === CONTROL_LAYOUTS.TRICKS_LEFT ? TRICK_KEYS_LEFT : CLASSIC_KEYS;
  return { ...keys, ...COMMON_KEYS };
}

/** Codes a layout binds by default (these go dead when their action is moved). */
export const defaultCodes = (layout) => Object.keys(defaultTable(layout));

/** @param {any} kb @param {string} layout @returns {Object<string,string|null>} */
const overridesFor = (kb, layout) => {
  const o = kb && typeof kb === 'object' ? kb[normalizeControlLayout(layout)] : null;
  return o && typeof o === 'object' ? o : {};
};

/** @returns {boolean} true when the layout has any override. */
export function hasOverrides(kb, layout) {
  return Object.keys(overridesFor(kb, layout)).length > 0;
}

/**
 * The live code -> action table for a layout.
 * @param {string} layout
 * @param {any} kb settings.keyBindings
 * @returns {Map<string,string>}
 */
export function effectiveBindings(layout, kb) {
  const l = normalizeControlLayout(layout);
  const map = new Map(Object.entries(defaultTable(l)));
  const valid = new Set(ACTIONS[l]);
  const ov = overridesFor(kb, l);
  for (const action of ACTIONS[l]) {
    if (!Object.prototype.hasOwnProperty.call(ov, action) || !valid.has(action)) continue;
    for (const [code, a] of [...map]) if (a === action) map.delete(code);
  }
  for (const action of ACTIONS[l]) {
    const code = ov[action];
    if (!Object.prototype.hasOwnProperty.call(ov, action) || code === null) continue;
    if (isBindableCode(code)) map.set(code, action);
  }
  return map;
}

/** @returns {string[]} the codes currently bound to `action` (default order, then override). */
export function codesFor(layout, kb, action) {
  const out = [];
  for (const [code, a] of effectiveBindings(layout, kb)) if (a === action) out.push(code);
  return out;
}

/**
 * Resolve a physical key for InputRouter while a run is active.
 * @param {string} layout
 * @param {any} kb settings.keyBindings
 * @param {string} code KeyboardEvent.code
 * @param {{pad?:string|null, actions:string[], confirm?:boolean}|undefined} old the legacy KEYMAP entry for the code
 * @returns {{pad:string|null, actions:string[], confirm?:boolean}|undefined} undefined = no binding at all
 */
export function resolveRunBinding(layout, kb, code, old) {
  const eff = effectiveBindings(layout, kb);
  const action = eff.get(code);
  if (action !== undefined) {
    const ex = actionExtras(action);
    const def = defaultTable(layout)[code] === action; // unchanged default key keeps every legacy side effect
    if (def && old) return { ...old, pad: action };
    return { pad: action, actions: ex.actions.slice(), ...(ex.confirm && def ? { confirm: true } : {}) };
  }
  // A default key whose action was moved away goes dead in the run but keeps its menu meaning.
  if (old && Object.prototype.hasOwnProperty.call(defaultTable(layout), code)) return { ...old, pad: null };
  return old;
}

/**
 * Plan a rebind. Pure: returns the next overrides (a fresh object) or a conflict to resolve.
 * @param {string} layout
 * @param {any} kb settings.keyBindings
 * @param {string} action
 * @param {string} code
 * @param {'swap'|'cancel'|null} [resolve] how to settle a conflict; null = report it
 * @returns {{ok:true, next:Object, swapped?:string}|{ok:false, reason:'reserved'|'unknown-action'|'conflict'|'cancelled'|'same', conflict?:string}}
 */
export function planRebind(layout, kb, action, code, resolve = null) {
  const l = normalizeControlLayout(layout);
  if (!ACTIONS[l].includes(action)) return { ok: false, reason: 'unknown-action' };
  if (!isBindableCode(code)) return { ok: false, reason: 'reserved' };
  const eff = effectiveBindings(l, kb);
  const occupant = eff.get(code);
  if (occupant === action) return { ok: false, reason: 'same' };
  const next = cloneBindings(kb);
  const ov = (next[l] = { ...(next[l] || {}) });
  if (occupant !== undefined) {
    if (resolve === null) return { ok: false, reason: 'conflict', conflict: occupant };
    if (resolve === 'cancel') return { ok: false, reason: 'cancelled', conflict: occupant };
    // swap: the other action takes this action's current key (or goes unbound)
    const mine = codesFor(l, kb, action)[0];
    ov[occupant] = mine !== undefined ? mine : null;
  }
  ov[action] = code;
  return { ok: true, next: tidy(next, l), ...(occupant !== undefined ? { swapped: occupant } : {}) };
}

/** Drop one action's override. @returns {Object} next overrides */
export function resetAction(layout, kb, action) {
  const l = normalizeControlLayout(layout);
  const next = cloneBindings(kb);
  if (next[l]) delete next[l][action];
  return tidy(settle(next, l), l);
}

/** Drop every override for a layout. @returns {Object} next overrides */
export function resetLayout(layout, kb) {
  const l = normalizeControlLayout(layout);
  const next = cloneBindings(kb);
  delete next[l];
  return next;
}

/**
 * Make an override set consistent: no physical key may be claimed by two actions. When two claim one key the one
 * holding an override loses it (it falls back to its default), repeated until stable.
 */
function settle(next, l) {
  const ov = next[l];
  if (!ov) return next;
  const dt = defaultTable(l);
  for (let guard = 0; guard < 24; guard++) {
    const owners = new Map(); // code -> [actions]
    const claim = (code, action) => { if (!owners.has(code)) owners.set(code, []); owners.get(code).push(action); };
    for (const action of ACTIONS[l]) {
      if (Object.prototype.hasOwnProperty.call(ov, action)) { if (ov[action] !== null) claim(ov[action], action); }
      else for (const [code, a] of Object.entries(dt)) if (a === action) claim(code, action);
    }
    const clash = [...owners.values()].find((list) => list.length > 1);
    if (!clash) break;
    const loser = clash.find((a) => Object.prototype.hasOwnProperty.call(ov, a));
    if (!loser) break;
    delete ov[loser];
  }
  return next;
}

function tidy(next, l) {
  if (next[l] && Object.keys(next[l]).length === 0) delete next[l];
  return next;
}

function cloneBindings(kb) {
  const out = {};
  if (kb && typeof kb === 'object') {
    for (const [l, ov] of Object.entries(kb)) if (ov && typeof ov === 'object') out[l] = { ...ov };
  }
  return out;
}

/** Validate a saved blob: known layouts and actions, bindable codes, no code claimed twice. */
export function sanitizeKeyBindings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const l of Object.values(CONTROL_LAYOUTS)) {
    const ov = raw[l];
    if (!ov || typeof ov !== 'object') continue;
    const clean = {};
    const used = new Set();
    for (const action of ACTIONS[l]) {
      if (!Object.prototype.hasOwnProperty.call(ov, action)) continue;
      const code = ov[action];
      if (code === null) { clean[action] = null; continue; }
      if (!isBindableCode(code) || used.has(code)) continue;
      used.add(code);
      clean[action] = code;
    }
    if (Object.keys(clean).length) out[l] = clean;
    settle(out, l);
    if (out[l] && !Object.keys(out[l]).length) delete out[l];
  }
  return out;
}

/** @returns {string} a short ASCII-only name for a KeyboardEvent.code, as a keycap shows it. */
export function keyLabel(code) {
  if (code === null || code === undefined) return 'NONE';
  const c = String(code);
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit\d$/.test(c)) return c.slice(5);
  const named = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'SPACE',
    ShiftLeft: 'L SHIFT', ShiftRight: 'R SHIFT', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/',
    Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`',
    Insert: 'INS', Delete: 'DEL', PageUp: 'PG UP', PageDown: 'PG DN', Home: 'HOME', End: 'END',
  };
  if (named[c]) return named[c];
  const num = /^Numpad(.+)$/.exec(c);
  if (num) return 'NUM ' + ({ Add: '+', Subtract: '-', Multiply: '*', Divide: '/', Decimal: '.' }[num[1]] || num[1].toUpperCase());
  return c.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
}

/**
 * HOW TO PLAY / hint label for an action's keys: "SHIFT" for the default reset pair, otherwise the first key.
 * @returns {string}
 */
export function actionKeyLabel(layout, kb, action) {
  const codes = codesFor(layout, kb, action);
  if (!codes.length) return 'NONE';
  if (codes.length === 2 && codes.every((c) => /^Shift/.test(c))) return 'SHIFT';
  return keyLabel(codes[0]);
}
