import { describe, expect, test } from '@jest/globals';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, truncateSync, symlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { auditItchPackage, ITCH_LIMITS } from '../../tools/platform/audit-itch-package.mjs';

function withFixture(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bsb-itch-'));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function fixture(dir) {
  mkdirSync(path.join(dir, 'assets'));
  writeFileSync(path.join(dir, 'index.html'), '<html><script src="./assets/main.js"></script></html>');
  writeFileSync(path.join(dir, 'assets/main.js'), 'console.log(1)');
}

describe('itch HTML5 release package preflight', () => {
  test('accepts relative-path minimal bundle', () => withFixture(dir => {
    fixture(dir);
    const audit = auditItchPackage(dir);
    expect(audit.ok).toBe(true);
    expect(audit.files).toBe(2);
    expect(audit.failures).toEqual([]);
  }));
  test('rejects missing index and absolute-root resources', () => withFixture(dir => {
    expect(auditItchPackage(dir).failures).toContain('missing index.html at ZIP root');
    fixture(dir);
    writeFileSync(path.join(dir, 'index.html'), '<script src="/assets/main.js"></script>');
    const failures = auditItchPackage(dir).failures.join('; ');
    expect(failures).toMatch(/absolute \/-root/);
  }));
  test('rejects accidental stem packs and source maps', () => withFixture(dir => {
    fixture(dir);
    mkdirSync(path.join(dir, 'music/packs'), { recursive: true });
    writeFileSync(path.join(dir, 'music/packs/segment.ogg'), 'OGG');
    writeFileSync(path.join(dir, 'assets/main.js.map'), '{}');
    expect(auditItchPackage(dir).failures.join('; ')).toMatch(/forbidden.*(?:segment\.ogg|main\.js\.map)/);
  }));
  test('rejects single oversized files and too many files', () => withFixture(dir => {
    fixture(dir);
    const big = path.join(dir, 'assets/big.bin');
    writeFileSync(big, '');
    truncateSync(big, ITCH_LIMITS.fileBytes + 1);
    expect(auditItchPackage(dir).failures.join('; ')).toMatch(/big\.bin exceeds/);
    rmSync(big);
    for (let n = 0; n <= ITCH_LIMITS.files; n++) writeFileSync(path.join(dir, `assets/${n}.txt`), '');
    expect(auditItchPackage(dir).failures.join('; ')).toMatch(/file count/);
  }));
  test('rejects symlinks before any archive may be created', () => withFixture(dir => {
    fixture(dir);
    symlinkSync('main.js', path.join(dir, 'assets/other.js'));
    expect(auditItchPackage(dir).failures.join('; ')).toMatch(/symlink/);
  }));
  test('rejects QA/dev pages and their chunks', () => withFixture(dir => {
    fixture(dir);
    writeFileSync(path.join(dir, 'bsod-qa.html'), '');
    writeFileSync(path.join(dir, 'assets/runStrip-abc.js'), '');
    mkdirSync(path.join(dir, 'tools'));
    writeFileSync(path.join(dir, 'tools/downhill-run-strip.html'), '');
    const failures = auditItchPackage(dir).failures.join('; ');
    expect(failures).toMatch(/QA\/dev page forbidden: bsod-qa\.html/);
    expect(failures).toMatch(/runStrip-abc\.js/);
    expect(failures).toMatch(/downhill-run-strip\.html/);
  }));
});
