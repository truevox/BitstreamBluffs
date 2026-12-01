import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import { GamepadTextEntryModel } from '../../src/ui/GamepadTextEntry.js';

const initialsSource = readFileSync(new URL('../../src/ui/InitialsEntry.js', import.meta.url), 'utf8');

describe('leaderboard initials shared text entry', () => {
  test('InitialsEntry delegates to GamepadTextEntry and retains the scene-facing API', () => {
    expect(initialsSource).toContain('new GamepadTextEntry');
    expect(initialsSource).toMatch(/maxLength\s*:\s*this\.slots/);
    for (const method of ['getValue', 'submit', 'handleAction', 'handleKey', 'destroy']) {
      expect(initialsSource).toMatch(new RegExp(`${method}\\s*\\(`));
    }
  });

  test('three-character default initials can be accepted without editing', () => {
    const submit = jest.fn();
    const entry = new GamepadTextEntryModel({ value: 'AAA', maxLength: 3, onSubmit: submit });
    const row = entry.getLayout().findIndex((keys) => keys.includes('DONE'));
    const col = entry.getLayout()[row].indexOf('DONE');
    for (let i = 0; i < row; i++) entry.handleAction('down');
    for (let i = 0; i < col; i++) entry.handleAction('right');
    entry.handleAction('confirm');
    expect(submit).toHaveBeenCalledWith('AAA');
  });
});
