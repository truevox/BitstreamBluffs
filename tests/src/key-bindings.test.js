import { effectiveBindings, planRebind, resetAction, resetLayout, resolveRunBinding, sanitizeKeyBindings, keyLabel, actionKeyLabel, layoutActions, isBindableCode, codesFor, defaultTable } from '../../src/systems/KeyBindings.js';
import { layoutButton } from '../../src/systems/ControlLayouts.js';

const L = 'tricksRight';
describe('KeyBindings', () => {
  test('with no overrides the table equals the layout table plus hop/reset', () => {
    const eff = effectiveBindings(L, {});
    for (const code of ['ArrowUp', 'ArrowLeft', 'KeyW', 'KeyD']) expect(eff.get(code)).toBe(layoutButton(L, code));
    expect(eff.get('Space')).toBe('hop');
    expect(eff.get('ShiftRight')).toBe('reset');
  });
  test('every layout lists ten actions with a default key each', () => {
    for (const l of ['tricksRight', 'tricksLeft', 'classic']) {
      const acts = layoutActions(l);
      expect(acts).toHaveLength(10);
      const bound = new Set(Object.values(defaultTable(l)));
      for (const a of acts) expect(bound.has(a)).toBe(true);
    }
  });
  test('rebinding to a free key moves the action and kills the old key', () => {
    const r = planRebind(L, {}, 'tuck', 'KeyK');
    expect(r.ok).toBe(true);
    const eff = effectiveBindings(L, r.next);
    expect(eff.get('KeyK')).toBe('tuck');
    expect(eff.has('KeyD')).toBe(false);
    // the dead default key keeps its menu meaning but sets no pad button in a run
    const old = { pad: 'tiltForward', actions: ['right'] };
    expect(resolveRunBinding(L, r.next, 'KeyD', old)).toEqual({ pad: null, actions: ['right'] });
    expect(resolveRunBinding(L, r.next, 'KeyK', undefined)).toMatchObject({ pad: 'tuck' });
  });
  test('conflict is reported, cancel leaves things alone, swap exchanges keys', () => {
    expect(planRebind(L, {}, 'tuck', 'KeyA')).toEqual({ ok: false, reason: 'conflict', conflict: 'airBrake' });
    expect(planRebind(L, {}, 'tuck', 'KeyA', 'cancel').ok).toBe(false);
    const r = planRebind(L, {}, 'tuck', 'KeyA', 'swap');
    expect(r.ok).toBe(true);
    expect(r.swapped).toBe('airBrake');
    const eff = effectiveBindings(L, r.next);
    expect(eff.get('KeyA')).toBe('tuck');
    expect(eff.get('KeyD')).toBe('airBrake');
    // no key is claimed twice
    expect(new Set(eff.keys()).size).toBe(eff.size);
  });
  test('reserved keys and unknown actions are refused', () => {
    for (const c of ['Escape', 'Enter', 'Backspace', 'Tab', 'ControlLeft', 'F5', 'MetaLeft', '']) expect(isBindableCode(c)).toBe(false);
    expect(planRebind(L, {}, 'tuck', 'Escape')).toMatchObject({ ok: false, reason: 'reserved' });
    expect(planRebind(L, {}, 'push', 'KeyK')).toMatchObject({ ok: false, reason: 'unknown-action' });
    expect(planRebind(L, {}, 'tuck', 'KeyD')).toMatchObject({ ok: false, reason: 'same' });
  });
  test('reset one action and reset all', () => {
    let kb = planRebind(L, {}, 'tuck', 'KeyK').next;
    kb = planRebind(L, kb, 'hop', 'KeyJ').next;
    const one = resetAction(L, kb, 'tuck');
    expect(one[L]).toEqual({ hop: 'KeyJ' });
    expect(resetLayout(L, kb)).toEqual({});
  });
  test('resetting an action whose default key was taken by another override stays consistent', () => {
    let kb = planRebind(L, {}, 'tuck', 'KeyA').next; // swap not requested -> this is a conflict, so do it as a swap
    kb = planRebind(L, {}, 'tuck', 'KeyA', 'swap').next; // tuck=KeyA, airBrake=KeyD
    const back = resetAction(L, kb, 'tuck');
    const eff = effectiveBindings(L, back);
    expect(new Set(eff.keys()).size).toBe(eff.size);
    expect(new Set(eff.values()).size).toBeGreaterThanOrEqual(9);
    for (const a of layoutActions(L)) expect(codesFor(L, back, a).length).toBeGreaterThan(0);
  });
  test('swap with an unbound source key leaves the other action unbound, never duplicated', () => {
    let kb = planRebind(L, {}, 'tuck', 'KeyK').next; // tuck KeyK
    const r = planRebind(L, kb, 'hop', 'KeyK', 'swap');
    expect(r.ok).toBe(true);
    const eff = effectiveBindings(L, r.next);
    expect(eff.get('KeyK')).toBe('hop');
    expect(eff.get('Space')).toBe('tuck');
  });
  test('sanitize drops duplicates and clashes with defaults', () => {
    const out = sanitizeKeyBindings({ tricksRight: { tuck: 'KeyA', hop: 'KeyA', airBrake: 'KeyZ' } });
    const eff = effectiveBindings('tricksRight', out);
    expect(new Set(eff.keys()).size).toBe(eff.size);
    expect(new Set(eff.values()).size).toBeGreaterThanOrEqual(9);
  });
  test('labels are ASCII-or-supported glyphs', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('Digit3')).toBe('3');
    expect(keyLabel('ArrowLeft')).toBe('←');
    expect(keyLabel('Numpad5')).toBe('NUM 5');
    expect(keyLabel(null)).toBe('NONE');
    expect(actionKeyLabel(L, {}, 'reset')).toBe('SHIFT');
    expect(actionKeyLabel(L, planRebind(L, {}, 'tuck', 'KeyK').next, 'tuck')).toBe('K');
  });
});
