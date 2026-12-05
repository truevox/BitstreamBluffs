/**
 * Game Over initials-entry save/skip keeps a run on the board it competes on (Ranking.competingBoard).
 *
 * A modded run (upgrades / boosts) competes on OPEN and a pure run on PURE. saveEntry() previously queried
 * the wrong board and called _showBoard(id) without passing `modded`, so a modded run that qualified flipped
 * the panel to the pure board's title as soon as initials were saved. skipEntry() likewise omitted `modded`.
 */
import { jest } from '@jest/globals';

jest.unstable_mockModule('phaser', () => ({ default: { Scene: class {}, GameObjects: new Proxy({}, { get: () => class {} }) } }));
jest.unstable_mockModule('../../src/data/index.js', () => ({ content: {}, loadContent: () => ({}) }));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} }, GLITCH_PIPELINE_KEY: 'g', patternFromId: () => 0 }));
const { GameOverScene } = await import('../../src/scenes/GameOverScene.js');
const { REG } = await import('../../src/constants.js');

function makeOver(rec, store) {
  let title = '';
  const over = Object.create(GameOverScene.prototype);
  Object.assign(over, {
    rec,
    alive: true,
    leaving: false,
    saved: false,
    entry: { destroy: () => {} },
    rows: [],
    board: { setVisible: jest.fn(), setEntries: jest.fn() },
    right: {
      setColorKey: jest.fn(() => over.right),
      setTitle: jest.fn((t) => { title = t; return over.right; }),
    },
    registry: { get: (k) => (k === REG.SAVE_STORE ? store : undefined) },
    _leaveEntry: jest.fn(() => { over.entry = null; }),
    _persist: jest.fn(async () => true),
  });
  return { over, getTitle: () => title };
}

describe('GameOverScene saveEntry / skipEntry preserve modded board identity', () => {
  test('saveEntry on a modded run queries the OPEN board and titles OPEN', async () => {
    const store = {
      getLeaderboard: jest.fn(async () => [{ id: 'm1', score: 900, modded: true, initials: 'MRV' }]),
    };
    const { over, getTitle } = makeOver({ id: 'm1', score: 900, modded: true }, store);
    await over.saveEntry('MRV');
    expect(store.getLeaderboard).toHaveBeenCalledWith(10, { board: 'open' });
    expect(getTitle()).toBe('OPEN // YOU MADE IT');
    expect(over.modded).toBe(true);
  });

  test('skipEntry on a modded run keeps the OPEN board title', () => {
    const { over, getTitle } = makeOver({ id: 'm2', score: 900, modded: true }, {});
    over.skipEntry();
    expect(getTitle()).toBe('OPEN // TOP 10');
    expect(over.modded).toBe(true);
  });

  test('saveEntry on a pure run queries the PURE board (its own ladder) and titles PURE', async () => {
    const store = {
      getLeaderboard: jest.fn(async () => [{ id: 'c1', score: 900, modded: false, initials: 'MRV' }]),
    };
    const { over, getTitle } = makeOver({ id: 'c1', score: 900, modded: false }, store);
    await over.saveEntry('MRV');
    expect(store.getLeaderboard).toHaveBeenCalledWith(10, { board: 'pure' });
    expect(getTitle()).toBe('PURE // YOU MADE IT');
    expect(over.modded).toBe(false);
  });
});

test('a session-only record is not presented as a durable leaderboard save', () => {
  const {over,getTitle}=makeOver({id:'local',score:400}, {
    getRunPersistence:()=> 'session-only',
  });
  over._showBoard('local',false);
  expect(getTitle()).toBe('PURE // SESSION ONLY');
});

test('pending save status updates to the actual settled result, not a false success', async () => {
  let settle;
  const {over,getTitle}=makeOver({id:'local',score:400}, {
    getRunPersistence:()=> 'pending',
    whenRunSettled:()=>new Promise(resolve=>{settle=resolve;}),
  });
  over.entry=null;
  over._showBoard('local',false);
  expect(getTitle()).toBe('PURE // SAVING');
  settle('session-only');
  await Promise.resolve();
  expect(getTitle()).toBe('PURE // SESSION ONLY');
});
