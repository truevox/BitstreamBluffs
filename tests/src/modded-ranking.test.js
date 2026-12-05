/**
 * Board membership (OPEN vs PURE) is decided in ONE place: src/systems/Ranking.js.
 *
 * Originally (W4) the single decision point read `MODDED_RUNS_RANKED`; Marvin's 2026-12-02 two-board decision
 * replaced that constant, so a modded run now ranks on OPEN and only a pure run on PURE. The W4 brief calls
 * the single-helper rule out as the gate most likely to be faked by scattering `if (!rec.modded)` across call
 * sites, so the last tests here read the source tree and fail if a second decision appears anywhere.
 *
 * A modded run still earns Resonance, shards and mission progress; only WHICH board it lands on is decided here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isRankable, isModdedOnly, onBoard } from '../../src/systems/Ranking.js';

describe('isRankable (PURE) / onBoard', () => {
  test('a pure run always ranks on PURE and OPEN', () => {
    expect(isRankable({ modded: false })).toBe(true);
    expect(isRankable({})).toBe(true);
    expect(isRankable(null)).toBe(false);
    expect(onBoard({ modded: false }, 'open')).toBe(true);
  });

  test('a modded run is OPEN only', () => {
    expect(isRankable({ modded: true })).toBe(false);
    expect(isModdedOnly({ modded: true })).toBe(true);
    expect(onBoard({ modded: true }, 'open')).toBe(true);
    expect(onBoard({ modded: true }, 'pure')).toBe(false);
  });

  test('the old MODDED_RUNS_RANKED constant is gone: no `ranked` override exists to flip', async () => {
    const constants = await import('../../src/constants.js');
    expect(constants.MODDED_RUNS_RANKED).toBeUndefined();
    // The override option was deleted with it: passing it changes nothing.
    expect(isRankable({ modded: true }, { ranked: true })).toBe(false);
  });
});

describe('the single-helper rule', () => {
  test('nothing reads a MODDED_RUNS_RANKED constant any more', () => {
    const root = path.resolve(process.cwd(), 'src');
    const offenders = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { walk(p); continue; }
        if (!e.name.endsWith('.js')) continue;
        const rel = path.relative(root, p);
        if (rel === path.join('systems', 'Ranking.js')) continue;
        // Reading the constant anywhere but Ranking.js means a second decision point. Prose is not a
        // decision, and a comment that NAMES the constant (explaining why a boost path is not ranked) is
        // documentation, not a second implementation.
        const code = fs.readFileSync(p, 'utf8').split('\n')
          .filter((l) => { const t = l.trim(); return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')); })
          .join('\n');
        if (/MODDED_RUNS_RANKED/.test(code)) offenders.push(rel);
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });

  test('no ranking surface DECIDES on `modded` inline', () => {
    // The catch this test exists for: `if (!rec.modded) board.push(rec)` instead of filtering through
    // isRankable(). That passes every behavioural test and is still the scattered implementation the spec
    // forbids. Reading and writing the FIELD is fine (sanitizeRun whitelists it, the loadout sets it);
    // what must not appear elsewhere is a use of it in a condition or comparison.
    const root = path.resolve(process.cwd(), 'src');
    const offenders = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { walk(p); continue; }
        if (!e.name.endsWith('.js')) continue;
        const rel = path.relative(root, p);
        if (rel === path.join('systems', 'Ranking.js')) continue;
        if (rel === 'constants.js') continue;
        const lines = fs.readFileSync(p, 'utf8').split('\n');
        for (const line of lines) {
          const t = line.trim();
          if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) continue; // prose is not a decision
          if (!/\.modded\b/.test(t)) continue;
          // Assignment or whitelisting is not a decision: `r.modded = true`, `modded: true`, `raw.modded === true`
          // inside sanitizeRun's copy is storage. A conditional/comparison use is a decision.
          // A conditional SPREAD that writes the field into a record (`...(this.modded ? { modded: true } : {})`)
          // is still a write: it decides what gets stored, not which record may rank.
          const isWrite = /^\.?[\w.[\]]*\.modded\s*=[^=]/.test(t)
            || /^modded:/.test(t)
            || /\.\.\.\(.*\.modded.*\{.*modded:/.test(t)
            || /\bif \(raw\.modded === true\)/.test(t);
          if (isWrite) continue;
          // Labelling a paused run candidate (savestate admission copy, now a reason code mapped to text in suspendText.js) is display text, not a board decision.
          // This already failed on main before the two-board change; allow-listed here so the gate guards ranking.
          if (rel === path.join('systems', 'savestate', 'pausedCandidate.js') && /return '(MODDED RUN|modded-run)'/.test(t)) continue;
          offenders.push(`${rel}: ${t}`);
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
