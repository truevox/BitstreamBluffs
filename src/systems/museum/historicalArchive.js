import {MUSEUM_CURRENT_SIM_REVISION} from '../museum-of-bad-physics.js';

export const HISTORICAL_ARCHIVE_MANIFEST_SHA256='9a989a85a9d9e6b2104c49c093872cead905a534695955f9339c98a5a790306b';
export const HISTORICAL_ARCHIVE_SIM_REVISION=6;
export const HISTORICAL_ARCHIVE_GAME_VERSION='2.19.21';
export const HISTORICAL_ARCHIVE_SOURCE_GIT_SHA='35ad8ac36d4f05a5866a81bf305aee2d600544cc';
export const HISTORICAL_ARCHIVE_RULESET_ID='sha256:03c7d7c987c2523ae61c1e4dc4c47699b21069d2355bdabdedcf3d0fb85bcb6b';
export const HISTORICAL_ARCHIVE_BUILD_ID='sha256:a3f069ee7d73e5229fdafd374b6ccc5e53d6342ff8255e66b152556c72a74d41';
export const HISTORICAL_ARCHIVE_SOURCE_TRIPWIRE_ID='sha256:5ef5b08c6b35c0309aeca235a68cc7a7dcc6d28a322e500f8a98b48fcf0d6ff4';
export const HISTORICAL_ARCHIVE_FIXTURE_IDS=Object.freeze([
	'cruise-baseline','fifth-run-in-session','collision-heavy','chunk-biome-boundaries',
	'bsod-pursuit-catch','airborne-tricks','parachute-airbrake','kodiaks-on','daily-practice-rule',
]);
const SHA256=/^[a-f0-9]{64}$/;

/** Fail closed unless the complete repository-pinned SIM6 recording manifest is intact. */
export function validatePinnedHistoricalManifest(manifest,{currentRevision=MUSEUM_CURRENT_SIM_REVISION}={}){
	if(!manifest||typeof manifest!=='object'||Array.isArray(manifest))throw new TypeError('Historical archive provenance is not an object');
	if(manifest.format!=='bsb-cross-engine-replay-fixture-provenance-v1'||manifest.fixtureSet!=='sim6')
		throw new TypeError('Historical archive provenance format/set mismatch');
	if(manifest.simRevision!==HISTORICAL_ARCHIVE_SIM_REVISION||
		!Number.isSafeInteger(currentRevision)||currentRevision<=manifest.simRevision)
		throw new TypeError('Historical archive is not older than the current simulator');
	if(manifest.gameVersion!==HISTORICAL_ARCHIVE_GAME_VERSION||
		manifest.sourceGitSha!==HISTORICAL_ARCHIVE_SOURCE_GIT_SHA||
		manifest.rulesetId!==HISTORICAL_ARCHIVE_RULESET_ID||
		manifest.buildId!==HISTORICAL_ARCHIVE_BUILD_ID||
		manifest.sourceTripwireId!==HISTORICAL_ARCHIVE_SOURCE_TRIPWIRE_ID)
		throw new TypeError('Historical archive source identity mismatch');
	if(manifest.evidence!=='revision-six diagnostic synthetic tapes; no leaderboard/player claim'||
		manifest.recordingHarness!=='tools/conformance/cross-engine.mjs'||
		manifest.recordingEngine!=='chromium-headless-shell'||manifest.recordingHz!==120)
		throw new TypeError('Historical archive capture type or harness mismatch');
	if(!Array.isArray(manifest.fixtureIds)||manifest.fixtureIds.length!==HISTORICAL_ARCHIVE_FIXTURE_IDS.length||
		manifest.fixtureIds.some((id,i)=>id!==HISTORICAL_ARCHIVE_FIXTURE_IDS[i]))
		throw new TypeError('Historical archive fixture roster mismatch');
	if(!manifest.fileSha256||!manifest.recordingChecks)throw new TypeError('Historical archive hashes/checks are missing');
	for(const id of HISTORICAL_ARCHIVE_FIXTURE_IDS){
		if(!SHA256.test(manifest.fileSha256[`${id}.tape.json`]||''))throw new TypeError(`Historical archive hash missing for ${id}`);
		const check=manifest.recordingChecks[id];
		if(!check||check.freshReplayPassed!==true||check.pageErrors!==0||
			!Number.isSafeInteger(check.recordedCheckpoints)||check.recordedCheckpoints<1)
			throw new TypeError(`Historical archive replay evidence incomplete for ${id}`);
	}
	return Object.freeze({
		fixtureIds:HISTORICAL_ARCHIVE_FIXTURE_IDS,
		gameVersion:manifest.gameVersion,
		simRevision:manifest.simRevision,
		sourceGitSha:manifest.sourceGitSha,
		rulesetId:manifest.rulesetId,
		buildId:manifest.buildId,
		sourceTripwireId:manifest.sourceTripwireId,
		recordedAt:manifest.recordedAt,
		recordingHarness:manifest.recordingHarness,
		recordingEngine:manifest.recordingEngine,
		recordingBrowserVersion:manifest.recordingBrowserVersion,
		recordingHz:manifest.recordingHz,
		evidence:manifest.evidence,
		fileSha256:manifest.fileSha256,
		recordingChecks:manifest.recordingChecks,
	});
}

/** Classify as historical only after the manifest, tape and archived ruleset bytes match. */
export function classifyPinnedHistoricalCapture({manifestSha256,tapeSha256,expectedTapeSha256,
	rulesetSha256,rulesetId,simRevision,currentRevision=MUSEUM_CURRENT_SIM_REVISION}){
	if(manifestSha256!==HISTORICAL_ARCHIVE_MANIFEST_SHA256)
		throw new TypeError('Historical archive manifest hash mismatch');
	if(!SHA256.test(tapeSha256||'')||tapeSha256!==expectedTapeSha256)
		throw new TypeError('Historical capture tape hash mismatch');
	if(!SHA256.test(rulesetSha256||'')||rulesetId!==`sha256:${rulesetSha256}`||rulesetId!==HISTORICAL_ARCHIVE_RULESET_ID)
		throw new TypeError('Historical capture ruleset hash mismatch');
	if(simRevision!==HISTORICAL_ARCHIVE_SIM_REVISION||
		!Number.isSafeInteger(currentRevision)||simRevision>=currentRevision)
		throw new TypeError('Historical capture revision mismatch');
	return 'historical-source-pinned';
}
