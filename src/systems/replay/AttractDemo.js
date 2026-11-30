/**
 * Source-locked, unranked Title attract demonstration.
 * The committed tape is a synthetic QA recording, never a player run or training example.
 */
import { buildTakeoverDescriptor, takeoverEligible, validateTakeoverDescriptor } from './Takeover.js';
import { CURRENT_RULESET_ID } from './currentRulesetId.js';

export const ATTRACT_DEMO_SOURCE = 'attract-demo';
export const ATTRACT_DEMO_HANDOFF_TICK = 240;

/** Fail closed if the bundled tape no longer matches this build or cannot safely hand off. */
export function buildAttractDemoDescriptor(tape, { rulesetId = CURRENT_RULESET_ID, tick = ATTRACT_DEMO_HANDOFF_TICK } = {}) {
	try {
		if (!Number.isInteger(tick) || tick < 120 || tick > ATTRACT_DEMO_HANDOFF_TICK) {
			return { ok: false, error: 'attract handoff tick is outside the verified demo window' };
		}
		const eligible = takeoverEligible(tape, tick, { rulesetId });
		if (!eligible?.ok) return { ok: false, eligible };
		const descriptor = buildTakeoverDescriptor({
			tape,
			tick,
			source: ATTRACT_DEMO_SOURCE,
		});
		const validation = validateTakeoverDescriptor(descriptor, { rulesetId });
		if (!validation?.ok) return { ok: false, validation };
		return { ok: true, descriptor };
	} catch (error) {
		return { ok: false, error: String(error?.message || error) };
	}
}

/** Never let attract cover a resumable/unknown save, modal, or pending one-shot run/share intent. */
export function canLaunchAttractDemo({
	suspendStatus,
	suspendReady = false,
	suspendClaimCheckable = false,
	modalOpen = false,
	starting = false,
	pendingOneShot = false,
} = {}) {
	return suspendStatus === 'empty' &&
		!suspendReady &&
		!suspendClaimCheckable &&
		!modalOpen &&
		!starting &&
		!pendingOneShot;
}
