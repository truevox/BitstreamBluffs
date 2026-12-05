/** #79: read-only browser GhostLibrary adapter for player-accessible Run Strip.
 * Never saves/exports tape metadata, never replays inputs, never changes roles.
 */
import { courseGhostRuns } from './ghost/GhostLibrary.js';
import { openDownhillRunTrace } from './downhill-run-strip.js';

export const MAX_LOCAL_RUN_STRIPS = 120;
const ROLE_NAMES = Object.freeze({ best: 'BEST', latest: 'LATEST', fav0: 'FAVORITE A',
  fav1: 'FAVORITE B', fav2: 'FAVORITE C', legacyBest: 'OLDER PHYSICS' });

/** Return only bounded role handles, not seed or private run metadata to DOM. */
export async function listLocalRunStrips(library) {
  const courses = await library.listArchiveCourses();
  if (!Array.isArray(courses)) throw new Error('Could not read local saved-run library');
  const result = [], seen = new Set();
  for (const [i, course] of courses.entries()) {
    if (!course || typeof course.key !== 'string') continue;
    let entries;
    try { entries = courseGhostRuns(course); }
    catch { continue; } // Ignore malformed legacy course metadata, never delete it.
    for (const entry of entries) {
      if (typeof entry.runId !== 'string' || !entry.runId || seen.has(entry.runId)) continue;
      const roles = entry.roles.filter(role => Object.hasOwn(ROLE_NAMES, role)).map(role => ROLE_NAMES[role]);
      if (!roles.length) continue;
      seen.add(entry.runId);
      result.push(Object.freeze({
        runId: entry.runId,
        label: `Saved course ${i + 1} · ${roles.join(' + ')}`,
      }));
      if (result.length >= MAX_LOCAL_RUN_STRIPS) return result;
    }
  }
  return result;
}

/** Re-check role membership before reading: a second tab may delete/replace it. */
export async function openLocalRunStrip(library, choice) {
  if (!choice || typeof choice.runId !== 'string') throw new TypeError('Choose a local saved run');
  const now = await listLocalRunStrips(library);
  if (!now.some(item => item.runId === choice.runId))
    throw new Error('That saved run is no longer in the local ghost library');
  const tape = await library.getTape(choice.runId);
  if (!tape || tape.runId !== choice.runId) throw new Error('Saved run tape is missing or has changed');
  // The existing bounded, schema-validating parser discards seeds, run IDs,
  // replay input payload and scores. Only pose geometry and input cue enums survive.
  return openDownhillRunTrace(JSON.stringify(tape));
}
