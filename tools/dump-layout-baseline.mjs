#!/usr/bin/env node
/** Dumps the DESKTOP (default) geometry of Title, Title MORE, Game Over and Settings layouts as JSON (stdout).
 *  tests/src/touch-compact-layout.test.js compares it with tests/src/fixtures/desktop-layout-baseline.json so the
 *  compact touch work (#496) provably leaves the default layout byte-identical. Regenerate ONLY for intended desktop changes. */
import * as TL from '../src/ui/TitleLayout.js';
import * as ML from '../src/ui/TitleMoreLayout.js';
import * as GL from '../src/ui/GameOverLayout.js';
import * as SL from '../src/ui/SettingsLayout.js';

export function desktopLayoutSnapshot() {
  const more = ['H POSTCARD', 'M NEW BEST', 'G GHOSTS', 'L LOCAL RANKS', 'C CRASH COACH', 'T TAKEOVER'];
  const items = (n) => ['START RUN', 'DAILY RUN', 'AI LAB', 'SHOP', 'MORE'].slice(0, n).map((label) => ({ label }));
  const packed = GL.packDetails([{ key: 'BEST FLOW', value: 'x1.5' }, { key: 'SHARDS', value: '12,345' }, { key: 'BONUSES', value: '', pts: '+123,456' }]);
  return {
    title: {
      band: TL.TITLE_BAND, centre: TL.CENTRE_COLUMN, geo4: TL.titleMenuGeometry(4), geo5: TL.titleMenuGeometry(5),
      text5: TL.titleMenuTextRects(items(5)), chipsFull: TL.titleSaveChips(false), chipsSplit: TL.titleSaveChips(true), card: TL.todayCardLayout(),
      rowsLab: TL.titleRowIds({ lab: true }), rows: TL.titleRowIds(),
    },
    more: { m3: ML.moreLayout(3), m7: ML.moreLayout(7), ids: ML.moreItemIds() },
    gameover: {
      header: GL.headerLayout({ headline: 'CRASHED', cause: 'ERASED BY THE BSOD AT 63 M', context: 'DAILY PRACTICE' }),
      report: GL.REPORT, details: GL.DETAILS, ledger: GL.LEDGER, primary: GL.PRIMARY, offer: GL.OFFER, xp: GL.XP, hint: GL.HINT,
      more: GL.moreStrip(more), rows: GL.summaryRows(5), missions: GL.missionRows(3), packed, fixed: GL.detailsFixed(),
      state: GL.stateRects({ more, scoreText: '123,456', cause: 'ERASED BY THE BSOD AT 63 M', context: 'DAILY PRACTICE', toast: 3, headline: 'CRASHED', detailLines: packed.lines }),
      stateDetails: GL.stateRects({ tab: 'details', more, detailLines: packed.lines }),
      stateEntry: GL.stateRects({ entry: true, more, cause: 'ERASED BY THE BSOD AT 63 M' }),
    },
    settings: {
      desktop: SL.settingsLayout({ touch: false }), desktopDev: SL.settingsLayout({ touch: false, tabs: SL.settingsTabs(true) }),
      touch: SL.settingsLayout({ touch: true }), touchDev: SL.settingsLayout({ touch: true, tabs: SL.settingsTabs(true) }),
      dialogs: [2, 3].flatMap((buttons) => [false, true].map((touch) => SL.dialogLayout({ touch, buttons }))),
      remap: [SL.remapLayout({ touch: false }), SL.remapLayout({ touch: true })],
      about: [SL.aboutLayout({ touch: false }), SL.aboutLayout({ touch: true })],
      privacy: [SL.privacyLayout({ touch: false }), SL.privacyLayout({ touch: true })],
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) process.stdout.write(`${JSON.stringify(desktopLayoutSnapshot(), null, 1)}\n`);
