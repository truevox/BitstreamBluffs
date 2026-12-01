import { VERSION_REVEAL_WINDOW_MS, versionRevealEligible, revealVersionLabel } from '../../src/ui/VersionReveal.js';

describe('version label reveal window', () => {
  test('eligible strictly before 15 s of page age, not at or after it', () => {
    const shown = new WeakSet();
    const game = {};
    expect(VERSION_REVEAL_WINDOW_MS).toBe(15000);
    expect(versionRevealEligible(0, shown, game)).toBe(true);
    expect(versionRevealEligible(14999, shown, game)).toBe(true);
    expect(versionRevealEligible(15000, shown, game)).toBe(false);
    expect(versionRevealEligible(60000, shown, game)).toBe(false);
    expect(versionRevealEligible(NaN, shown, game)).toBe(false);
  });

  test('a second reveal for the same game is not eligible, another game is', () => {
    const shown = new WeakSet();
    const game = {};
    expect(versionRevealEligible(1000, shown, game)).toBe(true);
    shown.add(game);
    expect(versionRevealEligible(1000, shown, game)).toBe(false);
    expect(versionRevealEligible(1000, shown, {})).toBe(true);
  });

  test('revealVersionLabel does nothing after the window and without a Phaser scene when ineligible', () => {
    const scene = { game: {} };
    expect(revealVersionLabel(scene, null, null, 404, 4, { nowMs: 15000, shownSet: new WeakSet() })).toBeNull();
    const shown = new WeakSet();
    shown.add(scene.game);
    expect(revealVersionLabel(scene, null, null, 404, 4, { nowMs: 100, shownSet: shown })).toBeNull();
  });
});
