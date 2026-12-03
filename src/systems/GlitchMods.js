/**
 * OWNER: gameplay engineer. Phaser-free and pure (no Math.random, no Date, no native transcendental math): unit-tested in
 * tests/src/glitch-mods.test.js. CAUSAL (rev 13): its source feeds the ruleset tripwire; it is not in NON_CAUSAL_MODULES.
 *
 * RUN GLITCH MODS: a roguelite "pick 1 of 3" modifier chosen BEFORE RunScene starts (src/scenes/ModDraftScene.js). The pick is a
 * run constant, frozen at create() like the upgrade loadout: the simulation never sees pick timing. Every mod is a small frozen
 * `effects` object that existing hooks already consume:
 *
 *   PhysicsTuner context (`ctx.upgradeEffects`)   hopMul, doubleHop, gravityMul, airGravityMul, groundDragMul
 *   RunScene landing boost                         landingBoostMul
 *   BsodPursuit config                             bsodAccelerationMul
 *   ScoreManager options                           trickPointsMul, lineBankMs, lineMulMax, noStyleShield
 *   Overclock createOverclock                      startTier, decayMul
 *   RunScene.resolveCrash / grantLodestone          noOpeningGrace, lodestoneMs + lodestoneAllRun
 *
 * `composeEffects(base, modId)` folds a mod onto the permanent-upgrade effects: multiplicative keys MULTIPLY with the upgrade
 * value, boolean keys OR, the rest are absolute. No mod changes a shard payout (the economy stays stable). The card draw is a pure
 * function of the seed string (`seed|glitchmods|v1` -> 32-bit FNV-1a -> mulberry32), never one of the sim's RNG streams.
 */
import { SCORING } from '../constants.js';

/** Sentinel magnet time (ms) for LODESTONE: the magnet never ticks down (RunScene), so this only needs to be large and finite. */
export const LODESTONE_ALL_RUN_MS = 3600000;

/** Effect keys that multiply with the same key from permanent upgrades (missing = 1). */
const MUL_KEYS = Object.freeze(['hopMul', 'landingBoostMul', 'bsodAccelerationMul', 'gravityMul', 'airGravityMul', 'groundDragMul', 'trickPointsMul']);
/** Effect keys that OR with the upgrade value. */
const BOOL_KEYS = Object.freeze(['doubleHop', 'noStyleShield', 'noOpeningGrace', 'lodestoneAllRun']);

const freezeMod = (m) => Object.freeze({ ...m, effects: Object.freeze({ ...m.effects }) });

/** Id -> mod. Order is the stable draw order (never reorder: it feeds the seeded draw). Names <= 14 chars, descs <= 34, ASCII only. */
export const GLITCH_MODS = Object.freeze({
  doubleHop: freezeMod({ id: 'doubleHop', name: 'DOUBLE HOP', desc: 'ONE EXTRA HOP IN MID-AIR', color: 'cyan',
    effects: { doubleHop: true } }),
  moonBoots: freezeMod({ id: 'moonBoots', name: 'MOON BOOTS', desc: 'HOP +25%, FLOATY, WEAK BOOST', color: 'lime',
    effects: { hopMul: 1.25, airGravityMul: 0.9, landingBoostMul: 0.85 } }),
  heavyMetal: freezeMod({ id: 'heavyMetal', name: 'HEAVY METAL', desc: 'FAST ON THE GROUND, LOW HOP', color: 'amber',
    effects: { groundDragMul: 0.85, gravityMul: 1.08, hopMul: 0.9 } }),
  overclocked: freezeMod({ id: 'overclocked', name: 'OVERCLOCKED', desc: 'START AT OVERCLOCK 1, SLOW DECAY', color: 'magenta',
    // decayMul scales the decay WINDOW: x1.5 = the tier bleeds off a third slower
    effects: { overclockStartTier: 1, overclockDecayMul: 1.5 } }),
  lineLord: freezeMod({ id: 'lineLord', name: 'LINE LORD', desc: 'BIGGER LINE, SLOWER TO BANK', color: 'cyan',
    effects: { lineMulMaxBonus: 0.5, lineBankMs: 2500 } }),
  lodestone: freezeMod({ id: 'lodestone', name: 'LODESTONE', desc: 'SHARD MAGNET ALL RUN', color: 'magenta',
    effects: { lodestoneMs: LODESTONE_ALL_RUN_MS, lodestoneAllRun: true } }),
  slowWall: freezeMod({ id: 'slowWall', name: 'SLOW WALL', desc: 'BSOD CREEPS, TRICKS PAY -10%', color: 'lime',
    effects: { bsodAccelerationMul: 0.7, trickPointsMul: 0.9 } }),
  glassCannon: freezeMod({ id: 'glassCannon', name: 'GLASS CANNON', desc: 'TRICKS PAY +40%, NO SAFETY NETS', color: 'amber',
    effects: { trickPointsMul: 1.4, noStyleShield: true, noOpeningGrace: true } }),
});

export const GLITCH_MOD_IDS = Object.freeze(Object.keys(GLITCH_MODS));
export const GLITCH_DRAFT_SIZE = 3;
/** Draft salt (versioned): changing it reshuffles every seed's cards. */
export const GLITCH_DRAFT_SALT = '|glitchmods|v1';
/** The explicit "NO MOD" choice (Esc / B). Stored in the registry so a retry keeps it highlighted; never on a record. */
export const GLITCH_MOD_NONE = 'none';

/** @returns {boolean} a known mod id (never 'none'). */
export function isGlitchModId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(GLITCH_MODS, id);
}

/** @returns {string|null} the id when it is a known mod, else null (junk, 'none', undefined all read as no mod). */
export function sanitizeGlitchModId(id) {
  return isGlitchModId(id) ? id : null;
}

/** The mod object for an id, or null. */
export function glitchMod(id) {
  return isGlitchModId(id) ? GLITCH_MODS[id] : null;
}

/** 32-bit FNV-1a of a string (UTF-16 code units). Stable, dependency-free. */
export function hash32(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a tiny seeded generator returning floats in [0, 1). Local to the draw; the sim's streams are untouched. */
function mulberry32(a) {
  let t = a >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The 3 distinct card ids for a run seed (a partial Fisher-Yates over GLITCH_MOD_IDS). Same seed, same cards, always.
 * @param {string} seed
 * @returns {string[]}
 */
export function draftCards(seed) {
  const rnd = mulberry32(hash32(String(seed) + GLITCH_DRAFT_SALT));
  const pool = [...GLITCH_MOD_IDS];
  for (let i = 0; i < GLITCH_DRAFT_SIZE; i++) {
    const j = i + Math.floor(rnd() * (pool.length - i));
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  return pool.slice(0, GLITCH_DRAFT_SIZE);
}

/**
 * Whether a run may show the draft at all (the same exclusions the boosts and upgrades use). Pure: the caller passes plain flags.
 * UPGRADE MODE must be on; never the official Daily, Daily Draft, BSOD Gym, a replay / ghost, a takeover, guest practice, a coach
 * simulation or the attract reel.
 * @param {{upgradesEnabled?:boolean, dailyOfficial?:boolean, dailyMode?:string, bsodGym?:boolean, replay?:boolean, takeover?:boolean,
 *   guest?:boolean, practice?:boolean, coach?:boolean, attract?:boolean}} f
 * @returns {boolean}
 */
export function glitchDraftEligible(f) {
  const x = f || {};
  if (x.upgradesEnabled !== true) return false;
  if (x.dailyOfficial === true || x.dailyMode === 'draft') return false;
  if (x.bsodGym === true || x.replay === true || x.takeover === true || x.guest === true || x.practice === true) return false;
  if (x.coach === true || x.attract === true) return false;
  return true;
}

/**
 * Fold a mod onto the permanent-upgrade effects. Returns `base` itself for no / unknown mod. Multiplicative keys multiply with the
 * upgrade value (so MOON BOOTS stacks with HOP HEIGHT), booleans OR, everything else is absolute. The result is frozen.
 * @param {Object} base `upgradeEffects()` output
 * @param {string|null|undefined} modId
 * @returns {Object}
 */
export function composeEffects(base, modId) {
  const mod = glitchMod(modId);
  if (!mod) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(mod.effects)) {
    if (MUL_KEYS.includes(k)) out[k] = (Number.isFinite(base?.[k]) ? base[k] : 1) * v;
    else if (BOOL_KEYS.includes(k)) out[k] = base?.[k] === true || v === true;
    else out[k] = v;
  }
  return Object.freeze(out);
}

/**
 * ScoreManager option overrides for a mod's effects (ONLY the non-default keys, so a stock run's options object is unchanged).
 * @param {Object} fx composed effects
 * @returns {{trickPointsMul?:number, lineBankMs?:number, lineMulMax?:number, noStyleShield?:boolean}}
 */
export function scoreOptionsFor(fx) {
  const o = {};
  if (fx && Number.isFinite(fx.trickPointsMul) && fx.trickPointsMul !== 1) o.trickPointsMul = fx.trickPointsMul;
  if (fx && Number.isFinite(fx.lineBankMs) && fx.lineBankMs > 0) o.lineBankMs = fx.lineBankMs;
  if (fx && Number.isFinite(fx.lineMulMaxBonus) && fx.lineMulMaxBonus !== 0) o.lineMulMax = SCORING.lineMulMax + fx.lineMulMaxBonus;
  if (fx && fx.noStyleShield === true) o.noStyleShield = true;
  return o;
}

/** Overclock create options for composed effects. @returns {{startTier:number, decayMul:number}} */
export function overclockOptionsFor(fx) {
  return {
    startTier: fx && Number.isFinite(fx.overclockStartTier) ? fx.overclockStartTier : 0,
    decayMul: fx && Number.isFinite(fx.overclockDecayMul) && fx.overclockDecayMul > 0 ? fx.overclockDecayMul : 1,
  };
}
