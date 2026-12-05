// P3 (#635): copy for the Pause RESTART / QUIT confirm. Strings obey the player-language rules (pixel-font glyphs only,
// ALL CAPS, no em dash / bullet / ellipsis), fit their boxes, and the Official Daily wording is stronger.
import { describe, expect, test } from '@jest/globals';
import { pauseConfirmCopy, PAUSE_CONFIRM_HINT, PAUSE_HINT, PAUSE_HINT_COMPACT } from '../../src/ui/PauseConfirm.js';
import { pauseLayout, compactPauseLayout, confirmLayout } from '../../src/ui/PauseLayout.js';
import { hintRow } from '../../src/ui/HintGrammar.js';
import { hasGlyph, measureText, wrapText } from '../../src/ui/PixelFont.js';

const cases = [];
for (const kind of ['restart', 'quit']) for (const mode of ['normal', 'daily', 'practice']) cases.push({ kind, mode });
const copyOf = ({ kind, mode }) => pauseConfirmCopy({ kind, official: mode === 'daily', practice: mode === 'practice' });
const strings = (c) => [c.title, c.body, c.confirmLabel, c.cancelLabel];

describe('pauseConfirmCopy', () => {
  test.each(cases)('player language rules hold %j', (c) => {
    for (const s of strings(copyOf(c))) {
      expect(s).toBe(s.toUpperCase());
      for (const ch of s) expect(hasGlyph(ch)).toBe(true);
      expect(s).not.toMatch(/[—•…‘’“”×]/);
    }
  });
  test.each(cases)('fits the dialog boxes %j', (c) => {
    const P = pauseLayout({});
    const D = confirmLayout({ panelW: P.panel.w, panelH: P.panel.h });
    const t = copyOf(c);
    expect(measureText(t.title)).toBeLessThanOrEqual(D.title.w);
    expect(wrapText(t.body, D.body.w, D.bodyLines).split('\n').length).toBeLessThanOrEqual(D.bodyLines);
    // wrapText ellipsizes silently when it runs out of lines: nothing may be cut
    expect(wrapText(t.body, D.body.w, D.bodyLines).replace(/\n/g, ' ')).toBe(t.body);
    for (const [i, label] of [t.confirmLabel, t.cancelLabel].entries()) expect(measureText(label)).toBeLessThanOrEqual(D.buttons[i].w - 8);
  });
  test.each(cases)('fits the compact (phone) dialog boxes %j', (c) => {
    const P = compactPauseLayout({});
    const D = confirmLayout({ panelW: P.panel.w, panelH: P.panel.h, compact: true });
    const t = copyOf(c);
    expect(measureText(t.title)).toBeLessThanOrEqual(D.title.w);
    expect(wrapText(t.body, D.body.w, D.bodyLines).replace(/\n/g, ' ')).toBe(t.body);
    for (const [i, label] of [t.confirmLabel, t.cancelLabel].entries()) expect(measureText(label)).toBeLessThanOrEqual(D.buttons[i].w - 8);
  });
  test('the safe choice is CANCEL and the confirm names the action', () => {
    expect(copyOf({ kind: 'restart', mode: 'normal' }).cancelLabel).toBe('CANCEL');
    expect(copyOf({ kind: 'restart', mode: 'normal' }).confirmLabel).toBe('RESTART');
    expect(copyOf({ kind: 'quit', mode: 'normal' }).confirmLabel).toBe('QUIT');
  });
  test('an Official Daily says the attempt is lost and uses the destructive colour', () => {
    for (const kind of ['restart', 'quit']) {
      const d = copyOf({ kind, mode: 'daily' });
      const n = copyOf({ kind, mode: 'normal' });
      expect(d.body).toMatch(/OFFICIAL DAILY/);
      expect(d.body).toMatch(/LOSES THIS ATTEMPT/);
      expect(d.confirmColor).toBe('danger');
      expect(n.confirmColor).not.toBe('danger');
      expect(d.body).not.toBe(n.body);
    }
  });
  test('official wins over practice (a practice run is never an official daily, but be safe)', () => {
    expect(pauseConfirmCopy({ kind: 'quit', official: true, practice: true }).body).toMatch(/OFFICIAL DAILY/);
  });
  test('unknown kind falls back to quit wording rather than throwing', () => {
    expect(() => pauseConfirmCopy({ kind: 'x' })).not.toThrow();
  });
});

describe('hints', () => {
  test('use the KEY / PAD ACTION grammar and only drawable glyphs', () => {
    expect(PAUSE_CONFIRM_HINT).toBe(hintRow([{ keys: ['ESC', 'B'], label: 'CANCEL' }, { keys: ['←→'], label: 'CHOOSE' }, { keys: ['ENTER', 'SPACE', 'A'], label: 'CONFIRM' }]));
    expect(PAUSE_HINT).toMatch(/^ESC \/ B RESUME/);
    expect(PAUSE_HINT_COMPACT).toMatch(/^TAP /); // phones get a touch hint, not key names
    expect(PAUSE_HINT_COMPACT).not.toMatch(/ESC|ENTER/);
    for (const h of [PAUSE_CONFIRM_HINT, PAUSE_HINT, PAUSE_HINT_COMPACT]) for (const ch of h) expect(hasGlyph(ch)).toBe(true);
    expect(measureText(PAUSE_CONFIRM_HINT)).toBeLessThanOrEqual(420);
  });
});
