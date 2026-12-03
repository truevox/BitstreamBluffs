import { isDevMode, unlockDevMode, _resetDevModeForTests, DEV_MODE_KEY } from '../../src/systems/DevMode.js';

beforeEach(() => { _resetDevModeForTests(); });

test('off by default', () => { expect(isDevMode({ search: '' })).toBe(false); });

test('?dev=1 enables and persists; later visits without the param stay on', () => {
  expect(isDevMode({ search: '?dev=1' })).toBe(true);
  expect(localStorage.getItem(DEV_MODE_KEY)).toBe('1');
  expect(isDevMode({ search: '' })).toBe(true);
});

test('?dev=0 clears the persisted flag', () => {
  unlockDevMode();
  expect(isDevMode({ search: '' })).toBe(true);
  expect(isDevMode({ search: '?dev=0' })).toBe(false);
  expect(localStorage.getItem(DEV_MODE_KEY)).toBe(null);
  expect(isDevMode({ search: '' })).toBe(false);
});

test('unlockDevMode turns it on and persists', () => {
  unlockDevMode();
  expect(isDevMode({ search: '' })).toBe(true);
  expect(localStorage.getItem(DEV_MODE_KEY)).toBe('1');
});

test('unrelated query values do nothing', () => { expect(isDevMode({ search: '?dev=2&x=1' })).toBe(false); });
