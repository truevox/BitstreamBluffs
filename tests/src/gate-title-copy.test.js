/**
 * The built-game gate checks that the Title shows its own copy. The TODAY card's header is DAILY EVENT only on a day that
 * has an event (curated every third day until 2026-12-12, generated every day after) and TODAY on a normal Daily. The gate
 * used to require DAILY EVENT always, so it failed on every normal day (first seen on 2026-12-04).
 */
import { titleRequiredTexts, dailyHeaderFor } from '../../tools/sim/title-copy.mjs';

test('the header follows the game\'s own event calendar', () => {
  expect(dailyHeaderFor('2026-12-03')).toBe('DAILY EVENT'); // curated CLOSE CALL
  expect(dailyHeaderFor('2026-12-04')).toBe('TODAY');       // normal Daily between curated events
  expect(dailyHeaderFor('2026-12-20')).toBe('DAILY EVENT'); // generated, after the last curated event
});

test('the required Title copy includes the header for that date', () => {
  const tag = 'RIDE IT. TEACH IT. LET IT RIDE FOR YOU.';
  expect(titleRequiredTexts('2026-12-04', tag)).toEqual(['START RUN', 'DAILY RUN', 'SHOP', 'MORE', tag, 'TODAY', 'MISSIONS']);
  expect(titleRequiredTexts('2026-12-03', tag)).toContain('DAILY EVENT');
});
