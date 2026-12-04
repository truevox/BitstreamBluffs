/**
 * First-party game analytics (PostHog, US cloud): a random anonymous ID, gameplay events (see install.js), visits,
 * traffic sources, web vitals and full error reports, used to improve the game. No ads, no ad tracking, no autocapture,
 * no session recording, no surveys, nothing sold or shared. schema.js filters personal data out of every event.
 *
 * Enabled only when ALL hold: a PostHog key was compiled in (`__BB_POSTHOG_KEY__`), this is not a dev/test/preview
 * context (localhost, Vite dev, webdriver, Netlify previews), the player did not choose OFF (settings.telemetry), and
 * the legacy opt-out flag is not set. Global Privacy Control is deliberately NOT consulted.
 * posthog-js is a separate lazy chunk, loaded after the first frame/idle and only when enabled. Every call is wrapped:
 * failures (ad blockers, offline, import errors) are silent and never affect play. NO Phaser imports.
 */
import { validateEvent } from './schema.js';

export const LEGACY_OPTOUT_KEY = 'bb.playtest.disabled.v1';
export const ANALYTICS_PREFIX = 'bb.analytics.';
export const PERSISTENCE_NAME = 'bb.analytics.ph';
export const CONSENT_NAME = 'bb.analytics.consent';
/** posthog-js stores its persistence under 'ph_' + persistence_name (and session keys with that stem). */
export const PH_STORAGE_PREFIX = 'ph_bb.analytics.';
export const FIRST_RUN_KEY = 'bb.analytics.firstRun';
export const API_HOST = 'https://us.i.posthog.com';
export const UI_HOST = 'https://us.posthog.com';
export const QUEUE_CAP = 50;
const ERROR_CAP = 5;
/** Local preferences that survive an opt-out (they identify nobody). */
const KEEP_KEYS = new Set([FIRST_RUN_KEY]);
/** Obsolete playtest-telemetry keys, erased on every boot. */
const LEGACY_LOCAL = ['bb.playtest.player.v1', 'bb.playtest.geo.v1'];
const LEGACY_SESSION = ['bb.playtest.upload.v1', 'bb.playtest.telemetry.v1'];

/** @returns {string} the compile-time PostHog project key, '' when none was supplied */
export function compiledKey() {
  try { return typeof __BB_POSTHOG_KEY__ !== 'undefined' && typeof __BB_POSTHOG_KEY__ === 'string' ? __BB_POSTHOG_KEY__ : ''; } catch { return ''; }
}

/**
 * disable_external_dependency_loading is on, so posthog-js may not fetch its web-vitals extension from
 * us-assets.i.posthog.com. The extension registers itself on window.__PosthogExtensions__ when evaluated, which is
 * PostHog's documented way to bundle it; it must run BEFORE init().
 */
const defaultLoader = async () => {
  await import('posthog-js/dist/web-vitals.js');
  return import('posthog-js');
};
const whenIdle = (win, fn) => {
  try { if (typeof win.requestIdleCallback === 'function') { win.requestIdleCallback(fn, { timeout: 4000 }); return; } } catch { /* fall through */ }
  win.setTimeout(fn, 1500);
};

function coarseBuild(win) {
  try { return /(^|\.)(itch\.io|itch\.zone|hwcdn\.net)$/i.test(win.location.hostname) ? 'itch' : 'web'; } catch { return 'web'; }
}

/** True for dev/test/preview contexts that must never send: localhost, LAN-local names, Netlify previews, webdriver, Vite dev. */
export function isLocalContext(win) {
  try {
    if (win?.navigator?.webdriver === true) return true;
  } catch { /* ignore */ }
  try { if (import.meta.env?.DEV === true) return true; } catch { /* not a Vite build (Jest) */ }
  let h = '';
  try { h = String(win?.location?.hostname || '').toLowerCase(); } catch { /* unknown host */ }
  if (!h) return false;
  if (h === 'localhost' || h === '0.0.0.0' || h === '::1' || h === '[::1]' || /^127\./.test(h) || h.endsWith('.local') || h.endsWith('.localhost')) return true;
  if (/^deploy-preview-\d+--/.test(h) || (h.includes('--') && h.endsWith('.netlify.app'))) return true;
  return false;
}

/** PostHog before_send: open event names, personal data filtered (schema.js), URLs keep everything but the #fragment. */
export function scrubEvent(ev) {
  if (!ev) return null;
  const props = validateEvent(ev.event, ev.properties);
  if (props === null) return null;
  return { ...ev, properties: props };
}

/**
 * @param {{win?:Window, settings?:{telemetry?:string}, version?:string, key?:string, loader?:function():Promise<*>, build?:string, allowLocal?:boolean}} o (allowLocal: tests only, bypasses the dev/test-context guard)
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
  const legacyOptOut = () => { try { return ls()?.getItem(LEGACY_OPTOUT_KEY) === '1'; } catch { return false; } };

  function reason() {
    if (!key) return 'no-key';
    if (!o.allowLocal && isLocalContext(win)) return 'local';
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

  function send(name, props, err) {
    try {
      const extra = { app_version: version, build: o.build || coarseBuild(win) };
      if (name === '$exception') ph.captureException(err, extra);
      else ph.capture(name, { ...props, ...extra });
    } catch { /* never affects play */ }
  }

  async function load() {
    if (ph || loading || !enabled()) return;
    loading = true;
    try {
      const mod = await loader();
      const lib = mod?.default || mod?.posthog || mod;
      if (!enabled()) return; // opted out while the chunk loaded
      lib.init(key, {
        api_host: API_HOST, ui_host: UI_HOST,
        autocapture: false, capture_pageview: true, capture_pageleave: true,
        disable_session_recording: true, disable_surveys: true, disable_conversations: true,
        disable_product_tours: true, disable_web_experiments: true,
        capture_exceptions: false, capture_heatmaps: false, capture_dead_clicks: false, rageclick: false,
        capture_performance: { web_vitals: true, network_timing: false },
        advanced_disable_toolbar_metrics: true, disable_external_dependency_loading: true,
        save_referrer: true, save_campaign_params: true,
        persistence: 'localStorage', persistence_name: PERSISTENCE_NAME, consent_persistence_name: CONSENT_NAME,
        person_profiles: 'identified_only', mask_all_text: true, mask_all_element_attributes: true,
        property_denylist: ['$ip'],
        before_send: (ev) => scrubEvent(ev),
      });
      ph = lib;
      const pending = queue; queue = [];
      for (const q of pending) send(q.name, q.props, q.err);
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
        if (!clean || name === '$exception') return; // errors go through trackError (captureException)
        if (ph) send(name, clean);
        else { if (queue.length >= QUEUE_CAP) queue.shift(); queue.push({ name, props: clean }); }
      } catch { /* silent */ }
    },
    /** Full error report via posthog-js captureException; rate limited, queued like other events until posthog loads. */
    error(err) {
      try {
        if (!enabled() || ++errors > ERROR_CAP) return;
        if (ph) send('$exception', null, err);
        else { if (queue.length >= QUEUE_CAP) queue.shift(); queue.push({ name: '$exception', props: null, err }); }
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
export function firstRunComplete() { try { inst?.firstRunOnce(); } catch { /* silent */ } }
/** Called by crashGuard for each uncaught error/rejection: a full posthog-js exception report. */
export function trackError(err) { try { inst?.error(err); } catch { /* silent */ } }
export function _resetAnalyticsForTests() { inst = null; }
