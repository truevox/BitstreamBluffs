// P3 (#635): auto-pause on tab hidden / window blur / gamepad disconnect. A PRESENTATION pause only: it opens the
// normal PauseScene through RunScene.pauseRun() and adds no tick change.
import { describe, expect, test, afterEach, jest } from '@jest/globals';
import { EventEmitter } from 'events';
import { InputRouter } from '../../src/systems/InputRouter.js';
import { autoPauseWanted, runAcceptsAutoPause, bindAutoPause } from '../../src/systems/AutoPause.js';

const liveRun = (over = {}) => ({
  sled: {}, crashed: false, _leaving: false, coachSim: null, tapePlayer: null, takeover: null,
  bsodGym: false, gymReadyMs: 0, gymBeatWaitMs: 0, _manualPausePending: false, _suspendStageActive: false,
  scene: { isActive: () => true, isPaused: () => false },
  ...over,
});

describe('autoPauseWanted', () => {
  test('blur and hidden follow pauseOnBlur (default on)', () => {
    for (const reason of ['blur', 'hidden']) {
      expect(autoPauseWanted(reason, {})).toBe(true);
      expect(autoPauseWanted(reason, undefined)).toBe(true);
      expect(autoPauseWanted(reason, { pauseOnBlur: true })).toBe(true);
      expect(autoPauseWanted(reason, { pauseOnBlur: false })).toBe(false);
    }
  });
  test('rotating to portrait (the rotate screen covers the game) pauses regardless of the setting', () => {
    expect(autoPauseWanted('rotate', { pauseOnBlur: false })).toBe(true);
    expect(autoPauseWanted('rotate', {})).toBe(true);
  });
  test('gamepad disconnect pauses regardless of the setting', () => {
    expect(autoPauseWanted('gamepad', { pauseOnBlur: false })).toBe(true);
    expect(autoPauseWanted('gamepad', {})).toBe(true);
  });
  test('unknown reasons never pause', () => {
    expect(autoPauseWanted('whatever', {})).toBe(false);
  });
});

describe('runAcceptsAutoPause', () => {
  test('a live, player-controlled run accepts', () => { expect(runAcceptsAutoPause(liveRun())).toBe(true); });
  test.each([
    ['no run', null],
    ['no sled (refused / not built)', liveRun({ sled: null })],
    ['crashed (crash / game-over hand-off)', liveRun({ crashed: true })],
    ['leaving the scene', liveRun({ _leaving: true })],
    ['coach simulation', liveRun({ coachSim: {} })],
    ['replay playback (tape player)', liveRun({ tapePlayer: {} })],
    ['takeover still seeking', liveRun({ takeover: { phase: 'seeking' } })],
    ['takeover ready (attract / frozen)', liveRun({ takeover: { phase: 'ready' } })],
    ['gym ready hold', liveRun({ bsodGym: true, gymReadyMs: 400 })],
    ['gym beat wait', liveRun({ bsodGym: true, gymBeatWaitMs: 90 })],
    ['pause already pending', liveRun({ _manualPausePending: true })],
    ['scene already paused', liveRun({ scene: { isActive: () => true, isPaused: () => true } })],
    ['scene not active', liveRun({ scene: { isActive: () => false, isPaused: () => false } })],
    ['private staging scene', liveRun({ _suspendStageActive: true })],
  ])('rejects: %s', (_n, run) => { expect(runAcceptsAutoPause(run)).toBe(false); });
  test('a takeover that went live accepts', () => {
    expect(runAcceptsAutoPause(liveRun({ takeover: { phase: 'live' } }))).toBe(true);
  });
});

function setup() {
  const game = { events: new EventEmitter(), canvas: null, registry: { get: () => undefined } };
  const router = new InputRouter(game);
  const seen = [];
  const off = router.onInterrupt((reason) => seen.push(reason));
  return { game, router, seen, off };
}
const padObj = () => ({ connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
const setHidden = (v) => Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });

describe('InputRouter interrupts', () => {
  afterEach(() => { delete navigator.getGamepads; setHidden(false); });

  test('window blur and a hidden tab both report; a visible tab does not', () => {
    const { router, seen } = setup();
    window.dispatchEvent(new Event('blur'));
    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    setHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(seen).toEqual(['blur', 'hidden']);
    router.destroy();
  });

  test('the active gamepad disconnecting reports once, however it is noticed', () => {
    const { router, seen } = setup();
    const g = padObj();
    g.buttons[0] = { pressed: true, value: 1 };
    navigator.getGamepads = () => [g];
    router.poll(); // pad in use: lastSource gamepad
    navigator.getGamepads = () => [null];
    window.dispatchEvent(new Event('gamepaddisconnected'));
    router.poll(); // the poll path must not report a second time
    expect(seen).toEqual(['gamepad']);
    router.destroy();
  });

  test('a poll that notices the missing pad first still reports', () => {
    const { router, seen } = setup();
    const g = padObj();
    g.buttons[0] = { pressed: true, value: 1 };
    navigator.getGamepads = () => [g];
    router.poll();
    navigator.getGamepads = () => [null];
    router.poll();
    window.dispatchEvent(new Event('gamepaddisconnected'));
    expect(seen).toEqual(['gamepad']);
    router.destroy();
  });

  test('an idle pad unplugged while the player uses the keyboard does not report', () => {
    const { router, seen } = setup();
    navigator.getGamepads = () => [padObj()];
    router.poll();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', bubbles: true }));
    navigator.getGamepads = () => [null];
    window.dispatchEvent(new Event('gamepaddisconnected'));
    expect(seen).toEqual([]);
    router.destroy();
  });

  describe('rotate screen', () => {
    const setSize = (w, h) => { Object.defineProperty(window, 'innerWidth', { configurable: true, value: w }); Object.defineProperty(window, 'innerHeight', { configurable: true, value: h }); };
    const coarse = (v) => { window.matchMedia = (q) => ({ matches: v && /pointer:\s*coarse/.test(q), media: q, addEventListener() {}, removeEventListener() {} }); };
    afterEach(() => { delete window.matchMedia; setSize(1024, 768); });

    test('a coarse phone turning from landscape to portrait reports once; staying portrait does not repeat', () => {
      coarse(true); setSize(667, 375);
      const { router, seen } = setup();
      window.dispatchEvent(new Event('resize')); // still landscape
      setSize(375, 667);
      window.dispatchEvent(new Event('orientationchange'));
      window.dispatchEvent(new Event('resize')); // the same rotation also resizes
      expect(seen).toEqual(['rotate']);
      setSize(667, 375);
      window.dispatchEvent(new Event('resize')); // back to landscape: nothing
      setSize(375, 667);
      window.dispatchEvent(new Event('resize'));
      expect(seen).toEqual(['rotate', 'rotate']);
      router.destroy();
    });
    test('a mouse desktop window dragged narrow never reports', () => {
      coarse(false); setSize(1000, 700);
      const { router, seen } = setup();
      setSize(375, 667);
      window.dispatchEvent(new Event('resize'));
      expect(seen).toEqual([]);
      router.destroy();
    });
    test('a large tablet in portrait never reports (no rotate screen there)', () => {
      coarse(true); setSize(1024, 768);
      const { router, seen } = setup();
      setSize(768, 1024);
      window.dispatchEvent(new Event('orientationchange'));
      expect(seen).toEqual([]);
      router.destroy();
    });
  });

  test('off() unsubscribes and destroy() removes the window listeners', () => {
    const { router, seen, off } = setup();
    off();
    window.dispatchEvent(new Event('blur'));
    expect(seen).toEqual([]);
    router.destroy();
  });

  test('a throwing subscriber never breaks the others or input', () => {
    const { router, seen } = setup();
    router.onInterrupt(() => { throw new Error('boom'); });
    window.dispatchEvent(new Event('blur'));
    expect(seen).toEqual(['blur']);
    router.destroy();
  });
});

describe('bindAutoPause', () => {
  const fakeRun = (settings, over) => {
    const router = { handlers: new Set(), onInterrupt(fn) { this.handlers.add(fn); return () => this.handlers.delete(fn); } };
    const run = { ...liveRun(over), inputRouter: router, registry: { get: () => settings }, pauseRun: jest.fn() };
    return { run, router, fire: (r) => [...router.handlers].forEach((h) => h(r)) };
  };
  test('pauses a live run on blur, hidden and gamepad', () => {
    const { run, fire } = fakeRun({ pauseOnBlur: true });
    bindAutoPause(run);
    for (const r of ['blur', 'hidden', 'gamepad']) fire(r);
    expect(run.pauseRun).toHaveBeenCalledTimes(3);
  });
  test('rotate pauses a live run even with pauseOnBlur off, and never a non-live one', () => {
    const a = fakeRun({ pauseOnBlur: false });
    bindAutoPause(a.run);
    a.fire('rotate');
    expect(a.run.pauseRun).toHaveBeenCalledTimes(1);
    const b = fakeRun({}, { takeover: { phase: 'seeking' } });
    bindAutoPause(b.run);
    b.fire('rotate');
    expect(b.run.pauseRun).not.toHaveBeenCalled();
  });
  test('pauseOnBlur off: blur and hidden ignored, gamepad still pauses', () => {
    const { run, fire } = fakeRun({ pauseOnBlur: false });
    bindAutoPause(run);
    fire('blur'); fire('hidden');
    expect(run.pauseRun).not.toHaveBeenCalled();
    fire('gamepad');
    expect(run.pauseRun).toHaveBeenCalledTimes(1);
  });
  test('a non-live run is never paused', () => {
    const { run, fire } = fakeRun({}, { crashed: true });
    bindAutoPause(run);
    fire('blur'); fire('gamepad');
    expect(run.pauseRun).not.toHaveBeenCalled();
  });
  test('unbind removes the subscription; a missing router is a no-op', () => {
    const { run, router, fire } = fakeRun({});
    const unbind = bindAutoPause(run);
    unbind();
    expect(router.handlers.size).toBe(0);
    fire('blur');
    expect(run.pauseRun).not.toHaveBeenCalled();
    expect(bindAutoPause({ inputRouter: null })()).toBeUndefined();
  });
  test('a throwing pauseRun is contained', () => {
    const { run, fire } = fakeRun({});
    run.pauseRun = jest.fn(() => { throw new Error('x'); });
    bindAutoPause(run);
    expect(() => fire('blur')).not.toThrow();
  });
});
