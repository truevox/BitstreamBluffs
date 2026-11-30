import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';

function makeWav({ sampleRate = 48000, seconds = 1.25 } = {}) {
	const frames = Math.floor(sampleRate * seconds);
	const channels = 2;
	const bytesPerSample = 2;
	const dataBytes = frames * channels * bytesPerSample;
	const wav = Buffer.alloc(44 + dataBytes);
	wav.write('RIFF', 0);
	wav.writeUInt32LE(36 + dataBytes, 4);
	wav.write('WAVE', 8);
	wav.write('fmt ', 12);
	wav.writeUInt32LE(16, 16);
	wav.writeUInt16LE(1, 20);
	wav.writeUInt16LE(channels, 22);
	wav.writeUInt32LE(sampleRate, 24);
	wav.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
	wav.writeUInt16LE(channels * bytesPerSample, 32);
	wav.writeUInt16LE(bytesPerSample * 8, 34);
	wav.write('data', 36);
	wav.writeUInt32LE(dataBytes, 40);
	for (let i = 0; i < frames; i++) {
		const sample = Math.round(Math.sin(2 * Math.PI * 440 * i / sampleRate) * 7000);
		for (let channel = 0; channel < channels; channel++)
			wav.writeInt16LE(sample, 44 + (i * channels + channel) * bytesPerSample);
	}
	return wav;
}

const vite = await createServer({
	configFile: 'vite.config.js',
	logLevel: 'error',
	server: { host: '127.0.0.1', port: 0, strictPort: true, open: false, hmr: false },
});
let browser;
try {
	await vite.listen();
	const port = vite.httpServer.address().port;
	const origin = `http://127.0.0.1:${port}`;
	const blocked = [];
	const requests = [];
	const sockets = [];
	const pageErrors = [];
	browser = await chromium.launch({
		headless: true,
		...(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}),
		args: ['--autoplay-policy=no-user-gesture-required'],
	});
	const context = await browser.newContext();
	await context.route('**/*', async route => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.origin !== origin || !['GET', 'HEAD'].includes(request.method())) {
			blocked.push({ url: request.url(), method: request.method() });
			return route.abort();
		}
		return route.continue();
	});
	const page = await context.newPage();
	page.on('request', request => requests.push({ url: request.url(), method: request.method() }));
	page.on('websocket', socket => sockets.push(socket.url()));
	page.on('pageerror', error => pageErrors.push(String(error)));
	await page.addInitScript(() => {
		const nativeDecode = AudioContext.prototype.decodeAudioData;
		let calls = 0;
		window.__snowpackDecodeCalls = 0;
		AudioContext.prototype.decodeAudioData = function (...args) {
			const decoded = nativeDecode.apply(this, args);
			window.__snowpackDecodeCalls = ++calls;
			return calls === 1
				? decoded.then(buffer => new Promise(resolve => setTimeout(() => resolve(buffer), 250)))
				: decoded;
		};
	});
	await page.goto(`${origin}/tools/music/snowpack-audition.html`, { waitUntil: 'networkidle' });
	assert.match(await page.title(), /Private Snowpack Audition/);
	await page.locator('#file').setInputFiles({
		name: 'superseded-local-only.wav',
		mimeType: 'audio/wav',
		buffer: makeWav({ seconds: 0.75 }),
	});
	await page.waitForFunction(() => window.__snowpackDecodeCalls === 1, null, { timeout: 8000 });
	await page.locator('#file').setInputFiles({
		name: 'synthetic-local-only.wav',
		mimeType: 'audio/wav',
		buffer: makeWav(),
	});
	await page.waitForFunction(() => {
		const state = window.__snowpackAudition?.state;
		return state?.loaded === true && state.duration > 1.2 && state.duration < 1.3;
	}, null, { timeout: 8000 });
	await page.waitForTimeout(300);
	const loaded = await page.evaluate(() => window.__snowpackAudition.state);
	assert.equal(loaded.loaded, true);
	assert.equal(loaded.effectReady, true, 'the real production Snowpack processor must be present');
	assert.ok(loaded.duration > 1.2 && loaded.duration < 1.3);

	// A rapid double-click must not create an untracked second source that
	// continues playing after the visible Stop control has stopped playback.
	await page.evaluate(() => {
		const play = document.querySelector('#play');
		play.click();
		play.click();
	});
	await page.waitForFunction(() => window.__snowpackAudition.state.playing === true, null, { timeout: 5000 });
	await page.locator('#play').click();
	await page.waitForFunction(() => window.__snowpackAudition.rms() < 0.001, null, { timeout: 5000 });
	await page.locator('#play').click();

	await page.waitForFunction(() => window.__snowpackAudition.state.playing === true, null, { timeout: 5000 });
	await page.waitForFunction(() => window.__snowpackAudition.rms() > 0.005, null, { timeout: 5000 });
	const rms = await page.evaluate(() => window.__snowpackAudition.rms());
	assert.ok(rms > 0.005, `expected audible Web Audio output, got RMS ${rms}`);

	await page.locator('#ab').click();
	assert.equal((await page.evaluate(() => window.__snowpackAudition.state)).processed, false);
	await page.locator('#ab').click();
	assert.equal((await page.evaluate(() => window.__snowpackAudition.state)).processed, true);
	await page.locator('#preset').selectOption('0.95');
	assert.equal((await page.evaluate(() => window.__snowpackAudition.state)).groundDepth, 0.95);

	await page.locator('#jump').click();
	let state = await page.evaluate(() => window.__snowpackAudition.state);
	assert.equal(state.airborne, true);
	assert.equal(state.activeDepth, 0);
	await page.locator('#soft').click();
	state = await page.evaluate(() => window.__snowpackAudition.state);
	assert.equal(state.airborne, false);
	assert.equal(state.activeDepth, 0.95);
	const softImpact = state.lastImpact;
	assert.ok(softImpact > 0.25 && softImpact < 0.4);

	await page.locator('#jump').click();
	await page.locator('#hard').click();
	state = await page.evaluate(() => window.__snowpackAudition.state);
	assert.equal(state.airborne, false);
	assert.equal(state.activeDepth, 0.95);
	assert.ok(state.lastImpact > softImpact);
	const hardImpact = state.lastImpact;

	// Stop and restart in one browser task so the old source's queued
	// `ended` event cannot accidentally stop the newly-created source.
	await page.evaluate(() => {
		const play = document.querySelector('#play');
		play.click();
		play.click();
	});
	await page.waitForFunction(() => window.__snowpackAudition.state.playing === true, null, { timeout: 5000 });
	await page.waitForTimeout(100);
	state = await page.evaluate(() => window.__snowpackAudition.state);
	assert.equal(state.playing, true, 'a stale ended event from the previous source must not stop a new playback');
	await page.locator('#play').click();
	state = await page.evaluate(() => window.__snowpackAudition.state);
	assert.equal(state.playing, false);
	const storage = await page.evaluate(async () => ({
		local: localStorage.length,
		session: sessionStorage.length,
		cookies: document.cookie,
		databases: typeof indexedDB.databases === 'function' ? (await indexedDB.databases()).length : null,
	}));
	assert.deepEqual(storage, { local: 0, session: 0, cookies: '', databases: 0 });
	assert.deepEqual(blocked, [], 'no remote or mutating HTTP request may escape the local audition');
	assert.ok(requests.length > 0 && requests.every(r => r.method === 'GET' || r.method === 'HEAD'));
	assert.ok(requests.every(r => new URL(r.url).origin === origin), 'all HTTP requests must remain on the local Vite origin');
	assert.ok(sockets.every(url => ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(new URL(url).hostname)), 'Vite HMR may use only loopback');
	assert.deepEqual(pageErrors, []);
	console.log('SNOWPACK_PRIVATE_LOCAL_AUDITION_PASS', JSON.stringify({
		loaded: loaded.duration,
		webAudioRms: rms,
		softImpact,
		hardImpact,
		requests: requests.length,
		loopbackSockets: sockets.length,
		storage,
		pageErrors: pageErrors.length,
	}));
	await context.close();
} finally {
	await browser?.close();
	await vite.close();
}
