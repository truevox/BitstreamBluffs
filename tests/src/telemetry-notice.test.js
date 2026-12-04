import { telemetryNoticeLayout, TELEMETRY_NOTICE_TEXT } from '../../src/ui/TelemetryNotice.js';
import { readTelemetrySetting, telemetryNoticeApplies } from '../../src/systems/PlaytestTelemetry.js';
import { sanitizeSettings, defaultSettings } from '../../src/systems/SaveStore.js';
import { TITLE_BANDS } from '../../src/ui/MissionsLayout.js';

const win = (o = {}) => ({
  location: { search: o.search || '', hostname: o.hostname || 'simulate.sledhead.ing' },
  localStorage: { getItem: k => (o.store || {})[k] ?? null },
});

test('telemetry setting sanitizes to unset/on/off', () => {
  expect(defaultSettings().telemetry).toBe('unset');
  expect(sanitizeSettings({ telemetry: 'off' }).telemetry).toBe('off');
  expect(sanitizeSettings({ telemetry: 'on' }).telemetry).toBe('on');
  expect(sanitizeSettings({ telemetry: 'junk' }).telemetry).toBe('unset');
});

test('notice applies only while unset on a collecting host', () => {
  expect(telemetryNoticeApplies(win())).toBe(true);
  expect(telemetryNoticeApplies(win({ hostname: 'example.com' }))).toBe(false);
  expect(telemetryNoticeApplies(win({ hostname: 'example.com', search: '?playtest=1' }))).toBe(true);
  expect(telemetryNoticeApplies(win({ search: '?playtest=0' }))).toBe(false);
  expect(telemetryNoticeApplies(win({ store: { 'bb.settings': '{"telemetry":"on"}' } }))).toBe(false);
  expect(telemetryNoticeApplies(win({ store: { 'bb.playtest.disabled.v1': '1' } }))).toBe(false);
  expect(readTelemetrySetting(win({ store: { 'bb.settings': '{"telemetry":"off"}' } }))).toBe('off');
  expect(readTelemetrySetting(win({ store: { 'bb.settings': 'nope' } }))).toBe('unset');
});

test('layout stays in the free band left of the logo and above the menu, OK inside the card', () => {
  const L = telemetryNoticeLayout();
  expect(L.lines.join(' ')).toBe(TELEMETRY_NOTICE_TEXT);
  expect(L.rect.x + L.rect.w).toBeLessThanOrEqual(TITLE_BANDS.logo.x);
  expect(L.rect.y + L.rect.h).toBeLessThanOrEqual(TITLE_BANDS.menu.y);
  expect(L.ok.x).toBeGreaterThanOrEqual(L.rect.x);
  expect(L.ok.x + L.ok.w).toBeLessThanOrEqual(L.rect.x + L.rect.w);
  expect(L.ok.y + L.ok.h).toBeLessThanOrEqual(L.rect.y + L.rect.h);
});
