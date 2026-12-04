/**
 * The Title copy the built-game gate must find on screen (tools/sim/gate-playthrough.mjs, "the probe actually measured the
 * screen"). The TODAY card's header depends on the date: DAILY EVENT on a day with an event, TODAY on a normal Daily. The
 * game's own calendar (src/systems/DailyEvents.js) decides, so the gate never hard-codes either.
 */
import { dailyEventForDateKey } from '../../src/systems/DailyEvents.js';

/** @param {string} dateKey YYYY-MM-DD (the Title's daily.dateKey) @returns {'DAILY EVENT'|'TODAY'} */
export function dailyHeaderFor(dateKey) {
  return dailyEventForDateKey(dateKey) ? 'DAILY EVENT' : 'TODAY';
}

/**
 * @param {string} dateKey the date the Title is showing
 * @param {string} tagline the Title tagline (src/ui/TitleLayout.js TITLE_TAGLINE)
 * @returns {string[]} every menu label, the tagline, the TODAY card header for that date and the MISSIONS label
 */
export function titleRequiredTexts(dateKey, tagline) {
  return ['START RUN', 'DAILY RUN', 'SHOP', 'MORE', tagline, dailyHeaderFor(dateKey), 'MISSIONS'];
}
