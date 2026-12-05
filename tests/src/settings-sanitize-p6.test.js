import { sanitizeSettings, defaultSettings, deriveSettings } from '../../src/systems/SaveStore.js';

describe('P6 settings migration and derivation', () => {
  test('defaults carry the new keys', () => {
    const d = defaultSettings();
    expect(d).toMatchObject({ shakeIntensity: 100, shakeScale: 1, screenShake: true, effects: 'auto', flashes: 'on', pauseOnBlur: true, scaleMode: 'fit', keyBindings: {} });
  });
  test('old WIND off migrates into SLED WIND = 0', () => {
    const s = sanitizeSettings({ windVolume: 0.7, windEnabled: false });
    expect(s.windVolume).toBe(0);
    expect(s.windEnabled).toBe(false);
  });
  test('old WIND on keeps the SLED WIND level', () => {
    const s = sanitizeSettings({ windVolume: 0.4, windEnabled: true });
    expect(s.windVolume).toBeCloseTo(0.4);
    expect(s.windEnabled).toBe(true);
  });
  test('old screenShake false becomes intensity 0, true becomes 100', () => {
    expect(sanitizeSettings({ screenShake: false })).toMatchObject({ shakeIntensity: 0, screenShake: false, shakeScale: 0 });
    expect(sanitizeSettings({ screenShake: true })).toMatchObject({ shakeIntensity: 100, screenShake: true, shakeScale: 1 });
    expect(sanitizeSettings({})).toMatchObject({ shakeIntensity: 100, screenShake: true });
  });
  test('shake intensity snaps to steps of 25 and wins over a stale boolean', () => {
    expect(sanitizeSettings({ shakeIntensity: 60 }).shakeIntensity).toBe(50);
    expect(sanitizeSettings({ shakeIntensity: 63 }).shakeIntensity).toBe(75);
    expect(sanitizeSettings({ shakeIntensity: 999 }).shakeIntensity).toBe(100);
    expect(sanitizeSettings({ shakeIntensity: 25, screenShake: true })).toMatchObject({ shakeIntensity: 25, screenShake: true, shakeScale: 0.25 });
    expect(sanitizeSettings({ shakeIntensity: 25, screenShake: false })).toMatchObject({ shakeIntensity: 0, screenShake: false });
  });
  test('a sanitized blob round-trips unchanged', () => {
    const once = sanitizeSettings({ windEnabled: false, screenShake: false, effects: 'reduced', flashes: 'reduced', pauseOnBlur: false, scaleMode: 'integer' });
    expect(sanitizeSettings(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
  test('invalid enum values fall back', () => {
    expect(sanitizeSettings({ effects: 'max', flashes: 'x', scaleMode: 'stretch', pauseOnBlur: 'yes' })).toMatchObject({ effects: 'auto', flashes: 'on', scaleMode: 'fit', pauseOnBlur: true });
  });
  test('deriveSettings keeps legacy readers in step', () => {
    const s = defaultSettings();
    s.shakeIntensity = 0; s.windVolume = 0;
    deriveSettings(s);
    expect(s).toMatchObject({ screenShake: false, shakeScale: 0, windEnabled: false });
    s.windVolume = 0.5; s.shakeIntensity = 50;
    deriveSettings(s);
    expect(s).toMatchObject({ screenShake: true, shakeScale: 0.5, windEnabled: true });
  });
  test('keyBindings are validated on load', () => {
    const s = sanitizeSettings({ keyBindings: { tricksRight: { tuck: 'KeyK', hop: 'Escape', bogus: 'KeyZ' }, nope: { hop: 'KeyJ' } } });
    expect(s.keyBindings).toEqual({ tricksRight: { tuck: 'KeyK' } });
  });
});
