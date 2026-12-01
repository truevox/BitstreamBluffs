import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const archive = readFileSync(path.join(root, 'docs/evidence/issue127-human-candidate-20261130.json.gz'));
const raw = gunzipSync(archive);
const report = JSON.parse(raw.toString('utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function sourceDigest() {
  const digest = createHash('sha256');
  for (const file of report.sourceFiles) {
    digest.update(`${file}\n`).update(readFileSync(path.join(root, file)));
  }
  return digest.digest('hex');
}

test('#127 clean human candidate evidence is immutable and source-pinned', () => {
  assert.equal(sha256(archive), '59f42060b7ff1ada8587512af280d2f87f0ffbfc58b859bfe60ca993016f11fc');
  assert.equal(sha256(raw), '4fe389972b45ad47556bb839570e5d9a87df9d0901a79760ac48fbbef59e9055');
  assert.equal(report.kind, 'ISSUE127_DEV_ONLY_REAL_MATTER_REACHABILITY_ADVISORY');
  assert.match(report.sourceCommit, /^[0-9a-f]{40}$/);
  assert.equal(report.sourceCommit, '79ee7c2e5b7d811680523f8f9957438512dd1558');
  assert.equal(report.sourceDirty, false);
  assert.equal(report.simRevision, 9);
  assert.equal(report.qaRuleDateUTC, '2026-11-29');
  assert.equal(report.sourceFiles.includes('tools/qa/issue127-human-playtest.html'), true);
  assert.equal(report.sourceFiles.includes('tests/qa/issue127-human-candidate.test.mjs'), true);
  assert.equal(sourceDigest(), report.sourceSha256);
  assert.deepEqual(report.browserErrors, []);
});

test('#127 response sensitivities preserve both exact physical repetitions', () => {
  assert.deepEqual(report.cases, [{
    id: 'human127-first-glitch-chasm', seed: 'human127-00258', biomeMask: 0,
    target: { id: 'glitchChasm', chunk: 4, x: 7406, clearancePx: 200 }, ticks: 2400,
    originGeometry: {
      biome: 'debutmont', spawnX: 7406, spawnY: 2617.5339535534104,
      chunkStartX: 6928, chunkEndX: 8320,
    },
  }]);
  assert.deepEqual(report.policies, ['stock-push', 'warn-response-250', 'go-response-150', 'go-response-250']);
  assert.equal(report.repeats, 2);
  assert.deepEqual(report.summary, { 'died-near-pinned-target': 3, 'passed-target-unprotected': 1 });
  assert.equal(report.entries.length, 4);
  for (const entry of report.entries) {
    assert.equal(entry.repeatCount, 2);
    assert.equal(entry.repeatEqual, true);
    assert.equal(entry.replicateRuns.length, 2);
    assert.deepEqual(entry.replicateRuns[0], entry.replicateRuns[1]);
    assert.deepEqual(entry.run, entry.replicateRuns[0]);
    assert.equal(entry.run.events.some((event) => event.type === 'pickup' || event.kind === 'pickup'), false);
    assert.equal(entry.run.everProtected, false);
    assert.equal(entry.run.shieldedAtCrossing, false);
    assert.equal(entry.run.boostedAtCrossing, false);
  }
  const byPolicy = Object.fromEntries(report.entries.map((entry) => [entry.policy, entry]));
  assert.equal(byPolicy['stock-push'].run.tick, 2046);
  assert.equal(byPolicy['stock-push'].run.hops.length, 0);
  assert.equal(byPolicy['warn-response-250'].run.tick, 1994);
  assert.deepEqual(byPolicy['warn-response-250'].run.hops[0], {
    tick: 1749, atX: 6301.4862572111215, signal: 'ground-telegraph-warn',
    reactionMs: 250, grounded: true,
  });
  assert.equal(byPolicy['warn-response-250'].run.reactionEvidence.warningSeenTick, 1719);
  assert.equal(byPolicy['warn-response-250'].run.reactionEvidence.goCueSeenTick, 1960);
  const go150 = byPolicy['go-response-150'].run;
  assert.equal(go150.tick, 2400);
  assert.equal(go150.crashed, false);
  assert.equal(go150.clearanceTick, 2131);
  assert.equal(go150.hops[0].tick, 2032);
  assert.equal(go150.hops[0].signal, 'ground-telegraph-go');
  assert.equal(go150.hops[0].reactionMs, 150);
  assert.equal(go150.reactionEvidence.goCueSeenTick, 2014);
  assert.equal(go150.reactionEvidence.responseScheduledTick, 2032);
  const go250 = byPolicy['go-response-250'].run;
  assert.equal(go250.tick, 2046);
  assert.equal(go250.crashed, true);
  assert.equal(go250.crashInfo.hazardId, 'glitchChasm');
  assert.equal(go250.hops[0].tick, 2044);
  assert.equal(go250.hops[0].signal, 'ground-telegraph-go');
  assert.equal(go250.hops[0].reactionMs, 250);
  assert.equal(go250.reactionEvidence.goCueSeenTick, 2014);
  assert.equal(go250.reactionEvidence.responseScheduledTick, 2044);
});

test('#127 native GhostRecorder tape replays through production Matter without a fairness claim', () => {
  assert.equal(report.nativeReplay.kind, 'issue127-native-GhostRecorder-TapePlayer-Matter-verified');
  assert.equal(report.nativeReplay.checked, 20);
  assert.equal(report.nativeReplay.inputEdges, 3);
  assert.deepEqual(report.nativeReplay.original, report.nativeReplay.reproduced);
  assert.equal(report.nativeReplay.noPlayerRewards, true);
  assert.equal(report.nativeReplay.noHumanFairnessClaim, true);
  assert.equal(report.safety.noHumanReactionProof, true);
  assert.equal(report.safety.noImpossibilityClaim, true);
  assert.equal(report.safety.noBranchReachabilityProven, true);
});
