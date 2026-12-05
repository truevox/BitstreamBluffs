/**
 * PostHog PROJECT key (public by design: a "phc_" key can only write events, and is visible in every client bundle).
 * Safe to commit. Builds use it unless BB_POSTHOG_KEY overrides it; BB_POSTHOG_KEY=off compiles analytics out.
 * Dependency-free so vite.config.js and the build tools can import it.
 */
export const POSTHOG_PROJECT_KEY = 'phc_y6Ti4YmaepNYW6eMLT2aMCknmkqyJBBzmyBZGuhMApXQ';

/** @returns {string} env override if set and not 'off'; '' for 'off'; else the committed project key */
export function resolvePosthogKey(envValue) {
  const v = typeof envValue === 'string' ? envValue.trim() : '';
  if (!v) return POSTHOG_PROJECT_KEY;
  return v.toLowerCase() === 'off' ? '' : v;
}
