/** #155: run every #117 canary in all three Pulp modes and replay the exact recorded input tape. */
import assert from 'node:assert/strict';
import {mkdtemp, readdir, readFile, rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {isDeepStrictEqual} from 'node:util';
import {preview} from 'vite';
import {PULP_LEVELS, PULP_SAFE} from '../../src/systems/PulpCameraIntent.js';

const ROOT = process.cwd();
const DIST = path.resolve(ROOT, process.env.BSB_PULP_DIST || 'dist');
const TMP = await mkdtemp(path.join(tmpdir(), 'bsb155-pulp-canary-'));
let server;
const modes = Object.create(null);

function equal(actual, expected, message) {
  assert(isDeepStrictEqual(actual, expected), message);
}
function simProjection(record) {
  return {
    simVersion: record.simVersion,
    seed: record.seed,
    biomeMask: record.biomeMask,
    hz: record.hz,
    startX: record.startX,
    durationMs: record.durationMs,
    dailyRule: record.dailyRule,
    checkpoints: record.checkpoints,
    result: record.result,
    stats: record.stats,
    origin: record.origin,
    verification: record.verification,
    feature: record.feature,
    subsystemFingerprints: record.pulp.subsystemFingerprints,
    telegraph: record.pulp.telegraph,
    cueEvents: record.pulp.cueEvents,
    replay: {
      tick: record.pulp.replay.tick,
      crashed: record.pulp.replay.crashed,
      cause: record.pulp.replay.cause,
      score: record.pulp.replay.score,
      distance: record.pulp.replay.distance,
      tapePlayer: record.pulp.replay.tapePlayer,
      subsystemFingerprints: record.pulp.replay.subsystemFingerprints,
      telegraph: record.pulp.replay.telegraph,
      cueEvents: record.pulp.replay.cueEvents,
    },
  };
}
async function readRecords(dir) {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();
  assert.equal(files.length, 7, `expected all 7 #117 canaries in ${dir}, got ${files.length}`);
  const records = new Map();
  for (const file of files) {
    const record = JSON.parse(await readFile(path.join(dir, file), 'utf8'));
    assert.equal(record.id, file.slice(0, -5));
    records.set(record.id, record);
  }
  return records;
}
try {
  server = await preview({root: ROOT, base: '/', build: {outDir: DIST},
    preview: {host: '127.0.0.1', port: 0, strictPort: true, open: false}});
  const gameUrl = `http://127.0.0.1:${server.httpServer.address().port}/`;

  for (const mode of PULP_LEVELS) {
    const outDir = path.join(TMP, mode);
    const env = {...process.env, PULP_MODE: mode, GAME_URL: gameUrl, OUT_DIR: outDir};
    delete env.ONLY;
    delete env.RECORD_GOLDEN;
    // Keep the Vite preview event loop alive while the browser runner fetches its pages.
    // spawnSync here would block this server and deadlock pingServer()/Chromium startup.
    const child = spawn(process.execPath, ['tools/canaries/run-canaries.mjs'], {
      cwd: ROOT, env, stdio: 'inherit',
    });
    const outcome = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error(`${mode}: canary runner exceeded the 8-minute mode limit`));
      }, 8 * 60 * 1000);
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('exit', (code, signal) => { clearTimeout(timer); resolve({code, signal}); });
    });
    assert.equal(outcome.signal, null, `${mode}: canary runner terminated by ${outcome.signal}`);
    assert.equal(outcome.code, 0, `${mode}: canary runner exited ${outcome.code}`);
    modes[mode] = await readRecords(outDir);
  }

  const ids = [...modes.original.keys()].sort();
  let checkedFrames = 0, matchedFingerprints = 0, matchedCues = 0, matchedReplayFrames = 0;
  for (const id of ids) {
    const original = modes.original.get(id);
    const less = modes.less.get(id);
    const drone = modes.drone.get(id);
    assert(original && less && drone, `${id}: missing a Pulp mode record`);
    equal(simProjection(less), simProjection(original), `${id}: Less Pulp changed simulation, score, RNG, hashes, or cues`);
    equal(simProjection(drone), simProjection(original), `${id}: 100% Pulp changed simulation, score, RNG, hashes, or cues`);

    for (const record of [less, original, drone]) {
      const p = record.pulp, replay = p.replay;
      assert.equal(p.mode, record === less ? 'less' : record === original ? 'original' : 'drone');
      assert.equal(replay.tick, record.result.endTick, `${id}/${p.mode}: replay end tick mismatch`);
      assert.equal(replay.crashed, record.result.crashed, `${id}/${p.mode}: replay crash mismatch`);
      assert.equal(replay.cause, record.result.cause, `${id}/${p.mode}: replay cause mismatch`);
      assert.equal(replay.score, record.result.score, `${id}/${p.mode}: replay score mismatch`);
      assert.equal(replay.distance, record.result.distance, `${id}/${p.mode}: replay distance mismatch`);
      assert.equal(replay.tapePlayer.desync, null, `${id}/${p.mode}: replay desynchronized`);
      assert.equal(replay.tapePlayer.checked, p.subsystemFingerprints.length, `${id}/${p.mode}: not all tape checkpoints checked`);
      equal(replay.subsystemFingerprints, p.subsystemFingerprints, `${id}/${p.mode}: replay subsystem fingerprints differ`);
      equal(replay.telegraph, p.telegraph, `${id}/${p.mode}: replay telegraph tracker differs`);
      equal(replay.cueEvents, p.cueEvents, `${id}/${p.mode}: replay warn/hop cue timing differs`);
      equal(replay.cameraPath, p.cameraPath, `${id}/${p.mode}: replay camera path differs from live tape`);
      matchedFingerprints += p.subsystemFingerprints.length;
      matchedCues += p.cueEvents.length;
      matchedReplayFrames += replay.cameraPath.length;
    }

    assert.deepEqual(drone.pulp.safe, PULP_SAFE, `${id}: safe-zone contract changed`);
    assert.ok(drone.pulp.cameraFrames.length > 0, `${id}: Drone camera did not run on any rendered frame`);
    const firstRenderedTick = drone.pulp.cameraPath[0]?.tick;
    assert.equal(firstRenderedTick,0,
      `${id}: Drone camera must initialize before the first physics tick, not after the first display frame`);
    assert.equal(drone.pulp.cameraPath.at(-1)?.tick, drone.result.endTick,
      `${id}: Drone camera did not continue through the terminal/game-over frame`);
    for (const frame of drone.pulp.cameraFrames) {
      assert.ok(frame.screenX >= PULP_SAFE.minScreenX && frame.screenX <= PULP_SAFE.maxScreenX,
        `${id}: rider escaped horizontal safe zone at tick ${frame.tick}: ${frame.screenX}`);
      assert.ok(frame.screenY >= PULP_SAFE.minScreenY && frame.screenY <= PULP_SAFE.maxScreenY,
        `${id}: rider escaped vertical safe zone at tick ${frame.tick}: ${frame.screenY}`);
      assert.ok(frame.lookAhead >= PULP_SAFE.minDownhillLookAheadPx,
        `${id}: downhill intent lookahead below minimum at tick ${frame.tick}: ${frame.lookAhead}`);
      assert.ok(frame.projectedLookAhead >= PULP_SAFE.minDownhillLookAheadPx,
        `${id}: actual rotated rendered downhill lookahead below minimum at tick ${frame.tick}: ${frame.projectedLookAhead}`);
      assert.ok(Math.abs(frame.roll) <= PULP_SAFE.maxRollRad + 1e-6,
        `${id}: roll exceeded bound at tick ${frame.tick}: ${frame.roll}`);
      checkedFrames++;
    }
    assert.equal(drone.pulp.cameraPath.length, drone.pulp.replay.cameraPath.length,
      `${id}: live/replay camera path sample count differs`);
    console.log(`PASS #155 ${id}: all modes simulation-identical; live→replay fingerprints/cues/camera match; drone frames=${drone.pulp.cameraFrames.length}`);
  }
  console.log(`PASS #155 ALL ${ids.length} #117 CANARIES × 3 PULP MODES; ${checkedFrames} safe-zone frames; ${matchedFingerprints} live/replay subsystem fingerprints; ${matchedCues} cue events; ${matchedReplayFrames} replay camera samples`);
  console.log('NOTE: this is the deterministic Chromium canary/replay gate. Physical Chromebook frame-time acceptance remains a separate hardware check.');
} finally {
  if (server?.httpServer) await new Promise((resolve) => server.httpServer.close(resolve));
  await rm(TMP, {recursive: true, force: true});
}
