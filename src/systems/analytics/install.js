/**
 * Boot wiring: starts the analytics facade and maps existing game events onto the fixed schema, in one place.
 * Nothing here reads seeds, run IDs, initials, ghost codes or free text; only coarse enums and buckets leave this file.
 */
import { EVT } from '../../events.js';
import { SCENES, REG, STORAGE } from '../../constants.js';
import { initAnalytics, setAnalyticsEnabled, track, firstRunComplete } from './Analytics.js';
import { distanceBucket, durationBucket } from './schema.js';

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

export function installAnalytics(game, version, win = window) {
  initAnalytics({ win, settings: bootSettings(game, win), version });
  const ev = game.events;
  if (!ev?.on) return;
  let pending = null; // run_start waits for the run's first BIOME_ENTER so it can carry the start biome
  let biome = 'unknown', cause = null, skip = false;
  const flushStart = () => { if (pending) { track('run_start', { biome, mode: pending.mode }); pending = null; } };
  const isAttract = () => { try { return game.scene?.getScene?.(SCENES.RUN)?.takeover?.descriptor?.source === 'attract-demo'; } catch { return false; } };
  const on = (type, fn) => ev.on(type, (payload) => { try { fn(payload); } catch { /* never affects play */ } });

  on(EVT.RUN_START, (p) => {
    flushStart();
    skip = isAttract(); // the scripted title-screen demo is not a player run
    biome = 'unknown'; cause = null;
    pending = skip ? null : { mode: runMode(p) };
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
      distance_bucket: distanceBucket(r.distanceM), duration_bucket: durationBucket(r.durationMs), biome,
      cause: r.cause === 'quit' ? 'quit' : (['hazard', 'terrain', 'badLanding', 'chasm'].includes(cause) ? cause : 'other'),
    });
    firstRunComplete();
  });
  on(EVT.SETTINGS_CHANGED, ({ key, value } = {}) => {
    if (key === 'telemetry') setAnalyticsEnabled(value !== 'off');
    if (typeof key === 'string') track('settings_changed', { key });
  });
}
