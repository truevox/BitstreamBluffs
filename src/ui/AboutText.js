/**
 * Words for ABOUT / CREDITS and PRIVACY, and the hidden developer unlock counter. NO Phaser imports.
 * Player text: ALL CAPS, glyphs PixelFont supports (tests/src/ui-strings-lint.test.js checks the glyphs).
 *
 * Facts used here come from the repo: the soundtrack is by Maxi (README), the engine is Phaser (package.json), and the
 * telemetry statement mirrors src/systems/PlaytestTelemetry.js + PlaytestUpload.js. There is no LICENSE file and no
 * copyright holder named in README or package.json, so the licence line says only ALL RIGHTS RESERVED.
 */
import packageInfo from '../../package.json';
import { wrapText } from './PixelFont.js';

export const GAME_NAME = 'BITSTREAM BLUFFS';
export const TAGLINE = "RIDE THE GLITCH. RAISE A BRAIN. RACE WHAT YOU'VE CREATED.";
export const VERSION_TEXT = `v${packageInfo.version}`;
export const LICENSE_LINE = 'ALL RIGHTS RESERVED.';

/** @param {string} phaserVersion */
export function creditRows(phaserVersion = '3') {
  return [
    { label: 'GAME BY', value: 'TRUEVOX' },
    { label: 'SOUNDTRACK', value: 'MAXI' },
    { label: 'MADE WITH', value: `PHASER ${phaserVersion}` },
  ];
}

export const PRIVACY_SUMMARY = 'EVERYTHING STAYS ON THIS DEVICE. PLAYTEST BUILDS MAY SEND ANONYMOUS GAMEPLAY STATS. YOU CAN TURN THAT OFF IN SETTINGS > DATA.';

/** The long privacy page, as headed paragraphs. */
export const PRIVACY_BLOCKS = Object.freeze([
  { h: 'STORED ON THIS DEVICE', t: 'SETTINGS, YOUR PROFILE, RUN HISTORY, GHOSTS AND SAVED RUNS LIVE IN THIS BROWSER ONLY (LOCAL STORAGE AND INDEXEDDB). THE GAME NEVER UPLOADS THEM. EXPORT OR DELETE THEM ANY TIME IN SETTINGS > DATA.' },
  { h: 'PLAYTEST STATS', t: 'ON PLAYTEST BUILDS ONLY, ANONYMOUS STATS GO TO THE DEVELOPER: RUN RESULTS, CRASHES, TRICKS, FRAME RATE, GAME VERSION, WHICH BUTTON ACTIONS WERE USED (NOT WHICH KEYS), AND A RANDOM ID MADE IN THIS BROWSER.' },
  { h: 'NEVER COLLECTED', t: 'NO NAME, E-MAIL, ACCOUNT, LOCATION OR TYPED TEXT. THE RANDOM ID IS DELETED WHEN YOU TURN STATS OFF OR DELETE ALL DATA.' },
  { h: 'YOUR CHOICE', t: 'SETTINGS > DATA > TELEMETRY TURNS STATS ON OR OFF. OFF STOPS COLLECTION AND UPLOAD AT ONCE AND SURVIVES A DATA DELETE.' },
]);

/** @returns {Array<{text:string, heading:boolean}>} wrapped lines (a blank line between blocks) */
export function privacyLines(width) {
  const out = [];
  PRIVACY_BLOCKS.forEach((b, i) => {
    if (i) out.push({ text: '', heading: false });
    out.push({ text: b.h, heading: true });
    for (const line of wrapText(b.t, width, 6).split('\n')) out.push({ text: line, heading: false });
  });
  return out;
}

/**
 * Counts rapid presses; fires once after `needed` presses with gaps under `gapMs`.
 * @param {{needed?:number, gapMs?:number, now?:function():number, onUnlock:function():void}} o
 */
export function createUnlockCounter({ needed = 7, gapMs = 2000, now = () => Date.now(), onUnlock }) {
  let n = 0;
  let last = -Infinity;
  return {
    press() {
      const t = now();
      n = t - last > gapMs ? 1 : n + 1;
      last = t;
      if (n >= needed) { n = 0; onUnlock(); return true; }
      return false;
    },
    get count() { return n; },
  };
}
