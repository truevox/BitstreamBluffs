/**
 * PERMANENT UPGRADES page: the geometry that is actually drawn.
 *
 * The older shop tests intersected boxes the renderer never used (the note and price as ONE right-aligned
 * string, a row list measured only against SHOP_PANEL.h), so they passed while the real page painted the
 * state chip over the milestone note and ran its last rows under BACK. These tests model the real boxes:
 *   - the chip is paintStateChip's: text + 6 + 8 wide, right edge 3 px past MenuList's sub right edge;
 *   - the note is its own text; if a layout still folds it into the state string, its box is the leading
 *     part of that string, so the regression is caught either way;
 *   - the list's vertical extent is compared with where BACK starts, not with the panel height.
 */
import { upgradeShopLayout, shopLayout, SHOP_PAGES, SHOP_PANEL, UPGRADE_NOTE_GAP } from '../../src/ui/ShopLayout.js';
import { measureText } from '../../src/ui/PixelFont.js';
import { defaultProfile } from '../../src/systems/Progression.js';
import { UPGRADE_CATALOG, emptyUpgradeRanks } from '../../src/systems/PermanentUpgrades.js';

const GLYPH_H = 8;
const BACK_TOP = SHOP_PANEL.h - 22; // View.js: back button y = h - 22
const MIN_AIR = 2; // px of clear air between 8 px glyph lines, and between the last row and BACK

const ranksAll = (r) => Object.fromEntries(UPGRADE_CATALOG.map((u) => [u.id, r]));
const profileAt = (r, extra = {}) => ({ ...defaultProfile(), bank: 99999, upgradesEnabled: true,
  upgrades: { ...emptyUpgradeRanks(), ...ranksAll(r) }, ...extra });

/** Real chip box and note box of an upgrade row, in panel coordinates. */
function rightSide(layout, row) {
  const band = layout.band;
  const subRight = band.x + band.w - 8; // MenuList right-aligns `sub` here
  const stateW = measureText(row.state);
  const chip = { x: subRight + 3 - (stateW + 6 + 8), w: stateW + 6 + 8 };
  const noteText = row.texts.find((t) => t.key.endsWith('-note'));
  let note = null;
  if (noteText) note = { x: noteText.x, w: noteText.w };
  else if (row.note) {
    // note folded into the state string: it is the left part of that one right-aligned text
    const st = row.texts.find((t) => t.key.endsWith('-state'));
    note = { x: st.x, w: measureText(row.note) };
  }
  return { chip, note };
}

const RANKS = [0, 3, 5, 10, 25, 60, 150];

describe('upgrade page: note vs chip', () => {
  test('a note never touches its chip: clear gap at every rank, incl. 3 and 4 digit prices', () => {
    let longestPrice = 0, checked = 0;
    for (const r of RANKS) {
      const layout = upgradeShopLayout({ profile: profileAt(r) });
      for (const row of layout.rows.filter((x) => x.kind === 'upgradeItem' && x.note)) {
        const { chip, note } = rightSide(layout, row);
        longestPrice = Math.max(longestPrice, row.state.length);
        expect(note.x + note.w + UPGRADE_NOTE_GAP).toBeLessThanOrEqual(chip.x);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(10);
    expect(longestPrice).toBeGreaterThanOrEqual(4);
  });

  test('the note also clears its own label', () => {
    for (const r of RANKS) {
      const layout = upgradeShopLayout({ profile: profileAt(r) });
      for (const row of layout.rows.filter((x) => x.kind === 'upgradeItem' && x.note)) {
        const { note } = rightSide(layout, row);
        const label = row.texts.find((t) => t.key.endsWith('-label'));
        expect(label.x + label.w + 8).toBeLessThanOrEqual(note.x);
      }
    }
  });

  test('the layout agrees with MenuList on where the note ends (noteInset)', () => {
    const layout = upgradeShopLayout({ profile: profileAt(5) });
    const subRight = layout.band.x + layout.band.w - 8;
    for (const row of layout.rows.filter((x) => x.kind === 'upgradeItem' && x.note)) {
      const t = row.texts.find((x) => x.key.endsWith('-note'));
      expect(subRight - row.noteInset).toBe(t.x + t.w);
    }
  });
});

describe('upgrade page: vertical extent', () => {
  const worst = { bsodGym: { discovered: true, owned: true, advanced: true } };
  const bottomOf = (layout) => Math.max(...layout.texts.map((t) => t.y + t.h));

  test.each([
    ['all locked', { ...defaultProfile(), bank: 0 }],
    ['mixed', profileAt(3)],
    ['gym discovered', profileAt(3, { bsodGym: { discovered: true, owned: false } })],
    ['gym advanced (tallest)', profileAt(3, worst)],
  ])('%s: every row ends above BACK with clear air', (_n, profile) => {
    const layout = upgradeShopLayout({ profile });
    expect(bottomOf(layout) + MIN_AIR).toBeLessThanOrEqual(BACK_TOP);
    // chips are painted 1 px below the row top, 9 px tall: the last chip also clears BACK
    const lastChip = layout.rows.filter((r) => r.chip).at(-1).chip;
    expect(lastChip.y + lastChip.h + MIN_AIR).toBeLessThanOrEqual(BACK_TOP);
    expect(layout.rowH - GLYPH_H).toBeGreaterThanOrEqual(MIN_AIR);
    // the list is below the title tab (content starts at y 16) and BANK's line
    expect(Math.min(...layout.rows.map((r) => r.y))).toBeGreaterThanOrEqual(16);
  });

  test('rows are evenly pitched and never share a line; BANK has its own line above them', () => {
    const layout = upgradeShopLayout({ profile: profileAt(3, worst) });
    const ys = layout.rows.map((r) => r.y);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBe(layout.rowH);
    expect(layout.head.texts[0].y + GLYPH_H + 1).toBeLessThanOrEqual(ys[0]);
  });

  test('the course rows live on the main shop page, on every page, clear of BACK', () => {
    for (let page = 0; page < SHOP_PAGES.length; page++) {
      const layout = shopLayout({ profile: profileAt(3), page });
      expect(layout.rows.some((r) => r.kind === 'archiveBuy')).toBe(true);
      expect(layout.rows.some((r) => r.kind === 'archiveLink')).toBe(true);
      const bottom = Math.max(...layout.texts.map((t) => t.y + t.h));
      expect(bottom + MIN_AIR).toBeLessThanOrEqual(layout.h - 22);
    }
  });
});
