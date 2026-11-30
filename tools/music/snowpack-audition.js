import { buildMusicChain } from '../../src/systems/music/MusicFXGraph.js';
import { snowpackImpactFromLanding } from '../../src/systems/music/SnowpackImpact.js';

const $ = id => document.getElementById(id);
const EFFECT_ID = 'snowpack-local-audition';
const MAX_FILE_BYTES = 64 * 1024 * 1024;
let context = null;
let buffer = null;
let fileLoadRequestId = 0;
let source = null;
let chain = null;
let dryGain = null;
let wetGain = null;
let master = null;
let analyser = null;
let playing = false;
let startingPlayback = false;
let playbackRequestId = 0;
let airborne = false;
let processed = true;
let groundDepth = 0.72;
let activeDepth = 0.72;
let lastImpact = 0;

const status = message => { $('status').textContent = message; };
const effect = () => chain?.find(EFFECT_ID) || null;

function syncControls() {
	$('play').disabled = !buffer || startingPlayback;
	$('play').textContent = startingPlayback ? '◌ Starting…' : playing ? '■ Stop' : '▶ Play';
	$('ab').disabled = !buffer;
	$('ab').textContent = processed ? 'A/B: processed' : 'A/B: original';
	$('ab').setAttribute('aria-pressed', String(!processed));
	$('jump').disabled = !playing || airborne;
	$('soft').disabled = !playing || !airborne;
	$('hard').disabled = !playing || !airborne;
}

async function ensureGraph() {
	if (!context || context.state === 'closed') {
		context = new AudioContext({ latencyHint: 'interactive' });
		master = context.createGain();
		master.gain.value = 0.78;
		analyser = context.createAnalyser();
		analyser.fftSize = 2048;
		master.connect(analyser);
		analyser.connect(context.destination);
		dryGain = context.createGain();
		wetGain = context.createGain();
		dryGain.connect(master);
		wetGain.connect(master);
		chain = buildMusicChain(context, [{ type: 'snowpack', id: EFFECT_ID, depth: groundDepth }], wetGain);
		if (!effect() || typeof effect().set !== 'function') throw new Error('Production Snowpack processor did not initialize.');
		setMix();
	}
	await context.resume();
}

function setMix() {
	if (!context || !dryGain || !wetGain) return;
	const at = context.currentTime;
	dryGain.gain.setTargetAtTime(processed ? 0 : 1, at, 0.025);
	wetGain.gain.setTargetAtTime(processed ? 1 : 0, at, 0.025);
}

function setDepth(value) {
	groundDepth = Math.max(0, Math.min(1, Number(value) || 0));
	activeDepth = airborne ? 0 : groundDepth;
	$('depth').value = String(groundDepth);
	$('preset').value = String(groundDepth);
	$('depth-value').textContent = `${Math.round(groundDepth * 100)}%`;
	if (context && effect()) effect().set('depth', activeDepth, context.currentTime);
}

function stopPlayback() {
	playbackRequestId++;
	startingPlayback = false;
	if (source) {
		try { source.stop(); } catch {}
		try { source.disconnect(); } catch {}
	}
	source = null;
	playing = false;
	airborne = false;
	activeDepth = groundDepth;
	lastImpact = 0;
	if (context && effect()) effect().set('depth', groundDepth, context.currentTime);
	syncControls();
}

async function loadLocalFile(file) {
	const requestId = ++fileLoadRequestId;
	stopPlayback();
	buffer = null;
	syncControls();
	if (!file) return;
	if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
		status('Refused: choose a non-empty audio file no larger than 64 MiB.');
		return;
	}
	if (file.type && !file.type.startsWith('audio/')) {
		status('Refused: the selected file is not identified as audio.');
		return;
	}
	try {
		await ensureGraph();
		const bytes = await file.arrayBuffer();
		const decoded = await context.decodeAudioData(bytes.slice(0));
		if (requestId !== fileLoadRequestId) return;
		buffer = decoded;
		status(`${file.name} • ${buffer.duration.toFixed(1)} seconds • ready. The source remains local to this tab.`);
		syncControls();
	} catch (error) {
		if (requestId !== fileLoadRequestId) return;
		buffer = null;
		status(`Could not decode this local recording: ${String(error?.message || error).slice(0, 180)}`);
		syncControls();
	}
}

async function togglePlayback() {
	if (startingPlayback) return;
	if (playing) {
		stopPlayback();
		status('Stopped. Press Play to restart from the beginning.');
		return;
	}
	if (!buffer) return;
	const requestId = ++playbackRequestId;
	const playbackBuffer = buffer;
	startingPlayback = true;
	syncControls();
	try {
		await ensureGraph();
		if (requestId !== playbackRequestId || buffer !== playbackBuffer) return;
		const playbackSource = context.createBufferSource();
		source = playbackSource;
		playbackSource.buffer = playbackBuffer;
		playbackSource.loop = true;
		playbackSource.connect(dryGain);
		playbackSource.connect(chain.input);
		playbackSource.onended = () => {
			if (source === playbackSource) stopPlayback();
		};
		playbackSource.start();
		playing = true;
		status('Looping the chosen original recording. A/B compares the same source without restarting it.');
	} catch (error) {
		if (requestId === playbackRequestId)
			status(`Could not start playback: ${String(error?.message || error).slice(0, 180)}`);
	} finally {
		if (requestId === playbackRequestId) {
			startingPlayback = false;
			syncControls();
		}
	}
}

function jump() {
	if (!playing || airborne) return;
	airborne = true;
	activeDepth = 0;
	lastImpact = 0;
	effect()?.set('depth', 0, context.currentTime);
	syncControls();
	status('Airborne: the snow blanket clears and the original instrument opens up.');
}

function land(hard) {
	if (!playing || !airborne) return;
	airborne = false;
	activeDepth = groundDepth;
	const landing = hard
		? { impactSpeedPxS: 820, quality: 'good', hard: true }
		: { impactSpeedPxS: 360, quality: 'good', hard: false };
	lastImpact = snowpackImpactFromLanding(landing);
	effect()?.set('depth', groundDepth, context.currentTime);
	effect()?.set('impact', lastImpact, context.currentTime);
	syncControls();
	status(hard
		? 'Hard landing: a stronger bounded burial pulse, then a gradual return to the selected powder depth.'
		: 'Soft landing: a lighter burial pulse, then a gradual return to the selected powder depth.');
}

$('file').addEventListener('change', () => loadLocalFile($('file').files?.[0] || null));
$('play').addEventListener('click', () => { void togglePlayback(); });
$('ab').addEventListener('click', () => {
	processed = !processed;
	setMix();
	syncControls();
	status(processed ? 'Processed Snowpack path. Same source and transport.' : 'Original dry reference. Same source and transport.');
});
$('jump').addEventListener('click', jump);
$('soft').addEventListener('click', () => land(false));
$('hard').addEventListener('click', () => land(true));
$('preset').addEventListener('change', event => setDepth(event.target.value));
$('depth').addEventListener('input', event => setDepth(event.target.value));

// Read-only browser QA surface. It exposes state and output energy, never file bytes.
window.__snowpackAudition = Object.freeze({
	get state() {
		return Object.freeze({
			loaded: !!buffer, effectReady: !!effect(), duration: buffer?.duration || 0, playing, airborne,
			processed, groundDepth, activeDepth, lastImpact, contextState: context?.state || 'closed',
		});
	},
	rms() {
		if (!analyser) return 0;
		const samples = new Uint8Array(analyser.fftSize);
		analyser.getByteTimeDomainData(samples);
		let sum = 0;
		for (const sample of samples) {
			const value = (sample - 128) / 128;
			sum += value * value;
		}
		return Math.sqrt(sum / samples.length);
	},
});

window.addEventListener('pagehide', () => {
	stopPlayback();
	chain?.dispose();
	chain = null;
	try { master?.disconnect(); } catch {}
	try { analyser?.disconnect(); } catch {}
	try { dryGain?.disconnect(); } catch {}
	try { wetGain?.disconnect(); } catch {}
	void context?.close();
});

syncControls();
