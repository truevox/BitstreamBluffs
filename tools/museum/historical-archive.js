import {openMuseumEntry,MUSEUM_CURRENT_SIM_REVISION} from '../../src/systems/museum-of-bad-physics.js';
import {classifyPinnedHistoricalCapture,validatePinnedHistoricalManifest} from '../../src/systems/museum/historicalArchive.js';
import provenanceText from '../conformance/fixtures/cross-engine-sim6/provenance-v1.json?raw';
import rulesetText from '../ruleset/archive/03c7d7c987c2523ae61c1e4dc4c47699b21069d2355bdabdedcf3d0fb85bcb6b.json?raw';
import cruise from '../conformance/fixtures/cross-engine-sim6/cruise-baseline.tape.json?raw';
import fifth from '../conformance/fixtures/cross-engine-sim6/fifth-run-in-session.tape.json?raw';
import collision from '../conformance/fixtures/cross-engine-sim6/collision-heavy.tape.json?raw';
import boundaries from '../conformance/fixtures/cross-engine-sim6/chunk-biome-boundaries.tape.json?raw';
import bsod from '../conformance/fixtures/cross-engine-sim6/bsod-pursuit-catch.tape.json?raw';
import tricks from '../conformance/fixtures/cross-engine-sim6/airborne-tricks.tape.json?raw';
import parachute from '../conformance/fixtures/cross-engine-sim6/parachute-airbrake.tape.json?raw';
import kodiaks from '../conformance/fixtures/cross-engine-sim6/kodiaks-on.tape.json?raw';
import daily from '../conformance/fixtures/cross-engine-sim6/daily-practice-rule.tape.json?raw';

const sources=Object.freeze([
	{id:'cruise-baseline',file:'cruise-baseline.tape.json',title:'SIM6 — Cruise baseline',
		note:'Historical diagnostic: baseline grounded and airborne behavior.',text:cruise},
	{id:'fifth-run-in-session',file:'fifth-run-in-session.tape.json',title:'SIM6 — Fifth run in session',
		note:'Historical diagnostic: the fifth run in one browser session, rechecked in a fresh context.',text:fifth},
	{id:'collision-heavy',file:'collision-heavy.tape.json',title:'SIM6 — Collision-heavy',
		note:'Historical diagnostic: dense contact pairs, hazards and hard landings.',text:collision},
	{id:'chunk-biome-boundaries',file:'chunk-biome-boundaries.tape.json',title:'SIM6 — Chunk and biome boundaries',
		note:'Historical diagnostic: procedural chunk borders and the 500 m sector boundary.',text:boundaries},
	{id:'bsod-pursuit-catch',file:'bsod-pursuit-catch.tape.json',title:'SIM6 — BSOD pursuit catch',
		note:'Historical diagnostic: repeated manual reset under the pursuing BSOD until capture. Synthetic test input, not a player run.',text:bsod},
	{id:'airborne-tricks',file:'airborne-tricks.tape.json',title:'SIM6 — Airborne tricks',
		note:'Historical diagnostic: airborne trick inputs and the resulting recorded pose path.',text:tricks},
	{id:'parachute-airbrake',file:'parachute-airbrake.tape.json',title:'SIM6 — Parachute and airbrake',
		note:'Historical diagnostic: canopy and airbrake input behavior.',text:parachute},
	{id:'kodiaks-on',file:'kodiaks-on.tape.json',title:'SIM6 — Kodiak encounter',
		note:'Historical diagnostic: Kodiak pack activity. This does not prove a bear-to-sled collision or shove.',text:kodiaks},
	{id:'daily-practice-rule',file:'daily-practice-rule.tape.json',title:'SIM6 — Daily practice rule',
		note:'Historical diagnostic: a recorded Daily Practice Rule.',text:daily},
]);

async function sha256Hex(value){
	if(!globalThis.crypto?.subtle)throw new Error('Web Crypto unavailable; historical provenance cannot be verified');
	const bytes=new TextEncoder().encode(value);
	const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
	return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}

/**
 * The built-in archive is displayed only after verifying the pinned manifest,
 * exact archived ruleset and every original tape byte. No old physics executes.
 */
export async function loadHistoricalArchive(){
	const manifestSha256=await sha256Hex(provenanceText);
	const manifest=JSON.parse(provenanceText);
	const provenance=validatePinnedHistoricalManifest(manifest);
	const rulesetSha256=await sha256Hex(rulesetText);
	const ruleset=JSON.parse(rulesetText);
	if(rulesetSha256!==provenance.rulesetId.slice('sha256:'.length)||
		ruleset.format!=='bb-ruleset'||ruleset.simRevision!==provenance.simRevision)
		throw new Error('Archived SIM6 ruleset bytes do not match the provenance manifest');
	const entries=[];
	for(const source of sources){
		const tapeSha256=await sha256Hex(source.text);
		const classification=classifyPinnedHistoricalCapture({
			manifestSha256,tapeSha256,expectedTapeSha256:provenance.fileSha256[source.file],
			rulesetSha256,rulesetId:provenance.rulesetId,simRevision:provenance.simRevision,
			currentRevision:MUSEUM_CURRENT_SIM_REVISION,
		});
		const tape=JSON.parse(source.text);
		if(tape.simRevision!==provenance.simRevision)
			throw new Error(`Historical tape revision mismatch: ${source.id}`);
		const entry=openMuseumEntry(source.text,{name:source.title,currentRevision:MUSEUM_CURRENT_SIM_REVISION});
		if(entry.classification!=='historical-claim'||entry.simRevision!==provenance.simRevision)
			throw new Error(`Historical pose trace could not be classified: ${source.id}`);
		entries.push(Object.freeze({
			...entry,title:source.title,commentary:source.note,classification,
			provenance:Object.freeze({
				fixtureId:source.id,gameVersion:provenance.gameVersion,simRevision:provenance.simRevision,
				sourceGitSha:provenance.sourceGitSha,rulesetId:provenance.rulesetId,buildId:provenance.buildId,
				recordedAt:provenance.recordedAt,tapeSha256,recordingHarness:provenance.recordingHarness,
				recordingEngine:provenance.recordingEngine,recordingBrowserVersion:provenance.recordingBrowserVersion,
				recordingHz:provenance.recordingHz,freshReplayPassed:provenance.recordingChecks[source.id].freshReplayPassed,
				evidence:provenance.evidence,
			}),
		}));
	}
	return Object.freeze(entries);
}
