/**
 * Best-effort request for persistent browser storage at boot.
 *
 * Asks the browser to exempt this origin's saves from eviction, but only when
 * `navigator.storage.persisted()` reports it is not already granted. Browsers
 * may refuse or ignore the request; that is fine. Never throws, never rejects,
 * and callers must not await it: boot continues immediately.
 *
 * @param {{storage?: {persisted?: Function, persist?: Function}}|null|undefined} [nav]
 *   test seam: a fake navigator. Defaults to the global navigator.
 * @returns {Promise<boolean>} resolves true only when persist() reported granted.
 */
export function requestPersistentStorage(nav = typeof navigator !== 'undefined' ? navigator : undefined) {
  try {
    const storage = nav?.storage;
    if (!storage || typeof storage.persisted !== 'function' || typeof storage.persist !== 'function') {
      return Promise.resolve(false);
    }
    return Promise.resolve(storage.persisted()).then((already) => {
      if (already === true) return false;
      return Promise.resolve(storage.persist()).then((granted) => granted === true, () => false);
    }, () => false);
  } catch {
    return Promise.resolve(false);
  }
}
