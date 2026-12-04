/**
 * Anonymous gameplay analytics (PostHog, US cloud). COPPA "support for internal operations" design:
 * a random anonymous ID + the coarse events in schema.js, used only to improve the game and fix crashes.
 * No names/e-mails/free text/seeds, no autocapture, no session recording, no feature flags/surveys, no ads, nothing shared.
 *
 * Enabled only when ALL hold: a PostHog key was compiled in (`__BB_POSTHOG_KEY__`), the browser does not send Global
 * Privacy Control, the player did not choose OFF (settings.telemetry), and the legacy opt-out flag is not set.
 * posthog-js is a separate lazy chunk, loaded after the first frame/idle and only when enabled. Every call is wrapped:
 * failures (ad blockers, offline, import errors) are silent and never affect play. NO Phaser imports.
 */
import { validateEvent, errorHash } from './schema.js';

export const LEGACY_OPTOUT_KEY = 'bb.playtest.disabled.v1';
export const ANALYTICS_PREFIX = 'bb.analytics.';
export const PERSISTENCE_NAME = 'bb.analytics.ph';
export const CONSENT_NAME = 'bb.analytics.consent';
/** posthog-js stores its persistence under 'ph_' + persistence_name (and session keys with that stem). */
export const PH_STORAGE_PREFIX = 'ph_bb.analytics.';
export const NOTICE_SEEN_KEY = 'bb.analytics.noticeSeen';
export const FIRST_RUN_KEY = 'bb.analytics.firstRun';
export const API_HOST = 'https://us.i.posthog.com';
export const UI_HOST = 'https://us.posthog.com';
export const QUEUE_CAP = 50;
const ERROR_CAP = 5;
/** Local preferences that survive an opt-out (they identify nobody). */
const KEEP_KEYS = new Set([NOTICE_SEEN_KEY, FIRST_RUN_KEY]);
/** Obsolete playtest-telemetry keys, erased on every boot. */
const LEGACY_LOCAL = ['bb.playtest.player.v1', 'bb.playtest.geo.v1'];
const LEGACY_SESSION = ['bb.playtest.upload.v1', 'bb.playtest.telemetry.v1'];

/** @returns {string} the compile-time PostHog project key, '' when none was supplied */
export function compiledKey() {
  try { return typeof __BB_POSTHOG_KEY__ !== 'undefined' && typeof __BB_POSTHOG_KEY__ === 'string' ? __BB_POSTHOG_KEY__ : ''; } catch { return ''; }
}

const defaultLoader = () => import('posthog-js');
const whenIdle = (win, fn) => {
  try { if (typeof win.requestIdleCallback === 'function') { win.requestIdleCallback(fn, { timeout: 4000 }); return; } } catch { /* fall through */ }
  win.setTimeout(fn, 1500);
};

function coarseBuild(win) {
  try { return /(^|\.)(itch\.io|itch\.zone|hwcdn\.net)$/i.test(win.location.hostname) ? 'itch' : 'web'; } catch { return 'web'; }
}

/** PostHog before_send: only our whitelisted events, only the origin as URL, nothing that identifies a person. */
export function scrubEvent(ev, origin) {
  if (!ev || validateEvent(ev.event, ev.properties) === null) return null;
  const p = { ...(ev.properties || {}) };
  for (const k of Object.keys(p)) {
    if (k === '$ip' || k === '$pathname' || k === '$referrer' || k === '$referring_domain' || k === '$host' || k.startsWith('$initial_') || k.startsWith('$session_entry_')) delete p[k];
  }
  if ('$current_url' in p) p.$current_url = origin || '';
  const out = { ...ev, properties: p };
  delete out.$set; delete out.$set_once;
  return out;
}

/**
 * @param {{win?:Window, settings?:{telemetry?:string}, version?:string, key?:string, loader?:function():Promise<*>, build?:string}} o
 */
export function createAnalytics(o = {}) {
  const win = o.win || (typeof window !== 'undefined' ? window : null);
  const key = typeof o.key === 'string' ? o.key : compiledKey();
  const loader = o.loader || defaultLoader;
  const version = String(o.version || '');
  const settings = o.settings || {};
  let choice = settings.telemetry === 'on' || settings.telemetry === 'off' ? settings.telemetry : 'unset';
  let ph = null, loading = false, started = false, queue = [], errors = 0;

  const ls = () => { try { return win.localStorage; } catch { return null; } };
  const gpc = () => { try { return win.navigator?.globalPrivacyControl === true; } catch { return false; } };
  const legacyOptOut = () => { try { return ls()?.getItem(LEGACY_OPTOUT_KEY) === '1'; } catch { return false; } };

  function reason() {
    if (!key) return 'no-key';
    if (gpc()) return 'gpc';
    if (choice === 'off' || legacyOptOut()) return 'opted-out';
    return 'on';
  }
  const enabled = () => reason() === 'on';

  function eraseKeys() {
    try {
      const ss = (() => { try { return win.sessionStorage; } catch { return null; } })();
      for (const s of [ls(), ss]) {
        if (!s) continue;
        const doomed = [];
        for (let i = 0; i < s.length; i++) {
          const k = s.key(i);
          if (k && (k.startsWith(PH_STORAGE_PREFIX) || (k.startsWith(ANALYTICS_PREFIX) && !KEEP_KEYS.has(k)))) doomed.push(k);
        }
        for (const k of doomed) s.removeItem(k);
      }
    } catch { /* storage blocked */ }
  }

  function cleanLegacy() {
    for (const k of LEGACY_LOCAL) { try { ls()?.removeItem(k); } catch { /* ignore */ } }
    for (const k of LEGACY_SESSION) { try { win.sessionStorage.removeItem(k); } catch { /* ignore */ } }
  }

  function send(name, props) {
    try { ph.capture(name, { ...props, app_version: version, build: o.build || coarseBuild(win) }); } catch { /* never affects play */ }
  }

  async function load() {
    if (ph || loading || !enabled()) return;
    loading = true;
    try {
      const mod = await loader();
      const lib = mod?.default || mod?.posthog || mod;
      if (!enabled()) return; // opted out while the chunk loaded
      const origin = (() => { try { return win.location.origin; } catch { return ''; } })();
      lib.init(key, {
        api_host: API_HOST, ui_host: UI_HOST,
        autocapture: false, capture_pageview: false, capture_pageleave: false,
        disable_session_recording: true, disable_surveys: true, disable_conversations: true,
        disable_product_tours: true, disable_web_experiments: true,
        capture_exceptions: false, capture_heatmaps: false, capture_dead_clicks: false, rageclick: false,
        capture_performance: false, advanced_disable_flags: true, advanced_disable_decide: true,
        advanced_disable_toolbar_metrics: true, disable_external_dependency_loading: true,
        save_referrer: false, save_campaign_params: false,
        persistence: 'localStorage', persistence_name: PERSISTENCE_NAME, consent_persistence_name: CONSENT_NAME,
        person_profiles: 'identified_only', mask_all_text: true, mask_all_element_attributes: true,
        ip: false, property_denylist: ['$ip', '$referrer', '$referring_domain', '$pathname'],
        before_send: (ev) => scrubEvent(ev, origin),
      });
      ph = lib;
      const pending = queue; queue = [];
      for (const q of pending) send(q.name, q.props);
    } catch { /* ad blocker, offline, import failure: silent */ }
    finally { loading = false; }
  }

  function start() {
    if (started || !enabled()) return;
    started = true;
    whenIdle(win, () => { started = false; void load(); });
  }

  return {
    init() { cleanLegacy(); if (!enabled()) { eraseKeys(); return; } start(); },
    track(name, props) {
      try {
        if (!enabled()) return;
        const clean = validateEvent(name, props);
        if (!clean) return;
        if (name === 'error' && ++errors > ERROR_CAP) return;
        if (ph) send(name, clean);
        else { if (queue.length >= QUEUE_CAP) queue.shift(); queue.push({ name, props: clean }); }
      } catch { /* silent */ }
    },
    setEnabled(on) {
      try {
        choice = on ? 'on' : 'off';
        if (on) {
          try { ls()?.removeItem(LEGACY_OPTOUT_KEY); } catch { /* ignore */ }
          if (enabled()) {
            start();
            if (ph) { try { ph.opt_in_capturing(); } catch { /* ignore */ } }
          }
        } else {
          queue = [];
          if (ph) { try { ph.opt_out_capturing(); } catch { /* ignore */ } try { ph.reset(); } catch { /* ignore */ } }
          eraseKeys();
        }
      } catch { /* silent */ }
    },
    status() {
      const r = reason();
      const out = { enabled: r === 'on', reason: r };
      try { if (r === 'on' && ph) { const id = ph.get_distinct_id(); if (id) out.anonymousId = String(id); } } catch { /* not ready */ }
      return out;
    },
    /** First-run notice applies only while analytics would really run and it has not been dismissed. */
    noticeApplies() { try { return enabled() && ls()?.getItem(NOTICE_SEEN_KEY) !== '1'; } catch { return false; } },
    markNoticeSeen() { try { ls()?.setItem(NOTICE_SEEN_KEY, '1'); } catch { /* shows again next visit */ } },
    /** Fires first_run_complete exactly once, and only while analytics is on. */
    firstRunOnce() {
      try {
        if (!enabled() || ls()?.getItem(FIRST_RUN_KEY) === '1') return;
        ls()?.setItem(FIRST_RUN_KEY, '1');
        this.track('first_run_complete', {});
      } catch { /* silent */ }
    },
    _queueLength: () => queue.length,
  };
}

let inst = null;
const idle = () => ({ enabled: false, reason: 'no-key' });

export function initAnalytics(o = {}) { try { inst = createAnalytics(o); inst.init(); } catch { inst = null; } return inst; }
export function track(name, props) { try { inst?.track(name, props); } catch { /* silent */ } }
export function setAnalyticsEnabled(on) { try { inst?.setEnabled(!!on); } catch { /* silent */ } }
export function analyticsStatus() { try { return inst ? inst.status() : idle(); } catch { return idle(); } }
export function analyticsNoticeApplies() { try { return !!inst?.noticeApplies(); } catch { return false; } }
export function markAnalyticsNoticeSeen() { try { inst?.markNoticeSeen(); } catch { /* silent */ } }
export function firstRunComplete() { try { inst?.firstRunOnce(); } catch { /* silent */ } }
/** Called by crashGuard for each uncaught error/rejection; only a short hash is kept. */
export function trackError(err) { try { track('error', { hash: errorHash(err) }); } catch { /* silent */ } }
export function _resetAnalyticsForTests() { inst = null; }
