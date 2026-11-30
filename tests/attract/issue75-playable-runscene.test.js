import { jest, describe, expect, test } from '@jest/globals';
import demoTape from '../../src/data/attractDemoTape.json';
const H = await import('../src/takeoverHarness.js');
const { buildAttractDemoDescriptor } = await import('../../src/systems/replay/AttractDemo.js');
const { PlayableAttractRunScene } = await import('../../src/scenes/PlayableAttractRunScene.js');

const TICK_MS = 1000 / 120;
function createAttractDemoScene() {
	const built = buildAttractDemoDescriptor(demoTape, { rulesetId: demoTape.rulesetId });
	if (!built.ok) throw new Error('source-locked attract tape must be takeover-eligible in its current ruleset');
	class T extends PlayableAttractRunScene {
		create() {
			this.__events = [];
			const emit = this.game.events.emit.bind(this.game.events);
			this.game.events.emit = (event, ...args) => { this.__events.push([event, ...args]); return emit(event, ...args); };
			this.__starts = [];
			this.scene.start = (...args) => this.__starts.push(args);
			this.registry.set(H.RULESET_KEY, H.RULESET);
			this.registry.set(H.REG.TAKEOVER, built.descriptor);
			super.create();
		}
	}
	const scene = H.createRun(T, H.REG, { seed: 'TITLE-MUST-NOT-OVERRIDE-TAPE-SEED' });
	// This Jest harness has a simplified Matter world, which cannot reproduce the full compiled-game
	// tape byte-for-byte. Isolate frame pacing and transition logic here; the actual compiled
	// Chromium acceptance verifies every real Matter checkpoint/trace without any stub.
	scene.seekTo = (target, { maxTicks } = {}) => {
		const steps = Math.min(maxTicks, target - scene.simClock.tick);
		scene.simClock.tick += steps;
		return { done: scene.simClock.tick >= target, tick: scene.simClock.tick, steps };
	};
	return scene;
}

describe('P1 #75 playable attract handoff', () => {
	test('RunScene paces the 240-tick prefix at 120Hz and auto-hands-off once', () => {
		const scene = createAttractDemoScene();
		let startGestureHeld = true;
		scene.inputRouter = { poll: () => H.livePad({ hop: startGestureHeld, pressed: { hop: startGestureHeld, confirm: startGestureHeld } }), setEnabled() {} };
		const clear = jest.fn(() => { startGestureHeld = false; });
		scene.inputRouter.clearForHandoff = clear;
		let frames = 0;
		while (scene.takeover?.phase === 'seeking' && frames < 140) {
			scene.update(0, 1000 / 60);
			frames++;
		}
		expect(frames).toBe(120);
		expect(scene.takeover.phase).toBe('live');
		expect(scene.takeover.liveFromTick).toBe(240);
		expect(scene.takeover.seekTicks).toBe(240);
		expect(scene.unrankedPractice).toBe(true);
		expect(scene.ghostRecorder).toBeTruthy();
		expect(clear).toHaveBeenCalledTimes(1);
		const freshInput = scene.inputRouter.poll();
		expect(freshInput.hop).toBe(false);
		expect(freshInput.pressed.hop).toBe(false);
		expect(scene.__starts).toEqual([]);
		const states = scene.__events.filter(row => row[0] === H.EVT.TAKEOVER_STATE).map(row => row[1]);
		expect(states[0]).toMatchObject({ phase: 'seeking', source: 'attract-demo' });
		// The inherited core RunScene LIVE event intentionally preserves its historical payload.
		// Provenance belongs to the unranked descriptor and the attract-only SEEKING event.
		expect(states.at(-1)).toMatchObject({ phase: 'live' });
		expect(scene.takeover.descriptor.source).toBe('attract-demo');
	});

	test('display cadence changes the work per frame, not the 120Hz simulation rate', () => {
		for (const [frameMs, frames] of [[1000 / 30, 60], [1000 / 60, 120], [1000 / 120, 240]]) {
			const scene = createAttractDemoScene();
			let count = 0;
			while (scene.takeover?.phase === 'seeking' && count < frames + 2) {
				scene.update(0, frameMs);
				count++;
			}
			expect(count).toBe(frames);
			expect(scene.takeover.phase).toBe('live');
			expect(scene.takeover.liveFromTick).toBe(240);
		}
	});
});
