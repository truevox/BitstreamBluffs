/**
 * Run Glitch Mods through the REAL RunScene.create() / resolveCrash / doCrash (Phaser and the rendering entities replaced by inert
 * fakes, harness adapted from run-start-rules.test.js): the pick is frozen into the run, MOON BOOTS raises the hop impulse,
 * GLASS CANNON disables the opening grace, an ineligible run never carries a mod, and a replay restores the RECORDED mod.
 */
import { jest } from '@jest/globals';
import fs from 'node:fs';
import { loadContent } from './_helpers.js';

// ---------------------------------------------------------------- inert fakes

/** Anything-goes stand-in: every property is another stand-in, every call/construct returns one. */
function deep() {
  const fn = function () {};
  return new Proxy(fn, {
    get(t, k) {
      if (k === 'then') return undefined; // or `await` / Promise.resolve() would hang on it
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* empty() {};
      if (k === 'length') return 0;
      if (typeof k === 'symbol') return undefined;
      if (Object.prototype.hasOwnProperty.call(t, k) && k !== 'name' && k !== 'prototype') return t[k];
      return deep();
    },
    // Reflect.set with the receiver, not `t[k] = v`: the scenes' prototype chain runs through one of these
    // (the mocked Phaser.Scene), so a plain write would park every new instance field on that SHARED
    // object and leak it into the next scene built in the same file (a stale `_biomeSector`, for one).
    set(t, k, v, receiver) { return Reflect.set(t, k, v, receiver); },
    apply() { return deep(); },
    construct() { return deep(); },
  });
}

const sledCalls = [];
class FakeSled {
  constructor() {
    this.invulnerableMs = 0;
    this.shield = false;
    return new Proxy(this, {
      get(t, k) {
        if (k in t) return t[k];
        if (k === 'then' || typeof k === 'symbol') return undefined;
        return (...a) => { sledCalls.push([k, ...a]); return deep(); };
      },
    });
  }
  scaleVelocity(f) { sledCalls.push(['scaleVelocity', f]); }
}
const markers = [];
class FakeMarker { constructor(scene, pal, x, m) { markers.push(m); } update() {} markPassed() {} destroy() {} }
class Inert { constructor() { return deep(); } }

const texts = [];
class FakeNeonText {
  constructor(scene, theme, x, y, text) { this.text = text; texts.push(text); }
  setText(t) { this.text = t; texts.push(t); return this; }
  setAlpha() { return this; }
  setColorKey() { return this; }
  setVisible() { return this; }
  setDepth() { return this; }
  destroy() {}
}
let menuItems = null;
class FakeMenuList { constructor(scene, theme, o) { menuItems = o.items; this.rows = []; } }
class FakePanel { add() { return this; } setVisible() { return this; } destroy() {} setTitle() { return this; } setColorKey() { return this; } }

jest.unstable_mockModule('phaser', () => ({ default: deep() }));
jest.unstable_mockModule('../../src/data/index.js', () => ({ content: {}, loadContent: () => ({}) }));
jest.unstable_mockModule('../../src/entities/Sled.js', () => ({ Sled: FakeSled, CAT: { TERRAIN: 1, SLED: 2, SENSOR: 4 } }));
jest.unstable_mockModule('../../src/entities/BestMarker.js', () => ({ BestMarker: FakeMarker }));
for (const [file, name] of [['TerrainMesh', 'TerrainMesh'], ['Hazard', 'Hazard'], ['PowerUp', 'PowerUp'],
  ['TrailParticles', 'TrailParticles'], ['Fx', 'Fx'], ['Shard', 'ShardField'], ['AirTelegraph', 'AirTelegraph']]) {
  jest.unstable_mockModule(`../../src/entities/${file}.js`, () => ({ [name]: Inert, COLLIDER_DEPTH: 64 }));
}
jest.unstable_mockModule('../../src/entities/Background.js', () => ({ Background: Inert, MOTIFS: [], motifGeometry: () => ({}) }));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} }, GLITCH_PIPELINE_KEY: 'g', patternFromId: () => 0 }));
jest.unstable_mockModule('../../src/scenes/UIScene.js', () => ({ HUD_SPEED_EVENT: 'hud', UIScene: class {} }));
jest.unstable_mockModule('../../src/systems/TerrainContact.js', () => ({ installTerrainContactFix() {}, terrainTopNormal() {}, snapTerrainNormal() {} }));
jest.unstable_mockModule('../../src/ui/Palette.js', () => ({
  getPalette: () => new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : 0xffffff) }),
  getPaletteCss: () => new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : '#ffffff') }),
  withBiomePalette: (b) => b,
}));
jest.unstable_mockModule('../../src/ui/Neon.js', () => ({
  NeonText: FakeNeonText, neonText: () => new FakeNeonText(), strokeRectPx() {}, glowRectPx() {}, cornerTicks() {}, FONT_LINE_H: 9, measureText: () => 10,
}));
jest.unstable_mockModule('../../src/ui/MenuList.js', () => ({ MenuList: FakeMenuList }));
jest.unstable_mockModule('../../src/ui/Panel.js', () => ({ Panel: FakePanel }));
jest.unstable_mockModule('../../src/ui/Sound.js', () => ({ uiSfx() {} }));

const { RunScene } = await import('../../src/scenes/RunScene.js');
const { REG } = await import('../../src/constants.js');
const { EVT } = await import('../../src/events.js');
const { SaveStore, sanitizeRun } = await import('../../src/systems/SaveStore.js');
const { DailyPatch } = await import('../../src/systems/DailyPatch.js');
const { BOOST_DEFS, openingSpeedMul } = await import('../../src/systems/Boosts.js');
const { isOfficialDaily } = await import('../../src/systems/Ranking.js');
const { verifyLedgerHash } = await import('../../src/systems/SaveStore.js');

// ---------------------------------------------------------------- harness

const NOW = Date.parse('2026-11-13T12:00:00.000Z');
const TODAY_SEED = 'daily-2026-11-13';
const CONTENT = loadContent();
/** Both boosts switched ON and both owned (Sync Level 15+), so the boosted cases are not vacuous. */
const BOOSTED_PROFILE = {
  boosts: { errorCorrection: true, headStart: true },
  unlocked: { biomes: [], cosmetics: [], titles: [], boosts: { headStart: 8, errorCorrection: 15 } },
};

beforeEach(() => {
  // Fake ONLY Date: the scenes' promise chains and the flush below still need real timers/microtasks.
  jest.useFakeTimers({
    now: NOW,
    doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame',
      'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
      'setTimeout', 'clearTimeout'],
  });
  sledCalls.length = 0;
  markers.length = 0;
  texts.length = 0;
  menuItems = null;
});
afterEach(() => jest.useRealTimers());

const flush = () => new Promise((r) => setTimeout(r, 0));

function memStore(runs = []) {
  const s = new SaveStore();
  s.runs = runs.map((r) => sanitizeRun(r)).filter(Boolean);
  return s;
}

let recN = 0;
/** A complete, hash-valid run record. */
function rec(over = {}) {
  recN += 1;
  const r = {
    version: 1, id: `r-${recN}`, seed: 'alpha', dailyRuleId: 'featherweight',
    startedAt: NOW - 60000, endedAt: NOW - 1000, durationMs: 59000, score: 100, distanceM: 50, trickPoints: 0,
    tricks: {}, bestCombo: 1, maxAirtimeMs: 0, cause: 'crash', ...over,
  };
  r.ledgerHash = SaveStore.computeLedgerHash(r);
  return r;
}

function registry(values) {
  // `remove` is what RunScene.create() calls on REG.GUEST_PRACTICE; the stub used to lack it (20 tests died on it).
  return { get: (k) => values.get(k), set: (k, v) => values.set(k, v), remove: (k) => values.delete(k) };
}

/** The real TitleScene methods on a context with a plain-Map registry. */
function titleCtx(values, over = {}) {
  const t = Object.create(TitleScene.prototype);
  Object.assign(t, {
    registry: registry(values),
    scene: { start: jest.fn() },
    theme: deep(),
    daily: DailyPatch.getDailyInfo(),
    starting: false,
    _closeView() {},
    ...over,
  });
  return t;
}

/** The real RunScene.create() on a context whose Phaser surfaces are inert. */
function runScene(values) {
  const s = Object.create(RunScene.prototype);
  Object.assign(s, {
    registry: registry(values),
    game: deep(), add: deep(), matter: deep(), cameras: deep(), scene: deep(), events: deep(),
    time: deep(), tweens: deep(), input: deep(), sys: deep(),
  });
  s.create();
  return s;
}

const { boardsFor } = await import('../../src/systems/Ranking.js');

/** End the run through the real crash path and return the record it built and saved. */
function crash(s) {
  s.doCrash({ cause: 'terrain' }, { x: s.startX || 0, y: 0, vx: 0, vy: 0 }, 0);
  return s.registry.get(REG.LAST_RECORD);
}

// ---------------------------------------------------------------- tests

const UP_ON = { upgradesEnabled: true, boosts: {}, unlocked: { biomes: [], cosmetics: [], titles: [], boosts: {} } };
const base = (extra = []) => new Map([[REG.CONTENT, CONTENT], [REG.SEED, 'fresh'], [REG.BIOME_MASK, 0], [REG.PROFILE, UP_ON], ...extra]);
const withBody = (s) => { s.sled.body = { position: { x: 0, y: 0 }, angle: 0, velocity: { x: 0, y: 0 }, angularVelocity: 0 }; return s; };
const hop = (s) => s.tuner.getEffective(s.physicsContext({}, [])).hopMul;

describe('RunScene freezes the draft pick', () => {
  test('no pick -> stock run (hop x1, not modded, no mod on the header)', () => {
    const s = runScene(base());
    expect(s.glitchModId).toBeNull();
    expect(hop(s)).toBe(1);
    expect(s.modded).toBe(false);
    expect(withBody(s)._ghostHeader().glitchMod).toBeUndefined();
  });

  test('NO MOD (the explicit sentinel) is a stock run too', () => {
    const s = runScene(base([[REG.GLITCH_MOD, 'none']]));
    expect(s.glitchModId).toBeNull();
    expect(s.modded).toBe(false);
  });

  test('MOON BOOTS: a higher hop impulse than a stock run, a modded run, mod on the header; the one-shot key is consumed', () => {
    const values = base([[REG.GLITCH_MOD, 'moonBoots']]);
    const s = runScene(values);
    expect(s.glitchModId).toBe('moonBoots');
    expect(hop(s)).toBeCloseTo(1.25, 12);
    expect(hop(s)).toBeGreaterThan(hop(runScene(base())));
    expect(s.modded).toBe(true);
    expect(withBody(s)._ghostHeader().glitchMod).toBe('moonBoots');
    expect(values.has(REG.GLITCH_MOD)).toBe(false);
    // the next start without a draft is stock again
    expect(runScene(values).glitchModId).toBeNull();
  });

  test('the mod folds into the permanent-upgrade effects multiplicatively', () => {
    const prof = { ...UP_ON, upgrades: { hop: 4 } };
    const stock = runScene(base([[REG.PROFILE, prof]]));
    const mod = runScene(base([[REG.PROFILE, prof], [REG.GLITCH_MOD, 'moonBoots']]));
    expect(hop(mod)).toBeCloseTo(hop(stock) * 1.25, 12);
  });

  test('LINE LORD / GLASS CANNON / OVERCLOCKED / LODESTONE reach ScoreManager, Overclock and the magnet', () => {
    const ll = runScene(base([[REG.GLITCH_MOD, 'lineLord']]));
    expect(ll.score.options).toMatchObject({ lineBankMs: 2500, lineMulMax: 2.5 });
    const gc = runScene(base([[REG.GLITCH_MOD, 'glassCannon']]));
    expect(gc.score.options).toMatchObject({ trickPointsMul: 1.4, noStyleShield: true });
    expect(runScene(base()).score.options).not.toHaveProperty('trickPointsMul');
    const oc = runScene(base([[REG.GLITCH_MOD, 'overclocked']]));
    expect(oc.overclock).toMatchObject({ tier: 1, decayMul: 1.5 });
    expect(runScene(base()).overclock.tier).toBe(0);
    const ld = runScene(base([[REG.GLITCH_MOD, 'lodestone']]));
    expect(ld.magnetMs).toBeGreaterThan(1e6);
    expect(ld.magnetId).toBe('shardMagnet');
    ld.tickBiomeEffects(5000);
    expect(ld.magnetMs).toBeGreaterThan(1e6); // never ticks down
  });

  test('SLOW WALL: the pursuer accelerates x0.7', () => {
    const stock = runScene(base());
    const slow = runScene(base([[REG.GLITCH_MOD, 'slowWall']]));
    expect(slow.bsod.accelerationPxS2 / stock.bsod.accelerationPxS2).toBeCloseTo(0.7, 12);
  });
});

describe('GLASS CANNON: no opening grace', () => {
  const crashAtStart = (s) => {
    s.respawnAt = jest.fn(() => ({ x: 0, y: 0 }));
    s.pickSafe = jest.fn(() => ({}));
    s.doCrash = jest.fn();
    s.sled.invulnerableMs = 0;
    s.pendingCrash = { cause: 'terrain' };
    s.resolveCrash({ x: s.startX + 20, y: 0, vx: 0, vy: 0 });
  };
  test('a stock run recovers from an early crash; GLASS CANNON ends the run', () => {
    const stock = runScene(base());
    crashAtStart(stock);
    expect(stock.openingGraces).toBe(1);
    expect(stock.doCrash).not.toHaveBeenCalled();
    const gc = runScene(base([[REG.GLITCH_MOD, 'glassCannon']]));
    crashAtStart(gc);
    expect(gc.openingGraces).toBe(0);
    expect(gc.doCrash).toHaveBeenCalledTimes(1);
  });

  test('GLASS CANNON never grants a Style Shield', () => {
    const gc = runScene(base([[REG.GLITCH_MOD, 'glassCannon']]));
    gc.grantStyleShield = jest.fn();
    expect(gc.upgradeFx.noStyleShield).toBe(true);
    const src = fs.readFileSync(new URL('../../src/scenes/RunScene.js', import.meta.url), 'utf8');
    expect(src).toMatch(/if \(r\.styleShield && !this\.upgradeFx\?\.noStyleShield\) this\.grantStyleShield/);
  });
});

describe('eligibility inside RunScene mirrors the boost / upgrade exclusions', () => {
  test('UPGRADE MODE off, official Daily, Daily Draft, Gym and guest practice never carry a mod', () => {
    const pick = [REG.GLITCH_MOD, 'moonBoots'];
    expect(runScene(base([[REG.PROFILE, { ...UP_ON, upgradesEnabled: false }], pick])).glitchModId).toBeNull();
    expect(runScene(base([[REG.PROFILE, {}], pick])).glitchModId).toBeNull();
    const daily = runScene(new Map([[REG.CONTENT, CONTENT], [REG.SEED, TODAY_SEED], [REG.BIOME_MASK, 8], [REG.PROFILE, UP_ON],
      [REG.DAILY_OFFICIAL, true], pick]));
    expect(daily.dailyOfficial).toBe(true);
    expect(daily.glitchModId).toBeNull();
    const draft = runScene(new Map([[REG.CONTENT, CONTENT], [REG.SEED, TODAY_SEED], [REG.BIOME_MASK, 8], [REG.PROFILE, UP_ON],
      [REG.DAILY_OFFICIAL, true], [REG.DAILY_MODE, 'draft'], [REG.DAILY_DRAFT_RANKS, {}], pick]));
    expect(draft.glitchModId).toBeNull();
    const gym = runScene(base([[REG.PROFILE, { ...UP_ON, bsodGym: { owned: true } }], [REG.BSOD_GYM, true], pick]));
    expect(gym.bsodGym).toBe(true);
    expect(gym.glitchModId).toBeNull();
    const guest = runScene(base([[REG.GUEST_PRACTICE, { bogus: true }], pick]));
    expect(guest.glitchModId).toBeNull();
  });

  test('junk ids are ignored', () => {
    expect(runScene(base([[REG.GLITCH_MOD, '__proto__']])).glitchModId).toBeNull();
    expect(runScene(base([[REG.GLITCH_MOD, 42]])).glitchModId).toBeNull();
  });
});

describe('record, ledger and replay', () => {
  test('a modded run saves glitchMod on a ledger-v3 record that verifies, and the run is OPEN-board only', () => {
    const s = runScene(base([[REG.GLITCH_MOD, 'glassCannon']]));
    const r = crash(s);
    expect(r.glitchMod).toBe('glassCannon');
    expect(r.modded).toBe(true);
    expect(r.hashV).toBe(3);
    expect(r.upgradeRanks).toEqual({});
    expect(verifyLedgerHash(r)).toBe(true);
    expect(boardsFor(r)).toEqual(['open']);
    const stock = crash(runScene(base()));
    expect(stock.glitchMod).toBeUndefined();
    expect(stock.modded).toBeUndefined();
    expect(boardsFor(stock)).toEqual(['open', 'pure']);
  });

  test('a replay restores the RECORDED mod, not the profile\'s pick or the registry', () => {
    const tape = { seed: 'alpha', biomeMask: 0, inputs: [], checkpoints: [], dailyRuleId: 'none', syncLevel: 3, magnetsDrop: true,
      kodiaksOn: false, kodiakPackMode: 'same', upgradeRanks: null, boosts: [], glitchMod: 'lineLord' };
    // the live registry holds a DIFFERENT pick and an eligible profile; the tape's mod wins
    const s = runScene(base([[REG.GHOST_REPLAY, tape], [REG.GLITCH_MOD, 'glassCannon']]));
    expect(s.glitchModId).toBe('lineLord');
    expect(s.score.options.lineBankMs).toBe(2500);
    expect(s.score.options).not.toHaveProperty('trickPointsMul');
    // a tape with no mod replays stock even when the live profile / registry would grant one
    const plain = runScene(base([[REG.GHOST_REPLAY, { ...tape, glitchMod: undefined }], [REG.GLITCH_MOD, 'glassCannon']]));
    expect(plain.glitchModId).toBeNull();
    expect(plain.upgradeFx.noOpeningGrace).toBeUndefined();
    // an unknown id in a foreign tape is dropped
    expect(runScene(base([[REG.GHOST_REPLAY, { ...tape, glitchMod: 'bogus' }]])).glitchModId).toBeNull();
  });

  test('a replay applies the RECORDED boosts exactly as the live run did (Head Start once desynced every replay at tick 4)', () => {
    const live = runScene(base([[REG.PROFILE, BOOSTED_PROFILE]]));
    expect(live.appliedBoosts).toEqual(['errorCorrection', 'headStart']);
    const header = withBody(live)._ghostHeader();
    expect(header.boosts).toEqual(['errorCorrection', 'headStart']);
    const tape = { ...header, inputs: [], checkpoints: [] };
    // the replaying device owns NO boosts and has none switched on: only the tape decides
    const replay = runScene(base([[REG.GHOST_REPLAY, tape], [REG.PROFILE, UP_ON]]));
    expect(replay.appliedBoosts).toEqual(live.appliedBoosts);
    expect(replay.opening).toEqual(live.opening);
    expect(replay.opening.speedMul).toBeGreaterThan(1);
    expect(replay.boostFx).toEqual(live.boostFx);
    expect(replay.shieldCharges).toBe(live.shieldCharges);
    expect(replay.modded).toBe(true);
  });
});

describe('#424 Resume: the suspended run\'s ranks and mod come from the SAVE (REG.RESUME_LOADOUT), never the live profile', () => {
  const resume = (loadout, extra = []) => base([[REG.RESUME_LOADOUT, loadout], ...extra]);

  test('saved ranks + mod rebuild the same effects, modded flag, score options and header as the original run', () => {
    const prof = { ...UP_ON, upgrades: { hop: 4 } };
    const original = runScene(base([[REG.PROFILE, prof], [REG.GLITCH_MOD, 'lineLord']]));
    const saved = withBody(original)._ghostHeader();
    expect(saved.upgradeRanks).toEqual({ hop: 4 });
    expect(saved.glitchMod).toBe('lineLord');
    // The profile CHANGES between suspend and resume: more ranks, a different tree, upgrades toggled off, a new bank.
    for (const changed of [{ ...UP_ON, upgrades: { hop: 9, speed: 5 } }, { ...UP_ON, upgrades: {} },
      { ...UP_ON, upgradesEnabled: false, upgrades: { hop: 4 } }, { upgradesEnabled: false, bank: 99999 }]) {
      const values = resume({ upgradeRanks: saved.upgradeRanks, glitchMod: saved.glitchMod }, [[REG.PROFILE, changed], [REG.GLITCH_MOD, 'glassCannon']]);
      const resumed = runScene(values);
      expect(JSON.stringify(resumed.upgradeRun)).toBe(JSON.stringify(original.upgradeRun)); // CONFIG compares JSON text: key ORDER matters
      expect(JSON.stringify(resumed.upgradeFx)).toBe(JSON.stringify(original.upgradeFx));
      expect(resumed.upgradeFx).toEqual(original.upgradeFx);
      expect(resumed.glitchModId).toBe('lineLord');
      expect(resumed.modded).toBe(true);
      expect(resumed.score.options).toEqual(original.score.options);
      expect(hop(resumed)).toBe(hop(original));
      expect(withBody(resumed)._ghostHeader().upgradeRanks).toEqual(saved.upgradeRanks);
      expect(withBody(resumed)._ghostHeader().glitchMod).toBe('lineLord');
      expect(values.has(REG.RESUME_LOADOUT)).toBe(false); // one-shot
    }
  });

  test('every mod\'s causal effects survive a profile that has upgrades OFF (SLOW WALL, OVERCLOCKED, LODESTONE, GLASS CANNON, DOUBLE HOP)', () => {
    const off = { upgradesEnabled: false, boosts: {}, unlocked: { biomes: [], cosmetics: [], titles: [], boosts: {} } };
    const ofMod = (id, profile) => runScene(profile ? resume({ upgradeRanks: null, glitchMod: id }, [[REG.PROFILE, off]]) : base([[REG.GLITCH_MOD, id]]));
    for (const id of ['moonBoots', 'heavyMetal', 'overclocked', 'lineLord', 'lodestone', 'slowWall', 'glassCannon', 'doubleHop']) {
      const orig = ofMod(id, false), res = ofMod(id, true);
      expect(res.glitchModId).toBe(id);
      expect(res.upgradeFx).toEqual(orig.upgradeFx);
      expect(res.score.options).toEqual(orig.score.options);
      expect(res.overclock).toEqual(orig.overclock);
      expect(res.magnetMs).toBe(orig.magnetMs);
      expect(res.magnetId).toBe(orig.magnetId);
      expect(res.bsod.accelerationPxS2).toBe(orig.bsod.accelerationPxS2);
      expect(res.modded).toBe(true);
    }
  });

  test('a saved STOCK run resumes stock even when the live profile / registry would now grant ranks and a mod', () => {
    const prof = { ...UP_ON, upgrades: { hop: 4 } };
    const s = runScene(resume({ upgradeRanks: null, glitchMod: null }, [[REG.PROFILE, prof], [REG.GLITCH_MOD, 'glassCannon']]));
    expect(s.upgradeRun.enabled).toBe(false);
    expect(s.glitchModId).toBeNull();
    expect(s.modded).toBe(false);
    expect(hop(s)).toBe(1);
  });

  test('ledger / board identity: a resumed modded + upgraded run saves the same record fields and stays OPEN-board only', () => {
    const prof = { ...UP_ON, upgrades: { hop: 4 } };
    const orig = crash(runScene(base([[REG.PROFILE, prof], [REG.GLITCH_MOD, 'glassCannon']])));
    const res = crash(runScene(resume({ upgradeRanks: { hop: 4 }, glitchMod: 'glassCannon' }, [[REG.PROFILE, { upgradesEnabled: false }]])));
    for (const k of ['modded', 'glitchMod', 'upgradeRanks', 'hashV', 'boosts']) expect(res[k]).toEqual(orig[k]);
    expect(verifyLedgerHash(res)).toBe(true);
    expect(boardsFor(res)).toEqual(['open']);
  });

  test('economy ranks and junk ids in a forged resume loadout never enter the run', () => {
    const s = runScene(resume({ upgradeRanks: { hop: 2, styleDividend: 3 }, glitchMod: 'bogus' }));
    expect(s.glitchModId).toBeNull();
    expect(s.upgradeRun.ranks).not.toHaveProperty('styleDividend');
  });

  test('a replay never takes the resume loadout', () => {
    const tape = { seed: 'alpha', biomeMask: 0, inputs: [], checkpoints: [], dailyRuleId: 'none', syncLevel: 3, magnetsDrop: true,
      kodiaksOn: false, kodiakPackMode: 'same', upgradeRanks: null, boosts: [] };
    const s = runScene(resume({ upgradeRanks: { hop: 4 }, glitchMod: 'lineLord' }, [[REG.GHOST_REPLAY, tape]]));
    expect(s.glitchModId).toBeNull();
    expect(s.upgradeRun.enabled).toBe(false);
  });
});
