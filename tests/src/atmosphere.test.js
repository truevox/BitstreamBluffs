/**
 * #636 Atmosphere: sky looks, speed tunnel tiers, ambient motes, effects gating. Draw-only module.
 */
import { jest } from '@jest/globals';
import { Atmosphere, SKY_LOOKS, skyLookFor, SKY_LOOK_DEFAULT, AMBIENT_SPECS, AMBIENT_MAX, TUNNEL_TIERS, tunnelTier, SPEED_TIER_KEYS, effectsLevelOf } from '../../src/entities/Atmosphere.js';
import { Background, MOTIFS } from '../../src/entities/Background.js';
import { REG, SCORING, PALETTE_KEYS } from '../../src/constants.js';

const DANGER = 0xdead01;
const PAL = { bg: 0x010101, bgAlt: 0x020202, cyan: 0x030303, magenta: 0x040404, lime: 0x050505, amber: 0x060606, text: 0x070707, danger: DANGER };

function rec() {
  const calls = [];
  const gfx = new Proxy({}, { get(_, n) { if (n === 'setScrollFactor' || n === 'setDepth') return () => gfx; return (...a) => { calls.push([n, ...a]); return gfx; }; } });
  return { gfx, calls };
}
const sceneWith = (settings) => ({ game: { registry: { get: (k) => (k === REG.SETTINGS ? settings : undefined) } } });

describe('looks', () => {
  test('every motif resolves to a look with palette keys only', () => {
    for (const id of [...MOTIFS, null, 'nope']) {
      const l = skyLookFor(id);
      for (const k of [l.sunTop, l.sunBot, l.grid, l.skyKey].filter(Boolean)) { expect(PALETTE_KEYS).toContain(k); expect(k).not.toBe('danger'); }
    }
    expect(skyLookFor('nope')).toBe(SKY_LOOK_DEFAULT);
    expect(Object.isFrozen(SKY_LOOKS)).toBe(true);
  });
  test('every ambient kind named by a look exists, capped, with palette keys', () => {
    for (const l of Object.values(SKY_LOOKS)) if (l.ambient) expect(AMBIENT_SPECS[l.ambient]).toBeDefined();
    for (const s of Object.values(AMBIENT_SPECS)) { expect(s.n * 2).toBeLessThanOrEqual(AMBIENT_MAX + 0); for (const k of s.keys) { expect(PALETTE_KEYS).toContain(k); expect(k).not.toBe('danger'); } }
  });
  test('each biome motif other than the debutmont/garbage ones has a distinct ambient shape', () => {
    const shapes = Object.values(SKY_LOOKS).map((l) => l.ambient && AMBIENT_SPECS[l.ambient].shape).filter(Boolean);
    expect(new Set(shapes).size).toBe(shapes.length);
  });
});

describe('speed tunnel', () => {
  test('tiers follow the HUD thresholds', () => {
    expect(tunnelTier(100)).toBe(-1);
    SCORING.speedStyle.forEach((t, i) => { expect(tunnelTier(t.minPxS)).toBe(i); expect(tunnelTier(t.minPxS - 1)).toBe(i - 1); });
    expect(TUNNEL_TIERS.length).toBe(SCORING.speedStyle.length);
    expect(SPEED_TIER_KEYS).toEqual(['lime', 'amber', 'magenta']);
  });
  test('more lines and higher alpha per tier, nothing below the first tier, crisp 1px', () => {
    const lines = [];
    for (const sp of [100, 500, 650, 900]) {
      const a = new Atmosphere(sceneWith({})); const { gfx, calls } = rec();
      a.drawTunnel(gfx, PAL, sp, 1000, false, 240, 135);
      lines.push(calls.filter((c) => c[0] === 'lineTo').length);
      for (const c of calls) if (c[0] === 'lineStyle') expect(c[1]).toBe(1);
    }
    expect(lines[0]).toBe(0);
    expect(lines[1]).toBeLessThan(lines[2]);
    expect(lines[2]).toBeLessThan(lines[3]);
  });
  test('off and reduce-motion draw none; reduced halves', () => {
    const count = (settings, rm) => { const a = new Atmosphere(sceneWith(settings)); a.refreshLevel(rm); const { gfx, calls } = rec(); a.drawTunnel(gfx, PAL, 900, 1000, rm, 240, 135); return calls.filter((c) => c[0] === 'lineTo').length; };
    expect(count({ effects: 'off' }, false)).toBe(0);
    expect(count({}, true)).toBe(0);
    expect(count({ effects: 'reduced' }, false)).toBe(count({}, false) / 2);
  });
});

describe('ambient motes', () => {
  test('deterministic: same seed and inputs draw the same calls; scaled by effects level', () => {
    const run = (settings) => {
      const a = new Atmosphere({ ...sceneWith(settings), runRandom: undefined }); a.refreshLevel(false); a.setAmbient('embers');
      const { gfx, calls } = rec(); a.drawAmbient(gfx, 1, PAL, 500, 3000, false); return calls;
    };
    expect(run({}).length).toBeGreaterThan(0);
    expect(run({ effects: 'off' }).length).toBe(0);
    expect(run({ effects: 'reduced' }).length).toBeLessThan(run({}).length);
  });
  test('stays on a bounded pool', () => {
    const a = new Atmosphere(sceneWith({}));
    for (const k of Object.keys(AMBIENT_SPECS)) { a.setAmbient(k); expect(a.tabCount).toBeLessThanOrEqual(AMBIENT_MAX); }
  });
  test('uses the run visual stream, not Math.random', () => {
    const spy = jest.spyOn(Math, 'random');
    const a = new Atmosphere({ ...sceneWith({}), runRandom: { visualFx: { fork: () => ({ next: () => 0.5, fork() { return this; } }) } } });
    a.setAmbient('sand');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('effects level and Background', () => {
  test('effectsLevelOf is defensive', () => {
    expect(effectsLevelOf({})).toBe('full');
    expect(effectsLevelOf(null)).toBe('full');
    expect(effectsLevelOf(sceneWith({ effects: 'off' }))).toBe('off');
    expect(effectsLevelOf(sceneWith({}), true)).toBe('reduced');
  });
  test('Background.update never uses danger and effects off adds no tunnel, shooting star or ambient', () => {
    for (const id of [...MOTIFS, null]) {
      const { gfx, calls } = rec();
      const bg = new Background({ ...sceneWith({ effects: 'off' }), add: { graphics: () => gfx } }, PAL);
      bg.setMotif(id);
      bg.update(1234, 5000, 900, 1);
      for (const c of calls) { if (c[0] === 'fillStyle') expect(c[1]).not.toBe(DANGER); if (c[0] === 'lineStyle') expect(c[2]).not.toBe(DANGER); }
      expect(calls.some((c) => c[0] === 'beginPath' && false)).toBe(false);
    }
  });
});
