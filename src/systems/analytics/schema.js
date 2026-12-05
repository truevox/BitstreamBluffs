/**
 * Analytics event filter (open event list). NO imports, no Phaser.
 *
 * First-party game analytics: any snake_case event name is accepted, plus a short list of PostHog system events.
 * What is NOT allowed is personal data. Every outgoing event passes `filterProperties`, which drops:
 *  - events whose name is not `[a-z][a-z0-9_]{0,63}` or one of PostHog's allowed `$` events (never autocapture,
 *    rageclick, snapshot/recording or heatmap events);
 *  - properties whose key contains name / email / initials / phone / address (PostHog's own `$`-prefixed keys such as
 *    `$pathname` and `$host` are exempt from this key rule);
 *  - string values that look like an e-mail address, or (non-`$` keys) a phone number, or are over 500 characters.
 * `$exception` events skip the value rules so stack data passes through intact.
 */
const EVENT_NAME = /^[a-z][a-z0-9_]{0,63}$/;
/** PostHog system events we allow. We never identify or alias, so no $identify/$create_alias/$set events. */
export const POSTHOG_EVENTS = Object.freeze(['$pageview', '$pageleave', '$exception', '$web_vitals', '$feature_flag_called', '$opt_in']);
const SYSTEM = new Set(POSTHOG_EVENTS);
const BAD_KEY = /name|email|initials|phone|address/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /^\+?\d[\d\s().-]{6,}\d$/;
/** Gameplay identifiers that may be all digits (a numeric seed) and must never be mistaken for a phone number. */
const PHONE_EXEMPT = new Set(['seed', 'ruleset_id', 'daily_rule_id']);
export const MAX_STRING = 500;

export function isAllowedEventName(name) {
  return typeof name === 'string' && (SYSTEM.has(name) || EVENT_NAME.test(name));
}

const URL_KEYS = new Set(['$current_url', '$initial_current_url', '$session_entry_url']);
/** Drop only the #fragment (ghost-link payloads live there). */
export function stripHash(url) {
  if (typeof url !== 'string') return url;
  const i = url.indexOf('#');
  return i === -1 ? url : url.slice(0, i);
}

/** @returns {Object<string,*>} a copy of props with personal-data keys/values removed (see header) */
export function filterProperties(name, props) {
  const out = {};
  if (!props || typeof props !== 'object') return out;
  const exception = name === '$exception';
  for (const k of Object.keys(props)) {
    const sys = k.startsWith('$');
    if (k === '$ip') continue;
    if (!sys && BAD_KEY.test(k)) continue;
    let v = props[k];
    if (URL_KEYS.has(k)) v = stripHash(v);
    if (typeof v === 'string' && !exception) {
      if (v.length > MAX_STRING || EMAIL.test(v)) continue;
      if (!sys && !PHONE_EXEMPT.has(k) && PHONE.test(v.trim()) && (v.match(/\d/g) || []).length >= 7) continue;
    }
    out[k] = v;
  }
  return out;
}

/** @returns {Object<string,*>|null} filtered props for an allowed event name, else null (event dropped) */
export function validateEvent(name, props) {
  return isAllowedEventName(name) ? filterProperties(name, props) : null;
}
