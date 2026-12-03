/**
 * Game Over upgrade nudge (Marvin, 2026-12-02): ONE compact, non-modal line that tells a player what their
 * Data Shards can do next. Pure and display-only: no Phaser, no storage, no ranking, nothing a run reads.
 *
 *   bank >= cheapest valid next rank  ->  "NEXT: <TRACK> R<n> - <cost> SHARDS"
 *   bank >= half of that cost         ->  "<cost - bank> SHARDS TO <TRACK> R<n>"
 *   otherwise                         ->  null (say nothing)
 *
 * "Valid" follows the shop's tree rules (PermanentUpgrades.upgradePrereqMet): a child track whose parent has
 * not reached R3 is skipped, exactly as `purchaseUpgrade` would refuse it. "Cheapest" is the lowest
 * `nextUpgradePrice` over the valid tracks, catalogue order breaking ties. The ASCII hyphen is deliberate:
 * the pixel font has no em dash.
 */
import { UPGRADE_CATALOG, nextUpgradePrice, treeRanks, upgradePrereqMet } from './PermanentUpgrades.js';

/** How close the bank must be, as a fraction of the cost, for the "SHARDS TO" form: within 50%. */
export const NUDGE_CLOSE_FRACTION = 0.5;

/**
 * The cheapest purchasable next rank across all tracks for this profile, or null.
 * @param {{upgrades?:Object}} profile
 * @returns {{id:string, label:string, rank:number, cost:number}|null} `rank` is the rank that would be bought (R<n>).
 */
export function cheapestNextUpgrade(profile) {
  const ranks = treeRanks(profile && profile.upgrades);
  let best = null;
  for (const spec of UPGRADE_CATALOG) {
    if (!upgradePrereqMet(spec.id, ranks)) continue;
    const cost = nextUpgradePrice(spec.id, ranks[spec.id]);
    if (!Number.isFinite(cost) || cost <= 0) continue;
    if (best === null || cost < best.cost) best = { id: spec.id, label: spec.label, rank: ranks[spec.id] + 1, cost };
  }
  return best;
}

/**
 * @param {{bank?:number, upgrades?:Object}} profile
 * @returns {{kind:'next'|'close', text:string, id:string, rank:number, cost:number, short:number}|null}
 */
export function upgradeNudge(profile) {
  const next = cheapestNextUpgrade(profile);
  if (!next) return null;
  const bank = Math.max(0, Math.floor(Number(profile && profile.bank) || 0));
  if (bank >= next.cost) {
    return { kind: 'next', text: `NEXT: ${next.label} R${next.rank} - ${next.cost} SHARDS`, id: next.id, rank: next.rank, cost: next.cost, short: 0 };
  }
  const short = next.cost - bank;
  if (short > next.cost * NUDGE_CLOSE_FRACTION) return null;
  return { kind: 'close', text: `${short} SHARDS TO ${next.label} R${next.rank}`, id: next.id, rank: next.rank, cost: next.cost, short };
}
