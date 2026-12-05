/**
 * NEXT UNLOCK teaser (pure). NO Phaser imports.
 *
 * Game Over's "XP TO NEXT" line names what the next Sync Level gives. The reward is chosen in a fixed priority:
 * a biome, then a cosmetic, then a boost, then the level's title (every level has a title, so the teaser always
 * names something). Names come from the caller's lookups, so the choice and the cut-off are testable without a scene.
 *
 *   340 XP TO GARBAGE DUMP GLACIER      (biome)
 *   120 XP TO LVL 5: LIME GLOW          (cosmetic)
 *   900 XP TO LVL 8: HEAD START         (boost)
 *   150 XP TO LVL 3: PACKET JOCKEY      (title only)
 */
import { fmtInt } from '../ui/Format.js';

/**
 * Which reward the next level teases, and its label, before any width is applied.
 * @param {{level:number, title?:string, biome?:string|null, cosmetic?:string|null, boost?:string|null}} next a row of levels.json
 * @param {{biome:function(string):string, cosmetic:function(string):string, boost:function(string):string}} names
 * @returns {{kind:'biome'|'cosmetic'|'boost'|'title', label:string}|null}
 */
export function nextUnlockReward(next, names) {
  if (!next || typeof next !== 'object') return null;
  const n = next.level;
  const up = (s) => String(s || '').toUpperCase();
  if (next.biome) return { kind: 'biome', label: up(names.biome(next.biome)) };
  if (next.cosmetic) return { kind: 'cosmetic', label: `LVL ${n}: ${up(names.cosmetic(next.cosmetic))}` };
  if (next.boost) return { kind: 'boost', label: `LVL ${n}: ${up(names.boost(next.boost))}` };
  if (next.title) return { kind: 'title', label: `LVL ${n}: ${up(next.title)}` };
  return null;
}

/**
 * The full teaser line, cut to fit: "<N> XP TO <label>". Only the reward label is cut (with the font's ".."), so
 * the XP figure always shows. With no reward to name it falls back to the plain "<N> XP TO NEXT".
 * @param {{xpToNext:number, next:Object|null, names:Object, maxPx?:number,
 *          measure:function(string):number, ellipsize:function(string,number):string}} o
 * @returns {string} '' when there is no next level (max Sync Level)
 */
export function nextUnlockLine(o) {
  const xp = Number(o.xpToNext) || 0;
  if (!(xp > 0)) return '';
  const head = `${fmtInt(xp)} XP TO `;
  const reward = nextUnlockReward(o.next, o.names || {});
  const full = reward ? `${head}${reward.label}` : `${head}NEXT`;
  const maxPx = Number.isFinite(o.maxPx) ? o.maxPx : Infinity;
  if (o.measure(full) <= maxPx) return full;
  // The joined string spends one 1 px letter gap between the head and the label, so the label gets one px less.
  const room = maxPx - o.measure(head) - 1;
  // Too little room for a readable name (four letters and the ".."): keep the XP figure and the word NEXT.
  const minName = o.measure('AAAA..');
  if (!reward || room < minName) {
    const plain = `${head}NEXT`;
    return o.measure(plain) <= maxPx ? plain : o.ellipsize(full, maxPx);
  }
  return `${head}${o.ellipsize(reward.label, room)}`;
}

/**
 * The level row whose rewards are next: current level + 1, found by its `level` field.
 * @param {number} level the player's current Sync Level
 * @param {Array<Object>} levels rows of levels.json
 * @returns {Object|null}
 */
export function nextLevelRow(level, levels) {
  const want = (Number(level) || 0) + 1;
  return (Array.isArray(levels) ? levels : []).find((l) => l && l.level === want) || null;
}
