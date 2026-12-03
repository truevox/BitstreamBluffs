/**
 * OWNER: progression engineer. Thin glue: owns the active mission list, rolls it on RUN_END, and
 * publishes UI state. NO Phaser imports, no rendering, no storage of its own.
 *
 * Why this is called BY ProgressionService rather than subscribing to RUN_END itself: crediting is
 * idempotent against the profile's `credited` ring, and that decision belongs to ProgressionService.
 * If missions listened to RUN_END independently, "did this run already pay?" would come down to
 * listener order — a replayed event could pay missions once and XP zero times, or the reverse. One
 * listener, one decision, no second ring.
 */
import { EVT } from '../events.js';
import { REG } from '../constants.js';
import {
  rollSet, activeTemplates, missionState, missionProgressText, xpForTemplate, shardsForTemplate, satisfies,
} from './Missions.js';
import { rerollMissionSlot } from './MissionReroll.js';

/**
 * UI state of a cumulative mission from its banked progress only (no run in flight).
 * @param {Object} t template @param {*} banked profile.missions.progress[t.id]
 * @returns {{fraction:number, text:string, done:boolean}}
 */
function bankedState(t, banked) {
  const target = Number.isFinite(t.target) ? t.target : 0;
  const have = Math.min(target, Math.max(0, Number.isFinite(banked) ? banked : 0));
  return {
    fraction: target > 0 ? have / target : 0,
    text: missionProgressText(t, have),
    done: target > 0 && have >= target,
  };
}

export class MissionsService {
  /**
   * @param {Phaser.Game} game
   * @param {{templates:Array, store:*, now?:function():number}} o
   */
  constructor(game, o) {
    this.game = game;
    this.templates = Array.isArray(o && o.templates) ? o.templates : [];
    /** D7 tier thresholds (tier -> min Sync Level); injected from missions.json at boot. */
    this.tierUnlock = (o && o.tierUnlock) || null;
    /** W3 biome table, so a mission for a switched-off signature is never offered. */
    this.biomeDefs = (o && Array.isArray(o.biomeDefs)) ? o.biomeDefs : [];
    this.store = o && o.store;
    this.now = (o && o.now) || (() => Date.now());
    this.alive = true;
    this.lastRoll = null;
    this._bound = [];
    this._subscribed = false;
    this._completedThisRun = new Set();
    this.resetLive();
  }

  /** @returns {Object} the live profile. */
  get profile() {
    return this.store ? this.store.profile : null;
  }

  /**
   * Boot: make sure the profile has a full set of missions, then publish. Deterministic — the draw
   * depends only on the profile's counter and unlocks, so this is safe to run on every boot.
   * @returns {Promise<MissionsService>}
   */
  async init() {
    this.alive = true;
    this.ensureSlots();
    // ensureSlots() replaces store.profile (applyMissions builds a new object), but ProgressionService
    // published REG.PROFILE before missions existed. Views derive their saves from REG.PROFILE, so a boost
    // toggle before the first run saved the pre-draw profile and wiped the mission set. Republish here.
    if (this.store && this.store.profile && this.game.registry) this.game.registry.set(REG.PROFILE, this.store.profile);
    this.publish();
    this._subscribe();
    this.game.events.once('destroy', () => this.destroy());
    return this;
  }

  /**
   * Track live counters and toast a mission the moment it is met, rather than waiting for RUN_END.
   * The spec asks for exactly this: "evaluated from the final RunRecord plus live events ... so a
   * mid-run completion can toast immediately". Only the counters a mission can actually use are
   * tracked, and none of it is persisted — the final roll at RUN_END is still the source of truth
   * for payout, which is what keeps the live path from ever double-paying.
   */
  _subscribe() {
    const ev = this.game.events;
    if (!ev || this._subscribed) return;
    this._subscribed = true;
    const on = (name, fn) => { ev.on(name, fn); this._bound.push([name, fn]); };

    this.resetLive();
    on(EVT.RUN_START, (payload) => {
      this._gymPractice = payload?.gym === true || payload?.practice === true;
      this.resetLive();
      this._completedThisRun.clear();
      // The run's biome mask, so a biome mission toasts live only when this run can actually pay it.
      // RunScene resolves REG.BIOME_MASK once in create(), before it emits RUN_START, and never re-reads it.
      const reg = this.game.registry;
      const mask = reg && typeof reg.get === 'function' ? reg.get(REG.BIOME_MASK) : 0;
      this.live.biomeMask = Number.isFinite(mask) ? mask >>> 0 : 0;
    });
    on(EVT.RUN_ABORT, () => { this._gymPractice = false; this.resetLive(); });
    on(EVT.DISTANCE_CHANGED, (p) => { this.live.distanceM = (p && p.meters) || 0; this._checkLive(); });
    on(EVT.SCORE_CHANGED, (p) => { this.live.score = (p && p.total) || 0; this._checkLive(); });
    on(EVT.SHARD_COLLECTED, () => { this.live.shards += 1; this._checkLive(); });
    on(EVT.NEAR_MISS, () => { this.live.nearMisses += 1; this._checkLive(); });
    // #65: RunScene announces an arcade bridge as BIOME_ENTER `{id:null, entering:false}`, once per entry (the opening
    // Debutmont enter has an id and does not count). Meta only: nothing here reaches the simulation.
    // #65: power-ups collected this run, by id (RunScene emits POWERUP_COLLECTED once per pickup). Meta only.
    on(EVT.POWERUP_COLLECTED, (p) => {
      const id = p && p.id;
      if (typeof id !== 'string' || !id || id === '__proto__') return;
      if (p.granted === true) return; // LODESTONE's start-of-run magnet is a perk, not a collected pickup
      this.live.pickups[id] = (Object.hasOwn(this.live.pickups, id) ? this.live.pickups[id] : 0) + 1;
      this._checkLive();
    });
    on(EVT.BIOME_ENTER, (p) => {
      if (!p || p.id !== null || p.entering !== false) return;
      this.live.bridges += 1;
      this._checkLive();
    });
    on(EVT.COMBO_CHANGED, (p) => {
      this.live.bestCombo = Math.max(this.live.bestCombo, (p && p.multiplier) || 1);
      // Real combo membership (RunScene publishes snap.comboTricks), so a combo mission is judged on
      // one combo rather than on the run's aggregate trick tally.
      if (p && Array.isArray(p.tricks)) this.live.combo = p.tricks.map((t) => (typeof t === 'string' ? t : t && (t.type || t.trick))).filter(Boolean);
      this._checkLive();
    });
    on(EVT.LANDING, (p) => {
      const ms = (p && (p.airMs || p.airtimeMs)) || 0;
      if (ms > this.live.maxAirtimeMs) this.live.maxAirtimeMs = ms;
      this._checkLive(Boolean(p && p.quality && p.quality !== 'crash'));
    });
    on(EVT.TRICK, (p) => {
      const t = p && (p.type || p.trick);
      if (typeof t === 'string') this.live.tricks[t] = (this.live.tricks[t] || 0) + 1;
      this._checkLive();
    });
  }

  /** Zero the live counters for a fresh run. */
  resetLive() {
    this.live = { distanceM: 0, score: 0, shards: 0, nearMisses: 0, bridges: 0, pickups: {}, bestCombo: 1, maxAirtimeMs: 0, tricks: {}, combo: [] };
    if (!this._completedThisRun) this._completedThisRun = new Set();
  }

  /**
   * Publish a mid-run toast for any mission whose target the live counters just met. Nothing is
   * paid here — `onRunCredited` at RUN_END remains the only place that pays, so the live path cannot
   * double-award even if a metric oscillates.
   */
  _checkLive(landed = false) {
    // The Gym emits ordinary trick/score/near-miss events for responsive
    // practice feedback. They must NEVER satisfy a live mission, show a
    // mission-completion toast, or consume a mission's per-run completion key.
    if (!this.alive || !this.store || this._gymPractice === true
        || this.game?.registry?.get?.(REG.BSOD_GYM) === true) return;
    const p = this.profile;
    if (!p) return;
    const ctx = { live: this.live, record: this.live, profile: p, biomeDefs: this.biomeDefs };
    for (const t of activeTemplates(p, this.templates)) {
      if (!t || this._completedThisRun.has(t.id)) continue;
      if (t.type === 'combo' && !landed) continue;
      let met = false;
      try { met = satisfies(t, ctx); } catch (e) { met = false; }
      if (!met) continue;
      this._completedThisRun.add(t.id);
      this.game.events.emit(EVT.MISSION_COMPLETED, {
        id: t.id, title: t.title, xp: xpForTemplate(t), shards: shardsForTemplate(t),
      });
    }
  }

  /** Fill any empty mission slots and persist. Safe to call repeatedly. */
  ensureSlots() {
    const p = this.profile;
    if (!p || !this.store) return null;
    const active = activeTemplates(p, this.templates);
    if (active.length >= 3) return null;
    // Reuse the roll path with a synthetic empty record: no mission completes, it only refills.
    const out = rollSet(p, [], { ledgerHash: '', distanceM: 0 }, this.templates, {
      tierUnlock: this.tierUnlock || undefined,
      biomeDefs: this.biomeDefs,
    });
    this.store.applyMissions(out);
    return out;
  }

  /**
   * Apply a finished run to the mission set. Called by ProgressionService only after the run was
   * genuinely credited, so idempotency is already guaranteed upstream.
   *
   * @param {Object} record the finished RunRecord
   * @returns {Object|null} roll result, or null if nothing could be applied
   */
  onRunCredited(record) {
    if (!this.alive) return null;
    const p = this.profile;
    if (!p || !this.store) return null;
    const active = activeTemplates(p, this.templates);
    // `bridges` and `pickups` are per-run counts the RunRecord does not carry; the roll reads them from this copy (never stored).
    const rolled = { ...(record || {}), bridges: this.live.bridges, pickups: { ...this.live.pickups } };
    const out = rollSet(p, active, rolled, this.templates, {
      tierUnlock: this.tierUnlock || undefined,
      biomeDefs: this.biomeDefs,
      completedComboIds: this._completedThisRun,
    });
    this.store.applyMissions(out);
    this.lastRoll = out;
    this.publish(out);
    return out;
  }

  /**
   * Live progress for one mission during a run, for a mid-run toast. Cheap and pure.
   * @param {Object} template
   * @param {{record?:*, live?:*}} ctx
   */
  stateFor(template, ctx) {
    const p = this.profile;
    // The biome table rides along so a biome mission's live state uses the same mask gate as the payout.
    return missionState(template, { biomeDefs: this.biomeDefs, ...ctx, profile: p });
  }

  /**
   * Publish the mission view for the UI: the three actives with their progress, ready to draw.
   * Scenes read this from the registry instead of recomputing geometry.
   * @param {Object} [roll] result of the last roll, if any
   */
  publish(roll) {
    const p = this.profile;
    if (!p) return;
    const actives = activeTemplates(p, this.templates);
    const progress = (p.missions && p.missions.progress) || {};
    const rows = actives.map((t) => {
      // Between runs there is no run to add. A cumulative mission's progress is exactly what is banked in
      // the profile; feeding the banked value in as a record as well published it twice (20/50 showed
      // 40/50, 25/50 showed DONE), and missionState counts any record as one more run for a `runs`
      // metric, so cumulative rows are built from the bank alone. Single-run and combo rows start at 0.
      const st = t.type === 'cumulative' ? bankedState(t, progress[t.id]) : missionState(t, { record: {}, profile: p });
      return {
        id: t.id,
        title: t.title,
        type: t.type,
        tier: t.tier,
        biome: t.biome || null,
        fraction: st.fraction,
        text: st.text,
        done: st.done,
        xp: xpForTemplate(t),
        shards: shardsForTemplate(t),
      };
    });
    const view = {
      active: rows,
      // Completed this run: what the toast and Game Over should list.
      completed: roll && Array.isArray(roll.completed) ? roll.completed : [],
      setCleared: Boolean(roll && roll.setCleared),
      xp: roll ? roll.xp : 0,
      shards: roll ? roll.shards : 0,
    };
    this.game.registry.set(REG.MISSIONS, view);
  }

  /**
   * Reroll one active slot (MissionReroll.js). The UTC day comes from this service's clock, never from the pure
   * rule. On success the profile is saved, the registry's profile is replaced, and the published view is refreshed.
   * A refusal changes nothing.
   * @param {number} slot index into the active missions
   * @returns {{ok:boolean, reason:string, profile:Object, free?:boolean, cost?:number, templateId?:string|null}}
   */
  rerollSlot(slot) {
    if (!this.alive || !this.store) return { ok: false, reason: 'unavailable', profile: this.profile };
    const ms = this.now();
    if (!Number.isFinite(ms)) return { ok: false, reason: 'bad-clock', profile: this.profile };
    const todayUtc = new Date(ms).toISOString().slice(0, 10);
    const tx = this.store.buyMissionReroll((p) => rerollMissionSlot(p, slot, {
      templates: this.templates,
      tierUnlock: this.tierUnlock || undefined,
      biomeDefs: this.biomeDefs,
      todayUtc,
    }));
    if (tx.ok) {
      this.publish();
      if (this.game && this.game.registry) this.game.registry.set(REG.PROFILE, this.store.profile);
    }
    return tx;
  }

  /** Detach. Safe to call twice. */
  destroy() {
    this.alive = false;
    const ev = this.game && this.game.events;
    if (ev) for (const [name, fn] of this._bound) ev.off(name, fn);
    this._bound.length = 0;
    this._subscribed = false;
  }
}

/**
 * Build and initialise the missions service.
 * @param {Phaser.Game} game
 * @param {{templates:Array, store:*, now?:function():number}} o
 * @returns {Promise<MissionsService>}
 */
export async function createMissionsService(game, o) {
  const svc = new MissionsService(game, o);
  await svc.init();
  return svc;
}
