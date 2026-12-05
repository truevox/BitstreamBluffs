// Release polish (#635 P8): player-facing language lint.
//
// Statically scans string literals in the files that produce player-visible text and asserts
//   (a) every character is drawable by the pixel font (PixelFont.hasGlyph), and
//   (b) no internal jargon / raw error codes reach the player.
// Developer-only screens are allowlisted below (they will move behind a DEVELOPER switch); the glyph rule still applies to them.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse } from '@babel/parser';
import { hasGlyph } from '../../src/ui/PixelFont.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Directories scanned recursively (player-facing UI and scenes). */
const SCAN_DIRS = ['src/ui', 'src/scenes'];
/** Other modules whose literals are shown to the player verbatim (refusal reason maps, status lines). */
const SCAN_FILES = [
  'src/systems/savestate/pausedCandidate.js',
  'src/systems/savestate/suspendText.js',
  'src/systems/replay/localEvidenceActions.js',
  'src/systems/brain/localBrainCheckpoints.js',
];

/**
 * DEVELOPER-ONLY screens: internal vocabulary (TAS, tick, ruleset...) is allowed here. They will be moved behind a DEVELOPER switch.
 * Only the jargon rule is waived; unsupported glyphs are still an error.
 */
const DEV_ONLY = new Set([
  'src/ui/StemMixerView.js', // Music Lab stem mixer
  'src/ui/ScoreInspectorView.js', // score inspector
  'src/ui/OfflineMusicView.js', // Music Lab
  'src/ui/SoundLabView.js', // Music Lab (developer mode only: MANAGE MUSIC shows it behind isDevMode)
  'src/ui/TakeoverHud.js', // takeover TAS tools
  'src/ui/TakeoverLauncher.js',
  'src/ui/TakeoverPicker.js',
  'src/ui/TakeoverNotice.js',
  'src/ui/TakeoverHook.js',
  'src/ui/TakeoverEndView.js',
  'src/scenes/TakeoverEndScene.js',
  'src/ui/RollbackPatchLauncher.js',
  'src/ui/CrashCoachView.js',
  'src/ui/CrashCoachHost.js',
  'src/ui/CrashCoachHook.js',
  'src/systems/replay/localEvidenceActions.js',
  'src/systems/brain/localBrainCheckpoints.js',
]);

/** Whole-word, case-sensitive (display text is ALL CAPS). Lowercase identifiers such as 'tick' are not matched. */
const JARGON = [
  /\bTAS\b/, /SIM_REVISION/, /\bRULESET\b/, /LEDGER HASH/, /\bHASH(ED)?\b/, /PASCAL/, /\bTICKS?\b/, /\bFRIDAY\b/, /\bMARVIN\b/,
  /ISSUE #/, /\bTODO\b/, /\bWIP\b/, /\bDEBUG\b/, /\bE_[A-Z0-9_]{2,}/, /[A-Z]+_REFUSED\b/, /\bREFUSED:/, /\bSIMULATION\b/,
  /\bDETERMINISTIC\b/, /\bSIM\d+\b/,
  // release audit (2026-12-04): statistics and engine words players met on Game Over and in MANAGE MUSIC
  /\bPARETO\b/, /\bCOHORT\b/, /%ILE\b/, /\b\d-BIN\b/, /\bSHA-?256\b/, /\bDSP\b/, /\bSTEMS\b/, /\bLASTCRASH\b/,
];

function listFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...listFiles(rel));
    else if (e.name.endsWith('.js')) out.push(rel);
  }
  return out;
}

/** Every string literal / template chunk in a file: [{value, line}]. */
export function extractStrings(code) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
  const out = [];
  const walk = (n, parent) => {
    if (!n || typeof n.type !== 'string') return;
    if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration') return;
    if (n.type === 'StringLiteral') {
      const isKey = parent && (parent.type === 'ObjectProperty' || parent.type === 'ClassProperty') && parent.key === n && !parent.computed;
      if (!isKey) out.push({ value: n.value, line: n.loc.start.line });
    } else if (n.type === 'TemplateElement') out.push({ value: n.value.cooked ?? n.value.raw, line: n.loc.start.line });
    else if (n.type === 'RegExpLiteral') return;
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach((c) => walk(c, n));
      else if (v && typeof v === 'object') walk(v, n);
    }
  };
  walk(ast.program, null);
  return out;
}

const files = [...SCAN_DIRS.flatMap(listFiles), ...SCAN_FILES.filter((f) => fs.existsSync(path.join(root, f)))];

describe('player-facing string lint (#635)', () => {
  test('scans a meaningful set of files', () => {
    expect(files.length).toBeGreaterThan(40);
    expect(extractStrings('const a = "X"; const b = `Y${1}Z`;').map((s) => s.value)).toEqual(['X', 'Y', 'Z']);
  });

  test('every scanned character is supported by the pixel font', () => {
    const bad = [];
    for (const f of files) {
      for (const s of extractStrings(fs.readFileSync(path.join(root, f), 'utf8'))) {
        const chars = [...s.value].filter((ch) => ch !== '\n' && ch !== '\t' && !hasGlyph(ch));
        if (chars.length) bad.push(`${f}:${s.line} ${JSON.stringify([...new Set(chars)].join(''))} in ${JSON.stringify(s.value.slice(0, 60))}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('no internal jargon or raw error codes in player-facing text', () => {
    const bad = [];
    for (const f of files) {
      if (DEV_ONLY.has(f)) continue;
      for (const s of extractStrings(fs.readFileSync(path.join(root, f), 'utf8'))) {
        for (const re of JARGON) if (re.test(s.value)) bad.push(`${f}:${s.line} ${re} in ${JSON.stringify(s.value.slice(0, 70))}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test('developer-only allowlist only names files that exist', () => {
    for (const f of DEV_ONLY) expect(fs.existsSync(path.join(root, f))).toBe(true);
  });
});
