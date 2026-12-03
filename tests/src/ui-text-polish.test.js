// #635 P8: glyph normaliser, hint grammar and player-facing savestate text.
import { jest } from '@jest/globals';
import { normalizeGlyphs, hasGlyph, measureText } from '../../src/ui/PixelFont.js';
import { hintRow, PRESS_AGAIN } from '../../src/ui/HintGrammar.js';
import { SUSPEND_UNAVAILABLE_TEXT, suspendUnavailableText, suspendFailureText } from '../../src/systems/savestate/suspendText.js';
import fs from 'fs';

describe('normalizeGlyphs', () => {
  test('maps typographic characters to supported glyphs', () => {
    expect(normalizeGlyphs('A — B')).toBe('A - B');
    expect(normalizeGlyphs('• ITEM')).toBe('* ITEM');
    expect(normalizeGlyphs('WAIT…')).toBe('WAIT..');
    expect(normalizeGlyphs('“HI” ‘X’')).toBe('"HI" \'X\'');
    expect(normalizeGlyphs('2×3')).toBe('2x3');
  });
  test('leaves supported text (ASCII, arrows) untouched and always yields drawable output', () => {
    expect(normalizeGlyphs('ENTER / A CONFIRM ↑↓ ✓')).toBe('ENTER / A CONFIRM ↑↓ ✓');
    for (const ch of normalizeGlyphs('—•…“”×−')) expect(hasGlyph(ch)).toBe(true);
  });
});

describe('hintRow', () => {
  test('KEY / PAD ACTION with two-space separators', () => {
    expect(hintRow([{ keys: ['ENTER', 'A'], label: 'CONFIRM' }, { keys: ['ESC', 'B'], label: 'BACK' }])).toBe('ENTER / A CONFIRM  ESC / B BACK');
    expect(hintRow([['SPACE', 'GO'], null, { keys: '1', label: 'PICK' }])).toBe('SPACE GO  1 PICK');
  });
  test('confirm-again prompt is device neutral', () => {
    expect(PRESS_AGAIN).not.toMatch(/CLICK|MOUSE/);
  });
});

describe('suspend text', () => {
  const codes = [...fs.readFileSync(new URL('../../src/systems/savestate/pausedCandidate.js', import.meta.url), 'utf8')
    .matchAll(/return\s*'([a-z-]+)'/g)].map((m) => m[1]);
  test('every pause reason code has player text that fits the notice box', () => {
    expect(codes.length).toBeGreaterThan(10);
    for (const c of codes) {
      expect(SUSPEND_UNAVAILABLE_TEXT[c]).toBeTruthy();
      expect(measureText(SUSPEND_UNAVAILABLE_TEXT[c])).toBeLessThanOrEqual(214);
    }
    expect(suspendUnavailableText('nope')).toMatch(/SUSPEND/);
  });
  test('failure text never leaks the raw code and fits the title hint line', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    for (const a of ['suspend', 'resume', 'backup']) {
      for (const code of ['weird-internal-code', 'resume-active-other-tab', 'storage-unavailable', 'empty']) {
        const t = suspendFailureText(code, a);
        expect(t).not.toMatch(/weird|internal/i);
        expect(measureText(t)).toBeLessThanOrEqual(470);
      }
    }
    warn.mockRestore();
  });
});
