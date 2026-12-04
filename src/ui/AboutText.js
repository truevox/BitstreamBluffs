/**
 * Words for ABOUT / CREDITS and PRIVACY, and the hidden developer unlock counter. NO Phaser imports.
 * Player text: ALL CAPS, glyphs PixelFont supports (tests/src/ui-strings-lint.test.js checks the glyphs).
 *
 * Facts used here come from the repo: the soundtrack is by Maxi (README), the engine is Phaser (package.json), and the
 * analytics statement mirrors src/systems/analytics/ (schema.js lists every event). There is no LICENSE file and no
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

export const PRIVACY_SUMMARY = 'YOUR SAVES STAY ON THIS DEVICE. ANONYMOUS GAMEPLAY STATS HELP US IMPROVE THE GAME AND FIX CRASHES. NOTHING IS SOLD OR SHARED. YOU CAN TURN THE STATS OFF IN SETTINGS > DATA.';

/** The long privacy page, as headed paragraphs. It must stay true to src/systems/analytics (schema.js lists every event). */
export const PRIVACY_BLOCKS = Object.freeze([
  { h: 'ON THIS DEVICE AND OUR CDN', t: 'YOUR SAVES STAY ON THIS DEVICE. OUR MUSIC CDN (CLOUDFLARE) AND STATS SERVICE (POSTHOG) SEE YOUR IP ADDRESS LIKE ANY WEBSITE; POSTHOG USES IT ONLY FOR A ROUGH LOCATION. YOUTUBE IS CONTACTED ONLY IF YOU CLICK THE SOUNDTRACK LINK.' },
  { h: 'ANONYMOUS GAMEPLAY STATS', t: 'WE COUNT COARSE EVENTS (RUN START AND END, DISTANCE, BIOME, SETTING NAMES, CRASH CODES) WITH A RANDOM ID. THE ID AND EVENTS ARE USED ONLY TO IMPROVE THE GAME AND FIX CRASHES, NEVER TO CONTACT YOU, BUILD A PROFILE OR TARGET ADS. POSTHOG (US) PROCESSES THEM AS OUR SERVICE PROVIDER. NO NAMES, E-MAILS, TYPED TEXT OR TRACKING COOKIES. NOTHING IS SOLD OR SHARED.' },
  { h: 'YOUR CHOICE', t: "TURN IT OFF IN SETTINGS > DATA > ANALYTICS OR WITH YOUR BROWSER'S GLOBAL PRIVACY CONTROL. OFF STOPS SENDING AT ONCE AND ERASES THE ID. TO DELETE STATS ALREADY SENT, CONTACT THE DEVELOPER VIA THE GAME'S STORE PAGE WITH THE ID SHOWN IN SETTINGS > DATA." },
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
