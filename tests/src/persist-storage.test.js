import { describe, expect, test, jest } from '@jest/globals';
import { requestPersistentStorage } from '../../src/platform/persistStorage.js';

describe('requestPersistentStorage (best-effort boot call)', () => {
  test('no navigator.storage: resolves false, does not throw', async () => {
    await expect(requestPersistentStorage({})).resolves.toBe(false);
    await expect(requestPersistentStorage(undefined)).resolves.toBe(false);
    await expect(requestPersistentStorage(null)).resolves.toBe(false);
  });

  test('persist() missing or not a function: resolves false, does not throw', async () => {
    await expect(requestPersistentStorage({ storage: { persisted: async () => false } })).resolves.toBe(false);
  });

  test('already persisted: persist() is not called', async () => {
    const persist = jest.fn(async () => true);
    const nav = { storage: { persisted: async () => true, persist } };
    await expect(requestPersistentStorage(nav)).resolves.toBe(false);
    expect(persist).not.toHaveBeenCalled();
  });

  test('not yet persisted: persist() is called once and reports granted', async () => {
    const persist = jest.fn(async () => true);
    const nav = { storage: { persisted: async () => false, persist } };
    await expect(requestPersistentStorage(nav)).resolves.toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  test('persist() rejecting is swallowed', async () => {
    const nav = { storage: { persisted: async () => false, persist: async () => { throw new Error('denied'); } } };
    await expect(requestPersistentStorage(nav)).resolves.toBe(false);
  });

  test('persisted() rejecting or throwing synchronously is swallowed', async () => {
    await expect(requestPersistentStorage({ storage: { persisted: async () => { throw new Error('x'); }, persist: async () => true } })).resolves.toBe(false);
    await expect(requestPersistentStorage({ storage: { persisted() { throw new Error('x'); }, persist: async () => true } })).resolves.toBe(false);
  });
});
