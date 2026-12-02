/**
 * OWNER: core-logic engineer. NO Phaser imports. Never emits events (RunScene does, from return values).
 * Public signatures are a contract - do not change without updating src/ARCHITECTURE.md.
 *
 * Scoring rules: design doc section 6.1 + constants SCORING.
 *
 *   distance     +1 pt per whole metre (monotonic furthest distance).
 *   trick value  base(type) x rotationFactor(count) x airtimeFactor(airtimeMs)
 *                rotationFactor(n) = 2^n - 1   (1, 3, 7, 15 ... "harder = exponentially higher", pillar 4)
 *                airtimeFactor(t)  = 1 + min(t, 2500) / 2500   (1.0 .. 2.0)
 *                A TrickEvent reports the CUMULATIVE count of rotations so far (a double flip arrives as count 1
 *                and then count 2), so addTrick() pays only the increase over what that trick type was already
 *                worth in this combo (never double pays).
 *   velocity     VELOCITY BONUS: when the trick event carries a finite speedPxS (horizontal |vx|), its worth is also
 *                multiplied by the SCORING.speedStyle tier mul (FAST / BLAZING / LUDICROUS; none below the first
 *                tier). Applied to the cumulative worth, so the pay-only-the-increase model is unchanged.
 *   combo        x1, +0.25 per UNIQUE flip / helicopter type (SCORING.comboStepTypes; air brake and parachute keep
 *                their points but do not step) before landing; applies to all pending trick points when the landing
 *                banks them; resets on landing.
 *   flow         run-level multiplier x1.0..x3.0 that survives landings. A perfect (+0.25) / good (+0.15) landing after
 *                >= 1 combo-step trick (flip / helicopter; air brake or parachute alone do not count) raises it. ANY
 *                perfect / good landing refreshes the timeout (`flowTimeoutMs` option, default SCORING.flowTimeoutMs, 9 s of run time fed through
 *                tick()). Sloppy after tricks halves the bonus above 1.0; a shield-absorbed hit halves it
 *                (onShieldHit); the timeout halves it and restarts the timer (cleared, i.e. lost, once the bonus is
 *                below SCORING.flowClearBelow); crash / Shift reset clear it. It multiplies banked trick points (on top
 *                of combo) using the value AFTER this landing's gain. Distance and flat bonuses are never multiplied.
 *   landing      perfect = +20 flat (not multiplied); sloppy/good just bank; crash forfeits the whole pending combo.
 *   reset        Shift: pending combo dropped, SCORING.resetPenaltyPoints deducted (total floored at 0).
 *
 * SIM_REVISION 13 layer:
 *   grab         'tuckGrab': worth base x holdFactor(count 1..3) x airtimeFactor x speed tier (linear, not 2^n - 1).
 *   style mix    >= SCORING.styleMixFamilies distinct trick families (flip / heli / cork / grab) in one jump = +1 comboStep.
 *   last second  a rotation increment completed <= SCORING.lastSecondMs before a clean landing is paid again x 0.5.
 *   THE LINE     a clean landing's banked points go into linePot instead of trickPoints (lineLandings += 1,
 *                lineMul = min(lineMulMax, 1 + lineMulStep x (landings - 1))). The pot banks x lineMul after lineBankMs
 *                continuously grounded (tick), immediately on a sloppy landing (ends the line), leniently on a shield-
 *                absorbed mid-air hit and on bankLine() (run end). A crash / Shift reset / wreck respawn loses it. The
 *                perfect-landing flat bonus still pays at once. getTotal() never includes the unbanked pot.
 *   streak       consecutive perfect landings that carried >= 1 combo-step trick (trickless perfects are neutral;
 *                good / sloppy / crash / reset break it). Every SCORING.styleShieldEvery-th such landing in the run raises
 *                `styleShield` on the landing result (RunScene grants the charge).
 */
import { SCORING } from '../constants.js';
import pmath from './pmath.js';

/**
 * @param {number} count completed rotations (>=1)
 * @returns {number}
 */
export function rotationFactor(count) {
  const n = Math.max(1, Math.min(8, Math.floor(count) || 1));
  return pmath.pow(2, n) - 1;
}

/**
 * VELOCITY BONUS tier for a speed (SCORING.speedStyle). Pure.
 * @param {number} speedPxS horizontal speed |vx| in px/s.
 * @returns {{index:number, label:string, mul:number}|null} highest tier whose minPxS <= speedPxS; null below the first
 *   tier or for a non-finite speed.
 */
export function speedTier(speedPxS) {
  if (!Number.isFinite(speedPxS)) return null;
  const tiers = SCORING.speedStyle;
  for (let i = tiers.length - 1; i >= 0; i--) {
    if (speedPxS >= tiers[i].minPxS) return { index: i, label: tiers[i].label, mul: tiers[i].mul };
  }
  return null;
}

/**
 * @param {number} airtimeMs
 * @returns {number} 1..2
 */
export function airtimeFactor(airtimeMs) {
  const t = Math.max(0, Math.min(2500, Number(airtimeMs) || 0));
  return 1 + t / 2500;
}

/**
 * @typedef {Object} ScoreSnapshot
 * @property {number} total          integer, never negative.
 * @property {number} distancePoints
 * @property {number} trickPoints    banked trick + perfect-landing points.
 * @property {number} distanceM      furthest distance, metres (not rounded).
 * @property {number} multiplier     current combo multiplier.
 * @property {string[]} comboTricks  unique trick types in pending combo.
 * @property {number} pendingPoints  unbanked trick points (before multiplier).
 * @property {number} bestCombo      highest multiplier reached this run.
 * @property {number} [penaltyPoints] total deducted by emergency resets (additive field).
 * @property {number} [bonusPoints]   immediate bonus points (shards, near misses, milestones); included in `total`.
 * @property {number} [shards]        shard bonuses collected.
 * @property {number} [nearMisses]    near-miss bonuses awarded.
 * @property {number} [milestones]    milestone bonuses awarded.
 * @property {{shard:number,nearMiss:number,milestone:number,shatter:number}} [bonusByKind] points per bonus kind.
 * @property {Object<string,number>} [comboCounts] additive: highest count per trick type in the pending combo.
 * @property {number} [flow]            additive: current flow multiplier (1..SCORING.flowMax).
 * @property {number} [flowTimeoutFrac] additive: remaining flow timeout 0..1 (0 when flow is 1).
 * @property {number} [bestFlow]        additive: best flow reached this run.
 * @property {number} [linePot]         additive (rev 13): unbanked THE LINE points (not in `total`).
 * @property {number} [lineMul]         additive: current line multiplier (1 when the pot is empty).
 * @property {number} [lineBankFrac]    additive: grounded progress toward banking, 0..1 (0 when the pot is empty).
 * @property {number} [lineLandings]    additive: clean landings in the current line.
 * @property {number} [perfectStreak]   additive: current perfect-with-trick streak.
 */

/**
 * What a flow-affecting call did. RunScene emits EVT.FLOW_CHANGED when `changed && !lost`, EVT.FLOW_LOST when `lost`.
 * @typedef {Object} FlowChange
 * @property {boolean} changed  flow value differs from before.
 * @property {boolean} lost     flow was cleared from a value above 1 (a 'timeout' halving that leaves flow above 1 is NOT lost).
 * @property {number} previous  flow before the call.
 * @property {number} flow      flow after the call.
 * @property {'gain'|'halved'|'crash'|'reset'|'timeout'|'none'} reason  'timeout' with lost=false is a timeout halving.
 * @property {number} timeoutFrac remaining timeout 0..1 after the call.
 * @property {number} best      best flow this run.
 */

const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Bonus for finishing a 500 m sector: milestoneBasePoints x min(sector, milestoneMaxSector) (sector 1 = first 500 m),
 * so it is linear and capped at 1000 points from sector 10 on.
 * @param {number} sector 1-based
 * @returns {number} 0 for sector < 1
 */
export function milestoneBonus(sector) {
  const n = Math.floor(Number(sector) || 0);
  return n >= 1 ? SCORING.milestoneBasePoints * Math.min(n, SCORING.milestoneMaxSector) : 0;
}

/** Trick family for STYLE MIX (null = not a family: air brake / parachute). */
const FAMILY = {
  backflip: 'flip', frontflip: 'flip', helicopterCCW: 'heli', helicopterCW: 'heli', corkscrew: 'cork', tuckGrab: 'grab',
};
/** Types whose count increase is a ROTATION (LAST SECOND applies to these only). */
const ROTATION_TYPES = ['backflip', 'frontflip', 'helicopterCCW', 'helicopterCW', 'corkscrew'];

/**
 * Linear worth factor of a hold-tuck grab (1, 2, 3 at 350 / 700 / 1050 ms of continuous hold).
 * @param {number} count
 * @returns {number} 1..SCORING.tuckGrabMaxCount
 */
export function grabFactor(count) {
  return Math.max(1, Math.min(SCORING.tuckGrabMaxCount, Math.floor(count) || 1));
}

/** Number of distinct STYLE MIX families in a set of trick types. Pure. @param {string[]} types @returns {number} */
export function trickFamilyCount(types) {
  const fams = new Set();
  for (const t of types || []) if (FAMILY[t]) fams.add(FAMILY[t]);
  return fams.size;
}

const NAME_PARTS = {
  backflip: 'BACKFLIP',
  frontflip: 'FRONTFLIP',
  helicopterCCW: 'HELI',
  helicopterCW: 'HELI',
  corkscrew: 'CORKSCREW',
  tuckGrab: 'GRAB',
  airBrake: 'AIR BRAKE',
  parachute: 'PARACHUTE',
};
const SHORT_PARTS = { 'AIR BRAKE': 'BRAKE', PARACHUTE: 'CHUTE' };
const NAME_ORDER = ['BACKFLIP', 'FRONTFLIP', 'HELI', 'CORKSCREW', 'GRAB', 'AIR BRAKE', 'PARACHUTE'];
const COUNT_WORDS = ['', '', 'DOUBLE ', 'TRIPLE ', 'QUAD '];

/**
 * Display name for the tricks banked in one jump, e.g. "DOUBLE BACKFLIP + HELI". Pure.
 * Degrades: short part names (BRAKE, CHUTE), then "N-TRICK COMBO" (N = total tricks incl. repeats).
 * @param {Array<string|{type:string,count?:number}>} tricks type strings (repeats add up) or {type,count} objects.
 * @param {number} [maxChars] default SCORING.comboNameMaxChars.
 * @returns {string} uppercase; '' when there are no known tricks.
 */
export function comboName(tricks, maxChars = SCORING.comboNameMaxChars) {
  const counts = {};
  let total = 0;
  for (const t of tricks || []) {
    const type = typeof t === 'string' ? t : t && t.type;
    const n = typeof t === 'string' ? 1 : Math.max(1, Math.floor(t.count) || 1);
    const part = NAME_PARTS[type];
    if (!part) continue;
    counts[part] = (counts[part] || 0) + n;
    total += n;
  }
  const build = (short) =>
    NAME_ORDER.filter((p) => counts[p])
      .map((p) => {
        const n = counts[p];
        const label = short && SHORT_PARTS[p] ? SHORT_PARTS[p] : p;
        return n >= 5 ? `${n}X ${label}` : COUNT_WORDS[n] + label;
      })
      .join(' + ');
  if (!total) return '';
  let name = build(false);
  if (name.length > maxChars) name = build(true);
  if (name.length > maxChars) name = `${total}-TRICK COMBO`;
  return name;
}

export class ScoreManager {
  /** @param {{pxPerMeter?:number, flowTimeoutMs?:number, flowSloppyKeep?:number, extraComboStepTypes?:string[], lineBankMs?:number,
   *   lineMulMax?:number, trickPointsMul?:number, noStyleShield?:boolean}} [options]
   *   Glitch Mods hooks (all optional; absent = the SCORING constants / 1 / false, and they stay OUT of `options` then):
   *   `lineBankMs` grounded ms before the line pot banks, `lineMulMax` the line multiplier cap, `trickPointsMul` multiplies each
   *   landing's banked trick points (never the flat perfect bonus, distance or shards), `noStyleShield` stops the STYLE SHIELD cadence.
   *   `extraComboStepTypes` (KICKFLIP, R5 airbrake): trick types that count as combo steps in addition to
   *   SCORING.comboStepTypes (default none). */
  constructor(options = {}) {
    // Run CONFIG (not mutable state): upgrade tracks lengthen the flow timeout (FLOW KEEPER) and, at the SOFT LANDING
    // milestone, let a sloppy landing keep all flow. Timeouts and shield hits always halve at SCORING.flowSloppyKeep.
    // Resolved values live inside `options` (a savestate-schema field) so a restored scene keeps them.
    const t = options && options.flowTimeoutMs, k = options && options.flowSloppyKeep;
    const extra = options && Array.isArray(options.extraComboStepTypes)
      ? [...new Set(options.extraComboStepTypes.filter((x) => typeof x === 'string'))] : [];
    this.options = {
      ...options,
      flowTimeoutMs: Number.isFinite(t) && t > 0 ? t : SCORING.flowTimeoutMs,
      flowSloppyKeep: Number.isFinite(k) && k >= 0 && k <= 1 ? k : SCORING.flowSloppyKeep,
      extraComboStepTypes: extra,
    };
    /** @type {Object<string,number>} points already paid this combo, per trick type. */
    this.paid = {};
    this.reset();
  }

  /** THE LINE bank time (ms): option `lineBankMs` (LINE LORD) or SCORING.lineBankMs. */
  _lineBankMs() {
    const v = this.options.lineBankMs;
    return Number.isFinite(v) && v > 0 ? v : SCORING.lineBankMs;
  }

  /** THE LINE multiplier cap: option `lineMulMax` (LINE LORD) or SCORING.lineMulMax. */
  _lineMulMax() {
    const v = this.options.lineMulMax;
    return Number.isFinite(v) && v >= 1 ? v : SCORING.lineMulMax;
  }

  /** Reset everything for a new run. @returns {void} */
  reset() {
    this.distanceM = 0;
    this.trickPoints = 0;
    this.penaltyPoints = 0;
    this.bonusPoints = 0;
    this.bonusCounts = { shard: 0, nearMiss: 0, milestone: 0, shatter: 0 };
    this.bonusByKind = { shard: 0, nearMiss: 0, milestone: 0, shatter: 0 };
    this.pending = 0;
    this.comboTricks = [];
    this.paid = {};
    this.bestCombo = SCORING.comboStart;
    this.counts = {};
    this.flow = SCORING.flowStart;
    this.flowRemainingMs = 0;
    this.bestFlow = SCORING.flowStart;
    this.lastMilestoneSector = 0;
    // SIM_REVISION 13: THE LINE, LAST SECOND, perfect streak, STYLE SHIELD cadence.
    this.linePot = 0;
    this.lineLandings = 0;
    this.lineGroundMs = 0;
    this.lineAirMs = 0;
    this.lastRotAtMs = -1;
    this.lastRotValue = 0;
    this.perfectStreak = 0;
    this.perfectTrickLandings = 0;
  }

  /**
   * Report current distance. Monotonic: only increases the stored furthest distance.
   * @param {number} meters
   * @returns {boolean} true if the whole-metre value increased (caller emits DISTANCE_CHANGED / SCORE_CHANGED).
   */
  setDistance(meters) {
    if (!(meters > this.distanceM)) return false;
    const before = Math.floor(this.distanceM);
    this.distanceM = meters;
    return Math.floor(meters) > before;
  }

  /** True for a combo-step trick: SCORING.comboStepTypes plus the run's `extraComboStepTypes` option (KICKFLIP). */
  _isComboStep(type) {
    return SCORING.comboStepTypes.includes(type) || this.options.extraComboStepTypes.includes(type);
  }

  /**
   * Register a trick performed mid-air (from TrickTracker). Provisional until landing.
   * @param {{type:string,count:number,rotationDeg:number,airtimeMs:number,speedPxS?:number,timeMs?:number}} trick TrickEvent from
   *   TrickTracker; additive `speedPxS` = horizontal speed |vx| px/s when the trick fired (VELOCITY BONUS; absent or
   *   non-finite = no bonus); additive `timeMs` = run clock when it fired (LAST SECOND; absent = no last-second credit).
   * @returns {{value:number, isNew:boolean, multiplier:number, speedTier:(string|null)}} value = provisional points
   *   ADDED by this event, before the combo multiplier. isNew = this type raised the multiplier (false for air brake /
   *   parachute). speedTier = additive: label of the velocity tier applied, or null.
   */
  addTrick(trick) {
    const base = SCORING.trickBase[trick.type] || 0;
    const firstOfType = !this.comboTricks.includes(trick.type);
    if (firstOfType) this.comboTricks.push(trick.type);
    const isNew = firstOfType && this._isComboStep(trick.type);
    this.counts[trick.type] = Math.max(this.counts[trick.type] || 0, Math.floor(trick.count) || 1);
    const tier = speedTier(trick.speedPxS);
    const factor = trick.type === 'tuckGrab' ? grabFactor(trick.count) : rotationFactor(trick.count);
    const worth = base * factor * airtimeFactor(trick.airtimeMs) * (tier ? tier.mul : 1);
    const before = this.paid[trick.type] || 0;
    const value = Math.max(0, Math.round(worth - before));
    this.paid[trick.type] = before + value;
    this.pending += value;
    // LAST SECOND bookkeeping: the most recent rotation increment and when (run clock) it was paid.
    if (value > 0 && ROTATION_TYPES.includes(trick.type) && Number.isFinite(trick.timeMs)) {
      this.lastRotAtMs = trick.timeMs;
      this.lastRotValue = value;
    }
    const multiplier = this.getMultiplier();
    if (multiplier > this.bestCombo) this.bestCombo = multiplier;
    return { value, isNew, multiplier, speedTier: tier ? tier.label : null };
  }

  /**
   * Landing: bank pending tricks x multiplier x flow, add perfect bonus, reset combo. A crash landing forfeits everything.
   * @param {{quality:'perfect'|'good'|'sloppy'|'crash'}} landing LandingResult from TrickTracker.
   *   Pass the already graded quality (classifyLanding with the mid-spin penalty applied).
   * @param {{zoneScoreMul?:number, timeMs?:number}} [opts] additive: `timeMs` = run clock at touchdown (LAST SECOND).
   *   Additive (W3) `zoneScoreMul`: bonus multiplier from terrain-mod zones the sled
   *   is standing in at the landing (Crystal Cavern's echo zone). Bounded by the caller; clamped to
   *   >= 1 here so a mod can never reduce a payout, only add to it. Multiplies the banked trick points
   *   only - never the perfect-landing flat bonus or distance points, so the echo cannot inflate the
   *   parts of a score that are meant to be identical everywhere.
   * @returns {{banked:number, bonus:number, multiplierUsed:number, flowUsed:number, flowChange:FlowChange,
   *   comboName:string, styleMix:boolean, lastSecond:number, perfectStreak:number, styleShield:boolean,
   *   linePot:number, lineMul:number, lineLandings:number, lineBanked:(null|{points:number,lineMul:number,landings:number})}}
   *   `banked` = pending x combo x flowUsed (the points THIS landing earned; they go to the line pot, or bank at once on a sloppy
   *   landing); styleMix = the combo carried the extra STYLE MIX step; lastSecond = extra pending points added by LAST
   *   SECOND; perfectStreak = streak after this landing; styleShield = this landing is a STYLE SHIELD milestone;
   *   lineBanked = a line bank this landing triggered (sloppy). banked = pending x combo x flowUsed; flowUsed is the flow AFTER this landing's gain (so the first
   *   clean trick landing already pays), or the flow carried in when nothing was gained; comboName = display name of
   *   the jump's tricks ('' if none), captured before the combo clears.
   */
  onLanding(landing, opts) {
    const multiplierUsed = this.getMultiplier();
    const styleMix = this._styleMix();
    const name = comboName(this.comboTricks.map((type) => ({ type, count: this.counts[type] })));
    if (landing && landing.quality === 'crash') {
      const flowUsed = this.flow;
      this._clearCombo();
      this.perfectStreak = 0;
      const crashFlow = this._clearFlow('crash');
      const lost = this._loseLine();
      if (lost) crashFlow.lineLost = lost;
      return { banked: 0, bonus: 0, multiplierUsed, flowUsed, flowChange: crashFlow, comboName: name,
        styleMix: false, lastSecond: 0, perfectStreak: 0, styleShield: false, linePot: this.linePot, lineMul: this.getLineMul(),
        lineLandings: this.lineLandings, lineBanked: null };
    }
    const hadTricks = this.comboTricks.length > 0;
    // KICKFLIP's extra step types never farm flow from a micro-touch (a short AirBrake touchdown pays no boost either).
    const microTouch = !!(landing && landing.shortAirBrakeTouchdown);
    const hadStep = this.comboTricks.some((t) => SCORING.comboStepTypes.includes(t)
      || (!microTouch && this.options.extraComboStepTypes.includes(t)));
    const q = landing && landing.quality;
    const clean = q === 'perfect' || q === 'good';
    let flowChange;
    if (clean && hadStep) {
      const step = q === 'perfect' ? SCORING.flowPerfectStep : SCORING.flowGoodStep;
      flowChange = this._setFlow(Math.min(SCORING.flowMax, this.flow + step), 'gain');
    } else if (q === 'sloppy' && hadTricks && this.flow > SCORING.flowStart) {
      // the halving applies after this landing banks (the sloppy jump is still paid at the flow it was flown with)
      // SOFT LANDING (flowSloppyKeep 1) keeps flow untouched: not halved, not lost.
      flowChange = this.options.flowSloppyKeep >= 1 ? this._flowChange(this.flow, 'none') : null;
    } else {
      flowChange = this._flowChange(this.flow, 'none');
    }
    const flowUsed = this.flow;
    const zoneMul = Math.max(1, (opts && Number.isFinite(opts.zoneScoreMul) ? opts.zoneScoreMul : 1));
    // LAST SECOND: the final rotation increment landed within lastSecondMs of a clean touchdown pays again x lastSecondFrac.
    let lastSecond = 0;
    const nowMs = opts && Number.isFinite(opts.timeMs) ? opts.timeMs : NaN;
    if (clean && this.lastRotAtMs >= 0 && this.lastRotValue > 0 && Number.isFinite(nowMs)
        && nowMs - this.lastRotAtMs <= SCORING.lastSecondMs && this.comboTricks.length > 0) {
      lastSecond = Math.round(this.lastRotValue * SCORING.lastSecondFrac);
    }
    const tpm = this.options.trickPointsMul;
    const banked = Math.round((this.pending + lastSecond) * multiplierUsed * flowUsed * zoneMul
      * (Number.isFinite(tpm) && tpm > 0 ? tpm : 1));
    const bonus = q === 'perfect' ? SCORING.perfectLandingBonus : 0;
    this.trickPoints += bonus;
    // perfect-with-trick streak / STYLE SHIELD cadence (trickless perfect: neutral)
    let styleShield = false;
    if (q === 'perfect' && hadStep) {
      this.perfectStreak += 1;
      this.perfectTrickLandings += 1;
      styleShield = this.options.noStyleShield !== true && this.perfectTrickLandings % SCORING.styleShieldEvery === 0;
    } else if (q !== 'perfect') {
      this.perfectStreak = 0;
    }
    // THE LINE: clean landings pour into the pot; a sloppy landing adds its own points then banks the whole pot.
    let lineBanked = null;
    if (banked > 0) {
      this.linePot += banked;
      this.lineLandings += 1;
    }
    this.lineGroundMs = 0;
    this.lineAirMs = 0;
    if (q === 'sloppy') lineBanked = this._bankLine();
    this._clearCombo();
    if (!flowChange) {
      flowChange = this._halveFlow('halved', this.options.flowSloppyKeep);
    }
    if (clean && this.flow > SCORING.flowStart) {
      this.flowRemainingMs = this.options.flowTimeoutMs;
      flowChange.timeoutFrac = 1;
    }
    if (lineBanked) flowChange.lineBanked = lineBanked;
    return { banked, bonus, multiplierUsed, flowUsed, flowChange, comboName: name, zoneMul, styleMix, lastSecond,
      perfectStreak: this.perfectStreak, styleShield, linePot: this.linePot, lineMul: this.getLineMul(),
      lineLandings: this.lineLandings, lineBanked };
  }

  /**
   * Advance the flow timeout. Call every frame with the frame delta (run clock, excludes pause); never wall clock.
   * Each expiry halves the bonus above 1.0 and restarts the timer; when the bonus falls below
   * SCORING.flowClearBelow flow is cleared instead.
   * Also advances THE LINE bank timer: while `opts.grounded` the pot's grounded time grows by dtMs (leaving the ground resets
   * it); at SCORING.lineBankMs the pot banks (the returned change then carries `lineBanked`). A missing `opts.grounded`
   * counts as airborne.
   * @param {number} dtMs
   * @param {{grounded?:boolean}} [opts]
   * @returns {FlowChange} reason 'timeout': `lost` false = halved (emit FLOW_CHANGED), `lost` true = cleared (FLOW_LOST).
   *   Additive `lineBanked` ({points, lineMul, landings}) when this tick banked the line.
   */
  tick(dtMs, opts) {
    const dt = Math.max(0, Number(dtMs) || 0);
    let change = null;
    if (this.flow > SCORING.flowStart) {
      this.flowRemainingMs -= dt;
      if (this.flowRemainingMs <= 0) {
        change = this._halveFlow('timeout');
        if (!change.lost) {
          this.flowRemainingMs = this.options.flowTimeoutMs;
          change.timeoutFrac = 1;
        }
      }
    }
    if (!change) change = this._flowChange(this.flow, 'none');
    // THE LINE bank timer: ground time counts; so does a brief bump (air up to lineAirGraceMs). Real air restarts it.
    if (opts && opts.grounded) this.lineAirMs = 0;
    else this.lineAirMs += dt;
    if (this.lineAirMs <= SCORING.lineAirGraceMs) {
      this.lineGroundMs += dt;
      if (this.linePot > 0 && this.lineGroundMs >= this._lineBankMs()) change.lineBanked = this._bankLine();
    } else {
      this.lineGroundMs = 0;
    }
    return change;
  }

  /**
   * A hit absorbed by Hashed Backup: halve the flow bonus (like a sloppy landing) and keep everything else. The pending
   * combo, its paid baseline and the tracker's counts stay consistent, so tricks finished after a mid-air hazard hit are
   * paid exactly once.
   * @param {boolean} [dropCombo] also discard the pending combo (use when the sled is respawned and the tracker reset).
   * @returns {FlowChange} reason 'halved' (changed false when flow was already 1).
   */
  onShieldHit(dropCombo = false) {
    // THE LINE: a shield-absorbed mid-air hit banks the pot (lenient); a wreck + respawn (dropCombo) loses it.
    let lineBanked = null;
    let lineLost = null;
    if (dropCombo) {
      this._clearCombo();
      lineLost = this._loseLine();
    } else lineBanked = this._bankLine();
    const change = this.flow <= SCORING.flowStart ? this._flowChange(this.flow, 'none') : this._halveFlow('halved');
    if (lineBanked) change.lineBanked = lineBanked;
    if (lineLost) change.lineLost = lineLost;
    return change;
  }

  /**
   * Run end without a crash (quit, survived window, limits): bank the line pot at its current multiplier.
   * @returns {null|{points:number,lineMul:number,landings:number}} null when the pot was empty.
   */
  bankLine() {
    return this._bankLine();
  }

  /**
   * Crash (real or negated by a respawn): discard pending tricks and combo and clear flow.
   * @returns {FlowChange}
   */
  onCrash() {
    this._clearCombo();
    this.perfectStreak = 0;
    const change = this._clearFlow('crash');
    const lost = this._loseLine();
    if (lost) change.lineLost = lost;
    return change;
  }

  /**
   * Pay milestone bonuses for every whole sector (SCORING.milestoneEveryM) newly completed up to distanceM; never pays
   * a sector twice. Reaching 500 m pays sector 1 (100), 1000 m pays sector 2 (200), and so on.
   * @param {number} distanceM furthest distance, metres.
   * @returns {Array<{sector:number, points:number, distanceM:number}>} newly paid sectors (usually empty); the scene
   *   emits EVT.MILESTONE for each.
   */
  checkMilestones(distanceM) {
    const out = [];
    const reached = Math.floor((Number(distanceM) || 0) / SCORING.milestoneEveryM);
    while (this.lastMilestoneSector < reached) {
      const sector = ++this.lastMilestoneSector;
      const points = milestoneBonus(sector);
      this.addBonus(points, 'milestone');
      out.push({ sector, points, distanceM: sector * SCORING.milestoneEveryM });
    }
    return out;
  }

  /**
   * FLOW FEED (rev 10): add `ms` to the flow timeout while flow is above 1. The timer never goes above its full
   * `options.flowTimeoutMs`. Pure bookkeeping: no event, no change to the flow multiplier itself.
   * @param {number} ms
   * @returns {boolean} true when the remaining timeout changed
   */
  feedFlow(ms) {
    const add = Number(ms);
    if (!(add > 0) || !(this.flow > SCORING.flowStart)) return false;
    const next = Math.min(this.options.flowTimeoutMs, this.flowRemainingMs + add);
    if (!(next > this.flowRemainingMs)) return false;
    this.flowRemainingMs = next;
    return true;
  }

  /** @returns {number} current flow multiplier. */
  getFlow() {
    return this.flow;
  }

  /** @returns {number} remaining flow timeout 0..1 (0 when flow is 1). */
  getFlowTimeoutFraction() {
    if (this.flow <= SCORING.flowStart) return 0;
    return Math.max(0, Math.min(1, this.flowRemainingMs / this.options.flowTimeoutMs));
  }

  /** @returns {string} display name of the pending combo ('' if empty). */
  getComboName() {
    return comboName(this.comboTricks.map((type) => ({ type, count: this.counts[type] })));
  }

  /**
   * Shift emergency reset: drop pending combo, deduct SCORING.resetPenaltyPoints (floor 0 total).
   *   Also clears flow.
   * @returns {{comboPenalty:number, pointsLost:number, flowChange:FlowChange}} comboPenalty = number of unique
   *   tricks dropped.
   */
  penalizeReset() {
    const comboPenalty = this.comboTricks.length;
    this._clearCombo();
    this.perfectStreak = 0;
    const flowChange = this._clearFlow('reset');
    const lost = this._loseLine();
    if (lost) flowChange.lineLost = lost;
    const pointsLost = Math.min(SCORING.resetPenaltyPoints, this.getSnapshot().total);
    this.penaltyPoints += pointsLost;
    return { comboPenalty, pointsLost, flowChange };
  }

  /**
   * Immediate bonus (not part of the pending combo, not multiplied, survives crashes and resets).
   * @param {number} points non-negative; rounded, NaN / negatives count as 0.
   * @param {'shard'|'nearMiss'|'milestone'|'shatter'} kind unknown kinds add points but are not counted per kind.
   * @returns {ScoreSnapshot}
   */
  addBonus(points, kind) {
    const pts = Math.max(0, Math.round(Number(points) || 0));
    this.bonusPoints += pts;
    if (kind in this.bonusCounts) {
      this.bonusCounts[kind]++;
      this.bonusByKind[kind] += pts;
    }
    return this.getSnapshot();
  }

  /** @returns {number} current multiplier = 1 + 0.25 * unique flip / helicopter types (SCORING.comboStepTypes). */
  getMultiplier(trickTypes = this.comboTricks) {
    const steps = trickTypes.filter((t) => this._isComboStep(t)).length
      + (trickFamilyCount(trickTypes) >= SCORING.styleMixFamilies ? 1 : 0);
    return SCORING.comboStart + SCORING.comboStep * steps;
  }

  /** @returns {boolean} the pending combo spans >= SCORING.styleMixFamilies trick families (the extra STYLE MIX step). */
  _styleMix() {
    return trickFamilyCount(this.comboTricks) >= SCORING.styleMixFamilies;
  }

  /** @returns {number} THE LINE multiplier: min(lineMulMax, 1 + lineMulStep x (landings - 1)); 1 with an empty pot. */
  getLineMul() {
    if (!(this.linePot > 0) || this.lineLandings < 1) return 1;
    return Math.min(this._lineMulMax(), round2(1 + SCORING.lineMulStep * (this.lineLandings - 1)));
  }

  /** @returns {number} 0..1 grounded progress toward the line bank (0 with an empty pot). */
  getLineBankFrac() {
    if (!(this.linePot > 0)) return 0;
    return Math.max(0, Math.min(1, this.lineGroundMs / this._lineBankMs()));
  }

  /** Bank the pot x lineMul into trickPoints and clear the line. @returns {null|{points:number,lineMul:number,landings:number}} */
  _bankLine() {
    if (!(this.linePot > 0)) {
      this.linePot = 0;
      this.lineLandings = 0;
      this.lineGroundMs = 0;
    this.lineAirMs = 0;
      return null;
    }
    const lineMul = this.getLineMul();
    const points = Math.round(this.linePot * lineMul);
    const landings = this.lineLandings;
    this.trickPoints += points;
    this.linePot = 0;
    this.lineLandings = 0;
    this.lineGroundMs = 0;
    this.lineAirMs = 0;
    return { points, lineMul, landings };
  }

  /** Forfeit the pot. @returns {null|{points:number,landings:number}} null when the pot was empty. */
  _loseLine() {
    const had = this.linePot > 0;
    const out = had ? { points: this.linePot, landings: this.lineLandings } : null;
    this.linePot = 0;
    this.lineLandings = 0;
    this.lineGroundMs = 0;
    this.lineAirMs = 0;
    return out;
  }

  /** @returns {number} points from whole metres; allocation-free (per-frame callers). */
  getDistancePoints() {
    return Math.floor(this.distanceM) * SCORING.pointsPerMeter;
  }

  /** @returns {number} running total (same value as getSnapshot().total); allocation-free. */
  getTotal() {
    return Math.max(0, Math.round(this.getDistancePoints() + this.trickPoints + this.bonusPoints - this.penaltyPoints));
  }

  /** @returns {ScoreSnapshot} */
  getSnapshot() {
    return {
      total: this.getTotal(),
      distancePoints: this.getDistancePoints(),
      trickPoints: this.trickPoints,
      distanceM: this.distanceM,
      multiplier: this.getMultiplier(),
      comboTricks: [...this.comboTricks],
      pendingPoints: this.pending,
      bestCombo: this.bestCombo,
      penaltyPoints: this.penaltyPoints,
      bonusPoints: this.bonusPoints,
      shards: this.bonusCounts.shard,
      nearMisses: this.bonusCounts.nearMiss,
      milestones: this.bonusCounts.milestone,
      bonusByKind: { ...this.bonusByKind },
      comboCounts: { ...this.counts },
      flow: this.flow,
      flowTimeoutFrac: this.getFlowTimeoutFraction(),
      bestFlow: this.bestFlow,
      linePot: this.linePot,
      lineMul: this.getLineMul(),
      lineBankFrac: this.getLineBankFrac(),
      lineLandings: this.lineLandings,
      perfectStreak: this.perfectStreak,
    };
  }

  _clearCombo() {
    this.pending = 0;
    this.comboTricks = [];
    this.paid = {};
    this.counts = {};
    this.lastRotAtMs = -1;
    this.lastRotValue = 0;
  }

  _flowChange(previous, reason) {
    return {
      changed: this.flow !== previous,
      lost: false,
      previous,
      flow: this.flow,
      reason,
      timeoutFrac: this.getFlowTimeoutFraction(),
      best: this.bestFlow,
    };
  }

  _setFlow(value, reason) {
    const previous = this.flow;
    this.flow = round2(value);
    if (this.flow > this.bestFlow) this.bestFlow = this.flow;
    const change = this._flowChange(previous, reason);
    if (this.flow <= SCORING.flowStart && previous > SCORING.flowStart) {
      // reaching exactly 1.0 by any path is a loss, not a change
      this.flowRemainingMs = 0;
      change.lost = true;
      change.timeoutFrac = 0;
    }
    return change;
  }

  /** Halve the bonus above 1.0; a bonus left below SCORING.flowClearBelow clears flow to 1.0 (lost) instead. */
  _halveFlow(reason, keep = SCORING.flowSloppyKeep) {
    const bonus = (this.flow - SCORING.flowStart) * keep;
    if (bonus < SCORING.flowClearBelow) return this._clearFlow(reason);
    return this._setFlow(SCORING.flowStart + bonus, reason);
  }

  _clearFlow(reason) {
    const previous = this.flow;
    this.flow = SCORING.flowStart;
    this.flowRemainingMs = 0;
    const change = this._flowChange(previous, previous > SCORING.flowStart ? reason : 'none');
    change.lost = previous > SCORING.flowStart;
    return change;
  }
}
