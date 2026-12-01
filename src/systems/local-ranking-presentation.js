/** Read-only presentation of a locally validated run cohort (#82). */
import { calculateLocalRankings, localRankingSelectionForRecord } from './local-rankings.js';

export const LOCAL_RANK_METRICS = Object.freeze([
  ['distanceM', 'DISTANCE', 'M'],
  ['score', 'SCORE', 'PTS'],
  ['averageProgressMps', 'AVG SPEED', 'M/S'],
  ['trickVariety', 'TRICK TYPES', 'TYPES'],
  ['efficiencyPointsPerM', 'EFFICIENCY', 'PTS/M'],
  ['maxAirtimeMs', 'BEST AIR', 'MS'],
  ['survivalMs', 'SURVIVAL', 'MS'],
]);
const fmt = (number) => {
  if (number === null || !Number.isFinite(number)) return 'N/A';
  return (Math.abs(number) >= 10000 ? Math.round(number) : Number(number.toFixed(2))).toLocaleString('en-US');
};

/** Five equal-value bands for a *local cohort*; ties remain in one band.
 * Distinct from global population ranks. No foreign run IDs or raw profiles
 * are returned to the UI; only bounded counts and this run's band.
 */
export function localMetricDistribution(rows, key, ownId) {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 1000) return null;
  const eligible = rows.filter(row => row && Number.isFinite(row.values?.[key]));
  if (eligible.length < 2) return null;
  const values = eligible.map(row => row.values[key]);
  const low = Math.min(...values), high = Math.max(...values);
  const span = high - low;
  // A span that overflows to infinity cannot safely be partitioned.
  if (!Number.isFinite(span)) return null;
  const bandOf = value => span === 0 ? 2 :
    Math.max(0, Math.min(4, Math.floor(5 * ((value - low) / span))));
  const counts = [0, 0, 0, 0, 0];
  for (const value of values) counts[bandOf(value)]++;
  const own = eligible.find(row => row.id === ownId);
  return Object.freeze({
    counts:Object.freeze(counts),ownBand:own ? bandOf(own.values[key]) : null,
    sampleSize:eligible.length,
  });
}

// Not a leaderboard: ordinary local runs are visible even without entering
// initials for a Top-10 slot. All other hash/scope/provenance rules still apply.
const LOCAL_ONLY_OPTIONS = Object.freeze({ includeUnenteredLocalRuns: true });
export function presentLocalRunRankings(history, record) {
  const selection = localRankingSelectionForRecord(record, LOCAL_ONLY_OPTIONS);
  if (!selection) return { status: 'ineligible', message: 'RUN NOT ELIGIBLE FOR LOCAL COMPARISON' };
  const result = calculateLocalRankings(history, selection, LOCAL_ONLY_OPTIONS);
  const own = result.rows.find((row) => row.id === record.id);
  if (!own) return { status: 'not-saved', message: 'NO MATCHING HASH-VALID LOCAL HISTORY ENTRY' };
  return {
    status: 'ready', board: selection.board, seed: selection.seed, mask: selection.biomeMask,
    sampleSize: result.sampleSize, frontierSampleSize: result.frontierSampleSize,
    frontier: result.frontierSampleSize >= 2 ? own.pareto : null,
    distributions:LOCAL_RANK_METRICS.map(([key]) => localMetricDistribution(result.rows,key,record.id)),
    metrics: LOCAL_RANK_METRICS.map(([key,label,unit]) => ({
      key, label, unit, value: fmt(own.values[key]),
      percentile: own.percentiles[key] === null ? 'N/A' : `${fmt(own.percentiles[key])}%`,
      sampleSize: result.metrics[key].sampleSize,
    })),
  };
}
