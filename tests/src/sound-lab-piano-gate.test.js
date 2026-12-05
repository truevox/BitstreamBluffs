import { describe, expect, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIANO_REVIEW_IN_BUILD } from '../../src/ui/SoundLabView.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('Music Lab PIANO button only where /music-review is served', () => {
  test('is off outside a Vite dev build (jest has no import.meta.env.DEV)', () => {
    expect(PIANO_REVIEW_IN_BUILD).toBe(false);
  });

  test('the button is created only behind the gate', () => {
    const text = readFileSync(path.join(ROOT, 'src/ui/SoundLabView.js'), 'utf8');
    expect(text).toMatch(/this\.pianoButton=PIANO_REVIEW_IN_BUILD\?new Button\(/);
  });

  test('vite config still strips music-review from production output', () => {
    const text = readFileSync(path.join(ROOT, 'vite.config.js'), 'utf8');
    expect(text).toMatch(/'music-review'/);
  });
});
