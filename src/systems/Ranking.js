/**
 * OWNER: progression engineer. The ONE place that decides which leaderboard(s) a run belongs to.
 *
 * TWO BOARDS (Marvin, 2026-12-02; replaces the old ranked/unranked-modded split and `MODDED_RUNS_RANKED`):
 *
 *   OPEN  every ordinary run: permanent upgrades, boosts (Head Start, Error Correction) and, soon, run
 *         Glitch Mods are all allowed. This is the board most players are on, because UPGRADE MODE is now
 *         ON by default.
 *   PURE  stock sled only: no upgrades, no boosts, no mods. The purist's ladder.
 *
 * A pure run qualifies for BOTH boards; a modded run (record.modded === true) only for OPEN. So PURE is a
 * strict subset of OPEN. Existing saved entries need no migration: a record with no `modded` flag is pure
 * by definition (clean entries appear on both boards) and a `modded: true` record is OPEN-only. Nothing is
 * ever dropped; it just lands on the board its own flag says.
 *
 * WHICH BEST A RUN CHASES. The board a run COMPETES ON (`competingBoard`) is its own: a pure run chases the
 * PURE best (it is the purist's personal ladder, so a Head Start or upgraded run's distance must never be
 * the number it is told it fell short of); a modded run chases the OPEN best. The pure run's result is ALSO
 * entered on OPEN, it simply does not chase it. The in-run BEST marker, NEW SEED BEST, DISTANCE BEST, the
 * Game Over leaderboard and the Top-10 / initials entry all use `competingBoard`/`sameBoardAs`. (A pure run
 * that makes the OPEN top 10 necessarily makes the PURE top 10, since PURE is a subset, so the initials
 * test on its own board never misses an OPEN placement.)
 *
 * Daily and Daily Draft are unchanged. The official Daily never takes upgrades or boosts (a PermanentUpgrades
 * / Boosts daily exclusion), so its runs are always pure and `countsForDailyBest` / `countsForStreak` still
 * require a pure record. Daily Draft (`dailyMode === 'draft'`, hashV 4) has its own strict board and is on
 * NEITHER OPEN nor PURE.
 *
 * Why a module and not a condition at each call site: five inline `!rec.modded` checks pass every test and
 * still mean a sixth surface silently picks the wrong board. tests/src/modded-ranking.test.js greps the tree
 * to keep the decision here.
 *
 * Deliberately NOT here: `computeLedgerHash`. Hashing is integrity, not ranking. The v2 hash covers
 * `modded`, so a sharecode cannot strip it, but WHICH boards a run is on is decided only here.
 *
 * Decisions 1 and 2 (2026-11-14) add the other ranking rule: which runs are OFFICIAL Daily runs
 * (isOfficialDaily). Daily best and the streak count only those.
 */
import { DailyPatch } from './DailyPatch.js';
import {DRAFT_BUDGET,DRAFT_RULES_VERSION,validDraftRanks} from './DailyDraft.js';

export const BOARD_OPEN = 'open';
export const BOARD_PURE = 'pure';
export const BOARDS = Object.freeze([BOARD_OPEN, BOARD_PURE]);

/** An ordinary (non-Daily-Draft) record object: the only kind that can sit on OPEN or PURE. */
function ordinary(record) {
  return Boolean(record) && typeof record === 'object' && !Array.isArray(record) && record.dailyMode !== 'draft' && record.hashV !== 4;
}

/**
 * Whether this record may appear on a PURE surface (PURE top-10, pure seed best, daily best, streak).
 *
 * A missing/unknown `modded` field means a pre-W4 record or an imported one, and those are pure by
 * definition. `null`/non-object is not rankable at all, which keeps a junk record from poisoning a board.
 * @param {Object} record
 * @returns {boolean}
 */
export function isRankable(record) {
  return ordinary(record) && record.modded !== true;
}

/**
 * Whether this record is on OPEN ONLY (it used upgrades, boosts or mods, so it is not on PURE).
 * @param {Object} record
 * @returns {boolean}
 */
export function isModdedOnly(record) {
  return ordinary(record) && record.modded === true;
}

/**
 * Whether this record is listed on `board` ('open' | 'pure').
 * @param {Object} record
 * @param {string} board
 * @returns {boolean}
 */
export function onBoard(record, board) {
  if (board === BOARD_OPEN) return ordinary(record);
  if (board === BOARD_PURE) return isRankable(record);
  return false;
}

/**
 * Every board this record is listed on: pure runs `['open','pure']`, modded runs `['open']`, Daily Draft and
 * junk `[]`.
 * @param {Object} record
 * @returns {string[]}
 */
export function boardsFor(record) {
  return BOARDS.filter((b) => onBoard(record, b));
}

/**
 * The board this run competes on (what it chases and is shown on Game Over): PURE for a pure run, OPEN for
 * a modded run, null for Daily Draft (which has its own board).
 * @param {{modded?:boolean, dailyMode?:string}} record any object carrying the run's `modded` flag
 * @returns {string|null}
 */
export function competingBoard(record) {
  if (!record || typeof record !== 'object' || record.dailyMode === 'draft') return null;
  return record.modded === true ? BOARD_OPEN : BOARD_PURE;
}

/**
 * Whether this run competes on the OPEN board rather than PURE (it is modded). A view can label the board
 * it shows without testing the field itself.
 * @param {{modded?:boolean}} record
 * @returns {boolean}
 */
export function boardsModded(record) {
  return competingBoard(record) === BOARD_OPEN;
}

/**
 * Filter a list of records down to the PURE ones. Callers use this instead of hand-rolling the predicate.
 * @param {Array<Object>} records
 * @returns {Array<Object>}
 */
export function rankableOnly(records) {
  return (Array.isArray(records) ? records : []).filter((r) => isRankable(r));
}

/**
 * A predicate for "on the same board as this record": the board the record COMPETES on (see the header: a
 * pure run chases PURE, a modded run chases OPEN). A run's in-world BEST marker and its NEW BEST chase use
 * this, the same split Game Over makes when it picks which list to compare against.
 * @param {{modded?:boolean, dailyMode?:string, seed?:string}} record the run being played
 * @returns {(r:Object) => boolean}
 */
export function sameBoardAs(record) {
  if(record?.dailyMode==='draft')return (r)=>countsForDraftDailyBest(r)&&r.seed===record.seed;
  const board = competingBoard(record);
  return (r) => onBoard(r, board);
}

/**
 * Decision 2: whether this record is an OFFICIAL Daily run. Only a run started from the DAILY RUN menu
 * item is official; a typed `daily-YYYY-MM-DD[@mask]` seed is a practice run.
 *
 *  - The seed must be a daily seed, and the record must have been played on THAT date's mask and rule.
 *    Official runs are on them by construction; the explicit check keeps a mis-stamped record out.
 *  - A v2 record (`hashV` 2, written since decision 6) is official only when `dailyOfficial === true`.
 *    This matters most for a typed `daily-<today>` with no suffix: it plays today's mask AND today's rule,
 *    so it is indistinguishable from a legacy official run by mask and rule alone.
 *  - A legacy record (no `hashV`) has no flag. It counts as official when its mask (absent = 0) and its
 *    `dailyRuleId` are the date's. That keeps the history of real Daily runs and drops typed runs that
 *    used a different mask.
 * @param {Object} record
 * @returns {boolean}
 */
export function isOfficialDaily(record) {
  if (!record || typeof record !== 'object') return false;
  const key = DailyPatch.dateKeyFromSeed(record.seed);
  if (!key) return false;
  const info = DailyPatch.infoForDateKey(key);
  if (!info) return false;
  if (((Number(record.biomeMask) >>> 0) || 0) !== info.biomeMask) return false;
  if (record.dailyRuleId !== info.rule.id) return false;
  const versioned = Number.isFinite(record.hashV) && record.hashV >= 2;
  return versioned ? record.dailyOfficial === true : true;
}

/**
 * Decision 1: whether this record may set a Daily best (TODAY'S BEST on Title and Game Over). An
 * official Daily run that is allowed on a clean surface.
 * @param {Object} record
 * @returns {boolean}
 */
export function countsForDailyBest(record) {
  return record?.dailyMode!=='draft'&&isRankable(record)&&isOfficialDaily(record);
}

/** Daily Draft only: strict rules, one original day seed, fixed verified
 * upgrade-credit budget, no bought shop boosts and version-four hashed mode.
 */
/*
 * HAZARD (patch-survival): `r.draftRulesVersion===DRAFT_RULES_VERSION` compares against the CURRENT version, so
 * bumping DRAFT_RULES_VERSION in a patch voids every stored draft record (draft bests and draft streak days).
 * Likewise `isOfficialDaily` depends on the daily rule history staying frozen: add rules only via
 * DailyPatch.RULE_ERAS (see its JSDoc), never by changing the mapping of past dates.
 * TODO: count a draft day if the record was official under the rules version in force that day (needs a dated
 * table of {budget, version} per era in DailyDraft.js; not done here because the budget/credit checks differ per
 * version and loosening them is not clearly safe).
 */
export function countsForDraftDailyBest(r){
  return Boolean(r && r.hashV===4 && r.dailyMode==='draft' &&
    r.draftRulesVersion===DRAFT_RULES_VERSION && r.draftBudget===DRAFT_BUDGET &&
    r.modded===true && (!r.boosts||r.boosts.length===0) &&
    validDraftRanks(r.upgradeRanks||{}) && isOfficialDaily(r));
}

/**
 * Decision 1: whether this record holds a day of the Daily streak. Official, clean, and played on THIS
 * device: an imported run (`imported: true`, set by SaveStore.importSharecode) never extends the streak.
 * @param {Object} record
 * @returns {boolean}
 */
export function countsForStreak(record) {
  return (countsForDailyBest(record)||countsForDraftDailyBest(record)) && record.imported !== true;
}
