import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd());
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('Snowpack audition is local-file-only and never persists or transmits selected audio', () => {
	const html = read('tools/music/snowpack-audition.html');
	const js = read('tools/music/snowpack-audition.js');
	expect(html).toMatch(/type="file"[^>]*accept="audio\//);
	expect(html).toMatch(/developer-only Vite page/i);
	expect(html).toMatch(/Nothing is uploaded, saved, or bundled/i);
	for (const forbidden of [
		'fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon',
		'localStorage', 'sessionStorage', 'indexedDB', 'document.cookie',
	]) expect(js).not.toContain(forbidden);
	expect(js).toContain("file.arrayBuffer()");
	expect(js).toContain('snowpackImpactFromLanding');
	expect(js).toContain("effect()?.set('depth'");
	expect(js).toContain("effect()?.set('impact'");
});

test('private audition page is not an input to the production Vite build', () => {
	const vite = read('vite.config.js');
	expect(vite).not.toContain('snowpack-audition');
	expect(vite).not.toContain('snowpack-audition.html');
});
