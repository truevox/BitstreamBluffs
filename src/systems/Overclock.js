/**
 * OWNER: gameplay engineer. Phaser-free, pure (no Math.random, no Date, no native transcendental math): unit-tested in
 * tests/src/overclock.test.js. CAUSAL (rev 13): its source feeds the ruleset tripwire; it is not in NON_CAUSAL_MODULES.
 *
 * MOMENTUM OVERCLOCK + LANDING SHOCKWAVE (owner issue #232 Part 1, scoped down). One small state object:
 *   { tier 0..OVERCLOCK.maxTier, idleMs (run-clock ms since the last refreshing landing), prevMask (family set of the previous
 *     family landing, bit mask), decayMul (Glitch Mods hook: scales the decay window; default 1) }
 * Families: flip (backflip / frontflip), heli (helicopterCW / CCW), cork (corkscrew), grab (tuckGrab). Air brake and parachute are
 * NOT families and never advance a tier (anti canopy-stall farming, issue #358).
 *
 * Rules (onLanding): PERFECT with a family the previous family landing lacked: tier + 1 (cap) and the timer refreshes. PERFECT or
 * GOOD with any family and nothing new: refresh only. SLOPPY: tier - 1 (timer restarts). A landing with no family changes nothing
 * and does not touch prevMask, so a plain hop between two flips cannot reset the "new family" test. Decay (tick): idleMs reaches
 * decayMs x decayMul with tier > 0: tier - 1 and the timer restarts, so tiers bleed off one at a time. A crash, a shield-absorbed
 * wreck, a respawn or the Shift reset sets tier 0 (onCrash); the BSOD catch ends the run anyway.
 */
import { OVERCLOCK } from '../constants.js';

const FAMILY_BIT = Object.freeze({
  backflip: 1, frontflip: 1, helicopterCW: 2, helicopterCCW: 2, corkscrew: 4, tuckGrab: 8,
});

/** Bit mask of the trick families present in a list of trick types (airBrake / parachute / unknown add nothing). @param {string[]} types */
export function familyMask(types) {
  let m = 0;
  for (const t of types || []) m |= FAMILY_BIT[t] || 0;
  return m;
}

const clampTier = (t) => (t < 0 ? 0 : t > OVERCLOCK.maxTier ? OVERCLOCK.maxTier : t | 0);

/**
 * @param {{startTier?:number, decayMul?:number}} [opts] Glitch Mods hooks: the run starts at startTier (default 0); decayMul scales the decay window (default 1).
 * @returns {{tier:number, idleMs:number, prevMask:number, decayMul:number}}
 */
export function createOverclock(opts = {}) {
  const st = Number(opts && opts.startTier);
  const dm = Number(opts && opts.decayMul);
  return {
    tier: Number.isFinite(st) ? clampTier(st) : 0,
    idleMs: 0,
    prevMask: 0,
    decayMul: Number.isFinite(dm) && dm > 0 ? dm : 1,
  };
}

/** Landing boost multipliers for a tier: { amount, cap }. */
export function boostMuls(tier) {
  const t = clampTier(tier);
  return { amount: 1 + OVERCLOCK.boostAmountPerTier * t, cap: 1 + OVERCLOCK.boostCapPerTier * t };
}

/** Drag multiplier for a tier (1 below dragReliefFromTier). Applies grounded and airborne; gravity is untouched. */
export function dragMul(tier) {
  const t = clampTier(tier);
  if (t < OVERCLOCK.dragReliefFromTier) return 1;
  return 1 - OVERCLOCK.dragReliefPerTier * (t - OVERCLOCK.dragReliefFromTier + 1);
}

/** Shockwave reach in px for a tier (0 at tier 0). */
export function reachPx(tier) {
  return OVERCLOCK.reachPx[clampTier(tier)];
}

/**
 * A landing graded perfect / good / sloppy (never crash: a crash calls onCrash). Mutates `state`.
 * @param {{tier:number, idleMs:number, prevMask:number}} state
 * @param {{quality:string, families?:number|string[], prevFamilies?:number|string[]}} landing `families`: mask or trick types of this
 *   jump; `prevFamilies` defaults to state.prevMask.
 * @returns {{tier:number, previousTier:number, changed:boolean, reason:string, newFamily:boolean, hasFamily:boolean, shockwave:boolean, reach:number}}
 */
export function onLanding(state, landing) {
  const asMask = (v) => (Array.isArray(v) ? familyMask(v) : (v | 0));
  const fam = asMask(landing.families);
  const prev = landing.prevFamilies === undefined ? state.prevMask | 0 : asMask(landing.prevFamilies);
  const previousTier = state.tier;
  const q = landing.quality;
  const hasFamily = fam !== 0;
  const newFamily = (fam & ~prev) !== 0;
  let reason = 'none';
  if (q === 'sloppy') {
    state.tier = clampTier(state.tier - 1);
    state.idleMs = 0;
    reason = state.tier !== previousTier ? 'sloppy' : 'none';
  } else if (q === 'perfect' || q === 'good') {
    if (hasFamily) {
      if (q === 'perfect' && newFamily) {
        state.tier = clampTier(state.tier + 1);
        reason = state.tier !== previousTier ? 'family' : 'cap';
      } else reason = 'refresh';
      state.idleMs = 0;
    }
  }
  if (hasFamily) state.prevMask = fam;
  const shockwave = q === 'perfect' && hasFamily && state.tier >= 1;
  return {
    tier: state.tier, previousTier, changed: state.tier !== previousTier, reason, newFamily, hasFamily,
    shockwave, reach: shockwave ? reachPx(state.tier) : 0,
  };
}

/**
 * Run-clock decay. Mutates `state`. @param {{tier:number, idleMs:number, decayMul:number}} state @param {number} dtMs
 * @returns {{changed:boolean, tier:number, reason:string}} reason 'decay' when a tier bled off.
 */
export function tick(state, dtMs) {
  if (state.tier <= 0) { state.idleMs = 0; return { changed: false, tier: state.tier, reason: 'none' }; }
  state.idleMs += dtMs;
  if (state.idleMs < OVERCLOCK.decayMs * state.decayMul) return { changed: false, tier: state.tier, reason: 'none' };
  state.tier -= 1;
  state.idleMs = 0;
  return { changed: true, tier: state.tier, reason: 'decay' };
}

/** A crash of any kind (real, shield-absorbed, grace, Shift reset): tier 0, timer cleared, family memory kept clean. */
export function onCrash(state) {
  const changed = state.tier !== 0;
  state.tier = 0;
  state.idleMs = 0;
  state.prevMask = 0;
  return { changed, tier: 0, reason: 'crash' };
}

/** Numeric order of a stable hazard id `chunk:ordinal` (any other id sorts last, by string). */
function idOrder(a, b) {
  const pa = /^(\d+):(\d+)$/.exec(String(a));
  const pb = /^(\d+):(\d+)$/.exec(String(b));
  if (pa && pb) return (Number(pa[1]) - Number(pb[1])) || (Number(pa[2]) - Number(pb[2]));
  if (pa) return -1;
  if (pb) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Which hazards a shockwave from landing x with `reach` px shatters. Ground-placed whitelisted hazards whose centre lies in
 * [x, x + reach], not already hit or shattered or destroyed, and not an open Gear Gate (passable: nothing to break). Deterministic
 * order: centre x ascending, then stable id (chunk, ordinal). Pure: does not mutate the hazards.
 * @param {Iterable<{hid:string, cx:number, hit?:boolean, shattered?:boolean, destroyed?:boolean, open?:boolean, def:{id:string, placement?:string}}>} hazards
 * @param {number} x @param {number} reach
 * @returns {string[]} stable ids
 */
export function selectShatterTargets(hazards, x, reach) {
  if (!(reach > 0)) return [];
  const hits = [];
  for (const h of hazards || []) {
    if (!h || !h.def || h.hit || h.shattered || h.destroyed) continue;
    if (h.def.placement === 'air') continue;
    if (!OVERCLOCK.shatterWhitelist.includes(h.def.id)) continue;
    if (h.def.id === 'gearGate' && h.open) continue;
    if (!(h.cx >= x && h.cx <= x + reach)) continue;
    hits.push(h);
  }
  hits.sort((a, b) => (a.cx - b.cx) || idOrder(a.hid, b.hid));
  return hits.map((h) => h.hid);
}

/** Kick (px/s) for `n` shattered hazards in one wave: shatterKickPxS each, capped at shatterKickMaxPxS. */
export function shatterKick(n) {
  const k = OVERCLOCK.shatterKickPxS * (n > 0 ? n : 0);
  return k > OVERCLOCK.shatterKickMaxPxS ? OVERCLOCK.shatterKickMaxPxS : k;
}
