import { describe, expect, test } from '@jest/globals';
import demoTape from '../../src/data/attractDemoTape.json';
import {
	ATTRACT_DEMO_HANDOFF_TICK,
	ATTRACT_DEMO_SOURCE,
	buildAttractDemoDescriptor,
	canLaunchAttractDemo,
} from '../../src/systems/replay/AttractDemo.js';
import { validateTakeoverDescriptor, retryDescriptor } from '../../src/systems/replay/Takeover.js';
import { createPlaytestRecorder } from '../../src/systems/PlaytestTelemetry.js';
import { EVT } from '../../src/events.js';

describe('P1 #75 source-locked playable attract demo', () => {
	test('builds a descriptor against the running build ruleset by default', () => {
		const result = buildAttractDemoDescriptor(demoTape);
		expect(result.ok).toBe(true);
		expect(result.descriptor.source).toBe(ATTRACT_DEMO_SOURCE);
		expect(result.descriptor.tick).toBe(ATTRACT_DEMO_HANDOFF_TICK);
	});

	test('builds one exact, current-ruleset, checkpoint-covered takeover descriptor', () => {
		const before = JSON.stringify(demoTape);
		const result = buildAttractDemoDescriptor(demoTape, { rulesetId: demoTape.rulesetId });
		expect(result.ok).toBe(true);
		expect(result.descriptor.source).toBe(ATTRACT_DEMO_SOURCE);
		expect(result.descriptor.tick).toBe(ATTRACT_DEMO_HANDOFF_TICK);
		expect(validateTakeoverDescriptor(result.descriptor, { rulesetId: demoTape.rulesetId }).ok).toBe(true);
		expect(JSON.stringify(demoTape)).toBe(before);
	});

	test('retry preserves attract-demo provenance and remains unranked instead of becoming a player run', () => {
		const first = buildAttractDemoDescriptor(demoTape, { rulesetId: demoTape.rulesetId });
		expect(first.ok).toBe(true);
		const retried = retryDescriptor(first.descriptor, { rulesetId: demoTape.rulesetId });
		expect(retried.ok).toBe(true);
		expect(retried.descriptor.source).toBe(ATTRACT_DEMO_SOURCE);
		expect(retried.descriptor.tick).toBe(ATTRACT_DEMO_HANDOFF_TICK);
		expect(validateTakeoverDescriptor(retried.descriptor, { rulesetId: demoTape.rulesetId }).ok).toBe(true);
	});

	test.each([
		['stale ruleset', tape => ({ ...tape, rulesetId: 'sha256:stale' })],
		['stale simulation revision', tape => ({ ...tape, simRevision: tape.simRevision - 1 })],
		['missing handoff checkpoint', tape => ({ ...tape, checkpoints: tape.checkpoints.filter(row => row[0] !== ATTRACT_DEMO_HANDOFF_TICK) })],
		['short tape', tape => ({ ...tape, endTick: ATTRACT_DEMO_HANDOFF_TICK })],
		['corrupt trace', tape => ({ ...tape, trace: 'not-base64' })],
	])('fails closed for %s', (_label, mutate) => {
		expect(buildAttractDemoDescriptor(mutate(demoTape), { rulesetId: demoTape.rulesetId }).ok).toBe(false);
	});

	test('attract playback is blocked until the save store positively reports empty', () => {
		expect(canLaunchAttractDemo({ suspendStatus: 'empty' })).toBe(true);
		for (const suspendStatus of ['ready', 'claimed', 'incompatible', 'corrupt', 'unavailable', 'loading', undefined]) {
			expect(canLaunchAttractDemo({ suspendStatus })).toBe(false);
		}
		expect(canLaunchAttractDemo({ suspendStatus: 'empty', suspendReady: true })).toBe(false);
		expect(canLaunchAttractDemo({ suspendStatus: 'empty', suspendClaimCheckable: true })).toBe(false);
		expect(canLaunchAttractDemo({ suspendStatus: 'empty', modalOpen: true })).toBe(false);
		expect(canLaunchAttractDemo({ suspendStatus: 'empty', starting: true })).toBe(false);
		expect(canLaunchAttractDemo({ suspendStatus: 'empty', pendingOneShot: true })).toBe(false);
	});

	test('attract demo and its takeover suffix never enter playtest telemetry', () => {
		const recorder = createPlaytestRecorder({ version: 'issue-75-test', now: () => 0 });
		recorder.start();
		recorder.event(EVT.RUN_START, { attractDemo: true, practice: true, takeover: true });
		recorder.event(EVT.INPUT_ACTION, { action: 'hop', pressed: true, source: 'keyboard' });
		recorder.event(EVT.TRICK, { trick: 'flip', score: 10 });
		recorder.tick(120);
		recorder.event(EVT.RUN_ABORT, { reason: 'attract-demo-exit', practice: true, takeover: true });

		expect(recorder.snapshot().events.map(event => event.type)).toEqual(['recording_start']);

		// The ignored state ends with the demo; ordinary player runs remain measurable.
		recorder.event(EVT.RUN_START, { practice: true });
		recorder.event(EVT.INPUT_ACTION, { action: 'hop', pressed: true, source: 'keyboard' });
		expect(recorder.snapshot().events.map(event => event.type)).toEqual([
			'recording_start',
			'runStart',
			'inputAction',
		]);
	});
});
