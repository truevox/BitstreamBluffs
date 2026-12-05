/**
 * Boot wiring: starts the analytics facade and maps existing game events onto analytics events, in one place.
 * Run events carry raw gameplay numbers (distance, duration, score, tricks...), the seed and the sim/ruleset stamps.
 * Nothing here reads initials, names, ghost codes or any other text the player typed; schema.js filters as a backstop.
 */
import { EVT } from '../../events.js';
import { SCENES, REG, STORAGE } from '../../constants.js';
import { initAnalytics, setAnalyticsEnabled, track, firstRunComplete } from './Analytics.js';

const SHORT_ID = /^[A-Za-z0-9_.:@-]{1,64}$/;
const shortId = (v) => (typeof v === 'string' && SHORT_ID.test(v) ? v : undefined);
const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined);
const set = (o, k, v) => { if (v !== undefined) o[k] = v; };

/** Gameplay fields of a RunRecord as flat analytics props (numbers / booleans / short ids only). Never initials. */
export function runRecordProps(r = {}) {
  const o = {};
  set(o, 'distance_m', int(r.distanceM)); set(o, 'duration_ms', int(r.durationMs)); set(o, 'score', int(r.score));
  set(o, 'seed', r.seed ? shortId(String(r.seed).replace(/\s/g, '')) : undefined);
  set(o, 'sim_revision', int(r.simRevision));
  set(o, 'ruleset_id', typeof r.rulesetId === 'string' && /^sha256:[0-9a-f]{64}$/.test(r.rulesetId) ? r.rulesetId : undefined);
  set(o, 'trick_points', int(r.trickPoints)); set(o, 'best_combo', int(r.bestCombo)); set(o, 'best_flow', int(r.bestFlow));
  set(o, 'max_airtime_ms', int(r.maxAirtimeMs)); set(o, 'shards', int(r.shards)); set(o, 'near_misses', int(r.nearMisses));
  set(o, 'bonus_points', int(r.bonusPoints)); set(o, 'biome_mask', int(r.biomeMask));
  o.modded = r.modded === true;
  if (Array.isArray(r.boosts) && r.boosts.length) o.boosts = r.boosts.filter((b) => typeof b === 'string').join(',').slice(0, 64);
  set(o, 'glitch_mod', shortId(r.glitchMod));
  set(o, 'daily_rule_id', shortId(r.dailyRuleId));
  if (typeof r.dailyOfficial === 'boolean') o.daily_official = r.dailyOfficial;
  if (r.dailyMode === 'draft') o.daily_mode = 'draft';
  if (r.upgradeRanks && typeof r.upgradeRanks === 'object') {
    let total = 0;
    for (const v of Object.values(r.upgradeRanks)) if (typeof v === 'number' && Number.isFinite(v)) total += v;
    o.upgrade_rank_total = Math.round(total);
  }
  let tricks = 0;
  if (r.tricks && typeof r.tricks === 'object') {
    for (const [k, v] of Object.entries(r.tricks)) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
      tricks += v;
      if (/^[a-zA-Z0-9]{1,24}$/.test(k)) o[`trick_${k.toLowerCase()}`] = Math.round(v);
    }
  }
  o.trick_total = Math.round(tricks);
  return o;
}

const biomeId = (id) => (typeof id === 'string' && /^[a-z0-9_-]{1,32}$/i.test(id) ? id.toLowerCase() : 'unknown');

/** @returns {'normal'|'daily'|'gym'|'practice'|'takeover'} */
export function runMode(p) {
  if (p?.gym) return 'gym';
  if (p?.takeover) return 'takeover';
  if (p?.dailyOfficial || p?.dailyMode) return 'daily';
  if (p?.practice) return 'practice';
  return 'normal';
}

/**
 * The player's stored analytics choice at boot. installAnalytics runs from main.js BEFORE the settings service has
 * put SETTINGS in the registry, so the registry alone would always read 'unset' (default ON) and ignore a saved OFF.
 * Read the persisted settings blob directly as well; an explicit OFF anywhere wins.
 */
export function bootSettings(game, win) {
  let reg = null;
  try { reg = game?.registry?.get?.(REG.SETTINGS) || null; } catch { /* defaults */ }
  let stored = null;
  try { stored = JSON.parse(win?.localStorage?.getItem(STORAGE.settingsKey) || 'null'); } catch { /* unreadable or blocked */ }
  const pick = (v) => (v === 'on' || v === 'off' ? v : null);
  const a = pick(reg?.telemetry), b = pick(stored?.telemetry);
  return { telemetry: a === 'off' || b === 'off' ? 'off' : (a || b || 'unset') };
}

/** @param {{key?:string, loader?:function, allowLocal?:boolean}} [extra] test overrides passed to createAnalytics */
export function installAnalytics(game, version, win = window, extra = {}) {
  initAnalytics({ ...extra, win, settings: bootSettings(game, win), version });
  const ev = game.events;
  if (!ev?.on) return;
  let pending = null; // run_start waits for the run's first BIOME_ENTER so it can carry the start biome
  let biome = 'unknown', cause = null, skip = false, mode = 'normal';
  const flushStart = () => { if (pending) { track('run_start', { biome, ...pending }); pending = null; } };
  const isAttract = () => { try { return game.scene?.getScene?.(SCENES.RUN)?.takeover?.descriptor?.source === 'attract-demo'; } catch { return false; } };
  const on = (type, fn) => ev.on(type, (payload) => { try { fn(payload); } catch { /* never affects play */ } });

  on(EVT.RUN_START, (p) => {
    flushStart();
    skip = isAttract(); // the scripted title-screen demo is not a player run
    biome = 'unknown'; cause = null;
    mode = runMode(p);
    pending = skip ? null : { mode, seed: p?.seed ? shortId(String(p.seed).replace(/\s/g, '')) : undefined, daily_rule_id: shortId(p?.dailyRuleId) };
  });
  on(EVT.BIOME_ENTER, (p) => { if (p?.entering !== false && p?.id) { biome = biomeId(p.id); flushStart(); } });
  on(EVT.CRASH, (p) => { if (p?.fatal === true) cause = p.cause; });
  on(EVT.RUN_ABORT, () => { flushStart(); skip = false; });
  on(EVT.RUN_END, (p) => {
    const wasSkipped = skip; skip = false;
    flushStart();
    if (wasSkipped) return;
    const r = p?.record || {};
    track('run_end', {
      ...runRecordProps(r), mode, biome,
      cause: r.cause === 'quit' ? 'quit' : (['hazard', 'terrain', 'badLanding', 'chasm'].includes(cause) ? cause : 'other'),
    });
    firstRunComplete();
  });
  on(EVT.SETTINGS_CHANGED, ({ key, value } = {}) => {
    if (key === 'telemetry') setAnalyticsEnabled(value !== 'off');
    if (typeof key !== 'string') return;
    const personal = /name|initial|email|phone|address/i.test(key); // never send a typed-text setting's value
    const ok = !personal && (typeof value === 'number' ? Number.isFinite(value) : typeof value === 'boolean' || (typeof value === 'string' && value.length <= 64));
    track('settings_changed', ok ? { key, value } : { key });
  });
}
