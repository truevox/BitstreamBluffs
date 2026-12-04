import { jest } from '@jest/globals';
import {
  createAnalytics, scrubEvent, compiledKey, QUEUE_CAP, LEGACY_OPTOUT_KEY, NOTICE_SEEN_KEY, PERSISTENCE_NAME,
  initAnalytics, track, analyticsStatus, _resetAnalyticsForTests,
} from '../../src/systems/analytics/Analytics.js';
import { validateEvent, distanceBucket, durationBucket, errorHash } from '../../src/systems/analytics/schema.js';
import { runMode } from '../../src/systems/analytics/install.js';
import { analyticsNoticeLayout, ANALYTICS_NOTICE_TEXT } from '../../src/ui/AnalyticsNotice.js';
import { TITLE_BANDS } from '../../src/ui/MissionsLayout.js';
import { defaultSettings, sanitizeSettings } from '../../src/systems/SaveStore.js';
import fs from 'node:fs';

const KEY = 'phc_test_key';
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function makeWin({ gpc, store = {}, hostname = 'example.com' } = {}) {
  const data = { ...store };
  const idle = [];
  return {
    data, idle,
    navigator: gpc === undefined ? {} : { globalPrivacyControl: gpc },
    location: { hostname, origin: `https://${hostname}` },
    localStorage: {
      getItem: (k) => (Object.hasOwn(data, k) ? data[k] : null),
      setItem: (k, v) => { data[k] = String(v); },
      removeItem: (k) => { delete data[k]; },
      key: (i) => Object.keys(data)[i] ?? null,
      get length() { return Object.keys(data).length; },
    },
    sessionStorage: { removeItem: jest.fn() },
    requestIdleCallback: (fn) => { idle.push(fn); },
    setTimeout: (fn) => { idle.push(fn); },
  };
}
function fakeLib() {
  const lib = { init: jest.fn(), capture: jest.fn(), opt_out_capturing: jest.fn(), opt_in_capturing: jest.fn(), reset: jest.fn(), get_distinct_id: () => 'abcd1234-0000-4000-8000-000000000000' };
  return { lib, loader: jest.fn(async () => ({ default: lib })) };
}
async function boot(o = {}) {
  const win = o.win || makeWin(o);
  const { lib, loader } = fakeLib();
  const a = createAnalytics({ win, key: o.key ?? KEY, settings: o.settings || {}, version: '1.2.3', loader });
  a.init();
  return { a, win, lib, loader };
}
const runIdle = async (win) => { while (win.idle.length) win.idle.shift()(); await flush(); };

describe('enable matrix', () => {
  test('no key => no-op, never imports', async () => {
    const { a, win, loader } = await boot({ key: '' });
    expect(a.status()).toEqual({ enabled: false, reason: 'no-key' });
    a.track('first_run_complete', {});
    await runIdle(win);
    expect(loader).not.toHaveBeenCalled();
  });
  test('GPC forces off', async () => {
    const { a, win, loader } = await boot({ gpc: true });
    expect(a.status().reason).toBe('gpc');
    await runIdle(win);
    expect(loader).not.toHaveBeenCalled();
  });
  test('legacy opt-out flag and settings off both disable', async () => {
    expect((await boot({ store: { [LEGACY_OPTOUT_KEY]: '1' } })).a.status().reason).toBe('opted-out');
    expect((await boot({ settings: { telemetry: 'off' } })).a.status().reason).toBe('opted-out');
  });
  test('unset and on default to ON; GPC false is not a signal', async () => {
    expect((await boot({})).a.status()).toEqual({ enabled: true, reason: 'on' });
    expect((await boot({ gpc: false, settings: { telemetry: 'on' } })).a.status().reason).toBe('on');
    expect((await boot({ settings: { telemetry: 'unset' } })).a.status().reason).toBe('on');
  });
  test('the compiled key defaults to empty, so the shipped default is a no-op', () => {
    expect(compiledKey()).toBe('');
    _resetAnalyticsForTests();
    expect(analyticsStatus().enabled).toBe(false);
    initAnalytics({ win: makeWin(), settings: {} });
    track('first_run_complete', {});
    expect(analyticsStatus().reason).toBe('no-key');
  });
  test('boot erases legacy player-id and queue keys', async () => {
    const win = makeWin({ store: { 'bb.playtest.player.v1': 'x', 'bb.playtest.geo.v1': 'y', [LEGACY_OPTOUT_KEY]: '1' } });
    await boot({ win });
    expect(win.data['bb.playtest.player.v1']).toBeUndefined();
    expect(win.data['bb.playtest.geo.v1']).toBeUndefined();
    expect(win.data[LEGACY_OPTOUT_KEY]).toBe('1'); // the opt-out itself is kept
    expect(win.sessionStorage.removeItem).toHaveBeenCalledWith('bb.playtest.upload.v1');
  });
});

describe('lazy load and privacy config', () => {
  test('imports only after idle, inits with the privacy-safe options, then flushes the queue', async () => {
    const { a, win, lib, loader } = await boot({});
    a.track('run_start', { biome: 'debutmont', mode: 'normal' });
    expect(loader).not.toHaveBeenCalled();
    expect(a._queueLength()).toBe(1);
    await runIdle(win);
    expect(loader).toHaveBeenCalledTimes(1);
    const [key, cfg] = lib.init.mock.calls[0];
    expect(key).toBe(KEY);
    expect(cfg).toMatchObject({
      api_host: 'https://us.i.posthog.com', ui_host: 'https://us.posthog.com', autocapture: false, capture_pageview: false,
      capture_pageleave: false, disable_session_recording: true, disable_surveys: true, advanced_disable_flags: true,
      persistence: 'localStorage', persistence_name: PERSISTENCE_NAME, person_profiles: 'identified_only', mask_all_text: true,
    });
    expect(lib.capture).toHaveBeenCalledWith('run_start', { biome: 'debutmont', mode: 'normal', app_version: '1.2.3', build: 'web' });
    expect(a.status().anonymousId).toMatch(/^abcd1234/);
    expect(a._queueLength()).toBe(0);
  });
  test('itch hostnames are labelled build itch', async () => {
    const { a, win, lib } = await boot({ win: makeWin({ hostname: 'maxi.itch.io' }) });
    a.track('first_run_complete', {});
    await runIdle(win);
    expect(lib.capture.mock.calls[0][1].build).toBe('itch');
  });
  test('import failure is silent', async () => {
    const win = makeWin();
    const a = createAnalytics({ win, key: KEY, loader: async () => { throw new Error('blocked'); } });
    a.init();
    a.track('first_run_complete', {});
    await runIdle(win);
    expect(a.status().enabled).toBe(true);
  });
  test('a throwing library never reaches the game', async () => {
    const win = makeWin();
    const lib = { init: () => {}, capture: () => { throw new Error('boom'); }, get_distinct_id: () => { throw new Error('x'); } };
    const a = createAnalytics({ win, key: KEY, loader: async () => lib });
    a.init(); await runIdle(win);
    expect(() => a.track('first_run_complete', {})).not.toThrow();
    expect(a.status().anonymousId).toBeUndefined();
  });
  test('before_send keeps only whitelisted events and strips URL path, referrer, IP', () => {
    const ev = { event: 'run_start', properties: { biome: 'a', mode: 'daily', $current_url: 'https://x.io/play?seed=9#h', $pathname: '/play', $referrer: 'https://r', $ip: '1.2.3.4', $initial_referrer: 'r', $lib: 'web' }, $set: { a: 1 } };
    const out = scrubEvent(ev, 'https://x.io');
    expect(out.properties).toEqual({ biome: 'a', mode: 'daily', $current_url: 'https://x.io', $lib: 'web' });
    expect(out.$set).toBeUndefined();
    expect(scrubEvent({ event: '$pageview', properties: {} }, 'o')).toBeNull();
    expect(scrubEvent({ event: '$autocapture', properties: {} }, 'o')).toBeNull();
  });
});

describe('queue and disable', () => {
  test('the pre-load queue is capped', async () => {
    const { a } = await boot({});
    for (let i = 0; i < QUEUE_CAP + 20; i++) a.track('settings_changed', { key: 'k' + i });
    expect(a._queueLength()).toBe(QUEUE_CAP);
  });
  test('error events are rate limited', async () => {
    const { a } = await boot({});
    for (let i = 0; i < 20; i++) a.track('error', { hash: '0123abcd' });
    expect(a._queueLength()).toBe(5);
  });
  test('disabling opts out, resets, and removes bb.analytics.* keys but keeps the notice flag', async () => {
    const win = makeWin({ store: { [NOTICE_SEEN_KEY]: '1', [PERSISTENCE_NAME]: '{"distinct_id":"x"}', 'bb.analytics.consent': '1', 'bb.settings': '{}' } });
    const { a, lib } = await boot({ win });
    await runIdle(win);
    a.setEnabled(false);
    expect(lib.opt_out_capturing).toHaveBeenCalled();
    expect(lib.reset).toHaveBeenCalled();
    expect(Object.keys(win.data).sort()).toEqual([NOTICE_SEEN_KEY, 'bb.settings'].sort());
    expect(a.status().reason).toBe('opted-out');
    a.track('first_run_complete', {});
    expect(lib.capture).not.toHaveBeenCalled();
  });
  test('turning it back on clears the legacy flag and resumes', async () => {
    const win = makeWin({ store: { [LEGACY_OPTOUT_KEY]: '1' } });
    const { a, loader } = await boot({ win });
    expect(a.status().enabled).toBe(false);
    a.setEnabled(true);
    expect(win.data[LEGACY_OPTOUT_KEY]).toBeUndefined();
    await runIdle(win);
    expect(loader).toHaveBeenCalled();
  });
  test('opting out while the chunk loads never initialises posthog', async () => {
    const win = makeWin();
    const lib = { init: jest.fn(), capture: jest.fn() };
    let release; const gate = new Promise((r) => { release = r; });
    const a = createAnalytics({ win, key: KEY, loader: async () => { await gate; return lib; } });
    a.init(); await runIdle(win);
    a.setEnabled(false); release(); await flush();
    expect(lib.init).not.toHaveBeenCalled();
  });
  test('turning analytics back on after an idle startup was cancelled initializes it', async () => {
    const { a, win, lib, loader } = await boot();
    a.setEnabled(false);
    await runIdle(win);
    expect(loader).not.toHaveBeenCalled();
    a.setEnabled(true);
    a.track('first_run_complete', {});
    await runIdle(win);
    expect(lib.init).toHaveBeenCalledTimes(1);
    expect(lib.capture).toHaveBeenCalledTimes(1);
  });
  test('first_run_complete fires once and only while on', async () => {
    const { a, win, lib } = await boot({});
    await runIdle(win);
    a.firstRunOnce(); a.firstRunOnce();
    expect(lib.capture.mock.calls.filter((c) => c[0] === 'first_run_complete')).toHaveLength(1);
    const off = await boot({ settings: { telemetry: 'off' } });
    off.a.firstRunOnce();
    expect(off.win.data['bb.analytics.firstRun']).toBeUndefined();
  });
});

describe('schema whitelist', () => {
  test('accepts exactly the fixed events and drops extras', () => {
    expect(validateEvent('run_start', { biome: 'debutmont', mode: 'normal', seed: 'S1', initials: 'ABC' })).toEqual({ biome: 'debutmont', mode: 'normal' });
    expect(validateEvent('run_end', { distance_bucket: '0-100', cause: 'hazard', biome: 'a', duration_bucket: '0-30', score: 5 })).toEqual({ distance_bucket: '0-100', cause: 'hazard', biome: 'a', duration_bucket: '0-30' });
    expect(validateEvent('first_run_complete', { anything: 1 })).toEqual({});
    expect(validateEvent('settings_changed', { key: 'musicVolume', value: 3 })).toEqual({ key: 'musicVolume' });
    expect(validateEvent('error', { hash: 'deadbeef', message: 'secret' })).toEqual({ hash: 'deadbeef' });
  });
  test('rejects unknown events and invalid or free-text values', () => {
    expect(validateEvent('page_view', {})).toBeNull();
    expect(validateEvent('run_start', { biome: 'Free Text!', mode: 'normal' })).toBeNull();
    expect(validateEvent('run_start', { biome: 'a', mode: 'hacking' })).toBeNull();
    expect(validateEvent('run_end', { distance_bucket: '123', cause: 'hazard', biome: 'a', duration_bucket: '0-30' })).toBeNull();
    expect(validateEvent('settings_changed', { key: 'has space' })).toBeNull();
    expect(validateEvent('error', { hash: 'raw error message' })).toBeNull();
    expect(validateEvent('__proto__', {})).toBeNull();
  });
  test('buckets and error hash', () => {
    expect([distanceBucket(0), distanceBucket(99), distanceBucket(100), distanceBucket(1999), distanceBucket(5000), distanceBucket(NaN)]).toEqual(['0-100', '0-100', '100-250', '1000-2000', '2000+', '0-100']);
    expect([durationBucket(1000), durationBucket(45000), durationBucket(130000), durationBucket(999999)]).toEqual(['0-30', '30-60', '120-300', '300+']);
    const e = new Error('Cannot read x of undefined'); e.stack = 'Error: Cannot read\n    at f (https://host.example/assets/a.js:1:2)';
    expect(errorHash(e)).toMatch(/^[0-9a-f]{8}$/);
    expect(errorHash(e)).toBe(errorHash(e));
    expect(errorHash('a')).not.toBe(errorHash('b'));
  });
  test('run modes', () => {
    expect([runMode({ gym: true }), runMode({ takeover: true }), runMode({ dailyOfficial: true }), runMode({ practice: true }), runMode({})]).toEqual(['gym', 'takeover', 'daily', 'practice', 'normal']);
  });
});

describe('first-run notice', () => {
  test('shown only while analytics would actually run and not yet dismissed', async () => {
    expect((await boot({})).a.noticeApplies()).toBe(true);
    expect((await boot({ key: '' })).a.noticeApplies()).toBe(false);
    expect((await boot({ gpc: true })).a.noticeApplies()).toBe(false);
    expect((await boot({ settings: { telemetry: 'off' } })).a.noticeApplies()).toBe(false);
    expect((await boot({ store: { [LEGACY_OPTOUT_KEY]: '1' } })).a.noticeApplies()).toBe(false);
  });
  test('dismissing records the flag without changing the setting', async () => {
    const { a, win } = await boot({});
    a.markNoticeSeen();
    expect(win.data[NOTICE_SEEN_KEY]).toBe('1');
    expect(a.noticeApplies()).toBe(false);
    expect(a.status().enabled).toBe(true);
  });
  test('card stays in the free band left of the logo and above the menu', () => {
    const L = analyticsNoticeLayout();
    expect(L.lines.join(' ')).toBe(ANALYTICS_NOTICE_TEXT);
    expect(L.rect.x + L.rect.w).toBeLessThanOrEqual(TITLE_BANDS.logo.x);
    expect(L.rect.y + L.rect.h).toBeLessThanOrEqual(TITLE_BANDS.menu.y);
    expect(L.ok.y + L.ok.h).toBeLessThanOrEqual(L.rect.y + L.rect.h);
  });
  test('telemetry setting still sanitizes to unset/on/off', () => {
    expect(defaultSettings().telemetry).toBe('unset');
    expect(sanitizeSettings({ telemetry: 'off' }).telemetry).toBe('off');
    expect(sanitizeSettings({ telemetry: 'junk' }).telemetry).toBe('unset');
  });
});

describe('privacy gate: no other data path ships', () => {
  const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
  test('the legacy collector is gone and only PostHog US hosts exist in analytics code', () => {
    for (const p of ['src/systems/analytics/Analytics.js', 'src/systems/analytics/install.js', 'src/systems/analytics/schema.js', 'src/main.js']) {
      expect(read(p)).not.toMatch(/script\.google\.com|ipapi\.co/);
    }
    expect(fs.existsSync(new URL('../../src/systems/PlaytestUpload.js', import.meta.url))).toBe(false);
    expect(fs.existsSync(new URL('../../src/systems/PlaytestTelemetry.js', import.meta.url))).toBe(false);
    expect(read('src/systems/analytics/Analytics.js').match(/https:\/\/[a-z.]+/g)).toEqual(['https://us.i.posthog.com', 'https://us.posthog.com']);
  });
  test('posthog-js is only imported dynamically', () => {
    expect(read('src/systems/analytics/Analytics.js')).toMatch(/import\('posthog-js'\)/);
    expect(read('src/systems/analytics/Analytics.js')).not.toMatch(/^import .*posthog-js/m);
  });
});

describe('boot reads the stored analytics choice (installAnalytics runs before the settings service)', () => {
  const fakeWin = (blob) => ({ localStorage: { getItem: (k) => (k === 'bb.settings' ? blob : null) } });
  test('a saved OFF wins even when the registry has no settings yet', async () => {
    const { bootSettings } = await import('../../src/systems/analytics/install.js');
    expect(bootSettings({ registry: { get: () => undefined } }, fakeWin(JSON.stringify({ telemetry: 'off' })))).toEqual({ telemetry: 'off' });
  });
  test('nothing stored means unset (default on); registry OFF also wins', async () => {
    const { bootSettings } = await import('../../src/systems/analytics/install.js');
    expect(bootSettings({ registry: { get: () => undefined } }, fakeWin(null))).toEqual({ telemetry: 'unset' });
    expect(bootSettings({ registry: { get: () => ({ telemetry: 'off' }) } }, fakeWin(JSON.stringify({ telemetry: 'on' })))).toEqual({ telemetry: 'off' });
  });
  test('blocked storage falls back to the registry', async () => {
    const { bootSettings } = await import('../../src/systems/analytics/install.js');
    const win = { get localStorage() { throw new Error('blocked'); } };
    expect(bootSettings({ registry: { get: () => ({ telemetry: 'on' }) } }, win)).toEqual({ telemetry: 'on' });
  });
});

test('scrubEvent strips session-entry URL, path and referrer properties', async () => {
  const { scrubEvent } = await import('../../src/systems/analytics/Analytics.js');
  const out = scrubEvent({ event: 'run_start', properties: { biome: 'snow', mode: 'normal', $session_entry_url: 'https://a.test/x?y', $session_entry_referrer: 'https://itch.io/z', $session_entry_pathname: '/x', $current_url: 'https://a.test/x?y' } }, 'https://a.test');
  expect(Object.keys(out.properties).filter((k) => k.startsWith('$session_entry_'))).toEqual([]);
  expect(out.properties.$current_url).toBe('https://a.test');
});
