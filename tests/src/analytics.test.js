import { jest } from '@jest/globals';
import {
  createAnalytics, scrubEvent, compiledKey, isLocalContext, QUEUE_CAP, LEGACY_OPTOUT_KEY, PERSISTENCE_NAME,
  initAnalytics, track, trackError, analyticsStatus, _resetAnalyticsForTests,
} from '../../src/systems/analytics/Analytics.js';
import * as AnalyticsApi from '../../src/systems/analytics/Analytics.js';
import { validateEvent, isAllowedEventName } from '../../src/systems/analytics/schema.js';
import { runMode, installAnalytics, runRecordProps } from '../../src/systems/analytics/install.js';
import { POSTHOG_PROJECT_KEY, resolvePosthogKey } from '../../src/systems/analytics/config.js';
import { EVT } from '../../src/events.js';
import { defaultSettings, sanitizeSettings } from '../../src/systems/SaveStore.js';
import fs from 'node:fs';

const KEY = 'phc_test_key';
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

function makeWin({ gpc, webdriver, store = {}, hostname = 'example.com' } = {}) {
  const data = { ...store };
  const idle = [];
  return {
    data, idle,
    navigator: { ...(gpc === undefined ? {} : { globalPrivacyControl: gpc }), ...(webdriver === undefined ? {} : { webdriver }) },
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
  const lib = { init: jest.fn(), capture: jest.fn(), captureException: jest.fn(), opt_out_capturing: jest.fn(), opt_in_capturing: jest.fn(), reset: jest.fn(), get_distinct_id: () => 'abcd1234-0000-4000-8000-000000000000' };
  return { lib, loader: jest.fn(async () => ({ default: lib })) };
}
async function boot(o = {}) {
  const win = o.win || makeWin(o);
  const { lib, loader } = fakeLib();
  const a = createAnalytics({ win, key: o.key ?? KEY, settings: o.settings || {}, version: '1.2.3', loader, allowLocal: o.allowLocal ?? true });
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
  test('Global Privacy Control is ignored: events are still sent', async () => {
    const { a, win, lib } = await boot({ gpc: true });
    expect(a.status()).toEqual({ enabled: true, reason: 'on' });
    a.track('first_run_complete', {});
    await runIdle(win);
    expect(lib.capture).toHaveBeenCalled();
  });
  test.each([
    ['localhost', { hostname: 'localhost' }], ['127.0.0.1', { hostname: '127.0.0.1' }], ['0.0.0.0', { hostname: '0.0.0.0' }],
    ['[::1]', { hostname: '[::1]' }], ['*.local', { hostname: 'devbox.local' }],
    ['netlify deploy preview', { hostname: 'deploy-preview-12--bitstream.netlify.app' }],
    ['netlify branch deploy', { hostname: 'my-branch--bitstream.netlify.app' }],
    ['webdriver', { webdriver: true }],
  ])('dev/test guard (%s) keeps analytics a silent no-op', async (_n, w) => {
    const win = makeWin(w);
    const { lib, loader } = fakeLib();
    const a = createAnalytics({ win, key: KEY, loader });
    a.init(); a.track('first_run_complete', {});
    expect(a.status()).toEqual({ enabled: false, reason: 'local' });
    await runIdle(win);
    expect(loader).not.toHaveBeenCalled();
    expect(lib.init).not.toHaveBeenCalled();
  });
  test('the production site and itch hosts are not local', () => {
    for (const hostname of ['bitstreambluffs.netlify.app', 'simulate.sledhead.ing', 'maxi.itch.io', 'user.github.io']) expect(isLocalContext(makeWin({ hostname }))).toBe(false);
    expect(isLocalContext(makeWin({ webdriver: false }))).toBe(false);
  });
  test('legacy opt-out flag and settings off both disable', async () => {
    expect((await boot({ store: { [LEGACY_OPTOUT_KEY]: '1' } })).a.status().reason).toBe('opted-out');
    expect((await boot({ settings: { telemetry: 'off' } })).a.status().reason).toBe('opted-out');
  });
  test('unset and on default to ON', async () => {
    expect((await boot({})).a.status()).toEqual({ enabled: true, reason: 'on' });
    expect((await boot({ gpc: false, settings: { telemetry: 'on' } })).a.status().reason).toBe('on');
    expect((await boot({ settings: { telemetry: 'unset' } })).a.status().reason).toBe('on');
  });
  test('the compiled key is empty under Jest, so a keyless build is a no-op', () => {
    expect(compiledKey()).toBe('');
    _resetAnalyticsForTests();
    expect(analyticsStatus().enabled).toBe(false);
    initAnalytics({ win: makeWin(), settings: {} });
    track('first_run_complete', {});
    expect(analyticsStatus().reason).toBe('no-key');
  });
  test('project key resolution: unset -> committed key, off -> none, override wins', () => {
    expect(POSTHOG_PROJECT_KEY).toMatch(/^phc_/);
    expect(resolvePosthogKey(undefined)).toBe(POSTHOG_PROJECT_KEY);
    expect(resolvePosthogKey('')).toBe(POSTHOG_PROJECT_KEY);
    expect(resolvePosthogKey('off')).toBe('');
    expect(resolvePosthogKey('OFF')).toBe('');
    expect(resolvePosthogKey('phc_other')).toBe('phc_other');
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
      api_host: 'https://us.i.posthog.com', ui_host: 'https://us.posthog.com', autocapture: false, capture_pageview: true,
      capture_pageleave: true, save_referrer: true, save_campaign_params: true,
      capture_performance: { web_vitals: true, network_timing: false },
      disable_session_recording: true, disable_surveys: true, disable_external_dependency_loading: true,
      capture_exceptions: false, capture_heatmaps: false, rageclick: false,
      persistence: 'localStorage', persistence_name: PERSISTENCE_NAME, person_profiles: 'identified_only', mask_all_text: true,
    });
    expect(cfg).not.toHaveProperty('ip');
    expect(cfg).not.toHaveProperty('advanced_disable_flags');
    expect(cfg).not.toHaveProperty('advanced_disable_decide');
    expect(cfg.property_denylist).toContain('$ip');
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
    const a = createAnalytics({ win, key: KEY, allowLocal: true, loader: async () => { throw new Error('blocked'); } });
    a.init();
    a.track('first_run_complete', {});
    await runIdle(win);
    expect(a.status().enabled).toBe(true);
  });
  test('a throwing library never reaches the game', async () => {
    const win = makeWin();
    const lib = { init: () => {}, capture: () => { throw new Error('boom'); }, get_distinct_id: () => { throw new Error('x'); } };
    const a = createAnalytics({ win, key: KEY, allowLocal: true, loader: async () => lib });
    a.init(); await runIdle(win);
    expect(() => a.track('first_run_complete', {})).not.toThrow();
    expect(a.status().anonymousId).toBeUndefined();
  });
  test('before_send keeps referrer, path and $set; strips only the URL hash and $ip', () => {
    const ev = { event: 'run_start', properties: { biome: 'a', mode: 'daily', $current_url: 'https://x.io/play?seed=9#ghost=ABC', $initial_current_url: 'https://x.io/?utm_source=y#z', $session_entry_url: 'https://x.io/a#b', $pathname: '/play', $host: 'x.io', $referrer: 'https://r.example/p', $referring_domain: 'r.example', $initial_referrer: 'r', $ip: '1.2.3.4', $lib: 'web' }, $set: { a: 1 }, $set_once: { b: 2 } };
    const out = scrubEvent(ev);
    expect(out.properties).toEqual({ biome: 'a', mode: 'daily', $current_url: 'https://x.io/play?seed=9', $initial_current_url: 'https://x.io/?utm_source=y', $session_entry_url: 'https://x.io/a', $pathname: '/play', $host: 'x.io', $referrer: 'https://r.example/p', $referring_domain: 'r.example', $initial_referrer: 'r', $lib: 'web' });
    expect(out.$set).toEqual({ a: 1 });
    expect(out.$set_once).toEqual({ b: 2 });
  });
  test('before_send drops personal-data keys and values, and over-long strings', () => {
    const out = scrubEvent({ event: 'x_evt', properties: { initials: 'ABC', Player_Name: 'bob', userEmail: 'a@b.co', phone_no: '1', ip_address: '1.2.3.4', note: 'mail me at bob@example.com', tel: '+1 (555) 123-4567', digits: '5551234567', long: 'x'.repeat(501), ok: 'x'.repeat(500), seed: '12345678', hex: 'deadbeefdeadbeef', rid: 'sha256:' + 'a'.repeat(64), n: 5, flag: true } });
    expect(out.properties).toEqual({ ok: 'x'.repeat(500), seed: '12345678', hex: 'deadbeefdeadbeef', rid: 'sha256:' + 'a'.repeat(64), n: 5, flag: true });
  });
  test('$exception stack data passes through intact', () => {
    const list = [{ type: 'Error', value: 'e', stacktrace: { frames: [{ filename: 'https://x.io/a.js', lineno: 1 }] } }];
    const longStack = 'y'.repeat(900);
    const out = scrubEvent({ event: '$exception', properties: { $exception_list: list, $exception_message: longStack, $pathname: '/p', $host: 'h', $browser: 'Chrome', app_version: '1' } });
    expect(out.properties.$exception_list).toBe(list);
    expect(out.properties.$exception_message).toBe(longStack);
    expect(out.properties.$pathname).toBe('/p');
    expect(out.properties.$host).toBe('h');
  });
  test('open event names are accepted; autocapture-style events are dropped', () => {
    for (const n of ['run_end', 'brand_new_event_7', '$pageview', '$pageleave', '$exception', '$web_vitals']) expect(scrubEvent({ event: n, properties: {} })).not.toBeNull();
    for (const n of ['$autocapture', '$rageclick', '$snapshot', '$heatmap', 'Bad Name', 'UPPER', '1abc', '', '__proto__x!']) expect(scrubEvent({ event: n, properties: {} })).toBeNull();
    expect(scrubEvent(null)).toBeNull();
    expect(isAllowedEventName('a'.repeat(64))).toBe(true);
    expect(isAllowedEventName('a'.repeat(65))).toBe(false);
  });
});

describe('queue and disable', () => {
  test('the pre-load queue is capped', async () => {
    const { a } = await boot({});
    for (let i = 0; i < QUEUE_CAP + 20; i++) a.track('settings_changed', { key: 'k' + i });
    expect(a._queueLength()).toBe(QUEUE_CAP);
  });
  test('errors are rate limited', async () => {
    const { a } = await boot({});
    for (let i = 0; i < 20; i++) a.error(new Error('x' + i));
    expect(a._queueLength()).toBe(5);
  });
  test('trackError calls captureException with the error, queued until posthog loads', async () => {
    const win = makeWin();
    const { lib, loader } = fakeLib();
    _resetAnalyticsForTests();
    initAnalytics({ win, key: KEY, loader, allowLocal: true });
    const err = new Error('boom');
    trackError(err);
    expect(lib.captureException).not.toHaveBeenCalled();
    await runIdle(win);
    expect(lib.captureException).toHaveBeenCalledWith(err, expect.objectContaining({ app_version: '' }));
    const err2 = new Error('late');
    trackError(err2);
    expect(lib.captureException.mock.calls[1][0]).toBe(err2);
    expect(lib.capture.mock.calls.filter((c) => c[0] === 'error')).toHaveLength(0);
    _resetAnalyticsForTests();
  });
  test('a throwing captureException never reaches the game', async () => {
    const win = makeWin();
    const a = createAnalytics({ win, key: KEY, allowLocal: true, loader: async () => ({ init() {}, captureException() { throw new Error('x'); } }) });
    a.init(); await runIdle(win);
    expect(() => a.error(new Error('e'))).not.toThrow();
  });
  test('disabling opts out, resets, and removes bb.analytics.* keys', async () => {
    const win = makeWin({ store: { [PERSISTENCE_NAME]: '{"distinct_id":"x"}', 'bb.analytics.consent': '1', 'bb.settings': '{}' } });
    const { a, lib } = await boot({ win });
    await runIdle(win);
    a.setEnabled(false);
    expect(lib.opt_out_capturing).toHaveBeenCalled();
    expect(lib.reset).toHaveBeenCalled();
    expect(Object.keys(win.data).sort()).toEqual(['bb.settings']);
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
  test('re-enabling after the idle startup was cancelled initializes analytics', async () => {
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
  test('opting out while the chunk loads never initialises posthog', async () => {
    const win = makeWin();
    const lib = { init: jest.fn(), capture: jest.fn() };
    let release; const gate = new Promise((r) => { release = r; });
    const a = createAnalytics({ win, key: KEY, allowLocal: true, loader: async () => { await gate; return lib; } });
    a.init(); await runIdle(win);
    a.setEnabled(false); release(); await flush();
    expect(lib.init).not.toHaveBeenCalled();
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

describe('run and settings events (installAnalytics)', () => {
  function harness() {
    const handlers = {};
    const game = { events: { on: (t, f) => { (handlers[t] ||= []).push(f); } }, registry: { get: () => undefined }, scene: { getScene: () => null } };
    const win = makeWin();
    const { lib, loader } = fakeLib();
    installAnalytics(game, '1.2.3', win, { key: KEY, loader, allowLocal: true });
    const emit = (t, p) => (handlers[t] || []).forEach((f) => f(p));
    return { emit, win, lib };
  }
  const RULESET = 'sha256:' + 'ab'.repeat(32);
  const record = { distanceM: 1234, durationMs: 45678, score: 9001, seed: 'MYSEED42', simRevision: 7, rulesetId: RULESET, cause: 'crash', trickPoints: 300, tricks: { backflip: 2, grab: 1 }, bestCombo: 4, bestFlow: 3, maxAirtimeMs: 1800, shards: 12, nearMisses: 3, bonusPoints: 50, modded: true, boosts: ['turbo', 'magnet'], dailyRuleId: 'rule_7', dailyOfficial: false, hashV: 3, initials: 'ZZZ', ledgerHash: 'abc', id: 'run-secret' };
  test('run_end carries raw gameplay numbers, seed, stamps and no initials', async () => {
    const { emit, win, lib } = harness();
    emit(EVT.RUN_START, { seed: 'MYSEED42', dailyRuleId: 'rule_7' });
    emit(EVT.BIOME_ENTER, { id: 'debutmont', entering: true });
    emit(EVT.CRASH, { fatal: true, cause: 'hazard' });
    emit(EVT.RUN_END, { record });
    await runIdle(win);
    const start = lib.capture.mock.calls.find((c) => c[0] === 'run_start');
    expect(start[1]).toMatchObject({ biome: 'debutmont', mode: 'normal', seed: 'MYSEED42', daily_rule_id: 'rule_7' });
    const end = lib.capture.mock.calls.find((c) => c[0] === 'run_end')[1];
    expect(end).toMatchObject({
      distance_m: 1234, duration_ms: 45678, score: 9001, seed: 'MYSEED42', mode: 'normal', sim_revision: 7, ruleset_id: RULESET,
      cause: 'hazard', biome: 'debutmont', trick_points: 300, best_combo: 4, best_flow: 3, max_airtime_ms: 1800, shards: 12,
      near_misses: 3, bonus_points: 50, modded: true, boosts: 'turbo,magnet', daily_rule_id: 'rule_7', daily_official: false,
      trick_total: 3, trick_backflip: 2, trick_grab: 1,
    });
    expect(JSON.stringify([...lib.capture.mock.calls])).not.toMatch(/ZZZ|run-secret|initials/);
    expect(scrubEvent({ event: 'run_end', properties: end }).properties.seed).toBe('MYSEED42');
    expect(end).not.toHaveProperty('distance_bucket');
    expect(runRecordProps({}).trick_total).toBe(0);
  });
  test('settings_changed carries the value when it is a number, boolean or short string', async () => {
    const { emit, win, lib } = harness();
    emit(EVT.SETTINGS_CHANGED, { key: 'musicVolume', value: 3 });
    emit(EVT.SETTINGS_CHANGED, { key: 'reducedMotion', value: true });
    emit(EVT.SETTINGS_CHANGED, { key: 'palette', value: 'cb' });
    emit(EVT.SETTINGS_CHANGED, { key: 'bindings', value: { a: 1 } });
    emit(EVT.SETTINGS_CHANGED, { key: 'palette2', value: 'x'.repeat(65) });
    emit(EVT.SETTINGS_CHANGED, { key: 'playerName', value: 'Bob' });
    await runIdle(win);
    const got = lib.capture.mock.calls.filter((c) => c[0] === 'settings_changed').map((c) => c[1]);
    expect(got.map((g) => [g.key, g.value])).toEqual([['musicVolume', 3], ['reducedMotion', true], ['palette', 'cb'], ['bindings', undefined], ['palette2', undefined], ['playerName', undefined]]);
  });
  test('the telemetry toggle still turns analytics off', async () => {
    const { emit, win, lib } = harness();
    await runIdle(win);
    emit(EVT.SETTINGS_CHANGED, { key: 'telemetry', value: 'off' });
    expect(lib.opt_out_capturing).toHaveBeenCalled();
  });
  test('run modes', () => {
    expect([runMode({ gym: true }), runMode({ takeover: true }), runMode({ dailyOfficial: true }), runMode({ practice: true }), runMode({})]).toEqual(['gym', 'takeover', 'daily', 'practice', 'normal']);
  });
});

describe('schema filter', () => {
  test('validateEvent returns filtered props for allowed names and null otherwise', () => {
    expect(validateEvent('anything_goes', { a: 1, initials: 'ABC' })).toEqual({ a: 1 });
    expect(validateEvent('$autocapture', {})).toBeNull();
    expect(validateEvent('__proto__', {})).toBeNull();
    expect(validateEvent(5, {})).toBeNull();
  });
  test('the first-run notice and error-hash APIs are gone', () => {
    expect(AnalyticsApi.analyticsNoticeApplies).toBeUndefined();
    expect(AnalyticsApi.markAnalyticsNoticeSeen).toBeUndefined();
    expect(AnalyticsApi.NOTICE_SEEN_KEY).toBeUndefined();
    expect(fs.existsSync(new URL('../../src/ui/AnalyticsNotice.js', import.meta.url))).toBe(false);
    expect(fs.readFileSync(new URL('../../src/scenes/TitleScene.js', import.meta.url), 'utf8')).not.toMatch(/AnalyticsNotice/);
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
  test('posthog-js and its bundled web-vitals extension are only imported dynamically (web-vitals first)', () => {
    const src = read('src/systems/analytics/Analytics.js');
    expect(src).toMatch(/import\('posthog-js\/dist\/web-vitals\.js'\)[\s\S]*import\('posthog-js'\)/);
    expect(src).not.toMatch(/gpc|globalPrivacyControl/i);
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
