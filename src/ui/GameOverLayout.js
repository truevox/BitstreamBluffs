/**
 * OWNER: UI engineer. NO Phaser imports (PixelFont and MissionsLayout are pure).
 *
 * Every rectangle of the Game Over screen, at the 480x270 virtual size, owned in ONE place (issue #495, spec in
 * docs/ui/issue-495-gameover-hierarchy.md). GameOverScene reads positions from here and never hand-tunes a number;
 * tests/src/gameover-layout.test.js asserts every pair of rectangles that can be on screen together is disjoint.
 *
 * Reading order, top to bottom:
 *   WHAT HAPPENED   headline (CRASHED) + the crash-cause line directly under it (scale 2)
 *   HOW YOU DID     RUN REPORT panel: score + 5 key stats (one tab deeper: DETAILS), LEDGER panel: board + missions
 *   WHAT TO DO      MORE strip (secondary tools), then RETRY (dominant) with NEW SEED and TITLE
 *   ONE OFFER       a single reserved contextual-offer slot (shop hint, upgrade nudge, later Teach-it / double Shards)
 *   PROGRESS        the XP / Sync band
 *   CONTROLS        exactly one hint line
 *
 * Rects are {x, y, w, h}. Panel children are PANEL-LOCAL (add the panel origin with `toScreen`).
 */
import { measureText, FONT_LINE_H } from './PixelFont.js';
import { rect, overlaps, insideScreen } from './MissionsLayout.js';
import { jukeboxTouchPanelLayout } from './JukeboxLayout.js';

export { rect, overlaps, insideScreen };

export const SCREEN = Object.freeze({ w: 480, h: 270 });
/** Height of one glyph's ink box (FONT_LINE_H includes the 1px line gap). */
export const GLYPH = FONT_LINE_H - 1;
/** Side margin of the whole screen. */
export const MARGIN = 14;

// ---------------------------------------------------------------------------- header band (y 4..62)

export const HEADLINE_SCALE = 3;
export const HEADLINE_Y = 4;
export const CAUSE_Y = 36;
export const CAUSE_SCALE = 2;
export const CONTEXT_Y = 54;

/** Widest the cause / context lines may be: the whole content width. */
export const HEADER_W = SCREEN.w - 2 * MARGIN;

/**
 * Header rectangles. The headline is centred; the cause line sits directly under it at scale 2 (scale 1 when the text
 * cannot fit 452 px at scale 2, where it is ellipsized as a last resort); the context line (daily rule / event) is
 * one scale-1 line under that.
 * The rows default to the desktop ones; the compact layout passes its own (`headlineY`, `causeY`, `contextY`).
 * @param {{headline?:string, cause?:string, context?:string, headlineY?:number, causeY?:number, contextY?:number}} o
 */
export function headerLayout(o = {}) {
  const headlineY = o.headlineY ?? HEADLINE_Y;
  const causeY = o.causeY ?? CAUSE_Y;
  const contextY = o.contextY ?? CONTEXT_Y;
  const headline = o.headline || 'CRASHED';
  const hw = measureText(headline) * HEADLINE_SCALE;
  const cause = o.cause || '';
  const fits2 = measureText(cause) * CAUSE_SCALE <= HEADER_W;
  const causeScale = fits2 ? CAUSE_SCALE : 1;
  const cw = Math.min(HEADER_W, measureText(cause) * causeScale);
  const context = o.context || '';
  const xw = Math.min(HEADER_W, measureText(context));
  const c = (w) => Math.round((SCREEN.w - w) / 2);
  return {
    headline: rect(c(hw), headlineY, hw, GLYPH * HEADLINE_SCALE),
    cause: cause ? rect(c(cw), causeY, cw, GLYPH * causeScale) : null,
    causeScale,
    context: context ? rect(c(xw), contextY, xw, GLYPH) : null,
  };
}

/** The achievement toast (top-left, transient, fades after 6.5 s): lines at y 4, 14, 24 (+ "+N MORE" at 34 never). */
export const TOAST = Object.freeze({ x: 14, y: 4, w: 138, lines: 3, pitch: 10 });
export function toastRect(lines = TOAST.lines) {
  return rect(TOAST.x, TOAST.y, TOAST.w, (lines - 1) * TOAST.pitch + GLYPH);
}

/** The jukebox mini player (JukeboxHUD default strip 141x31), top right. */
export const JUKEBOX = Object.freeze({ x: 335, y: 4, w: 141, h: 31 });
export const jukeboxRect = () => rect(JUKEBOX.x, JUKEBOX.y, JUKEBOX.w, JUKEBOX.h);
/**
 * Phone (compact) jukebox: the strip is ONE 32 px tap target that opens the player panel (JukeboxHUD touch mode). It is
 * lifted to y 3 so its 32 px still end above the compact cause line (y 36).
 */
export const COMPACT_JUKEBOX = Object.freeze({ x: 335, y: 3, w: 141, h: 32 });
/** Where the phone player panel opens (JukeboxHUD queueAt): right-aligned under the strip, over the panels. */
export const COMPACT_JUKEBOX_PANEL_AT = Object.freeze({ x: 476 - 230, y: 40 });

// ---------------------------------------------------------------------------- the two panels (y 66..178)

export const PANEL_Y = 66;
export const PANEL_H = 112;
export const LEFT_PANEL = Object.freeze({ x: 14, y: PANEL_Y, w: 226, h: PANEL_H });
export const RIGHT_PANEL = Object.freeze({ x: 250, y: PANEL_Y, w: 216, h: PANEL_H });
/** The Panel's title tab is 15 px tall; content starts below it. */
export const TAB_H = 15;
/** Panel interior stays clear of the border (1 px) and the inner hairline (2 px): content ends above this. */
export const PANEL_FLOOR = PANEL_H - 4;

const panelRect = (P) => rect(P.x, P.y, P.w, P.h);
export const leftPanelRect = () => panelRect(LEFT_PANEL);
export const rightPanelRect = () => panelRect(RIGHT_PANEL);
/** Panel-local rect -> screen rect. */
export function toScreen(panel, r) {
  return r ? rect(panel.x + r.x, panel.y + r.y, r.w, r.h) : null;
}

// ---------------------------------------------------------------------------- RUN REPORT panel (local coordinates)

const PAD = 8;
const INNER_R = LEFT_PANEL.w - PAD; // 218

export const REPORT = Object.freeze({
  /** The tab toggle ("v DETAILS" / "^ SUMMARY") lives in the title band, right of the tab. */
  toggle: rect(144, 1, 74, 12),
  scoreLabel: rect(PAD, 19, 40, GLYPH),
  /** NEW SEED BEST / SEED BEST n, right aligned on the label row. */
  chase: rect(64, 19, INNER_R - 64, GLYPH),
  /** The score numeral: scale 3 up to 7 glyphs, scale 2 beyond (see `scoreScale`). */
  scoreBox: rect(PAD, 32, 118, GLYPH * 3),
  /** DISTANCE BEST! / n M SHORT OF + PREV line, right aligned beside the score. */
  best1: rect(130, 32, INNER_R - 130, GLYPH),
  best2: rect(130, 42, INNER_R - 130, GLYPH),
  rowsY: 61,
  rowH: 9,
  maxRows: 5,
});

/** Scale of the score numeral: 3 when it fits the score box, else 2, else 1. @param {string} text */
export function scoreScale(text) {
  const w = measureText(String(text));
  for (const s of [3, 2]) if (w * s <= REPORT.scoreBox.w) return s;
  return 1;
}

/** Summary key-stat rows: [key | value | points] columns. */
export function summaryRows(count) {
  const n = Math.max(0, Math.min(REPORT.maxRows, count));
  const rows = [];
  for (let i = 0; i < n; i++) {
    const y = REPORT.rowsY + i * REPORT.rowH;
    rows.push({
      key: rect(PAD, y, 94, GLYPH),
      value: rect(106, y, 68, GLYPH),
      /** Wider value cell for rows that have no points column. */
      valueWide: rect(106, y, INNER_R - 106, GLYPH),
      pts: rect(176, y, INNER_R - 176, GLYPH),
    });
  }
  return rows;
}

/** DETAILS tab. */
export const DETAILS = Object.freeze({
  linesY: 20,
  /**
   * The worst-case list (every stat the summary cut, SHARDS beside STYLE DIVIDEND, and the two rows too wide for a half
   * cell) is 7 lines. At an 8 px pitch (one less than FONT_LINE_H: ALL-CAPS ink is rows 0-6, so lines keep a 1 px gap)
   * they end at y 76, clear of R REPORT (y 76): nothing is dropped.
   */
  lineH: 8,
  maxLines: 7,
  /** A half cell: two share a line with a 14 px gutter between them (8..106 and 120..218). */
  cellW: 98,
  idY: 78,
  seedY: 96,
  /** R REPORT (local evidence export) sits on the RUN ID row, right aligned. */
  evidence: rect(155, 76, 63, 12),
  /** Ends at y 107, inside PANEL_FLOOR (108). */
  copy: rect(182, 93, 36, 14),
});

/**
 * Pack detail rows greedily: a row whose "KEY value" fits a half cell shares a line with the next such row;
 * anything wider (points column, long value) takes the whole line. Rows beyond `maxLines` lines are dropped
 * lowest priority last (the caller sorts by priority first).
 * @param {Array<{key:string,value?:string,pts?:string}>} items
 * @returns {{lines:Array<Array<{item:object,cell:object,full:boolean}>>, dropped:number}}
 */
export function packDetails(items) {
  const lines = [];
  let pending = null;
  const half = (it) => !it.pts && measureText(it.key) + 6 + measureText(it.value || '') <= DETAILS.cellW;
  const cellAt = (line, col, full) => {
    const y = DETAILS.linesY + line * DETAILS.lineH;
    return full ? rect(PAD, y, INNER_R - PAD, GLYPH) : rect(col === 0 ? PAD : INNER_R - DETAILS.cellW, y, DETAILS.cellW, GLYPH);
  };
  for (const it of items) {
    if (half(it)) {
      if (pending) {
        lines[pending.line].push({ item: it, cell: cellAt(pending.line, 1, false), full: false });
        pending = null;
      } else {
        lines.push([{ item: it, cell: cellAt(lines.length, 0, false), full: false }]);
        pending = { line: lines.length - 1 };
      }
    } else {
      lines.push([{ item: it, cell: cellAt(lines.length, 0, true), full: true }]);
    }
  }
  const kept = lines.slice(0, DETAILS.maxLines);
  const dropped = lines.slice(DETAILS.maxLines).reduce((a, l) => a + l.length, 0);
  return { lines: kept, dropped };
}

/** Fixed rows of the DETAILS tab below the stat lines. */
export function detailsFixed() {
  return {
    idLabel: rect(PAD, DETAILS.idY, 50, GLYPH),
    idValue: rect(60, DETAILS.idY, 64, GLYPH),
    evidence: DETAILS.evidence,
    seedLabel: rect(PAD, DETAILS.seedY, 80, GLYPH),
    seedValue: rect(90, DETAILS.seedY, 86, GLYPH),
    copy: DETAILS.copy,
  };
}

// ---------------------------------------------------------------------------- LEDGER panel (local coordinates)

export const LEDGER = Object.freeze({
  /** OPEN / PURE switch in the title band. */
  boardBtn: rect(154, 1, 58, 12),
  board: rect(8, 19, 200, 50),
  boardRows: 5,
  boardRowH: 10,
  rule: rect(8, 72, 200, 1),
  missionsY: 76,
  missionRowH: 11,
  missionRows: 3,
  /** Title zone (mission titles never exceed 138 px upper-cased) and the right cell (bar or reward). */
  missionTitleW: 138,
  missionCellW: 58,
  /** Initials entry stack (the entry widget draws its own SAVE; footer carries the key hints). */
  entryLabel: rect(8, 19, 200, GLYPH),
  entry: rect(8, 28, 200, 76),
});

/** Mission rows: title cell (left) + right cell (progress bar or reward text). */
export function missionRows(count = LEDGER.missionRows) {
  const n = Math.max(0, Math.min(LEDGER.missionRows, count));
  const rows = [];
  for (let i = 0; i < n; i++) {
    const y = LEDGER.missionsY + i * LEDGER.missionRowH;
    rows.push({
      title: rect(8, y, LEDGER.missionTitleW, GLYPH),
      cell: rect(208 - LEDGER.missionCellW, y, LEDGER.missionCellW, GLYPH),
      bar: rect(208 - 30, y + 3, 30, 2),
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------- action rows (screen coordinates)

export const MORE_Y = 181;
export const MORE_H = 14;
export const MORE_GAP = 4;

/**
 * The MORE strip: the secondary tools in one row with consistent "KEY NAME" labels. Buttons share the full
 * 452 px: each gets its text width plus equal padding, so nothing is clipped and the row always spans the content.
 * @param {string[]} labels the labels of the buttons that exist (none: empty)
 * @returns {Array<{label:string, rect:object}>}
 */
export function moreStrip(labels) {
  const n = labels.length;
  if (!n) return [];
  const total = SCREEN.w - 2 * MARGIN - MORE_GAP * (n - 1);
  const text = labels.reduce((a, l) => a + measureText(l), 0);
  const pad = Math.floor((total - text) / n); // per button, split either side
  let x = MARGIN;
  return labels.map((label, i) => {
    const w = i === n - 1 ? SCREEN.w - MARGIN - x : measureText(label) + pad;
    const r = rect(x, MORE_Y, w, MORE_H);
    x += w + MORE_GAP;
    return { label, rect: r };
  });
}

export const PRIMARY_Y = 198;
export const PRIMARY_H = 28;
export const PRIMARY = Object.freeze({
  retry: rect(MARGIN, PRIMARY_Y, 232, PRIMARY_H),
  newSeed: rect(MARGIN + 232 + 8, PRIMARY_Y, 106, PRIMARY_H),
  title: rect(MARGIN + 232 + 8 + 106 + 8, PRIMARY_Y, SCREEN.w - MARGIN - (MARGIN + 232 + 8 + 106 + 8), PRIMARY_H),
});
/** RETRY's label is scale 2 (16 px glyphs); the others stay scale 1. */
export const RETRY_LABEL_SCALE = 2;

/** The ONE reserved contextual-offer slot (shop hint, upgrade nudge; later Teach-it / double Shards). */
export const OFFER = rect(MARGIN, 229, SCREEN.w - 2 * MARGIN, 12);

/** XP / Sync band: one text row, then a 2 px full-width bar. */
export const XP = Object.freeze({
  band: rect(MARGIN, 244, SCREEN.w - 2 * MARGIN, 12),
  textY: 244,
  barY: 254,
  barH: 2,
  /** +N XP, SYNC LEVEL n (left), rewards / next-unlock line (right, up to 280 px). */
  xp: rect(MARGIN, 244, 52, GLYPH),
  level: rect(MARGIN + 58, 244, 84, GLYPH),
  rewards: rect(SCREEN.w - MARGIN - 300, 244, 300, GLYPH),
  bar: rect(MARGIN, 254, SCREEN.w - 2 * MARGIN, 2),
});

/** The single control-hint line (centred, scale 1). */
export const HINT = rect(MARGIN, 259, SCREEN.w - 2 * MARGIN, GLYPH);

// ---------------------------------------------------------------------------- everything that can share the screen

/**
 * All rectangles live in one named state, in SCREEN coordinates, for the pairwise-disjoint tests.
 * Panel children are listed as their own rects (the panel itself is a container, not a competitor).
 * @param {{tab?:'summary'|'details', entry?:boolean, more?:string[], statRows?:number, detailLines?:Array<Array<{cell:object}>>,
 *          missions?:number, headline?:string, cause?:string, context?:string, toast?:number, scoreText?:string,
 *          offer?:boolean, evidence?:boolean}} s
 * @returns {Array<{name:string, rect:object, group:string}>} group = which container the rect lives in
 */
export function stateRects(s = {}) {
  const tab = s.tab || 'summary';
  const L = LEFT_PANEL;
  const R = RIGHT_PANEL;
  const out = [];
  const add = (name, r, group) => { if (r) out.push({ name, rect: r, group }); };
  const h = headerLayout({ headline: s.headline, cause: s.cause, context: s.context });
  add('headline', h.headline, 'header');
  add('cause', h.cause, 'header');
  add('context', h.context, 'header');
  if (s.toast) add('toast', toastRect(s.toast), 'header');
  add('jukebox', jukeboxRect(), 'header');
  add('left-panel', leftPanelRect(), 'panel');
  add('right-panel', rightPanelRect(), 'panel');
  // --- left panel contents
  add('report-toggle', toScreen(L, REPORT.toggle), 'left');
  if (tab === 'summary') {
    add('score-label', toScreen(L, REPORT.scoreLabel), 'left');
    add('chase', toScreen(L, REPORT.chase), 'left');
    const sw = Math.min(REPORT.scoreBox.w, measureText(s.scoreText || '0') * scoreScale(s.scoreText || '0'));
    add('score', toScreen(L, rect(REPORT.scoreBox.x, REPORT.scoreBox.y, sw, REPORT.scoreBox.h)), 'left');
    add('best-1', toScreen(L, REPORT.best1), 'left');
    add('best-2', toScreen(L, REPORT.best2), 'left');
    summaryRows(s.statRows === undefined ? REPORT.maxRows : s.statRows).forEach((r, i) => {
      add(`row-${i}-key`, toScreen(L, r.key), 'left');
      add(`row-${i}-value`, toScreen(L, r.value), 'left');
      add(`row-${i}-pts`, toScreen(L, r.pts), 'left');
    });
  } else {
    (s.detailLines || []).forEach((line, i) => line.forEach((c, j) => add(`detail-${i}-${j}`, toScreen(L, c.cell), 'left')));
    const d = detailsFixed();
    add('id-label', toScreen(L, d.idLabel), 'left');
    add('id-value', toScreen(L, d.idValue), 'left');
    if (s.evidence !== false) add('evidence', toScreen(L, d.evidence), 'left');
    add('seed-label', toScreen(L, d.seedLabel), 'left');
    add('seed-value', toScreen(L, d.seedValue), 'left');
    add('copy', toScreen(L, d.copy), 'left');
  }
  // --- right panel contents
  add('board-btn', toScreen(R, LEDGER.boardBtn), 'right');
  if (s.entry) {
    add('entry-label', toScreen(R, LEDGER.entryLabel), 'right');
    add('entry', toScreen(R, LEDGER.entry), 'right');
  } else {
    add('board', toScreen(R, LEDGER.board), 'right');
    const n = s.missions === undefined ? LEDGER.missionRows : s.missions;
    if (n) add('mission-rule', toScreen(R, LEDGER.rule), 'right');
    missionRows(n).forEach((r, i) => {
      add(`mission-${i}-title`, toScreen(R, r.title), 'right');
      add(`mission-${i}-cell`, toScreen(R, r.cell), 'right');
    });
  }
  // --- action rows
  const more = s.entry ? [] : (s.more || []);
  moreStrip(more).forEach((b, i) => add(`more-${i}`, b.rect, 'actions'));
  add('retry', PRIMARY.retry, 'actions');
  add('new-seed', PRIMARY.newSeed, 'actions');
  add('title-btn', PRIMARY.title, 'actions');
  if (s.offer !== false && !s.entry) add('offer', OFFER, 'actions');
  add('xp-band', XP.band, 'actions');
  add('hint', HINT, 'actions');
  return out;
}

/**
 * Every pair of rects in the state that overlap, expanded by `gap`. Container rects (panels) are tested only against
 * rects of OTHER groups, children only against siblings and other groups' rects; a child fully inside its own panel is
 * expected, so the panel-vs-child pairs are skipped and `inside` checks containment separately.
 * @returns {string[]} "a x b" descriptions, empty when clean
 */
export function overlapsIn(rects, gap = 0) {
  const bad = [];
  const panelOf = { left: 'left-panel', right: 'right-panel' };
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      if ((a.group === 'panel' && panelOf[b.group] === a.name) || (b.group === 'panel' && panelOf[a.group] === b.name)) continue;
      if (overlaps(a.rect, b.rect, gap)) bad.push(`${a.name} x ${b.name}`);
    }
  }
  return bad;
}

// ---------------------------------------------------------------------------- COMPACT (phone landscape, #496)

/**
 * The compact Game Over: every TAPPABLE rect is at least 32 native px wide and tall (about 44 CSS px at 667x375).
 * It keeps the two panels (their panel-local contents are unchanged) but lifts them 10 px, moves the two tab toggles
 * out of the 15 px title band into a 32 px row under the panels, turns the 14 px MORE strip into ONE "TOOLS" button
 * that opens a 3x3 grid of 32 px buttons (the six tools plus COPY SEED, R REPORT and SHOP), makes RETRY / NEW SEED /
 * TITLE 32 px tall, and drops the 12 px offer slot (SHOP is a tool). Reading order is unchanged.
 * Spec: docs/ui/issue-496-phone-touch.md.
 */
export const COMPACT_MIN = 32;
/**
 * The header keeps the desktop rows (cause y 36..52, clear of the jukebox and a 3-line toast, both ending by y 35; context
 * y 54..62), so the panels start at 62 and the toggle and primary rows sit 2 px apart down to the XP band (y 243).
 */
export const COMPACT_PANEL_Y = 62;
export const COMPACT_ROW_Y = 176;
export const COMPACT_PRIMARY_Y = 210;
export const COMPACT_TOOLS_MAX = 9;

/** @returns {{HEADLINE_Y:number,CAUSE_Y:number,CONTEXT_Y:number,LEFT_PANEL:object,RIGHT_PANEL:object,PRIMARY:object,XP:object,HINT:object,OFFER:null,toggles:object}} */
export function compactGameOverLayout() {
  const P = COMPACT_PRIMARY_Y;
  const xpY = 243;
  const toggles = {
    report: rect(MARGIN, COMPACT_ROW_Y, 146, COMPACT_MIN),
    board: rect(MARGIN + 153, COMPACT_ROW_Y, 146, COMPACT_MIN),
    tools: rect(MARGIN + 306, COMPACT_ROW_Y, SCREEN.w - MARGIN - (MARGIN + 306), COMPACT_MIN),
  };
  return {
    HEADLINE_Y: 2,
    // the desktop cause / context rows: a cause at y 28 sat inside the jukebox (y 4..35) and a 3-line toast (y 4..31)
    CAUSE_Y,
    CONTEXT_Y,
    LEFT_PANEL: Object.freeze({ ...LEFT_PANEL, y: COMPACT_PANEL_Y }),
    RIGHT_PANEL: Object.freeze({ ...RIGHT_PANEL, y: COMPACT_PANEL_Y }),
    PRIMARY: Object.freeze({
      retry: rect(MARGIN, P, 232, COMPACT_MIN),
      newSeed: rect(MARGIN + 240, P, 106, COMPACT_MIN),
      title: rect(MARGIN + 354, P, SCREEN.w - MARGIN - (MARGIN + 354), COMPACT_MIN),
    }),
    XP: Object.freeze({
      band: rect(MARGIN, xpY, SCREEN.w - 2 * MARGIN, 12),
      textY: xpY, barY: xpY + 10, barH: 2,
      xp: rect(MARGIN, xpY, 52, GLYPH),
      level: rect(MARGIN + 58, xpY, 84, GLYPH),
      rewards: rect(SCREEN.w - MARGIN - 300, xpY, 300, GLYPH),
      bar: rect(MARGIN, xpY + 10, SCREEN.w - 2 * MARGIN, 2),
    }),
    HINT,
    OFFER: null,
    JUKEBOX: COMPACT_JUKEBOX,
    toggles: Object.freeze(toggles),
  };
}

/** The default layout in the same shape (the scene reads positions from one object, whichever profile it is in). */
export function defaultGameOverLayout() {
  return { HEADLINE_Y, CAUSE_Y, CONTEXT_Y, LEFT_PANEL, RIGHT_PANEL, PRIMARY, XP, HINT, OFFER, toggles: null };
}

/** @param {boolean} compact */
export function gameOverLayoutFor(compact) {
  return compact ? compactGameOverLayout() : defaultGameOverLayout();
}

/**
 * The tools overlay (compact): a centred panel with a 3-column grid of 32 px buttons, packed in order, and a 96x32 BACK.
 * Rects are SCREEN coordinates; `titleBand` is the 15 px panel tab at the top.
 * @param {number} count how many tool buttons exist (1..COMPACT_TOOLS_MAX)
 */
export function compactToolsLayout(count) {
  const n = Math.max(1, Math.min(COMPACT_TOOLS_MAX, Math.floor(count) || 1));
  const rows = Math.ceil(n / 3);
  const W = 440;
  const inner = W - 24;
  const gap = 4;
  const cellW = Math.floor((inner - 2 * gap) / 3);
  const rowGap = 6;
  const gridH = rows * COMPACT_MIN + (rows - 1) * rowGap;
  const h = 22 + gridH + 8 + COMPACT_MIN + 8;
  const x = Math.round((SCREEN.w - W) / 2);
  const y = Math.round((SCREEN.h - h) / 2);
  const cells = [];
  for (let i = 0; i < n; i++) {
    cells.push(rect(x + 12 + (i % 3) * (cellW + gap), y + 22 + Math.floor(i / 3) * (COMPACT_MIN + rowGap), cellW, COMPACT_MIN));
  }
  return {
    panel: rect(x, y, W, h),
    cells,
    back: rect(x + W - 12 - 96, y + 22 + gridH + 8, 96, COMPACT_MIN),
    titleBand: rect(x, y, W, TAB_H),
    cellW,
  };
}

/**
 * Compact initials entry, WIDGET-LOCAL coordinates (the entry sits at LEDGER.entry, 200x76): `-` and `+` buttons flank the
 * slots (32x32 each: cycle the selected letter down / up), every slot is >= 32 wide and 32 tall (tap = select), and SAVE
 * is 96x32 below. Replaces the 14 px triangle zones, which are not tappable on a phone.
 * @param {number} slots @param {number} [w=LEDGER.entry.w]
 */
export function compactInitialsLayout(slots = 3, w = LEDGER.entry.w) {
  const n = Math.max(1, Math.floor(slots) || 1);
  const gap = 4;
  const btn = COMPACT_MIN;
  const slotW = Math.max(COMPACT_MIN, Math.min(40, Math.floor((w - 2 * btn - 2 * gap - gap * (n - 1)) / n)));
  const total = n * slotW + (n - 1) * gap;
  const x0 = Math.round((w - (2 * btn + 2 * gap + total)) / 2);
  const out = { down: rect(x0, 0, btn, btn), slots: [], up: null, save: null, slotW, slotH: COMPACT_MIN };
  for (let i = 0; i < n; i++) out.slots.push(rect(x0 + btn + gap + i * (slotW + gap), 0, slotW, COMPACT_MIN));
  out.up = rect(x0 + btn + gap + total + gap, 0, btn, btn);
  out.save = rect(Math.round((w - 96) / 2), COMPACT_MIN + 4, 96, COMPACT_MIN);
  out.height = COMPACT_MIN + 4 + COMPACT_MIN;
  return out;
}

/**
 * Every tappable rect of the compact Game Over in one named state, SCREEN coordinates (panel contents that are NOT
 * tappable, such as the stat rows, are not listed). The jukebox keys (JukeboxHUD, a shared widget) are excluded by name.
 * @param {{tab?:'summary'|'details', entry?:boolean, tools?:number, board?:boolean, toolsOpen?:boolean}} s
 * @returns {Array<{name:string, rect:object, group:string}>}
 */
export function compactTargets(s = {}) {
  const C = compactGameOverLayout();
  const out = [];
  const add = (name, r, group) => { if (r) out.push({ name, rect: r, group }); };
  if (s.toolsOpen) {
    const T = compactToolsLayout(s.tools || COMPACT_TOOLS_MAX);
    T.cells.forEach((r, i) => add(`tool-${i}`, r, 'tools'));
    add('tools-back', T.back, 'tools');
    return out;
  }
  if (s.jukeboxOpen) {
    // the player panel is modal over the screen: its four keys are the targets while it is open
    const at = COMPACT_JUKEBOX_PANEL_AT;
    for (const k of jukeboxTouchPanelLayout().keys) add(`jukebox-${k.id}`, rect(at.x + k.x, at.y + k.y, k.w, k.h), 'jukebox');
    return out;
  }
  add('jukebox', rect(COMPACT_JUKEBOX.x, COMPACT_JUKEBOX.y, COMPACT_JUKEBOX.w, COMPACT_JUKEBOX.h), 'header');
  add('toggle-report', C.toggles.report, 'row');
  if (s.board !== false && !s.entry) add('toggle-board', C.toggles.board, 'row');
  add('toggle-tools', C.toggles.tools, 'row');
  add('retry', C.PRIMARY.retry, 'primary');
  add('new-seed', C.PRIMARY.newSeed, 'primary');
  add('title-btn', C.PRIMARY.title, 'primary');
  if (s.entry) {
    const E = compactInitialsLayout(3);
    const o = { x: C.RIGHT_PANEL.x + LEDGER.entry.x, y: C.RIGHT_PANEL.y + LEDGER.entry.y };
    const at = (r) => rect(o.x + r.x, o.y + r.y, r.w, r.h);
    add('entry-down', at(E.down), 'entry');
    E.slots.forEach((r, i) => add(`entry-slot-${i}`, at(r), 'entry'));
    add('entry-up', at(E.up), 'entry');
    add('entry-save', at(E.save), 'entry');
  }
  return out;
}
