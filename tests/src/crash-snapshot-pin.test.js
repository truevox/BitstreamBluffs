/**
 * Regression: the Crash Coach starts a RunScene on top of Game Over, and RunScene clears the crash snapshot on create.
 * That used to remove the texture the Game Over backdrop was still drawing, and the next render crashed the game.
 * While a backdrop is mounted the texture must survive clearCrashSnapshot (and a new capture); the backdrop's own
 * destroy() removes it.
 */
import { jest } from '@jest/globals';
import { captureCrashSnapshot, clearCrashSnapshot, installCrashBackdrop } from '../../src/ui/CrashSnapshot.js';

function fakeGame() {
  const tex = new Set();
  const textures = { exists: (k) => tex.has(k), remove: jest.fn((k) => tex.delete(k)), addImage: (k) => tex.add(k) };
  const renderer = { snapshot: jest.fn((cb) => cb({})) };
  return { textures, renderer, tex };
}
function fakeScene(game) {
  const obj = () => { const o = { destroy: jest.fn() }; for (const m of ['setDepth', 'setScale', 'setAlpha', 'setOrigin', 'fillStyle', 'fillRect', 'setPosition']) o[m] = () => o; return o; };
  return { game, theme: { color: () => 0 }, registry: { get: () => null }, add: { image: obj, rectangle: obj, graphics: obj }, tweens: null };
}

test('a mounted backdrop keeps its texture through clearCrashSnapshot and a new capture; destroy removes it', () => {
  const game = fakeGame();
  const scene = fakeScene(game);
  captureCrashSnapshot(scene, 'run-1');
  expect(game.tex.has('bb-crash-snap')).toBe(true);
  const handle = installCrashBackdrop(scene, { id: 'run-1' });
  expect(handle).not.toBeNull();

  clearCrashSnapshot(game); // what RunScene.create does when the Crash Coach replays
  expect(game.tex.has('bb-crash-snap')).toBe(true);
  game.renderer.snapshot.mockClear();
  captureCrashSnapshot(scene, 'run-2'); // a crash inside the Coach replay
  expect(game.renderer.snapshot).not.toHaveBeenCalled();
  expect(game.tex.has('bb-crash-snap')).toBe(true);

  handle.destroy();
  expect(game.tex.has('bb-crash-snap')).toBe(false);
  handle.destroy(); // idempotent: never drives the mount count below zero

  captureCrashSnapshot(scene, 'run-3'); // and capture works again afterwards
  expect(game.tex.has('bb-crash-snap')).toBe(true);
  clearCrashSnapshot(game);
  expect(game.tex.has('bb-crash-snap')).toBe(false);
});
