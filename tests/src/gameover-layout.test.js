/**
 * Issue #495: the Game Over hierarchy. Every rectangle comes from src/ui/GameOverLayout.js; this file asserts they are
 * pairwise disjoint in every state that can be on screen, inside the 480x270 screen and (for panel children) inside
 * their panel's floor, that the text really fits its rectangle, and the hierarchy rules themselves (RETRY dominant,
 * exactly one offer slot, one control-hint line, ALL CAPS missions, a jukebox title that fits).
 */
import { jest } from '@jest/globals';
import fs from 'fs';
import path from 'path';

const texts = [];
class FakeNeonText {
  constructor(scene, theme, x, y, text, opts = {}) { Object.assign(this, { x, y, text, scale: opts.scale || 1, color: opts.color, opts }); texts.push(this); }
  setAlpha() { return this; }
  setText(t) { this.text = t; return this; }
  setVisible() { return this; }
  setColorKey() { return this; }
  setDepth() { return this; }
  destroy() {}
}
jest.unstable_mockModule('phaser', () => ({ default: { Scene: class {}, GameObjects: new Proxy({}, { get: () => class {} }) } }));
jest.unstable_mockModule('../../src/data/index.js', () => ({ content: {}, loadContent: () => ({}) }));
jest.unstable_mockModule('../../src/shaders/GlitchPipeline.js', () => ({ GlitchPipeline: { install() {} }, GLITCH_PIPELINE_KEY: 'g', patternFromId: () => 0 }));
jest.unstable_mockModule('../../src/ui/Neon.js', () => ({
  NeonText: FakeNeonText, neonText: () => new FakeNeonText(), strokeRectPx() {}, glowRectPx() {}, cornerTicks() {}, FONT_LINE_H: 9, measureText: () => 10,
}));

const GL = await import('../../src/ui/GameOverLayout.js');
const { measureText, hasGlyph } = await import('../../src/ui/PixelFont.js');
const { GameOverScene, RETRY_FOOTER, ENTRY_FOOTER } = await import('../../src/scenes/GameOverScene.js');
const { JukeboxHUD } = await import('../../src/ui/JukeboxHUD.js');
const { REG } = await import('../../src/constants.js');
const { xpForTemplate, shardsForTemplate } = await import('../../src/systems/Missions.js');

const MORE_ALL = ['H POSTCARD', 'M NEW BEST', 'G GHOSTS', 'L LOCAL RANKS', 'C CRASH COACH', 'T TAKEOVER'];
const LONG_CAUSE = 'PACKET SPIKE AT 301 M - HOP WAS 0.21 S LATE AND THEN SOME MORE WORDS THAT DO NOT FIT AT ALL ON ONE LINE';

/** Worst-case detail items: every optional stat present, wide values. */
// The most DETAILS can ever hold: every stat the summary tab does not show (a run with shards and a mod cuts BEST AIR and
// RUN TIME from the summary), plus SHARDS repeated beside STYLE DIVIDEND, at worst-case widths.
const WORST_DETAIL = [
  { key: 'BONUSES', value: '', pts: '+123,456' },
  { key: 'RESET PENALTY', value: '', pts: '-12,345' },
  { key: 'BEST FLOW', value: 'x1.5' },
  { key: 'SHARDS', value: '12,345' },
  { key: 'STYLE DIVIDEND', value: '+1,234' },
  { key: 'BEST AIR', value: '12.3 S' },
  { key: 'RUN TIME', value: '12:34' },
  { key: 'NEAR MISSES', value: '12,345' },
  { key: 'DAILY STREAK', value: '123 DAYS' },
];

function state(over = {}) {
  const packed = GL.packDetails(over.detail || WORST_DETAIL);
  return GL.stateRects({
    more: MORE_ALL, scoreText: '123,456,789', cause: LONG_CAUSE, context: 'DAILY PRACTICE  RULE NAME  EVENT NAME CLEAR',
    toast: 3, headline: 'RUN ENDED', detailLines: packed.lines, ...over,
  });
}

describe('layout: every rectangle is inside the screen and the panel floor', () => {
  test('fixed rectangles fit the 480x270 virtual screen', () => {
    for (const r of [GL.leftPanelRect(), GL.rightPanelRect(), GL.jukeboxRect(), GL.toastRect(), GL.OFFER, GL.XP.band, GL.HINT,
      GL.PRIMARY.retry, GL.PRIMARY.newSeed, GL.PRIMARY.title]) {
      expect(GL.insideScreen(r)).toBe(true);
    }
    for (const b of GL.moreStrip(MORE_ALL)) expect(GL.insideScreen(b.rect)).toBe(true);
  });

  test('all states: every rect is on screen; panel children sit inside their panel, clear of its border', () => {
    const variants = [
      state({ tab: 'summary' }), state({ tab: 'details' }), state({ entry: true }), state({ entry: true, tab: 'details' }),
      state({ more: [] }), state({ cause: '', context: '' }), state({ missions: 0 }), state({ missions: 1 }),
    ];
    for (const rects of variants) {
      for (const { name, rect, group } of rects) {
        expect([name, GL.insideScreen(rect)]).toEqual([name, true]);
        if (group === 'left' || group === 'right') {
          const P = group === 'left' ? GL.leftPanelRect() : GL.rightPanelRect();
          const floor = P.y + GL.PANEL_FLOOR;
          // the two tab buttons live in the title band (right of the angled tab); everything else is below it
          const band = name === 'report-toggle' || name === 'board-btn';
          expect([name, rect.x >= P.x + 2, rect.x + rect.w <= P.x + P.w - 2, band || rect.y >= P.y + GL.TAB_H, rect.y + rect.h <= floor])
            .toEqual([name, true, true, true, true]);
        }
      }
    }
  });
});

describe('layout: pairwise disjoint in every state (worst case: long cause, rank entry, offer, long score, long song)', () => {
  const cases = {
    'normal summary': state({ tab: 'summary' }),
    'details tab (worst-case rows)': state({ tab: 'details' }),
    'rank entry': state({ entry: true }),
    'offer present, no toast, short cause': state({ cause: 'ERASED BY THE BSOD AT 63 M', toast: 0, context: '', scoreText: '63' }),
    'three toast lines, no cause': state({ cause: '', toast: 3 }),
    'no secondary tools (no tape)': state({ more: ['L LOCAL RANKS'] }),
    'big score + long cause + offer + details': state({ tab: 'details', scoreText: '999,999,999' }),
  };
  for (const [name, rects] of Object.entries(cases)) {
    test(name, () => {
      expect(GL.overlapsIn(rects)).toEqual([]);
    });
  }

  test('the hit zones keep a 1 px gap to their neighbours in the action rows', () => {
    const rects = state({}).filter((r) => r.group === 'actions');
    expect(GL.overlapsIn(rects, 1)).toEqual([]);
  });

  test('the panel interior stays clear of the strips and the jukebox / toast / cause line', () => {
    const rects = state({ toast: 3 });
    const byName = Object.fromEntries(rects.map((r) => [r.name, r.rect]));
    for (const n of ['headline', 'cause', 'context', 'toast', 'jukebox']) {
      expect(byName[n].y + byName[n].h).toBeLessThanOrEqual(byName['left-panel'].y - 2); // glow is 2 px
    }
    expect(byName['more-0'].y).toBeGreaterThanOrEqual(byName['left-panel'].y + byName['left-panel'].h + 2);
  });

  test('the jukebox sits right of the headline and under no other header rect', () => {
    const h = GL.headerLayout({ headline: 'RUN ENDED', cause: LONG_CAUSE, context: 'X' });
    expect(h.headline.x + h.headline.w).toBeLessThan(GL.JUKEBOX.x);
    expect(GL.TOAST.x + GL.TOAST.w).toBeLessThan(h.headline.x);
  });
});

describe('hierarchy', () => {
  test('RETRY is the dominant button: biggest by area, at least 2x the width of the others, label scale 2', () => {
    const area = (r) => r.w * r.h;
    const { retry, newSeed, title } = GL.PRIMARY;
    expect(area(retry)).toBeGreaterThan(2 * area(newSeed));
    expect(area(retry)).toBeGreaterThan(2 * area(title));
    expect(retry.w).toBeGreaterThanOrEqual(2 * Math.max(newSeed.w, title.w));
    for (const b of GL.moreStrip(MORE_ALL)) expect(area(retry)).toBeGreaterThan(4 * area(b.rect));
    expect(GL.RETRY_LABEL_SCALE).toBeGreaterThanOrEqual(2);
    // "SAVE + RETRY" (the label while the initials entry is open) fits at that scale
    expect(measureText('SAVE + RETRY') * GL.RETRY_LABEL_SCALE).toBeLessThanOrEqual(retry.w - 8);
  });

  test('the crash-cause line is promoted: scale 2 directly under the headline, 16 px tall', () => {
    const h = GL.headerLayout({ headline: 'CRASHED', cause: 'ERASED BY THE BSOD AT 63 M' });
    expect(h.causeScale).toBe(2);
    expect(h.cause.h).toBe(2 * GL.GLYPH);
    expect(h.cause.y).toBeGreaterThanOrEqual(h.headline.y + h.headline.h);
    // ...and a long one drops to scale 1 rather than clipping
    expect(GL.headerLayout({ cause: LONG_CAUSE }).causeScale).toBe(1);
  });

  test('exactly one offer slot, and the XP band is separate from it', () => {
    const offers = state({}).filter((r) => /offer/.test(r.name));
    expect(offers.map((r) => r.name)).toEqual(['offer']);
    expect(GL.overlaps(GL.OFFER, GL.XP.band)).toBe(false);
    // no offer slot while typing initials
    expect(state({ entry: true }).some((r) => r.name === 'offer')).toBe(false);
  });

  test('exactly one control-hint line, and the variants fit it', () => {
    expect(state({}).filter((r) => r.name === 'hint')).toHaveLength(1);
    for (const line of [RETRY_FOOTER, ENTRY_FOOTER]) expect(measureText(line)).toBeLessThanOrEqual(GL.HINT.w);
    for (const line of [RETRY_FOOTER, ENTRY_FOOTER]) for (const ch of line) expect([ch, hasGlyph(ch)]).toEqual([ch, true]);
  });

  test('the retry line names every retry key once (the old three hint lines are gone)', () => {
    expect(RETRY_FOOTER).toBe('SPACE / ENTER / A / TAP RETRY  N / X NEW SEED  ESC TITLE');
    expect((RETRY_FOOTER.match(/RETRY/g) || []).length).toBe(1);
  });

  test('the MORE strip: one row, every label is "KEY NAME", every label fits its button with padding', () => {
    const strip = GL.moreStrip(MORE_ALL);
    expect(strip).toHaveLength(6);
    expect(new Set(strip.map((b) => b.rect.y)).size).toBe(1);
    for (const b of strip) {
      expect(b.label).toMatch(/^[A-Z] [A-Z ]+$/);
      expect(measureText(b.label)).toBeLessThanOrEqual(b.rect.w - 8);
    }
    for (const label of ['M MONTAGE', 'M NEW BEST']) {
      const b = GL.moreStrip(MORE_ALL)[1];
      expect(measureText(label)).toBeLessThanOrEqual(b.rect.w - 8);
    }
    // the strip spans the content width exactly
    expect(strip[0].rect.x).toBe(GL.MARGIN);
    const last = strip[strip.length - 1].rect;
    expect(last.x + last.w).toBe(480 - GL.MARGIN);
  });

  test('a score of any size fits its box: scale 3 up to 6 glyphs, then 2, then 1', () => {
    for (const n of [0, 63, 99999, 123456, 9999999, 999999999]) {
      const s = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      expect(measureText(s) * GL.scoreScale(s)).toBeLessThanOrEqual(GL.REPORT.scoreBox.w);
    }
    expect(GL.scoreScale('63')).toBe(3);
  });

  test('the label SCORE clears the numeral (the baseline clipped it): 4 px of outline room', () => {
    const { scoreLabel, scoreBox } = GL.REPORT;
    expect(scoreBox.y - (scoreLabel.y + scoreLabel.h)).toBeGreaterThanOrEqual(3 + 1); // scale-3 outline reaches 3 px up
  });
});

describe('DETAILS tab packing', () => {
  test('worst case: nothing overlaps, nothing runs past the floor, and no row is dropped', () => {
    const { lines, dropped } = GL.packDetails(WORST_DETAIL);
    expect(lines.length).toBeLessThanOrEqual(GL.DETAILS.maxLines);
    const cells = lines.flat().map((c, i) => ({ name: `c${i}`, rect: c.cell, group: 'left' }));
    expect(GL.overlapsIn(cells)).toEqual([]);
    for (const c of cells) expect(c.rect.y + c.rect.h).toBeLessThan(GL.DETAILS.idY);
    expect(dropped).toBe(0);
    // pts rows are full width; short pairs share a line
    expect(lines[0][0].full).toBe(true);
    const pairs = lines.filter((l) => l.length === 2);
    expect(pairs.length).toBeGreaterThan(0);
    for (const l of pairs) for (const c of l) expect(measureText(c.item.key) + 6 + measureText(c.item.value)).toBeLessThanOrEqual(GL.DETAILS.cellW);
  });

  test('RUN ID, SHARE SEED and COPY are on the DETAILS tab, not the summary', () => {
    const summary = state({ tab: 'summary' }).map((r) => r.name);
    const details = state({ tab: 'details' }).map((r) => r.name);
    for (const n of ['id-label', 'id-value', 'seed-label', 'seed-value', 'copy', 'evidence']) {
      expect(summary).not.toContain(n);
      expect(details).toContain(n);
    }
  });

  test('the summary tab holds the score and at most 5 key stats', () => {
    expect(GL.REPORT.maxRows).toBe(5);
    expect(GL.summaryRows(99)).toHaveLength(5);
    const rows = GL.summaryRows(5);
    expect(rows[4].key.y + rows[4].key.h).toBeLessThanOrEqual(GL.PANEL_FLOOR);
  });
});

describe('missions', () => {
  const MISSIONS = JSON.parse(fs.readFileSync(path.resolve('src/data/missions/missions.json'), 'utf8'));

  test('the widest real mission title (upper-cased) fits the title cell whole; the payout fits its cell', () => {
    for (const t of MISSIONS.templates) expect([t.title, measureText(t.title.toUpperCase()) <= GL.LEDGER.missionTitleW]).toEqual([t.title, true]);
    // the real payouts (tier multiplied) fit the right cell, and title + payout of ANY real mission fit one 200 px row
    for (const t of MISSIONS.templates) {
      const pay = `+${xpForTemplate(t)} XP +${shardsForTemplate(t)}`;
      expect(measureText(pay)).toBeLessThanOrEqual(GL.LEDGER.missionCellW);
      expect(measureText(t.title.toUpperCase()) + 4 + measureText(pay)).toBeLessThanOrEqual(200);
    }
    const rows = GL.missionRows(3);
    for (const r of rows) {
      expect(GL.overlaps(r.title, r.cell)).toBe(false);
      expect(r.bar.x).toBeGreaterThanOrEqual(r.cell.x);
      expect(r.bar.x + r.bar.w).toBeLessThanOrEqual(r.cell.x + r.cell.w);
    }
    // 3 px between rows (a glyph is 8 px, the pitch is 11)
    expect(GL.LEDGER.missionRowH - GL.GLYPH).toBeGreaterThanOrEqual(3);
  });

  test('the scene draws mission titles in ALL CAPS, completed and active rows alike, with one right cell each', () => {
    texts.length = 0;
    const panelAdds = [];
    const s = Object.create(GameOverScene.prototype);
    Object.assign(s, {
      theme: { color: () => 0 },
      right: { add: (o) => panelAdds.push(o) },
      add: { graphics: () => ({ fillStyle() {}, fillRect() {} }) },
      registry: {
        get: (k) => (k === REG.MISSIONS ? {
          completed: [{ title: 'Grab 15 shards in a run', xp: 60, shards: 4 }],
          active: [{ title: 'Land a frontflip', fraction: 0.5 }, { title: '0.9 s of air in one jump', fraction: 0 }],
        } : undefined),
      },
    });
    s._buildMissions();
    const labels = texts.filter((t) => t.color !== 'lime' || !/^\+/.test(t.text));
    for (const t of texts) expect(t.text).toBe(t.text.toUpperCase());
    expect(texts.map((t) => t.text)).toEqual(expect.arrayContaining(['GRAB 15 SHARDS IN A RUN', 'LAND A FRONTFLIP', '0.9 S OF AIR IN ONE JUMP', '+60 XP +4']));
    expect(labels.length).toBeGreaterThan(0);
  });
});

describe('jukebox: the title always fits its strip', () => {
  const room = (mode) => GL.JUKEBOX.w - 8 - measureText(mode) - 1;
  const hud = (marquee, tick) => ({ bounds: { w: GL.JUKEBOX.w }, marquee, _tick: tick, scene: { registry: { get: (k) => (k === REG.SETTINGS ? { reduceMotion: false } : undefined) } } });
  const LONG = 'ON ONE MORE RUN (THE BALLAD OF BITSTREAM BLUFFS REMIX LONG VERSION)';

  test('every marquee frame (and the static ellipsis) is within the strip width, mode prefix included', () => {
    for (const mode of ['ON ', '> ', 'II ', '... ']) {
      for (let tick = 0; tick < 120; tick++) {
        const out = JukeboxHUD.prototype._fitTitle.call(hud(true, tick), LONG, mode);
        expect(measureText(mode + out)).toBeLessThanOrEqual(GL.JUKEBOX.w - 8);
      }
      const still = JukeboxHUD.prototype._fitTitle.call(hud(false, 0), LONG, mode);
      expect(measureText(mode + still)).toBeLessThanOrEqual(GL.JUKEBOX.w - 8);
      expect(still.endsWith('..')).toBe(true);
    }
  });

  test('a title that fits is shown whole and the marquee eventually shows the tail', () => {
    expect(JukeboxHUD.prototype._fitTitle.call(hud(true, 5), 'SHORT SONG', 'ON ')).toBe('SHORT SONG');
    const frames = new Set();
    for (let t = 0; t < 200; t++) frames.add(JukeboxHUD.prototype._fitTitle.call(hud(true, t), LONG, 'ON '));
    expect([...frames].some((f) => f.includes('REMIX LONG VERSION)'.slice(-8)))).toBe(true);
    expect(room('ON ')).toBeGreaterThan(60);
  });

  test('the ticker holds on the start and on the tail and never shows a wrap-around seam', () => {
    const at = (t) => JukeboxHUD.prototype._fitTitle.call(hud(true, t), LONG, 'ON ');
    expect(at(0)).toBe(at(7)); // held on the start
    expect(LONG.startsWith(at(0))).toBe(true);
    const frames = Array.from({ length: 200 }, (_, t) => at(t));
    for (const f of frames) expect(LONG.includes(f)).toBe(true); // a contiguous slice: no "   " seam, no wrap
    const tail = frames.filter((f) => LONG.endsWith(f));
    expect(tail.length).toBeGreaterThanOrEqual(8); // held on the tail
  });
});
