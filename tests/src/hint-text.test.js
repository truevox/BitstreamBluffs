import { hintLabel } from '../../src/ui/HintText.js';
import { HINT_DEFS } from '../../src/systems/HintScheduler.js';

const MODES = ['keyboard', 'gamepad', 'touch'];

describe('hintLabel: classic layout keeps its original wording', () => {
  test.each([
    ['keyboard', 'flip', 'IN AIR  HOLD A / D  FLIP'],
    ['keyboard', 'tuck', 'A+D  TUCK'],
    ['keyboard', 'hop', 'SPACE  HOP'],
    ['keyboard', 'push', 'W  PUSH'],
    ['gamepad', 'flip', 'IN AIR  HOLD STICK L / R  FLIP'],
    ['gamepad', 'tuck', 'LT  TUCK'],
    ['gamepad', 'hop', 'A  HOP'],
    ['gamepad', 'push', 'RT  PUSH'],
    ['touch', 'flip', 'IN AIR  HOLD TILT  FLIP'],
    ['touch', 'tuck', 'HOLD TUCK'],
    ['touch', 'hop', 'TAP HOP'],
    ['touch', 'push', 'TAP PUSH'],
  ])('%s %s', (mode, id, label) => {
    expect(hintLabel(id, mode, 'classic')).toBe(label);
  });
});

describe('hintLabel: Trick Deck right layout (default)', () => {
  test.each([
    ['keyboard', 'flip', 'IN AIR  ↑ / ↓  FLIP'],
    ['keyboard', 'tuck', 'D  TUCK'],
    ['keyboard', 'hop', 'SPACE  HOP'],
    ['gamepad', 'flip', 'IN AIR  R STICK ↑ / ↓  FLIP'],
    ['gamepad', 'tuck', 'L STICK RIGHT  TUCK'],
    ['gamepad', 'hop', 'A  HOP'],
    ['touch', 'flip', 'IN AIR  HOLD TILT  FLIP'],
    ['touch', 'tuck', 'HOLD TUCK'],
    ['touch', 'hop', 'TAP HOP'],
  ])('%s %s', (mode, id, label) => {
    expect(hintLabel(id, mode, 'tricksRight')).toBe(label);
  });

  test('missing or unknown layout falls back to the Trick Deck default', () => {
    expect(hintLabel('flip', 'keyboard', undefined)).toBe('IN AIR  ↑ / ↓  FLIP');
    expect(hintLabel('flip', 'keyboard', 'nonsense')).toBe('IN AIR  ↑ / ↓  FLIP');
  });
});

describe('hintLabel: Trick Deck left layout (mirrored keyboard)', () => {
  test.each([
    ['keyboard', 'flip', 'IN AIR  W / S  FLIP'],
    ['keyboard', 'tuck', '→  TUCK'],
    ['keyboard', 'hop', 'SPACE  HOP'],
    ['gamepad', 'flip', 'IN AIR  R STICK ↑ / ↓  FLIP'],
    ['gamepad', 'tuck', 'L STICK RIGHT  TUCK'],
    ['gamepad', 'hop', 'A  HOP'],
    ['touch', 'flip', 'IN AIR  HOLD TILT  FLIP'],
    ['touch', 'tuck', 'HOLD TUCK'],
    ['touch', 'hop', 'TAP HOP'],
  ])('%s %s', (mode, id, label) => {
    expect(hintLabel(id, mode, 'tricksLeft')).toBe(label);
  });
});

describe('hintLabel: valley push hint on swapped controls is unchanged', () => {
  test('keyboard names the sail key for each Trick Deck', () => {
    expect(hintLabel('push', 'keyboard', 'tricksRight')).toBe('STALLED? HOP + W SAIL');
    expect(hintLabel('push', 'keyboard', 'tricksLeft')).toBe('STALLED? HOP + UP SAIL');
  });

  test.each(['tricksRight', 'tricksLeft'])('gamepad and touch say only SAIL (%s)', (layout) => {
    expect(hintLabel('push', 'gamepad', layout)).toBe('STALLED? HOP + SAIL');
    expect(hintLabel('push', 'touch', layout)).toBe('STALLED? HOP + SAIL');
  });

  test('valley hints never mention the BSOD escape', () => {
    for (const layout of ['tricksRight', 'tricksLeft']) {
      for (const mode of MODES) expect(hintLabel('push', mode, layout)).toMatch(/^STALLED\? HOP \+ .*SAIL$/);
    }
  });
});

describe('hintLabel: every scheduler hint has a label in every layout and mode', () => {
  const ids = Object.keys(HINT_DEFS);
  test.each(['classic', 'tricksRight', 'tricksLeft'])('%s', (layout) => {
    for (const mode of MODES) {
      for (const id of ids) expect(hintLabel(id, mode, layout).length).toBeGreaterThan(0);
    }
  });

  test('every label is at most 30 characters so it fits the 480 px screen beside the HUD', () => {
    for (const layout of ['classic', 'tricksRight', 'tricksLeft']) {
      for (const mode of MODES) {
        for (const id of ids) {
          const label = hintLabel(id, mode, layout);
          expect(label.length).toBeLessThanOrEqual(30);
        }
      }
    }
  });
});
