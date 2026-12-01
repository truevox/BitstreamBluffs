import { jest } from '@jest/globals';
import { GamepadTextEntryModel } from '../../src/ui/GamepadTextEntry.js';

function moveToKey(model, key) {
  const layout = model.getLayout();
  const row = layout.findIndex((keys) => keys.includes(key));
  if (row < 0) throw new Error(`Missing keyboard key: ${key}`);
  const column = layout[row].indexOf(key);
  let guard = 0;
  while (model.getSelection().row !== row && guard++ < layout.length + 2) {
    model.handleAction('down');
  }
  guard = 0;
  while (model.getSelection().column !== column && guard++ < 12) {
    model.handleAction('right');
  }
  expect(model.getSelectedKey()).toBe(key);
}

describe('GamepadTextEntryModel', () => {
  test('provides A-Z and 0-9 plus editing and submit keys', () => {
    const model = new GamepadTextEntryModel();
    const keys = model.getLayout().flat();
    expect(keys.slice(0, 36).join('')).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
    expect(keys).toEqual(expect.arrayContaining(['SPACE', 'BACKSPACE', 'CLEAR', 'DONE']));
    expect(model.getSelectedKey()).toBe('A');
  });

  test('d-pad navigation and confirm enter letters and digits', () => {
    const model = new GamepadTextEntryModel({ maxLength: 12 });
    model.handleAction('confirm'); // A
    model.handleAction('right');
    model.handleAction('confirm'); // B
    model.handleAction('down');
    model.handleAction('confirm'); // H
    moveToKey(model, '0');
    model.handleAction('confirm');
    expect(model.getValue()).toBe('ABH0');
  });

  test('enforces maxLength without corrupting the existing value', () => {
    const model = new GamepadTextEntryModel({ maxLength: 2 });
    model.handleAction('confirm'); // A
    model.handleAction('right');
    model.handleAction('confirm'); // B
    model.handleAction('right');
    model.handleAction('confirm'); // C is ignored at the limit
    expect(model.getValue()).toBe('AB');
  });

  test('supports space, backspace, clear, and bounded setValue', () => {
    const onChange = jest.fn();
    const model = new GamepadTextEntryModel({ value: 'CAT', maxLength: 4, onChange });
    moveToKey(model, 'SPACE');
    model.handleAction('confirm');
    expect(model.getValue()).toBe('CAT ');
    moveToKey(model, 'BACKSPACE');
    model.handleAction('confirm');
    expect(model.getValue()).toBe('CAT');
    moveToKey(model, 'CLEAR');
    model.handleAction('confirm');
    expect(model.getValue()).toBe('');
    model.setValue('TOOLONG');
    expect(model.getValue()).toBe('TOOL');
    expect(onChange).toHaveBeenCalledWith('TOOL');
  });

  test('DONE submits an unchanged default name and an empty random seed', () => {
    const submitDefault = jest.fn();
    const initials = new GamepadTextEntryModel({ value: 'AAA', maxLength: 3, onSubmit: submitDefault });
    moveToKey(initials, 'DONE');
    initials.handleAction('confirm');
    expect(submitDefault).toHaveBeenCalledWith('AAA');

    const submitEmpty = jest.fn();
    const seed = new GamepadTextEntryModel({ value: '', maxLength: 32, onSubmit: submitEmpty });
    moveToKey(seed, 'DONE');
    seed.handleAction('confirm');
    expect(submitEmpty).toHaveBeenCalledWith('');
  });

  test('RANDOM is optional and uses the supplied random-name callback', () => {
    const plain = new GamepadTextEntryModel();
    expect(plain.getLayout().flat()).not.toContain('RANDOM');

    const onChange = jest.fn();
    const random = new GamepadTextEntryModel({ maxLength: 12, onChange, onRandomName: () => 'SNOWCAT' });
    expect(random.getLayout().flat()).toContain('RANDOM');
    moveToKey(random, 'RANDOM');
    random.handleAction('confirm');
    expect(random.getValue()).toBe('SNOWCAT');
    expect(onChange).toHaveBeenCalledWith('SNOWCAT');
  });

  test('cancel is consumed without submitting and unknown actions are ignored', () => {
    const onCancel = jest.fn();
    const onSubmit = jest.fn();
    const model = new GamepadTextEntryModel({ onCancel, onSubmit });
    expect(model.handleAction('cancel')).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(model.handleAction('alt')).toBe(false);
  });

  test('selection remains valid after repeated edge navigation', () => {
    const model = new GamepadTextEntryModel({ onRandomName: () => 'RIDER' });
    const layout = model.getLayout();
    for (let i = 0; i < 100; i++) {
      model.handleAction(['up', 'down', 'left', 'right'][i % 4]);
      const { row, column } = model.getSelection();
      expect(row).toBeGreaterThanOrEqual(0);
      expect(row).toBeLessThan(layout.length);
      expect(column).toBeGreaterThanOrEqual(0);
      expect(column).toBeLessThan(layout[row].length);
    }
  });
});
