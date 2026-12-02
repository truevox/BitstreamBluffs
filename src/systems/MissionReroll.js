/**
 * Mission reroll (pure). NO Phaser imports, no storage, no clock: the caller passes the UTC day.
 *
 * One chosen mission slot can be swapped for a different offerable mission. The first reroll on each UTC
 * day is free; every later one costs MISSION_REROLL_COST shards from `profile.bank`.
 *
 * Determinism: the replacement is drawn from a stream seeded by `missions:<counter>:reroll:<rerolls>`, where
 * `rerolls` counts every successful reroll on this profile. Two devices with the same profile pick the same
 * replacement, and a refused reroll changes nothing.
 *
 * Atomicity contract (shared with ProfileStore.buyMissionReroll and the shop's purchase()): a refusal returns
 * the SAME profile object it was given, so a caller that saves unconditionally still cannot persist a partial
 * change.
 *
 * Missions.js imports ProfileStore, so this module imports Missions.js and ProfileStore imports nothing from
 * here. ProfileStore.buyMissionReroll takes this function as an argument instead.
 */
import { Rng } from './Rng.js';
import { missionSeed, isOfferable, maxTierForLevel, DEFAULT_TIER_UNLOCK } from './Missions.js';

/** Shards charged for a reroll after today's free one is spent. */
export const MISSION_REROLL_COST = 15;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const nonNeg = (v) => (Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);

/**
 * What the next reroll costs. Free exactly once per UTC day.
 * @param {Object} profile @param {string} todayUtc 'YYYY-MM-DD'
 * @returns {{free:boolean, cost:number}}
 */
export function rerollQuote(profile, todayUtc) {
  const m = profile && profile.missions && typeof profile.missions === 'object' ? profile.missions : {};
  const free = m.freeRerollDay !== todayUtc;
  return { free, cost: free ? 0 : MISSION_REROLL_COST };
}

/**
 * Reroll one active slot. Pure and atomic (see the file header).
 *
 * Refusals, in order: bad slot, bad day, no candidate mission, not enough shards. A candidate is offerable to
 * this profile (isOfferable), within the profile's tier ceiling (maxTierForLevel), and not already in any slot,
 * including the one being rerolled, so the reroll always changes something and never duplicates.
 *
 * @param {Object} profile
 * @param {number} slot index into profile.missions.active
 * @param {{templates:Array, todayUtc:string, tierUnlock?:Object, biomeDefs?:Array, ruleId?:string|null}} o
 * @returns {{ok:boolean, reason:string, profile:Object, free:boolean, cost:number, templateId:(string|null), replacedId:(string|null)}}
 */
export function rerollMissionSlot(profile, slot, o = {}) {
  const p = profile && typeof profile === 'object' ? profile : {};
  const refuse = (reason) => ({ ok: false, reason, profile, free: false, cost: 0, templateId: null, replacedId: null });
  const m = p.missions && typeof p.missions === 'object' ? p.missions : {};
  const active = Array.isArray(m.active) ? m.active.slice() : [];
  if (!Number.isInteger(slot) || slot < 0 || slot >= active.length) return refuse('no-such-slot');
  const todayUtc = typeof o.todayUtc === 'string' && DAY_RE.test(o.todayUtc) ? o.todayUtc : null;
  if (!todayUtc) return refuse('bad-day');

  const replacedId = active[slot];
  const ruleId = o.ruleId !== undefined ? o.ruleId : (m.ruleId || null);
  const biomeDefs = Array.isArray(o.biomeDefs) ? o.biomeDefs : [];
  const maxTier = maxTierForLevel(Number.isFinite(p.level) ? p.level : 1, o.tierUnlock || DEFAULT_TIER_UNLOCK);
  const taken = new Set(active);
  const seen = new Set();
  const pool = (Array.isArray(o.templates) ? o.templates : [])
    .filter((t) => t && typeof t.id === 'string' && t.id)
    .filter((t) => (seen.has(t.id) ? false : seen.add(t.id)))
    .filter((t) => !taken.has(t.id))
    .filter((t) => isOfferable(t, p, ruleId, biomeDefs))
    .filter((t) => !Number.isFinite(t.tier) || t.tier <= maxTier)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  if (!pool.length) return refuse('no-candidate');

  const quote = rerollQuote(p, todayUtc);
  const bank = nonNeg(p.bank);
  if (!quote.free && bank < quote.cost) return refuse('insufficient-shards');

  const counter = nonNeg(m.counter);
  const rerolls = nonNeg(m.rerolls);
  const rng = new Rng(missionSeed(counter, `reroll:${rerolls}`));
  const pick = pool[rng.int(0, pool.length - 1)];

  active[slot] = pick.id;
  // Progress belongs to the mission that was in the slot. The replacement starts at zero.
  const progress = { ...(m.progress && typeof m.progress === 'object' ? m.progress : {}) };
  delete progress[replacedId];
  delete progress[pick.id];

  const next = {
    ...p,
    bank: quote.free ? bank : bank - quote.cost,
    missions: {
      ...m,
      active,
      progress,
      rerolls: rerolls + 1,
      freeRerollDay: quote.free ? todayUtc : (typeof m.freeRerollDay === 'string' ? m.freeRerollDay : null),
    },
  };
  return { ok: true, reason: 'rerolled', profile: next, free: quote.free, cost: quote.cost, templateId: pick.id, replacedId };
}
