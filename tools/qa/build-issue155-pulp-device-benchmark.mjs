import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const templatePath = resolve(root, 'tools/qa/issue155-pulp-chromebook-benchmark.html');
const outputPath = resolve(root, 'dist/pulp-camera-benchmark.html');
const token = '__BB_PULP_SOURCE_SHA__';

export function stampPulpDeviceBenchmark(html, sourceSha) {
  if (!/^[0-9a-f]{40}$/.test(sourceSha)) throw new Error('Expected a full 40-character lowercase Git source SHA');
  const count = html.split(token).length - 1;
  if (count !== 1) throw new Error(`Expected exactly one ${token} placeholder, found ${count}`);
  return html.replace(token, sourceSha);
}

export async function buildPulpDeviceBenchmark({ repoRoot = root } = {}) {
  const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  if (dirty) throw new Error('Refusing to stamp a device benchmark from a dirty worktree');
  const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  const source = await readFile(resolve(repoRoot, 'tools/qa/issue155-pulp-chromebook-benchmark.html'), 'utf8');
  const output = stampPulpDeviceBenchmark(source, sourceSha);
  const destination = resolve(repoRoot, 'dist/pulp-camera-benchmark.html');
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, output);
  return { sourceSha, output: destination, bytes: Buffer.byteLength(output) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = await buildPulpDeviceBenchmark();
  console.log('PULP_DEVICE_BENCHMARK_STAMPED', JSON.stringify(result));
}
