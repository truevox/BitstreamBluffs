/** HTML5 limits checked against the *actual upload directory*, not the Git source. */
import { readdirSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const ITCH_LIMITS = Object.freeze({ files: 1000, extractedBytes: 500_000_000, fileBytes: 200_000_000, pathChars: 240 });

export function auditItchPackage(directory) {
  const root = path.resolve(directory);
  const files = [];
  const failures = [];
  function walk(dir) {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) { failures.push(`symlink not allowed: ${full}`); continue; }
      if (stat.isDirectory()) { walk(full); continue; }
      if (!stat.isFile()) { failures.push(`unsupported entry: ${full}`); continue; }
      files.push({ name: path.relative(root, full).split(path.sep).join('/'), bytes: stat.size });
    }
  }
  walk(root);
  const totalBytes = files.reduce((n, f) => n + f.bytes, 0);
  if (!files.some(f => f.name === 'index.html')) failures.push('missing index.html at ZIP root');
  if (files.length > ITCH_LIMITS.files) failures.push(`file count ${files.length} exceeds ${ITCH_LIMITS.files}`);
  if (totalBytes > ITCH_LIMITS.extractedBytes) failures.push(`extracted bytes ${totalBytes} exceeds ${ITCH_LIMITS.extractedBytes}`);
  for (const file of files) {
    if (file.bytes > ITCH_LIMITS.fileBytes) failures.push(`${file.name} exceeds ${ITCH_LIMITS.fileBytes} bytes`);
    if ([...file.name].length > ITCH_LIMITS.pathChars) failures.push(`${file.name} path exceeds ${ITCH_LIMITS.pathChars} chars`);
    if (/\.map$/i.test(file.name)) failures.push(`production source map forbidden: ${file.name}`);
    if (/(?:^|\/)(?:bsod-?qa|(?:downhill-)?run-?strip|release-qa)\b/i.test(file.name)) failures.push(`QA/dev page forbidden: ${file.name}`);
    if (/^(?:music\/packs\/|music-review\/|docs\/music\.html$)/i.test(file.name)) failures.push(`private/redundant media forbidden: ${file.name}`);
  }
  if (files.some(f => f.name === 'index.html')) {
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    if (/\b(?:href|src)=(['"])\//.test(html)) failures.push('absolute /-root asset URL in index.html');
    if (!/src=(['"])\.\/assets\//.test(html)) failures.push('missing relative game JavaScript');
  }
  return { files: files.length, totalBytes, largestBytes: Math.max(0, ...files.map(f => f.bytes)), failures, ok: failures.length === 0 };
}
