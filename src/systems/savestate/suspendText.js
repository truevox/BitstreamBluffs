/**
 * Player-facing text for the Pause menu's "why can't I suspend?" line. The reason CODES stay internal
 * (pausedCandidate.js, tests, console); only this table is shown to players. Every line fits the Pause
 * notice box (214 font px) and uses the shared voice: ALL CAPS, short, says what to do or why.
 */
export const SUSPEND_UNAVAILABLE_TEXT = Object.freeze({
  'no-active-run': "CAN'T SUSPEND: NO RUN IN PROGRESS",
  'crashed-run': "CAN'T SUSPEND: THIS RUN ENDED",
  'unranked-practice': "CAN'T SUSPEND IN PRACTICE",
  'replay-mode': "CAN'T SUSPEND A REPLAY",
  'replay-takeover': "CAN'T SUSPEND A TAKEOVER",
  'coach-sim': "CAN'T SUSPEND IN COACH MODE",
  'guest-practice': "CAN'T SUSPEND IN GUEST PRACTICE",
  'bsod-gym': "CAN'T SUSPEND IN BSOD GYM",
  'official-daily': "CAN'T SUSPEND THE DAILY RUN",
  'kodiaks-enabled': "CAN'T SUSPEND WITH KODIAKS ON",
  'magnets-enabled': "CAN'T SUSPEND WITH MAGNETS ON",
  'boosted-run': "CAN'T SUSPEND A BOOSTED RUN",
  'modded-run': "CAN'T SUSPEND A MODDED RUN",
  'invalid-run-tick': "CAN'T SUSPEND: RUN JUST STARTED",
  'no-ghost-recorder': "CAN'T SUSPEND IN THIS MODE",
  'manual-pause-required': 'PAUSE THE RUN TO SUSPEND',
  'tools-loading': 'SUSPEND IS GETTING READY. TRY AGAIN',
});

/** @param {string|null} code reason code from manualSuspendUnavailableReason @returns {string} */
export function suspendUnavailableText(code) {
  return SUSPEND_UNAVAILABLE_TEXT[code] || "CAN'T SUSPEND IN THIS MODE";
}

/** Plain-language lines for the few failure codes a player can act on; everything else falls back by action. */
const FAILURE_TEXT = Object.freeze({
  'resume-active-other-tab': 'SAVE IS OPEN IN ANOTHER TAB',
  'storage-unavailable': 'BROWSER STORAGE IS UNAVAILABLE',
  'download-unavailable': 'DOWNLOADS ARE NOT AVAILABLE HERE',
  'slot-claimed': 'SAVE IS IN USE',
  empty: 'NO SAVE FOUND',
});
const FAILURE_FALLBACK = Object.freeze({
  suspend: "COULDN'T SAVE. TRY AGAIN",
  resume: "COULDN'T RESUME. YOUR SAVE IS KEPT IF POSSIBLE",
  backup: "COULDN'T COPY THE SAVE. NOTHING CHANGED",
});

/**
 * Map a raw savestate failure code to player text. The code itself is logged to the console for developers
 * (never shown). @param {string} code @param {'suspend'|'resume'|'backup'} action @returns {string}
 */
export function suspendFailureText(code, action) {
  if (typeof console !== 'undefined' && console.warn) console.warn(`[savestate] ${action} failed: ${code}`);
  const known = FAILURE_TEXT[code];
  if (known) return action === 'resume' ? `${known}. NOTHING CHANGED` : known;
  return FAILURE_FALLBACK[action] || FAILURE_FALLBACK.suspend;
}
