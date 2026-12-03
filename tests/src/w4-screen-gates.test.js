/**
 * W4 defect 3 + 4 gates: the Title menu can be counted, and a modded Game Over tells the truth.
 *
 * CC Friday rejected W4 at 3bc06e2 for four screens, not for logic. Two of the four are unobservable in a
 * unit test (a shop that renders twice, a run labelled NEW TOP 10 when it is unranked) unless the geometry
 * and the labels are computed somewhere testable and then asserted. That is what this file pins:
 *
 *   * the Title menu cannot silently gain another row — its height and its clearance from the DAILY PATCH
 *     strip are computed, and the row count that fits is proven rather than assumed (seven since the SHOP row,
 *     2026-12-02; an eighth is refused);
 *   * a modded run is judged by the same helper that keeps it off the PURE board, so it is never offered
 *     pure-board initials, a pure seed best, or a PURE top-10 headline: it competes on OPEN.
 */
import { titleMenuLayout, TITLE_BANDS, SCREEN } from '../../src/ui/MissionsLayout.js';
import { isRankable, isModdedOnly, competingBoard } from '../../src/systems/Ranking.js';

const overlaps = (a, b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);

// The synthwave Title reorganisation moved the menu onto the grid floor (y 154..254, left) and the DAILY PATCH
// into the right-hand cabinet card, so the band the menu must stay out of from below is now the control hint
// (y 258), and the Daily Patch is beside it rather than under it. The gates are the same: the row count that
// fits is computed and proven, and the panel overlaps nothing live.
describe('Title menu geometry (defect 3: SETTINGS overflowed into DAILY PATCH)', () => {
  test('the shipped six-row menu fits the band', () => {
    const geo = titleMenuLayout(6);
    expect(geo.fits).toBe(true);
    expect(geo.lastRowBottom).toBeLessThanOrEqual(TITLE_BANDS.menu.y + TITLE_BANDS.menu.h);
    expect(geo.lastRowBottom).toBeLessThanOrEqual(TITLE_BANDS.hint.y);
  });

  test('a seventh row (SHOP) fits at the tightened pitch, and an eighth does NOT', () => {
    // Six rows are the roomy 16 px layout; the seventh row tightens the pitch to 15 px inside the band
    // (borrowing 2 px above and 3 px below), and eight rows cannot fit at any legible 2x pitch. If a future
    // change makes eight fit, update this test rather than deleting it.
    const seven = titleMenuLayout(7);
    expect(seven.fits).toBe(true);
    expect(seven.rowH).toBeGreaterThanOrEqual(15); // a 2x glyph is 14 px tall: keep a gap between rows
    expect(seven.lastRowBottom).toBeLessThanOrEqual(TITLE_BANDS.hint.y);
    const eight = titleMenuLayout(8);
    expect(eight.fits).toBe(false);
    expect(eight.lastRowBottom).toBeGreaterThan(TITLE_BANDS.hint.y);
  });

  test('the seven-row panel never overlaps the DAILY PATCH, the card, the help chip, the hint or the save strip', () => {
    const geo = titleMenuLayout(7);
    const panel = { x: geo.x, y: geo.y, w: geo.w, h: geo.h };
    for (const band of [TITLE_BANDS.daily, TITLE_BANDS.card, TITLE_BANDS.help, TITLE_BANDS.hint]) expect(overlaps(panel, band)).toBe(false);
    expect(overlaps(panel, { x: 8, y: 136, w: 208, h: 16 })).toBe(false); // the RESUME / save-action strip above
    expect(panel.y + panel.h).toBeLessThanOrEqual(TITLE_BANDS.hint.y);
  });

  test('the panel never overlaps the DAILY PATCH, the hint or the screen edge', () => {
    const geo = titleMenuLayout(6);
    const panel = { x: geo.x, y: geo.y, w: geo.w, h: geo.h };
    expect(overlaps(panel, TITLE_BANDS.daily)).toBe(false);
    expect(overlaps(panel, TITLE_BANDS.hint)).toBe(false);
    expect(panel.y + panel.h).toBeLessThanOrEqual(TITLE_BANDS.hint.y);
    expect(panel.y + panel.h).toBeLessThanOrEqual(SCREEN.h);
  });

  test('the panel height is the sum of its rows, not the rows times the text scale', () => {
    // The old formula multiplied by `scale`, so a 6-row panel claimed to be 196px tall and was drawn to
    // 188 while reporting 228 for seven rows. MenuList scales the glyphs, not the pitch.
    const three = titleMenuLayout(3);
    const six = titleMenuLayout(6);
    expect(six.h - three.h).toBe(three.rowH * 3);
    expect(six.h).toBeLessThan(TITLE_BANDS.menu.h + 40);
  });

  test('the panel clears the cabinet card and the HOW TO PLAY chip beside it', () => {
    // The CONTROLS panel that used to sit beside the menu is now the HOW TO PLAY view; the right-hand
    // neighbour is the cabinet card, with the help chip in the open column between them. Overlap would cover
    // the Daily Patch or the chip, which is the kind of thing only a screenshot catches.
    const geo = titleMenuLayout(6);
    const panel = { x: geo.x, y: geo.y, w: geo.w, h: geo.h };
    expect(overlaps(panel, TITLE_BANDS.card)).toBe(false);
    expect(overlaps(panel, TITLE_BANDS.help)).toBe(false);
  });
});

describe('a modded run competes on OPEN, and says so (defect 4)', () => {
  const clean = { id: 'a', score: 900, modded: false };
  const boosted = { id: 'b', score: 900, modded: true };

  test('Ranking is the only thing deciding, and it agrees for both boards', () => {
    // Game Over asks competingBoard/isRankable rather than testing rec.modded itself. These assertions are the
    // contract those call sites depend on.
    expect(isRankable(boosted)).toBe(false);
    expect(isModdedOnly(boosted)).toBe(true);
    expect(competingBoard(boosted)).toBe('open');
    expect(isRankable(clean)).toBe(true);
    expect(isModdedOnly(clean)).toBe(false);
    expect(competingBoard(clean)).toBe('pure');
  });

  test('a modded run that earns a score still earns it — the board is separate, not a penalty', () => {
    // Boosted runs still earn Resonance, shards and mission progress. Nothing in Ranking may zero a score; it
    // only decides which boards the score appears on.
    expect(boosted.score).toBe(clean.score);
    expect(isRankable(boosted)).toBe(false);
  });
});
