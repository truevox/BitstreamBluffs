import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'dist');
if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
  throw new Error(`Production build directory does not exist: ${root}`);
}

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.isFile()) files.push(file);
  }
}
walk(root);

const mapFiles = files.filter((file) => file.endsWith('.map'));
const jsFiles = files.filter((file) => /\.m?js$/i.test(file));
const sourceMapRefs = jsFiles.filter((file) => {
  const contents = fs.readFileSync(file, 'utf8');
  return /(?:\/\/[#@] sourceMappingURL=|\/\*[#@] sourceMappingURL=)/.test(contents);
});

if (mapFiles.length || sourceMapRefs.length) {
  console.error('Production bundle must not publish source maps or sourceMappingURL directives.');
  for (const file of [...mapFiles, ...sourceMapRefs]) console.error(` - ${path.relative(root, file)}`);
  process.exit(1);
}

console.log(`Production source-map guard passed (${files.length} files checked).`);
