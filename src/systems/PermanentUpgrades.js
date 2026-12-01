/**
 * Permanent, opt-in, softcapped upgrades.
 *
 * Bought ranks never disappear and there is no designer-imposed maximum rank.
 * Gameplay impact approaches finite asymptotes so repeated purchasing gives
 * diminishing returns. Cost rises as ranks rise. Purchased ranks are disabled
 * on official Daily runs and when UPGRADE MODE is off.
 *
 * This is a pure module: bank mutations and persistence are owned by ProfileStore.
 */
import { SCORING } from '../constants.js';

/** Shards per 1000 trick points at the asymptote. Calibrated so rank ~10 pays about +50% of a solid run's shards. */
const CAP_STYLE_DIVIDEND = 18;
export const UPGRADE_CATALOG = Object.freeze([
  { id: 'speed', label: 'RACE SPEED', basePrice: 28, priceScale: 4, curveK: 12, cap: .30 },
  { id: 'hop', label: 'HOP HEIGHT', basePrice: 26, priceScale: 4, curveK: 12, cap: .22 },
  { id: 'flip', label: 'FLIP CONTROL', basePrice: 30, priceScale: 5, curveK: 10, cap: .33 },
  { id: 'canopy', label: 'PARACHUTE FUEL', basePrice: 34, priceScale: 5, curveK: 14, cap: .70 },
  { id: 'airbrake', label: 'AIRBRAKE LIFT', basePrice: 30, priceScale: 4, curveK: 12, cap: .55 },
  { id: 'divebomb', label: 'DIVEBOMB POWER', basePrice: 27, priceScale: 4, curveK: 10, cap: .48 },
  { id: 'bsodGrace', label: 'BSOD HEAD START', basePrice: 48, priceScale: 7, curveK: 18, cap: .25 },
  // Shard Magnet (owner, 2026-11-20): pull strength, duration and how many magnets drop.
  { id: 'magnetMagnitude', label: 'MAGNET MAGNITUDE', basePrice: 32, priceScale: 5, curveK: 10, cap: 1.5 },
  { id: 'magnetMeasure', label: 'MAGNET MEASURE', basePrice: 30, priceScale: 5, curveK: 10, cap: 1.0 },
  { id: 'magnetMyriad', label: 'MYRIAD MAGNETS', basePrice: 36, priceScale: 6, curveK: 12, cap: 1.0 },
  // Speed & Style pass (rev 10). Both join the Daily Draft (rules v3) and obey the same prerequisite tree as the shop.
  // AFTERBURNER: landing-boost burst, its cap, and (R5 milestone) a longer low-drag window.
  { id: 'afterburner', label: 'AFTERBURNER', basePrice: 30, priceScale: 5, curveK: 10, cap: .60 },
  // FLOW KEEPER: flow timeout length and (R5 milestone) sloppy landings keep all flow.
  { id: 'flowKeeper', label: 'FLOW KEEPER', basePrice: 32, priceScale: 5, curveK: 12, cap: .80 },
  // STYLE DIVIDEND (rev 10): an ECONOMY track, not a sled upgrade. `cap` = asymptotic Data Shards paid per 1000 banked
  // trick points (ProfileStore.creditRun). Never in upgradeEffects, a run loadout, a recorded rank sheet or a replay manifest.
  { id: 'styleDividend', label: 'STYLE DIVIDEND', basePrice: 40, priceScale: 6, curveK: 12, cap: CAP_STYLE_DIVIDEND, economy: true },
]);
/**
 * High-tier canopy milestone: successful BSOD Bluffing pressurizes the sail.
 * The original 880ms one-tank-per-flight rule remains intact for every
 * clean run and for purchased ranks below 12. Only an actual earned escape
 * (never merely surviving near the wall) can restore spent canopy fuel.
 *
 * Milestone and coefficients are provisional balancing values; recovery
 * per successive Bluff declines without imposing a hard chain limit.
 */
export const CANOPY_BLUFF_RECOVERY_RANK = 12;
export function canopyBluffRecoveryMs(rank, chain, fullMs) {
  if (!Number.isSafeInteger(rank) || rank < CANOPY_BLUFF_RECOVERY_RANK
      || !Number.isSafeInteger(chain) || chain < 1
      || !Number.isFinite(fullMs) || fullMs <= 0) return 0;
  const milestoneRanks = rank - CANOPY_BLUFF_RECOVERY_RANK + 1;
  const fraction = 0.74 * milestoneRanks / (milestoneRanks + 2) / Math.sqrt(chain);
  return Math.max(0, Math.min(fullMs, fullMs * fraction));
}

/** THERMAL: rotation TrickEvent types that refund canopy fuel (never airBrake or parachute). */
export const THERMAL_ROTATION_TYPES = Object.freeze(['backflip', 'frontflip', 'helicopterCCW', 'helicopterCW', 'corkscrew']);

/** THERMAL: canopy fuel after a refund of `fraction` of the full tank, never above full and never lowered. */
export function thermalRefundedFuelMs(fuelMs, fullMs, fraction) {
  if (!Number.isFinite(fullMs) || fullMs <= 0 || !(fraction > 0)) return Number.isFinite(fuelMs) ? fuelMs : fullMs;
  const cur = Number.isFinite(fuelMs) ? Math.max(0, fuelMs) : fullMs;
  return Math.max(cur, Math.min(fullMs, cur + fullMs * fraction));
}

/** Milestone ranks that unlock a new behaviour (not just a bigger number). */
export const AFTERBURNER_NITRO_RANK = 5;
export const FLOW_KEEPER_SOFT_LANDING_RANK = 5;
/** Landing-boost low-drag window multiplier once NITRO TAIL is reached. */
export const NITRO_TAIL_DRAG_MUL = 1.5;

/** Rank-5 perks of the remaining tracks (rev 10). Each is a new behaviour, not a bigger number. */
export const SLIPSTREAM_RANK = 5;
export const STICK_IT_RANK = 5;
export const KICKFLIP_RANK = 5;
export const THERMAL_RANK = 5;
export const METEOR_RANK = 5;
export const ADRENALINE_RANK = 5;
export const DOUBLE_HOP_RANK = 5;
/** Shard Magnet perks (rev 10): FLOW FEED (magnetMagnitude), AFTERGLOW (magnetMeasure), LODESTONE (magnetMyriad). */
export const FLOW_FEED_RANK = 5;
export const AFTERGLOW_RANK = 5;
export const LODESTONE_RANK = 5;
/** DOUBLE HOP: the extra mid-air hop's impulse as a fraction of the normal hop launch (hopMul applies). */
export const DOUBLE_HOP_IMPULSE_FRAC = 0.65;
/** SLIPSTREAM: linear air drag multiplier while |vx| >= the BLAZING tier (`SCORING.speedStyle[1].minPxS`). */
export const SLIPSTREAM_DRAG_MUL = 0.85;
/** STICK IT: extra landing tolerance in degrees, added to any active Gravity Stabilizer tolerance. */
export const STICK_IT_TOLERANCE_DEG = 8;
/** THERMAL: fraction of full canopy fuel each in-air rotation trick event refunds (chute closed). */
export const THERMAL_REFUND = 0.25;
/** ADRENALINE: speedMul multiplier while the BSOD wall is inside its danger range. */
export const ADRENALINE_SPEED_MUL = 1.1;
/** FLOW FEED: flow-timer ms each shard collected while a magnet is active adds (never above the flow timeout). */
export const FLOW_FEED_MS = 500;
/** AFTERGLOW: magnet ms each shard collected while a magnet is active adds (never above that magnet's full duration). */
export const AFTERGLOW_MS = 150;
/** LODESTONE: magnet ms a run starts with, when magnets drop on that run. */
export const LODESTONE_MS = 5000;

/**
 * Milestones per track, in catalogue order. `rank` and `id` are causal (ruleset); `label`/`desc`/`hidden` are display
 * text. `hidden` entries are real but never advertised by the shop (the BSOD Bluff stays a discovery).
 */
export const UPGRADE_MILESTONES = Object.freeze([
  Object.freeze({ id: 'canopy', rank: CANOPY_BLUFF_RECOVERY_RANK, label: 'BLUFF REFILL', desc: 'BLUFFS REFILL FUEL', hidden: true }),
  Object.freeze({ id: 'afterburner', rank: AFTERBURNER_NITRO_RANK, label: 'NITRO TAIL', desc: 'LONGER BOOST WINDOW' }),
  Object.freeze({ id: 'flowKeeper', rank: FLOW_KEEPER_SOFT_LANDING_RANK, label: 'SOFT LANDING', desc: 'SLOPPY KEEPS FLOW' }),
  Object.freeze({ id: 'hop', rank: DOUBLE_HOP_RANK, label: 'DOUBLE HOP', desc: 'ONE AIR HOP PER JUMP' }),
  Object.freeze({ id: 'speed', rank: SLIPSTREAM_RANK, label: 'SLIPSTREAM', desc: 'LESS DRAG AT BLAZING' }),
  Object.freeze({ id: 'flip', rank: STICK_IT_RANK, label: 'STICK IT', desc: 'WIDER LANDING WINDOW' }),
  Object.freeze({ id: 'airbrake', rank: KICKFLIP_RANK, label: 'KICKFLIP', desc: 'KICK COUNTS AS TRICK' }),
  Object.freeze({ id: 'canopy', rank: THERMAL_RANK, label: 'THERMAL', desc: 'FLIPS REFILL CHUTE' }),
  Object.freeze({ id: 'divebomb', rank: METEOR_RANK, label: 'METEOR', desc: 'DIVE COUNTS AS TRICK' }),
  Object.freeze({ id: 'bsodGrace', rank: ADRENALINE_RANK, label: 'ADRENALINE', desc: 'SPEED UP NEAR BSOD' }),
  Object.freeze({ id: 'magnetMagnitude', rank: FLOW_FEED_RANK, label: 'FLOW FEED', desc: 'MAGNET SHARDS FEED FLOW' }),
  Object.freeze({ id: 'magnetMeasure', rank: AFTERGLOW_RANK, label: 'AFTERGLOW', desc: 'SHARDS EXTEND MAGNET' }),
  Object.freeze({ id: 'magnetMyriad', rank: LODESTONE_RANK, label: 'LODESTONE', desc: 'START WITH A MAGNET' }),
]);

/** Next milestone of a track above `rank`, or null. Hidden milestones are skipped when `visibleOnly`. */
export function nextUpgradeMilestone(id, rank = 0, { visibleOnly = false } = {}) {
  if (!Number.isSafeInteger(rank) || rank < 0) return null;
  let best = null;
  for (const m of UPGRADE_MILESTONES) {
    if (m.id !== id || m.rank <= rank || (visibleOnly && m.hidden)) continue;
    if (!best || m.rank < best.rank) best = m;
  }
  return best;
}

/** Milestones reached by a rank sheet, in catalogue order. */
export function upgradeMilestonesReached(input) {
  const ranks = sanitizeUpgradeRanks(input);
  return UPGRADE_MILESTONES.filter(m => ranks[m.id] >= m.rank);
}

export const UPGRADE_IDS = Object.freeze(UPGRADE_CATALOG.map(u => u.id));
/** Economy tracks pay out in the profile (creditRun) and never touch a run: excluded from loadouts, recorded ranks and Draft. */
export const ECONOMY_UPGRADE_IDS = Object.freeze(UPGRADE_CATALOG.filter(u => u.economy === true).map(u => u.id));
/** Sled tracks only: the ids a run, a replay header or a Draft build may carry. */
export const SLED_UPGRADE_IDS = Object.freeze(UPGRADE_IDS.filter(id => !ECONOMY_UPGRADE_IDS.includes(id)));
const byId = Object.fromEntries(UPGRADE_CATALOG.map(u => [u.id, u]));
const validRank = n => Number.isSafeInteger(n) && n >= 0;
export const emptyUpgradeRanks = () => Object.fromEntries(UPGRADE_IDS.map(id => [id, 0]));

/** Unknown keys and invalid ranks cannot become invisible, ranked gameplay modifiers. */
export function sanitizeUpgradeRanks(input) {
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const ranks = emptyUpgradeRanks();
  for (const id of UPGRADE_IDS) if (validRank(raw[id])) ranks[id] = raw[id];
  return ranks;
}

/** Canonical on-record snapshot: only positive known SLED ranks (never economy tracks), in stable catalogue order. */
export function activeUpgradeRanks(input) {
  const raw = sanitizeUpgradeRanks(input);
  return Object.fromEntries(SLED_UPGRADE_IDS.filter(id => raw[id] > 0).map(id => [id, raw[id]]));
}

/** A null price represents an unrepresentable transaction, never a free purchase. */
export function nextUpgradePrice(id, currentRank = 0) {
  const spec = byId[id];
  if (!spec || !validRank(currentRank)) return null;
  const r = currentRank;
  const price = Math.ceil(spec.basePrice + spec.priceScale * r * (1 + r / 12));
  return Number.isSafeInteger(price) && price >= 1 ? price : null;
}

export function upgradeBenefit(id, rank = 0) {
  const spec = byId[id];
  if (!spec || !validRank(rank) || !rank) return 0;
  return spec.cap * (rank / (rank + spec.curveK));
}

/**
 * STYLE DIVIDEND payout: whole Data Shards for `trickPoints` banked trick points at `rank`.
 * Rate = upgradeBenefit('styleDividend', rank) shards per 1000 points, rounded down. Always a non-negative integer.
 */
export function styleDividendShards(rank, trickPoints) {
  if (!validRank(rank) || !Number.isFinite(trickPoints) || trickPoints <= 0) return 0;
  const n = Math.floor(upgradeBenefit('styleDividend', rank) * trickPoints / 1000);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

export function upgradeEffects(input) {
  const ranks = sanitizeUpgradeRanks(input);
  const b = (id) => upgradeBenefit(id, ranks[id]);
  return Object.freeze({
    speedMul: 1 + b('speed'),
    hopMul: 1 + b('hop'),
    flipMul: 1 + b('flip'),
    canopyFuelMul: 1 + b('canopy'),
    airbrakeLiftMul: 1 + b('airbrake'),
    divebombMul: 1 + b('divebomb'),
    bsodAccelerationMul: 1 - b('bsodGrace'),
    magnetMul: 1 + b('magnetMagnitude'),
    magnetDurationMul: 1 + b('magnetMeasure'),
    magnetSpawnMul: 1 + b('magnetMyriad'),
    landingBoostMul: 1 + b('afterburner'),
    flowTimeoutMul: 1 + b('flowKeeper'),
    boostDragMul: ranks.afterburner >= AFTERBURNER_NITRO_RANK ? NITRO_TAIL_DRAG_MUL : 1,
    // 1 = a sloppy landing keeps all flow (SOFT LANDING); otherwise SCORING.flowSloppyKeep. Timeouts always halve.
    sloppyFlowKeep: ranks.flowKeeper >= FLOW_KEEPER_SOFT_LANDING_RANK ? 1 : SCORING.flowSloppyKeep,
    // Rank-5 perks (neutral below rank 5): drag x, +deg tolerance, bool, refund fraction, bool, speed x.
    slipstreamDragMul: ranks.speed >= SLIPSTREAM_RANK ? SLIPSTREAM_DRAG_MUL : 1,
    stickItToleranceDeg: ranks.flip >= STICK_IT_RANK ? STICK_IT_TOLERANCE_DEG : 0,
    kickflip: ranks.airbrake >= KICKFLIP_RANK,
    thermalRefund: ranks.canopy >= THERMAL_RANK ? THERMAL_REFUND : 0,
    meteor: ranks.divebomb >= METEOR_RANK,
    doubleHop: ranks.hop >= DOUBLE_HOP_RANK,
    adrenalineSpeedMul: ranks.bsodGrace >= ADRENALINE_RANK ? ADRENALINE_SPEED_MUL : 1,
    // Shard Magnet perks (rev 10), neutral below rank 5: flow-timer ms per magnet shard, magnet ms per magnet shard,
    // magnet ms a run starts with.
    flowFeedMs: ranks.magnetMagnitude >= FLOW_FEED_RANK ? FLOW_FEED_MS : 0,
    afterglowMs: ranks.magnetMeasure >= AFTERGLOW_RANK ? AFTERGLOW_MS : 0,
    lodestoneMs: ranks.magnetMyriad >= LODESTONE_RANK ? LODESTONE_MS : 0,
  });
}

/**
 * One rule everywhere: a child track needs `UPGRADE_PREREQ_RANK` ranks of its parent. The shop refuses locked
 * purchases, Daily Draft refuses/clamps locked builds, and runs never apply ranks the tree does not allow
 * (`treeRanks`). Pre-release: no exception for old saves that hold an orphaned rank.
 */
export const UPGRADE_PREREQ_RANK = 3;
export const UPGRADE_PREREQS = Object.freeze({
  afterburner: Object.freeze({ id: 'speed', rank: UPGRADE_PREREQ_RANK }),
  bsodGrace: Object.freeze({ id: 'speed', rank: UPGRADE_PREREQ_RANK }),
  flip: Object.freeze({ id: 'hop', rank: UPGRADE_PREREQ_RANK }),
  airbrake: Object.freeze({ id: 'flip', rank: UPGRADE_PREREQ_RANK }),
  canopy: Object.freeze({ id: 'airbrake', rank: UPGRADE_PREREQ_RANK }),
  divebomb: Object.freeze({ id: 'hop', rank: UPGRADE_PREREQ_RANK }),
  flowKeeper: Object.freeze({ id: 'flip', rank: UPGRADE_PREREQ_RANK }),
  magnetMeasure: Object.freeze({ id: 'magnetMagnitude', rank: UPGRADE_PREREQ_RANK }),
  magnetMyriad: Object.freeze({ id: 'magnetMagnitude', rank: UPGRADE_PREREQ_RANK }),
  // HOP -> FLIP -> FLOW KEEPER -> STYLE DIVIDEND
  styleDividend: Object.freeze({ id: 'flowKeeper', rank: UPGRADE_PREREQ_RANK }),
});

/** `{id, rank}` of the parent a track must reach before it can be bought, or null for a root / unknown track. */
export function upgradePrereq(id) {
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(UPGRADE_PREREQS, id)) return null;
  const p = UPGRADE_PREREQS[id];
  return { id: p.id, rank: p.rank };
}

/** True when the rank sheet satisfies the track's prerequisite. Roots and unknown tracks are always met. */
export function upgradePrereqMet(id, ranksInput) {
  const p = upgradePrereq(id);
  if (!p) return true;
  return sanitizeUpgradeRanks(ranksInput)[p.id] >= p.rank;
}

/**
 * Sanitized ranks with the prerequisite tree enforced. Independent of catalogue order: a child whose parent was
 * zeroed (or never reached rank 3) is zeroed, and that cascades down through any depth. Repeats until nothing
 * changes; ranks only ever fall to 0, so this terminates within one pass per tree level.
 */
export function treeRanks(input) {
  const ranks = sanitizeUpgradeRanks(input);
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of UPGRADE_IDS) {
      if (ranks[id] > 0 && !upgradePrereqMet(id, ranks)) { ranks[id] = 0; changed = true; }
    }
  }
  return ranks;
}

/**
 * A run snapshot is taken ONCE at run start. Daylies must refuse all upgrades;
 * a purchased rank alone has no effect until UPGRADE MODE is explicitly enabled.
 * Ranks the prerequisite tree does not allow are dropped, never applied.
 */
export function upgradeLoadoutForRun(profile, { daily = false } = {}) {
  const ranks = activeUpgradeRanks(treeRanks(profile?.upgrades));
  const enabled = profile?.upgradesEnabled === true && daily !== true && Object.keys(ranks).length > 0;
  return { enabled, ranks: enabled ? ranks : {}, effects: upgradeEffects(enabled ? ranks : {}) };
}

/** Atomic pure transaction: return original identity on any refusal. */
export function purchaseUpgrade(profile, id) {
  if (!profile || typeof profile !== 'object' || !byId[id]) return profile;
  const ranks = sanitizeUpgradeRanks(profile.upgrades);
  const rank = ranks[id];
  if (!upgradePrereqMet(id, ranks)) return profile;
  if (!Number.isSafeInteger(profile.bank) || profile.bank < 0) return profile;
  if (!Number.isSafeInteger(rank + 1)) return profile;
  const price = nextUpgradePrice(id, rank);
  if (price === null || profile.bank < price) return profile;
  return { ...profile, bank: profile.bank - price, upgrades: { ...ranks, [id]: rank + 1 } };
}
