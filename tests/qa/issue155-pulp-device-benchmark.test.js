import { readFile } from 'node:fs/promises';
import { stampPulpDeviceBenchmark } from '../../tools/qa/build-issue155-pulp-device-benchmark.mjs';

const sourceSha = 'a'.repeat(40);

test('stamps exactly one full source SHA into the physical-device benchmark', async () => {
  const template = await readFile(new URL('../../tools/qa/issue155-pulp-chromebook-benchmark.html', import.meta.url), 'utf8');
  const stamped = stampPulpDeviceBenchmark(template, sourceSha);
  expect(stamped).toContain(`const SOURCE_SHA = '${sourceSha}'`);
  expect(stamped).not.toContain('__BB_PULP_SOURCE_SHA__');
});

test('rejects malformed SHAs and missing or duplicate placeholders', () => {
  expect(() => stampPulpDeviceBenchmark('__BB_PULP_SOURCE_SHA__', 'short')).toThrow(/40-character/);
  expect(() => stampPulpDeviceBenchmark('no token', sourceSha)).toThrow(/exactly one/);
  expect(() => stampPulpDeviceBenchmark('__BB_PULP_SOURCE_SHA__ __BB_PULP_SOURCE_SHA__', sourceSha)).toThrow(/exactly one/);
});

test('measures raw callback spacing separately from Phaser smoothed delta', async () => {
  const template = await readFile(new URL('../../tools/qa/issue155-pulp-chromebook-benchmark.html', import.meta.url), 'utf8');
  expect(template).toContain('frameInterval.push(startedAt-previousUpdateAt)');
  expect(template).toContain('phaserSmoothedDeltaMs:stats(phaserSmoothedDelta)');
  expect(template).not.toContain('frameDelta.push(delta)');
});


test('uses counterbalanced ABBA trials and pools raw samples for per-mode aggregates', async () => {
  const template = await readFile(new URL('../../tools/qa/issue155-pulp-chromebook-benchmark.html', import.meta.url), 'utf8');
  expect(template).toContain("const trialModes = Object.freeze(['original','drone','drone','original'])");
  expect(template).toContain("for(const [trialIndex,mode] of trialModes.entries())reports.push(await sample(mode,trialIndex))");
  expect(template).toContain("selected.flatMap(report=>report._measurements[key])");
  expect(template).toContain('trialsPerMode:2');
  expect(template).toContain('pooled raw samples for each mode');
});
