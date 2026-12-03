/**
 * OWNER: UI engineer.
 * Phaser-free, simulation-free HUD logic for the trick read-out: the mid-air rotation counter, the AT RISK pot, the landing
 * grade stamp and the flow hot-bar. UIScene draws; this module decides the words, sizes, colours and timings.
 *
 * Presentation only. Everything here is a pure function of numbers handed in (event payloads, a read-only look at the
 * trick tracker's accumulators, the wall clock). Nothing writes to the simulation and nothing touches sim RNG.
 *
 * Glyphs: the pixel font has no middle dot, no fraction slash and no triangle pointer other than the filled cursor, so the combo
 * chain uses the ▶ glyph and rotations print as decimals (0.5, 1.5), never as "1/2" characters.
 */
import { measureText, ellipsize, hasGlyph } from './PixelFont.js';
import { fmtInt } from './Format.js';

/** Widest a popup line may be (screen is 480 px). Shared with UIScene. */
export const POPUP_MAX_W = 440;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// ------------------------------------------------------------------ landing stamp

/** Grade -> label and palette key. A crash is NOT here: the crash banner owns it. */
export const STAMP_GRADES = Object.freeze({
  perfect: Object.freeze({ label: 'PERFECT!', color: 'lime', floorScale: 3 }),
  good: Object.freeze({ label: 'CLEAN', color: 'cyan', floorScale: 2 }),
  sloppy: Object.freeze({ label: 'SLOPPY', color: 'amber', floorScale: 2 }),
});

/** @param {string} quality @returns {{label:string,color:string,floorScale:number}|null} null for crash or unknown. */
export function stampGrade(quality) {
  return STAMP_GRADES[quality] || null;
}

/** Banked points at which the stamp is at its smallest / biggest (log scale in between). */
export const STAMP_SMALL_BELOW = 200;
export const STAMP_BIG_FROM = 2000;
/** Widest the chain line may be at scale 2 (px); longer chains use scale 1 so the whole stamp stays narrow. */
export const STAMP_CHAIN_BIG_MAX_W = 240;

/**
 * 0..1 position of `points` on the log scale between "small" (<= 200) and "big" (>= 2000).
 * @param {number} points @returns {number}
 */
export function pointsT(points) {
  const p = num(points);
  if (p <= STAMP_SMALL_BELOW) return 0;
  return clamp(Math.log(p / STAMP_SMALL_BELOW) / Math.log(STAMP_BIG_FROM / STAMP_SMALL_BELOW), 0, 1);
}

/**
 * Integer text scale for the stamp title: 2 for small banks, 4 for 2000+, log steps between; never below the grade's floor.
 * @param {number} points banked points @param {string} quality @returns {number} 2..4
 */
export function stampTitleScale(points, quality) {
  const g = stampGrade(quality);
  const floor = g ? g.floorScale : 2;
  return clamp(Math.max(floor, 2 + Math.round(2 * pointsT(points))), 2, 4);
}

/**
 * Display form of ScoreManager.comboName: the " + " separators become the pixel font's ▶ pointer, so
 * "BACKFLIP + HELI + CORKSCREW" reads as a chain. Falls back to the plain name when the glyph is missing.
 * @param {string} name @returns {string}
 */
export function chainLabel(name) {
  const s = String(name || '').trim();
  if (!s) return '';
  return hasGlyph('▶') ? s.split(' + ').join(' ▶ ') : s;
}

/** Fit `text` to `maxW` at `scale` (unscaled measure x scale), ellipsized if it still does not. */
function fitLine(text, scale, maxW) {
  return measureText(text) * scale <= maxW ? text : ellipsize(text, Math.floor(maxW / scale));
}

/**
 * Everything the landing stamp needs: its three lines (title, chain, points), their integer scales, local tops inside the
 * stamp box, and the box size. Lines are centred on x 0. Every line is at most `maxW` wide.
 * @param {{quality:string, comboName?:string, bankedPoints?:number, bonusPoints?:number, comboMult?:number}} p LANDING payload
 * @param {number} [maxW=POPUP_MAX_W]
 * @returns {null|{color:string, title:{text:string,scale:number,y:number,h:number}, chain:null|{text:string,scale:number,y:number,h:number},
 *   pts:null|{text:string,scale:number,y:number,h:number}, w:number, h:number}}
 */
export function stampLayout(p, maxW = POPUP_MAX_W) {
  const g = stampGrade(p && p.quality);
  if (!g) return null;
  const banked = Math.max(0, num(p.bankedPoints));
  const total = banked + Math.max(0, num(p.bonusPoints));
  let tScale = stampTitleScale(banked, p.quality);
  while (tScale > 1 && measureText(g.label) * tScale > maxW) tScale--;
  const title = { text: g.label, scale: tScale, y: 0, h: 8 * tScale };
  let y = title.h + 2;
  let chain = null;
  const name = chainLabel(p.comboName);
  if (name && banked > 0) {
    const cScale = tScale >= 3 && measureText(name) * 2 <= STAMP_CHAIN_BIG_MAX_W ? 2 : 1; // a long chain drops to scale 1 so the stamp stays narrow enough to slide around the sled
    const text = fitLine(name, cScale, maxW);
    chain = { text, scale: cScale, y, h: 8 * cScale };
    y += chain.h + 2;
  }
  let pts = null;
  if (total > 0) {
    const mult = num(p.comboMult) > 1.001 && banked > 0 ? ` x${Math.round(p.comboMult * 100) / 100}` : '';
    const pScale = Math.max(2, tScale - 1);
    const text = fitLine(`+${fmtInt(total)}${mult}`, pScale, maxW);
    pts = { text, scale: pScale, y, h: 8 * pScale };
    y += pts.h;
  } else y -= 2;
  const w = Math.max(...[title, chain, pts].filter(Boolean).map((l) => measureText(l.text) * l.scale));
  return { color: g.color, title, chain, pts, w, h: y };
}

/**
 * Stamp timeline in ms: scale-pop (overshoot then settle) over `popMs`, hold, then fade out by `endMs`.
 * @param {boolean} reduced reduce-motion: no pop (the stamp appears at rest), shorter hold.
 */
export function stampTimeline(reduced) {
  return reduced
    ? { popMs: 0, overshootMs: 0, fadeStartMs: 500, endMs: 750, startScale: 1, overshoot: 1 }
    : { popMs: 350, overshootMs: 140, fadeStartMs: 600, endMs: 900, startScale: 0.55, overshoot: 1.18 };
}

/**
 * Scale multiplier (x the resting scale) of the stamp title at `t` ms: grows to the overshoot, then settles to 1.
 * @param {number} t ms since the landing @param {ReturnType<typeof stampTimeline>} tl @returns {number}
 */
export function stampPopScale(t, tl) {
  if (tl.popMs <= 0 || t >= tl.popMs) return 1;
  if (t <= 0) return tl.startScale;
  if (t < tl.overshootMs) {
    const k = t / tl.overshootMs;
    return tl.startScale + (tl.overshoot - tl.startScale) * (1 - (1 - k) * (1 - k)); // ease-out
  }
  const k = (t - tl.overshootMs) / (tl.popMs - tl.overshootMs);
  return tl.overshoot + (1 - tl.overshoot) * (0.5 - 0.5 * Math.cos(Math.PI * k)); // ease-in-out settle
}

/** Stamp opacity at `t` ms: 1 until the fade starts, 0 at the end. */
export function stampAlpha(t, tl) {
  if (t <= tl.fadeStartMs) return 1;
  if (t >= tl.endMs) return 0;
  return 1 - (t - tl.fadeStartMs) / (tl.endMs - tl.fadeStartMs);
}

// ------------------------------------------------------------------ mid-air rotation counter

/** Matches TrickTracker.FLIP_TOLERANCE_DEG: a turn within this many degrees of whole counts. Kept as a copy so the UI never imports sim code. */
export const ROT_TOLERANCE_DEG = 20;
/** Do not show the counter before this much rotation (a quarter turn is a wobble, not a trick). */
export const ROT_SHOW_MIN_DEG = 90;

/**
 * Read-only look at a TrickTracker's accumulators: which family is rotating furthest and by how much.
 * Returns null when the sled is not airborne or the tracker does not expose them (then the HUD falls back to EVT.TRICK counts).
 * @param {any} tr TrickTracker-shaped object (only `_air`, `_tiltNet`, `_heliNet`, `_corkscrewNet` are read)
 * @returns {null|{kind:'flip'|'spin'|'cork', deg:number, dir:-1|1}}
 */
export function readAirRotation(tr) {
  if (!tr || tr._air !== true) return null;
  const cands = [
    { kind: 'flip', v: num(tr._tiltNet) },
    { kind: 'spin', v: num(tr._heliNet) },
    { kind: 'cork', v: num(tr._corkscrewNet) },
  ];
  let best = cands[0];
  for (const c of cands) if (Math.abs(c.v) > Math.abs(best.v)) best = c;
  return { kind: best.kind, deg: Math.abs(best.v), dir: best.v < 0 ? -1 : 1 };
}

/** Rotation in half-turn steps as a decimal string: 0.5, 1, 1.5, 2 ... @param {number} halves @returns {string} */
export function fmtTurns(halves) {
  const t = halves / 2;
  return Number.isInteger(t) ? `${t}.0` : String(t);
}

/**
 * Text and state for the live rotation counter.
 * @param {null|{kind:string,deg:number,dir:number}} rot from readAirRotation
 * @returns {null|{text:string, halves:number, credited:number, onTurn:boolean, color:string}} null when nothing to show.
 *   `credited` = whole turns the sim has already counted, `onTurn` = within tolerance of a whole turn (the "stop here" window).
 */
export function rotationReadout(rot) {
  if (!rot || rot.deg < ROT_SHOW_MIN_DEG) return null;
  const halves = Math.max(1, Math.round(rot.deg / 180));
  const credited = Math.floor((rot.deg + ROT_TOLERANCE_DEG) / 360);
  const nearWhole = Math.abs(rot.deg - Math.round(rot.deg / 360) * 360) <= ROT_TOLERANCE_DEG && credited >= 1;
  const name = rot.kind === 'spin' ? 'SPIN' : rot.kind === 'cork' ? 'CORK' : rot.dir < 0 ? 'BACK' : 'FRONT';
  return {
    text: `${name} ${fmtTurns(halves)}${nearWhole ? ' ✓' : ''}`,
    halves, credited, onTurn: nearWhole,
    color: nearWhole ? 'lime' : credited >= 1 ? 'amber' : 'cyan',
  };
}

/**
 * Fallback when the tracker cannot be read: the highest completed rotation count seen in EVT.TRICK this jump.
 * @param {number} prev @param {{type?:string,count?:number}} trick @returns {number} new completed-turn count
 */
export function completedTurnsFromTrick(prev, trick) {
  if (!trick || !/flip$|^helicopter|^corkscrew/i.test(String(trick.type || ''))) return prev;
  return Math.max(prev, Math.max(1, num(trick.count, 1)));
}

// ------------------------------------------------------------------ AT RISK pot

/** Pot intensity 0..1 on a log scale: 100 points is calm, 10,000 is the full alarm. */
export function potIntensity(pot) {
  const p = num(pot);
  if (p <= 100) return 0;
  return clamp(Math.log10(p / 100) / 2, 0, 1);
}

/**
 * Pulse state for the pot at `nowMs`. Bigger pot = faster, deeper pulse and a thicker frame. Reduce motion: steady (no pulse).
 * @returns {{k:number, alpha:number, frame:number, hot:boolean}} k 0..1 pulse phase, alpha for the frame/glow, frame px, hot = flash the text.
 */
export function potPulse(nowMs, pot, reduced) {
  const i = potIntensity(pot);
  const hz = 1.1 + 3.2 * i;
  const k = reduced ? 1 : 0.5 + 0.5 * Math.sin((nowMs / 1000) * hz * Math.PI * 2);
  return { k, alpha: reduced ? 0.55 + 0.25 * i : 0.35 + 0.15 * i + (0.3 + 0.2 * i) * k, frame: i >= 0.6 ? 2 : 1, hot: !reduced && i >= 0.35 && k > 0.8 };
}

/** The pot text: "+1,234". Empty when nothing is at stake. */
export function formatPot(pot) {
  const p = Math.round(num(pot));
  return p > 0 ? `+${fmtInt(p)}` : '';
}

/**
 * Optional LINE pot / OVERCLOCK data. Later sim phases may send these fields on any HUD payload (COMBO_CHANGED, SCORE_CHANGED, HUD speed,
 * HUD resync). A field that is absent keeps its previous value; `null` clears it. Nothing is invented: unknown means hidden.
 * @param {{linePot?:number, lineMul?:number, lineBankFrac?:number, overclockTier?:number}} prev
 * @param {any} p payload
 * @returns {{linePot?:number, lineMul?:number, lineBankFrac?:number, overclockTier?:number}}
 */
export function mergeExtras(prev, p) {
  if (!p || typeof p !== 'object') return prev;
  let out = prev;
  for (const key of ['linePot', 'lineMul', 'lineBankFrac', 'overclockTier']) {
    if (!(key in p)) continue;
    if (out === prev) out = { ...prev };
    if (p[key] === null || p[key] === undefined || !Number.isFinite(Number(p[key]))) delete out[key];
    else out[key] = Number(p[key]);
  }
  return out;
}

/** "LINE +1,200 x1.5", or '' when there is no line pot. */
export function formatLine(ex) {
  const pot = Math.round(num(ex && ex.linePot));
  if (pot <= 0) return '';
  const m = num(ex.lineMul);
  return `LINE +${fmtInt(pot)}${m > 1.001 ? ` x${Math.round(m * 100) / 100}` : ''}`;
}

/** Bank-timer ring fraction 0..1, or null when the sim did not provide one. */
export function lineRingFrac(ex) {
  return ex && Number.isFinite(ex.lineBankFrac) ? clamp(ex.lineBankFrac, 0, 1) : null;
}

/** Overclock tier 0..3, undefined/0/garbage = 0 (hidden). */
export function overclockTier(ex) {
  const t = Math.floor(num(ex && ex.overclockTier));
  return clamp(t, 0, 3);
}

// ------------------------------------------------------------------ flow hot-bar

/** Glow rings around the bar: none below x2, one at x2, two from x2.5, three at the x3 cap. */
export function flowGlowLayers(flow) {
  const f = num(flow, 1);
  return f >= 2.995 ? 3 : f >= 2.5 ? 2 : f >= 2 ? 1 : 0;
}

/** Palette key for a flow value. */
export function flowColor(f) {
  return f >= 2.5 ? 'magenta' : f >= 2 ? 'amber' : f >= 1.5 ? 'lime' : 'cyan';
}

/** Gain flash: 1 right after a gain, 0 after `ms`. */
export const FLOW_FLASH_MS = 260;
export function flowFlash(sinceGainMs) {
  return sinceGainMs < 0 || sinceGainMs >= FLOW_FLASH_MS ? 0 : 1 - sinceGainMs / FLOW_FLASH_MS;
}

/** How long the FLOW LOST crack stays on screen after the flow clears. */
export const FLOW_CRACK_MS = 650;

/**
 * Jagged crack across a bar of `w` x `h` px, as local points (deterministic: a fixed zig-zag, no RNG).
 * @returns {{x:number,y:number}[]}
 */
export function crackPoints(w, h, at = 0.5) {
  const cx = Math.round(w * clamp(at, 0.1, 0.9));
  const steps = [0, 2, -1, 3, -2, 1];
  const pts = [];
  const n = steps.length;
  for (let i = 0; i < n; i++) pts.push({ x: cx + steps[i], y: Math.round((h * i) / (n - 1)) });
  return pts;
}

/**
 * Flicker of the dying bar while cracking: true on the frames it is drawn. Reduce motion: always drawn.
 * @param {number} sinceLostMs @param {boolean} reduced
 */
export function crackVisible(sinceLostMs, reduced) {
  if (sinceLostMs < 0 || sinceLostMs >= FLOW_CRACK_MS) return false;
  if (reduced) return sinceLostMs < FLOW_CRACK_MS * 0.7;
  return sinceLostMs < 200 || Math.floor(sinceLostMs / 55) % 2 === 0;
}
