/**
 * Run Glitch Mods: the pure module (cards, effects, eligibility), the hooks it feeds (PhysicsTuner, ScoreManager, Overclock), the
 * record / ledger / replay-setup round trip of the mod id, board membership, and the draft UI helpers. The RunScene-level cases
 * (MOON BOOTS hop, GLASS CANNON grace, replay restore) live in glitch-mods-runscene.test.js.
 */
import { jest } from '@jest/globals';
import fs from 'node:fs';
import { REG, SCENES, SCORING, GAME_WIDTH } from '../../src/constants.js';
import {
  GLITCH_MODS, GLITCH_MOD_IDS, GLITCH_DRAFT_SIZE, GLITCH_MOD_NONE, LODESTONE_ALL_RUN_MS, draftCards, hash32, glitchDraftEligible,
  composeEffects, scoreOptionsFor, overclockOptionsFor, isGlitchModId, sanitizeGlitchModId,
} from '../../src/systems/GlitchMods.js';
import { upgradeEffects, DOUBLE_HOP_IMPULSE_FRAC } from '../../src/systems/PermanentUpgrades.js';
import { PhysicsTuner } from '../../src/systems/PhysicsTuner.js';
import { ScoreManager } from '../../src/systems/ScoreManager.js';
import { createOverclock, tick as ocTick, onCrash as ocCrash } from '../../src/systems/Overclock.js';
import { OVERCLOCK } from '../../src/constants.js';
import { SaveStore, sanitizeRun, verifyLedgerHash, UPGRADE_LEDGER_HASH_V, LEDGER_HASH_V } from '../../src/systems/SaveStore.js';
import { boardsFor, competingBoard, isRankable, onBoard } from '../../src/systems/Ranking.js';
import { resolveReplaySetup } from '../../src/systems/replay/manifest.js';
import { hasGlyph, measureText } from '../../src/ui/PixelFont.js';
import {
  cardRects, noModRect, CARD, initialSelection, moveSelection, numberKeyIndex, selectionId, SEL_NONE, draftEligibleForRegistry,
  startRunOrDraft, commitChoice, DRAFT_AUTO_MS,
} from '../../src/ui/ModDraftLayout.js';
import { PALETTE_KEYS } from '../../src/constants.js';

const BASE = upgradeEffects({});
const eff = (id, base = BASE) => composeEffects(base, id);
const phys = (fx, ctx = {}) => new PhysicsTuner().getEffective({ upgradeEffects: fx, zones: [], ...ctx });

describe('the mod table', () => {
  test('8 mods, frozen, ids match keys, stable order', () => {
    expect(GLITCH_MOD_IDS).toEqual(['doubleHop', 'moonBoots', 'heavyMetal', 'overclocked', 'lineLord', 'lodestone', 'slowWall', 'glassCannon']);
    expect(Object.isFrozen(GLITCH_MODS)).toBe(true);
    for (const id of GLITCH_MOD_IDS) {
      const m = GLITCH_MODS[id];
      expect(m.id).toBe(id);
      expect(Object.isFrozen(m)).toBe(true);
      expect(Object.isFrozen(m.effects)).toBe(true);
    }
  });

  test('names <= 14 chars, descriptions <= 34, drawable by the pixel font, colour is a palette key (never danger)', () => {
    for (const m of Object.values(GLITCH_MODS)) {
      expect(m.name.length).toBeLessThanOrEqual(14);
      expect(m.desc.length).toBeLessThanOrEqual(34);
      for (const ch of m.name + m.desc) expect(hasGlyph(ch)).toBe(true);
      expect(PALETTE_KEYS).toContain(m.color);
      expect(m.color).not.toBe('danger');
    }
  });

  test('no mod touches a shard payout (the economy stays stable)', () => {
    for (const m of Object.values(GLITCH_MODS)) for (const k of Object.keys(m.effects)) expect(k).not.toMatch(/shard|dividend|payout/i);
  });

  test('every name fits a card at scale 2 on at most 2 lines', () => {
    for (const m of Object.values(GLITCH_MODS)) for (const w of m.name.split(' ')) expect(measureText(w) * 2).toBeLessThanOrEqual(CARD.w - 14);
  });
});

describe('the seeded draw', () => {
  test('same seed -> same 3 distinct valid cards, every time', () => {
    for (const seed of ['alpha', 'daily-2026-12-02', '', '12345', 'x'.repeat(200)]) {
      const a = draftCards(seed);
      expect(draftCards(seed)).toEqual(a);
      expect(a).toHaveLength(GLITCH_DRAFT_SIZE);
      expect(new Set(a).size).toBe(GLITCH_DRAFT_SIZE);
      for (const id of a) expect(isGlitchModId(id)).toBe(true);
    }
  });

  test('distribution over 200 seeds: every mod is offered, roughly 3/8 of the time; positions are not biased to one mod', () => {
    const offered = Object.fromEntries(GLITCH_MOD_IDS.map((id) => [id, 0]));
    const first = Object.fromEntries(GLITCH_MOD_IDS.map((id) => [id, 0]));
    const distinct = new Set();
    for (let i = 0; i < 200; i++) {
      const cards = draftCards(`seed-${i}`);
      distinct.add(cards.join(','));
      for (const id of cards) offered[id] += 1;
      first[cards[0]] += 1;
    }
    for (const id of GLITCH_MOD_IDS) {
      expect(offered[id]).toBeGreaterThan(200 * (3 / 8) * 0.6);
      expect(offered[id]).toBeLessThan(200 * (3 / 8) * 1.4);
      expect(first[id]).toBeGreaterThan(5);
    }
    expect(distinct.size).toBeGreaterThan(100);
  });

  test('the draw is a pure function of seed + salt (hash is stable, no sim RNG, no clock)', () => {
    expect(hash32('abc')).toBe(hash32('abc'));
    expect(hash32('abc')).not.toBe(hash32('abd'));
    const src = fs.readFileSync(new URL('../../src/systems/GlitchMods.js', import.meta.url), 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now/);
  });
});

describe('eligibility matrix', () => {
  const ok = { upgradesEnabled: true };
  test('eligible only with upgrade mode on and no excluded mode', () => {
    expect(glitchDraftEligible(ok)).toBe(true);
    expect(glitchDraftEligible({})).toBe(false);
    expect(glitchDraftEligible({ upgradesEnabled: false })).toBe(false);
    for (const k of ['dailyOfficial', 'bsodGym', 'replay', 'takeover', 'guest', 'practice', 'coach', 'attract']) {
      expect(glitchDraftEligible({ ...ok, [k]: true })).toBe(false);
    }
    expect(glitchDraftEligible({ ...ok, dailyMode: 'draft' })).toBe(false);
    expect(glitchDraftEligible({ ...ok, dailyMode: 'classic' })).toBe(true);
    expect(glitchDraftEligible(null)).toBe(false);
  });

  test('draftEligibleForRegistry reads the Title / Game Over one-shot flags and fails closed', () => {
    const reg = (o) => ({ get: (k) => o[k] });
    const base = { [REG.PROFILE]: { upgradesEnabled: true }, [REG.DAILY_OFFICIAL]: false, [REG.DAILY_MODE]: 'classic' };
    expect(draftEligibleForRegistry(reg(base))).toBe(true);
    expect(draftEligibleForRegistry(reg({ ...base, [REG.PROFILE]: { upgradesEnabled: false } }))).toBe(false);
    expect(draftEligibleForRegistry(reg({ ...base, [REG.PROFILE]: null }))).toBe(false);
    expect(draftEligibleForRegistry(reg({ ...base, [REG.DAILY_OFFICIAL]: true }))).toBe(false);
    expect(draftEligibleForRegistry(reg({ ...base, [REG.DAILY_MODE]: 'draft' }))).toBe(false);
    expect(draftEligibleForRegistry(reg({ ...base, [REG.BSOD_GYM]: true }))).toBe(false);
    expect(draftEligibleForRegistry(reg({ ...base, [REG.GUEST_PRACTICE]: {} }))).toBe(false);
    expect(draftEligibleForRegistry(reg({ ...base, [REG.GHOST_REPLAY]: {} }))).toBe(false);
    expect(draftEligibleForRegistry(reg({ ...base, [REG.TAKEOVER]: {} }))).toBe(false);
    expect(draftEligibleForRegistry({ get() { throw new Error('boom'); } })).toBe(false);
    expect(draftEligibleForRegistry(undefined)).toBe(false);
  });

  test('startRunOrDraft: draft scene when eligible, RunScene otherwise; always clears a stale pick first', () => {
    const mk = (profile) => {
      const m = new Map([[REG.PROFILE, profile], [REG.GLITCH_MOD, 'moonBoots']]);
      return { registry: { get: (k) => m.get(k), set: (k, v) => m.set(k, v), remove: (k) => m.delete(k) }, scene: { start: jest.fn() }, m };
    };
    const a = mk({ upgradesEnabled: true });
    expect(startRunOrDraft(a)).toBe(true);
    expect(a.scene.start).toHaveBeenCalledWith(SCENES.MOD_DRAFT);
    expect(a.m.has(REG.GLITCH_MOD)).toBe(false);
    const b = mk({ upgradesEnabled: false });
    expect(startRunOrDraft(b)).toBe(false);
    expect(b.scene.start).toHaveBeenCalledWith(SCENES.RUN);
    expect(b.m.has(REG.GLITCH_MOD)).toBe(false);
  });
});

describe('each mod\'s effects', () => {
  test('stock / unknown ids return the base effects untouched', () => {
    expect(composeEffects(BASE, null)).toBe(BASE);
    expect(composeEffects(BASE, 'none')).toBe(BASE);
    expect(composeEffects(BASE, 'nope')).toBe(BASE);
    expect(sanitizeGlitchModId('none')).toBeNull();
    expect(sanitizeGlitchModId('moonBoots')).toBe('moonBoots');
  });

  test('DOUBLE HOP grants the rank-5 perk flag (and the tuner exposes the impulse fraction)', () => {
    const fx = eff('doubleHop');
    expect(fx.doubleHop).toBe(true);
    expect(BASE.doubleHop).toBe(false);
    expect(phys(fx).doubleHopFrac).toBe(DOUBLE_HOP_IMPULSE_FRAC);
    expect(phys(BASE).doubleHopFrac).toBe(0);
  });

  test('MOON BOOTS: hop x1.25, airborne gravity x0.9, landing boost x0.85; grounded gravity untouched', () => {
    const fx = eff('moonBoots');
    expect(fx.hopMul).toBeCloseTo(1.25, 12);
    expect(fx.landingBoostMul).toBeCloseTo(0.85, 12);
    expect(phys(fx, { airborne: true }).gravityPxS2 / phys(BASE, { airborne: true }).gravityPxS2).toBeCloseTo(0.9, 12);
    expect(phys(fx, { airborne: false }).gravityPxS2).toBe(phys(BASE, { airborne: false }).gravityPxS2);
    expect(phys(fx).hopMul).toBeCloseTo(1.25, 12);
  });

  test('HEAVY METAL: grounded drag x0.85, gravity x1.08, hop x0.9; airborne drag untouched', () => {
    const fx = eff('heavyMetal');
    const g = phys(fx, { airborne: false }), b = phys(BASE, { airborne: false });
    expect(g.gravityPxS2 / b.gravityPxS2).toBeCloseTo(1.08, 12);
    expect(g.frictionAir / b.frictionAir).toBeCloseTo(0.85, 12);
    expect(g.groundResist / b.groundResist).toBeCloseTo(0.85, 12);
    expect(g.hopMul).toBeCloseTo(0.9, 12);
    expect(phys(fx, { airborne: true }).frictionAir).toBe(phys(BASE, { airborne: true }).frictionAir);
    expect(phys(fx, { airborne: true }).gravityPxS2 / phys(BASE, { airborne: true }).gravityPxS2).toBeCloseTo(1.08, 12);
  });

  test('OVERCLOCKED: starts at tier 1, the decay window is x1.5 (decays a third slower)', () => {
    const o = overclockOptionsFor(eff('overclocked'));
    expect(o).toEqual({ startTier: 1, decayMul: 1.5 });
    const st = createOverclock(o);
    expect(st.tier).toBe(1);
    ocTick(st, OVERCLOCK.decayMs * 1.4);
    expect(st.tier).toBe(1);
    ocTick(st, OVERCLOCK.decayMs * 0.2);
    expect(st.tier).toBe(0);
    const plain = createOverclock(overclockOptionsFor(BASE));
    expect(plain).toEqual(createOverclock());
    st.tier = 2; ocCrash(st);
    expect(st.tier).toBe(0);
  });

  test('LINE LORD: line cap +0.5 and a 2.5 s bank (ScoreManager options); stock is unchanged', () => {
    const o = scoreOptionsFor(eff('lineLord'));
    expect(o).toEqual({ lineBankMs: 2500, lineMulMax: SCORING.lineMulMax + 0.5 });
    const s = new ScoreManager(o);
    const jump = () => { s.addTrick({ type: 'backflip', count: 1, rotationDeg: 360, airtimeMs: 0 }); return s.onLanding({ quality: 'good' }); };
    for (let i = 0; i < 30; i++) jump();
    expect(s.getLineMul()).toBe(2.5);
    let banked = false;
    for (let t = 0; t < 2490; t += 10) if (s.tick(10, { grounded: true }).lineBanked) banked = true;
    expect(banked).toBe(false);
    expect(s.getLineBankFrac()).toBeGreaterThan(0.95);
    for (let t = 0; t < 30; t += 10) if (s.tick(10, { grounded: true }).lineBanked) banked = true;
    expect(banked).toBe(true);
    // stock: 1.5 s and a 2.0 cap
    const st = new ScoreManager();
    expect(st.options).not.toHaveProperty('lineBankMs');
    for (let i = 0; i < 30; i++) { st.addTrick({ type: 'backflip', count: 1, rotationDeg: 360, airtimeMs: 0 }); st.onLanding({ quality: 'good' }); }
    expect(st.getLineMul()).toBe(SCORING.lineMulMax);
    let sb = false;
    for (let t = 0; t < SCORING.lineBankMs + 20; t += 10) if (st.tick(10, { grounded: true }).lineBanked) sb = true;
    expect(sb).toBe(true);
  });

  test('LODESTONE: a whole-run magnet flag with a finite sentinel time', () => {
    const fx = eff('lodestone');
    expect(fx.lodestoneAllRun).toBe(true);
    expect(fx.lodestoneMs).toBe(LODESTONE_ALL_RUN_MS);
    expect(Number.isFinite(fx.lodestoneMs)).toBe(true);
    expect(BASE.lodestoneMs).toBe(0);
  });

  test('SLOW WALL: BSOD acceleration x0.7 (stacks with BSOD HEAD START), trick points x0.9', () => {
    const fx = eff('slowWall');
    expect(fx.bsodAccelerationMul).toBeCloseTo(0.7, 12);
    const up = upgradeEffects({ speed: 3, bsodGrace: 6 });
    expect(eff('slowWall', up).bsodAccelerationMul).toBeCloseTo(up.bsodAccelerationMul * 0.7, 12);
    expect(scoreOptionsFor(fx)).toEqual({ trickPointsMul: 0.9 });
  });

  test('GLASS CANNON: trick points x1.4, no Style Shields, no opening grace; the flat perfect bonus is not scaled', () => {
    const fx = eff('glassCannon');
    expect(fx.noOpeningGrace).toBe(true);
    const o = scoreOptionsFor(fx);
    expect(o).toEqual({ trickPointsMul: 1.4, noStyleShield: true });
    const base = new ScoreManager(), gc = new ScoreManager(o);
    const jump = (s, q = 'good') => { s.addTrick({ type: 'backflip', count: 1, rotationDeg: 360, airtimeMs: 0 }); return s.onLanding({ quality: q }); };
    const a = jump(base), b = jump(gc);
    expect(b.banked / a.banked).toBeCloseTo(1.4, 1);
    const p = jump(gc, 'perfect');
    expect(p.bonus).toBe(SCORING.perfectLandingBonus);
    const flags = [];
    const s2 = new ScoreManager(o), s3 = new ScoreManager();
    for (let i = 0; i < 12; i++) { flags.push([jump(s2, 'perfect').styleShield, jump(s3, 'perfect').styleShield]); }
    expect(flags.some(([g]) => g)).toBe(false);
    expect(flags.some(([, n]) => n)).toBe(true);
  });

  test('combines multiplicatively with permanent upgrades (HOP HEIGHT x MOON BOOTS)', () => {
    const up = upgradeEffects({ hop: 8 });
    const fx = eff('moonBoots', up);
    expect(fx.hopMul).toBeCloseTo(up.hopMul * 1.25, 12);
    expect(eff('doubleHop', upgradeEffects({ hop: 5 })).doubleHop).toBe(true);
    expect(Object.isFrozen(fx)).toBe(true);
  });
});

describe('the mod id on the run record', () => {
  let n = 0;
  const rec = (over = {}) => {
    n += 1;
    const r = {
      version: 1, id: `gm-${n}`, seed: 'alpha', dailyRuleId: 'none', startedAt: 1000, endedAt: 2000, durationMs: 1000, score: 100,
      distanceM: 50, trickPoints: 0, tricks: {}, bestCombo: 1, maxAirtimeMs: 0, cause: 'crash', hashV: UPGRADE_LEDGER_HASH_V,
      modded: true, boosts: [], upgradeRanks: {}, dailyOfficial: false, ...over,
    };
    r.ledgerHash = SaveStore.computeLedgerHash(r);
    return r;
  };

  test('round trip: sanitize keeps the id and the hash still verifies', () => {
    const r = rec({ glitchMod: 'moonBoots' });
    const back = sanitizeRun(JSON.parse(JSON.stringify(r)));
    expect(back.glitchMod).toBe('moonBoots');
    expect(verifyLedgerHash(back)).toBe(true);
  });

  test('the hash covers the mod: swapping or stripping it fails verification; mod-free v3 hashes are unchanged', () => {
    const r = rec({ glitchMod: 'moonBoots' });
    expect(verifyLedgerHash({ ...r, glitchMod: 'glassCannon' })).toBe(false);
    const stripped = { ...r }; delete stripped.glitchMod;
    expect(verifyLedgerHash(stripped)).toBe(false);
    const clean = rec();
    expect(verifyLedgerHash(sanitizeRun(clean))).toBe(true);
    expect(SaveStore.computeLedgerHash(rec({ glitchMod: 'moonBoots' }))).not.toBe(SaveStore.computeLedgerHash(rec({ glitchMod: 'lodestone' })));
  });

  test('junk ids are dropped by the sanitizer', () => {
    expect(sanitizeRun(rec({ glitchMod: 'bogus' })).glitchMod).toBeUndefined();
    expect(sanitizeRun(rec({ glitchMod: 'none' })).glitchMod).toBeUndefined();
  });

  test('a modded run is on the OPEN board only', () => {
    const r = sanitizeRun(rec({ glitchMod: 'glassCannon' }));
    expect(r.modded).toBe(true);
    expect(boardsFor(r)).toEqual(['open']);
    expect(isRankable(r)).toBe(false);
    expect(onBoard(r, 'pure')).toBe(false);
    expect(competingBoard(r)).toBe('open');
  });

  test('replay setup restores the RECORDED mod from a tape header, and null for none / junk', () => {
    const tape = { dailyRuleId: 'none', syncLevel: 3, magnetsDrop: true, kodiaksOn: false, upgradeRanks: null, boosts: [], glitchMod: 'lineLord' };
    expect(resolveReplaySetup(tape).glitchMod).toBe('lineLord');
    expect(resolveReplaySetup({ ...tape, glitchMod: undefined }).glitchMod).toBeNull();
    expect(resolveReplaySetup({ ...tape, glitchMod: 'junk' }).glitchMod).toBeNull();
    expect(LEDGER_HASH_V).toBe(2);
  });
});

describe('draft UI helpers', () => {
  test('3 cards fit the 480 canvas side by side without overlapping; touch-sized hit areas', () => {
    const r = cardRects();
    expect(r).toHaveLength(3);
    expect(r[0].x).toBeGreaterThanOrEqual(0);
    expect(r[2].x + r[2].w).toBeLessThanOrEqual(GAME_WIDTH);
    for (let i = 1; i < 3; i++) expect(r[i].x).toBeGreaterThanOrEqual(r[i - 1].x + r[i - 1].w);
    for (const c of r) { expect(c.w).toBeGreaterThanOrEqual(22); expect(c.h).toBeGreaterThanOrEqual(22); }
    const nm = noModRect();
    expect(nm.h).toBeGreaterThanOrEqual(32); // the 32 native px phone touch minimum (DESIGN.md)
    expect(nm.y).toBeGreaterThan(r[0].y + r[0].h);
  });

  test('selection model: pre-highlight the last pick for THIS seed, move clamps, NO MOD is a selection', () => {
    const cards = draftCards('alpha');
    expect(initialSelection(cards, 'alpha', null)).toBe(1);
    expect(initialSelection(cards, 'alpha', { seed: 'alpha', id: cards[2] })).toBe(2);
    expect(initialSelection(cards, 'alpha', { seed: 'alpha', id: GLITCH_MOD_NONE })).toBe(SEL_NONE);
    expect(initialSelection(cards, 'alpha', { seed: 'beta', id: cards[2] })).toBe(1);
    expect(initialSelection(cards, 'alpha', { seed: 'alpha', id: 'moonshine' })).toBe(1);
    expect(moveSelection(0, -1)).toBe(0);
    expect(moveSelection(2, 1)).toBe(2);
    expect(moveSelection(1, 1)).toBe(2);
    expect(moveSelection(SEL_NONE, -1)).toBe(0);
    expect(moveSelection(SEL_NONE, 1)).toBe(2);
    expect(['1', '2', '3', '0', '4', 'a', '12', 1].map((k) => numberKeyIndex(k))).toEqual([0, 1, 2, -1, -1, -1, -1, -1]);
    expect(selectionId(cards, 0)).toBe(cards[0]);
    expect(selectionId(cards, SEL_NONE)).toBe(GLITCH_MOD_NONE);
  });

  test('commitChoice hands the pick to RunScene and remembers it per seed; junk becomes NO MOD', () => {
    const m = new Map();
    const reg = { get: (k) => m.get(k), set: (k, v) => m.set(k, v) };
    expect(commitChoice(reg, 'alpha', 'moonBoots')).toBe('moonBoots');
    expect(m.get(REG.GLITCH_MOD)).toBe('moonBoots');
    expect(m.get(REG.GLITCH_MOD_MEMORY)).toEqual({ seed: 'alpha', id: 'moonBoots' });
    expect(commitChoice(reg, 'alpha', 'bogus')).toBe(GLITCH_MOD_NONE);
    expect(DRAFT_AUTO_MS).toBe(3000);
  });
});
