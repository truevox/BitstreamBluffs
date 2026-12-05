/**
 * OWNER: UI engineer.
 * Phaser-free HUD layout helpers (rectangles are {x, y, w, h} in game pixels, 480x270).
 * UIScene uses them to stack the centre banners (landing, boost, strip band, bank line, crash banner, popups) in separate slots that also dodge the fixed
 * HUD rows and the on-screen touch buttons, to find a free spot for the bottom row (tutorial chip), and to place the minimap
 * (bottom-left) and the boosts chips (top-left).
 */

/**
 * The full-width HUD strip (sector, NEW BEST, biome banner, mission toasts): band height, the scale its text
 * is drawn at, and the clear margin kept at each screen edge. UIScene draws the strip from these numbers and
 * MissionsUi sizes the mission toast from them, so the two cannot disagree about how much text fits.
 */
export const STRIP_BAND = Object.freeze({ h: 17, textScale: 2, margin: 8 });

/**
 * Widest strip text, in UNSCALED font pixels (PixelFont.measureText units), that fits the band.
 * @param {number} [width=480] screen width in game px
 * @returns {number}
 */
export function stripTextMaxPx(width = 480) {
  return Math.floor((width - 2 * STRIP_BAND.margin) / STRIP_BAND.textScale);
}

/** True when the two rectangles overlap (pad grows `b` on every side: a minimum clear gap). */
export function rectsHit(a, b, pad = 0) {
  return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
}

/**
 * Stack centred items top to bottom. Each item is {w, h, pref?, cx?, full?}: it takes `max(cursor, pref)` as its top, is pushed
 * below any keep-out rectangle it would touch, and the next item starts `gap` under it. Items that do not collide stay at `pref`
 * (their classic position). Returns the top y of every item, in order.
 *
 * `full: true` marks a full-width band (the HUD strip): it is tested across the whole `width`, not just its own `w`, because its
 * background fill crosses the row. Putting the band IN the stack, rather than placing it separately, is what keeps it off the
 * centre banners above and below it: the cursor only moves down, so no two stacked items can overlap (audit U5a/b/c).
 * @param {{w:number,h:number,pref?:number,cx?:number,full?:boolean}[]} items
 * @param {{cx:number, startY?:number, gap?:number, width?:number, keepOuts?:{x:number,y:number,w:number,h:number}[]}} opts
 * @returns {number[]}
 */
export function stackY(items, { cx, startY = 0, gap = 3, width = 480, keepOuts = [] }) {
  const out = [];
  let cursor = startY;
  for (const it of items) {
    let y = Math.max(cursor, it.pref || 0);
    const w = it.full ? width : it.w;
    const x = it.full ? 0 : (it.cx === undefined ? cx : it.cx) - it.w / 2;
    for (let guard = 0; guard < 64; guard++) {
      const hit = keepOuts.find((k) => rectsHit({ x, y, w, h: it.h }, k, gap - 1));
      if (!hit) break;
      y = hit.y + hit.h + gap;
    }
    out.push(y);
    cursor = y + it.h + gap;
  }
  return out;
}

/**
 * True when a full-width band at [y, y+h) would paint through any keep-out rectangle.
 *
 * A band is a different shape from a text box: the strip and the biome banner span the whole 480 px
 * row, so it is not enough for their own measured text to miss the fixed HUD rows - the background
 * fill crosses the row and draws over whatever sits there. That is the W2 defect (a mission toast
 * painted through "FLOW x1.25" and the trick popups) and the same bug shape the biome banner would
 * have inherited.
 * @param {{y:number,h:number}} band
 * @param {{x:number,y:number,w:number,h:number}[]} keepOuts
 * @param {number} [width=480] band width (the whole row by default).
 * @param {number} [gap=0] clear gap required.
 * @returns {boolean}
 */
export function bandHits(band, keepOuts, width = 480, gap = 0) {
  const box = { x: 0, y: band.y, w: width, h: band.h };
  return (keepOuts || []).some((k) => rectsHit(box, k, gap));
}

/**
 * Top y for a full-width band of height `h`, at or below `pref`, that clears every keep-out row.
 * Stays at `pref` when it is already clear, so the strip keeps its classic position on a quiet HUD.
 * @param {number} h band height
 * @param {number} pref preferred top y
 * @param {{x:number,y:number,w:number,h:number}[]} keepOuts
 * @param {{gap?:number, maxY?:number, width?:number}} [o]
 * @returns {number}
 */
export function placeBand(h, pref, keepOuts, o = {}) {
  const gap = o.gap === undefined ? 3 : o.gap;
  const width = o.width === undefined ? 480 : o.width;
  const maxY = o.maxY === undefined ? 270 : o.maxY;
  let y = pref;
  for (let guard = 0; guard < 64; guard++) {
    const hit = (keepOuts || []).find((k) => rectsHit({ x: 0, y, w: width, h }, k, gap - 1));
    if (!hit) break;
    y = hit.y + hit.h + gap;
  }
  return Math.min(y, Math.max(pref, maxY - h));
}

/**
 * Left edge for a w x h box at row `y` that touches none of `keepOuts`, closest to `prefLeft`, within [min, max] (right limit of
 * the box). Null when no free spot exists on that row.
 * @returns {number|null}
 */
export function placeX(w, y, h, prefLeft, keepOuts, { min = 0, max = 480, gap = 3 } = {}) {
  const cands = [prefLeft];
  for (const k of keepOuts) cands.push(k.x + k.w + gap, k.x - w - gap);
  let best = null;
  for (const left of cands) {
    if (left < min || left + w > max) continue;
    const box = { x: left, y, w, h };
    if (keepOuts.some((k) => rectsHit(box, k, gap - 1))) continue;
    if (best === null || Math.abs(left - prefLeft) < Math.abs(best - prefLeft)) best = left;
  }
  return best;
}

/**
 * Bottom-left corner: the run minimap, alone. The boosts (power-up) row used to sit right above it; it moved to the top-left
 * stats column (`BOOSTS_ROW`) so the corner reads as one instrument. The rider fading the map is handled by alpha in
 * RunMinimap, not by moving it. Box 152 x 68 (y 194..262): it clears the biome card band (ends y 168).
 */
export const BOTTOM_LEFT_BANDS = Object.freeze({
  minimap: Object.freeze({ x: 8, y: 194, w: 152, h: 68 }),
});
/** Lowest the minimap may be lifted to clear touch buttons. */
export const BOTTOM_LEFT_MIN_TOP = 80;
/** A free bottom-row slot right of the touch buttons is preferred to lifting the map when it starts this close to the left edge. */
export const BOTTOM_LEFT_SLIDE_MAX_X = 64;

/**
 * Place the minimap. Default: bottom-left. When the touch buttons (a DOM overlay, so the map cannot fade under them) would
 * sit on it, slide it just right of them when that keeps it near the left edge ('right-of-touch'), else lift it above them
 * ('left-raised'); if there is no room above either, slide it right of them.
 * Never the top-right.
 * @param {{x:number,y:number,w:number,h:number}[]} [touch] touch button boxes (game px)
 * @returns {{minimap:{x:number,y:number,w:number,h:number}, slot:string}}
 */
export function bottomLeftStack(touch = []) {
  const { minimap } = BOTTOM_LEFT_BANDS;
  let x = minimap.x;
  let top = minimap.y;
  let slot = 'bottom-left';
  const box = () => ({ x, y: top, w: minimap.w, h: minimap.h });
  if (touch.some((k) => rectsHit(box(), k, 2))) {
    // A narrow cluster (a phone thumb pad half off the left edge): keep the map in its row, just right of it, rather than
    // lifting it into the rider's band.
    const near = placeX(minimap.w, top, minimap.h, minimap.x, touch, { min: 8, max: 472 });
    if (near !== null && near <= BOTTOM_LEFT_SLIDE_MAX_X) return { minimap: { ...box(), x: Math.ceil(near) }, slot: 'right-of-touch' };
    for (let guard = 0; guard < 16; guard++) {
      const hit = touch.find((k) => rectsHit(box(), k, 2));
      if (!hit) break;
      top = Math.min(top, Math.floor(hit.y - 4 - minimap.h));
    }
    slot = 'left-raised';
    if (top < BOTTOM_LEFT_MIN_TOP || touch.some((k) => rectsHit(box(), k, 2))) {
      top = minimap.y;
      const free = placeX(minimap.w, top, minimap.h, minimap.x, touch, { min: 8, max: 472 });
      if (free !== null) { x = free; slot = 'right-of-touch'; } else { top = BOTTOM_LEFT_MIN_TOP; slot = 'left-raised'; }
    }
  }
  return { minimap: box(), slot };
}

/**
 * Boosts (power-up) chips: top-left, under the score / distance / speed (and shard) rows, the corner the touch overlay never
 * uses ("HUD owns both top corners", TouchOverlay). Each chip is a 20 px framed icon with a 3 px drain bar under it (timed
 * boosts) and a scale-1 label to its right (`12.5S`, `x2`, or a Glitch Mod name). Chips flow left to right and wrap at `maxW`
 * so a long mod name never paints over its neighbour. The rider passing behind them dims them (alpha), never moves them.
 */
export const BOOSTS_ROW = Object.freeze({ x: 8, y: 53, chip: 20, barGap: 2, barH: 3, h: 25, labelGap: 4, gap: 8, rowGap: 3, maxW: 168 });

/** Width of one chip whose label is `labelPx` wide (unscaled font px; 0 for no label). */
export function boostChipWidth(labelPx) {
  const { chip, labelGap } = BOOSTS_ROW;
  return labelPx > 0 ? chip + labelGap + Math.ceil(labelPx) : chip;
}

/**
 * Lay out boost chips of the given widths from `top` (the first free row under the stats column).
 * @param {number[]} widths chip widths (boostChipWidth)
 * @param {number} [top] top y of the first row
 * @returns {{chips:{x:number,y:number,w:number,h:number}[], box:{x:number,y:number,w:number,h:number}|null}}
 */
export function boostsLayout(widths, top = BOOSTS_ROW.y) {
  const { x: left, h, gap, rowGap, maxW } = BOOSTS_ROW;
  const chips = [];
  let x = left;
  let y = top;
  let right = left;
  for (const w0 of widths) {
    const w = Math.min(maxW, Math.max(0, w0));
    if (x > left && x + w > left + maxW) { x = left; y += h + rowGap; }
    chips.push({ x, y, w, h });
    right = Math.max(right, x + w);
    x += w + gap;
  }
  const box = chips.length ? { x: left, y: top, w: right - left, h: y + h - top } : null;
  return { chips, box };
}

/**
 * Top-right HUD column (right edge x 472). Top to bottom: COMBO label/value/info (y 4..39, owned by UIScene), the AT RISK pot,
 * the flow hot-bar, the optional LINE pot row and the OVERCLOCK pip row. Rows that are not showing take no room and the rows under
 * them do not move (a stable column reads faster mid-trick). The pot frame is 20 px high: a scale-2 number (16 px) plus 2 px padding.
 */
export const RIGHT_COLUMN = Object.freeze({
  right: 472,
  pot: Object.freeze({ y: 41, h: 20, pad: 3, labelGap: 4 }),
  flow: Object.freeze({ y: 66, barDy: 12, barW: 64, barH: 5, glowPad: 4 }),
  line: Object.freeze({ y: 90, h: 10, ringR: 4 }),
  overclock: Object.freeze({ y: 103, h: 8, pip: 6, pipGap: 2 }),
});

/** Where the centre stack puts the mid-air rotation counter and the landing stamp (they are never visible together). */
export const TRICK_SLOT = Object.freeze({ air: 44, stamp: 44 });

/**
 * Box (game px) of the AT RISK pot frame for a label and number of the given measured widths (unscaled font px).
 * The number is drawn at scale 2, the label at scale 1.
 * @returns {{x:number,y:number,w:number,h:number}}
 */
export function potBox(labelPx, numberPx) {
  const { right, pot } = RIGHT_COLUMN;
  const w = pot.pad + labelPx + pot.labelGap + numberPx * 2 + pot.pad;
  return { x: right - w, y: pot.y, w, h: pot.h };
}

/** Box of the flow bar including its glow rings (what centre banners must keep clear of). */
export function flowBarBox() {
  const { right, flow } = RIGHT_COLUMN;
  const g = flow.glowPad;
  return { x: right - flow.barW - g, y: flow.y + flow.barDy - g, w: flow.barW + 2 * g, h: flow.barH + 2 * g };
}

/**
 * Biome arrival card ("NOW ENTERING / CRYSTAL CAVERN", ui/BiomeCard.js): a transparent, centred band under the right column's last
 * row (OVERCLOCK ends at y 111) and above the bottom-left minimap (y 194), so it never covers a HUD row. Centre-aligned, at most
 * `maxW` wide; the box is the kicker row (scale 1), a 3 px gap and the name (scale 3 or 4).
 */
export const BIOME_CARD = Object.freeze({ y: 122, h: 46, maxW: 440, kickerH: 8, gap: 4 });

/** Box of the biome card for a total content width `w` (clamped to the band). @returns {{x:number,y:number,w:number,h:number}} */
export function biomeCardBox(w) {
  const bw = Math.min(BIOME_CARD.maxW, Math.max(0, Math.round(w)));
  return { x: Math.round((480 - bw) / 2), y: BIOME_CARD.y, w: bw, h: BIOME_CARD.h };
}
