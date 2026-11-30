import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {openMuseumEntry,MUSEUM_CURRENT_SIM_REVISION} from '../../src/systems/museum-of-bad-physics.js';
import {
	HISTORICAL_ARCHIVE_MANIFEST_SHA256,HISTORICAL_ARCHIVE_SIM_REVISION,
	HISTORICAL_ARCHIVE_FIXTURE_IDS,HISTORICAL_ARCHIVE_RULESET_ID,
	validatePinnedHistoricalManifest,classifyPinnedHistoricalCapture,
} from '../../src/systems/museum/historicalArchive.js';

const manifestText=readFileSync('tools/conformance/fixtures/cross-engine-sim6/provenance-v1.json','utf8');
const manifest=JSON.parse(manifestText);
const sha=value=>createHash('sha256').update(value).digest('hex');

// jsdom omits TextEncoder in some Node builds; the module itself needs it.
if(typeof globalThis.TextEncoder==='undefined')globalThis.TextEncoder=(await import('node:util')).TextEncoder;

test('pins the exact old SIM6 source, build, ruleset and all nine diagnostic fixture hashes',()=>{
	expect(sha(manifestText)).toBe(HISTORICAL_ARCHIVE_MANIFEST_SHA256);
	const accepted=validatePinnedHistoricalManifest(manifest);
	expect(accepted.fixtureIds).toEqual(HISTORICAL_ARCHIVE_FIXTURE_IDS);
	expect(accepted.simRevision).toBe(6);
	expect(accepted.gameVersion).toBe('2.19.21');
	expect(accepted.rulesetId).toBe(HISTORICAL_ARCHIVE_RULESET_ID);
	expect(accepted.recordingChecks['bsod-pursuit-catch'].freshReplayPassed).toBe(true);
	expect(accepted.recordingChecks['bsod-pursuit-catch'].pageErrors).toBe(0);
});

test('rejects a tampered, incomplete, non-diagnostic or non-historical manifest',()=>{
	for(const mutate of [
		m=>{m.simRevision=9;},m=>{m.gameVersion='2.25.38';},m=>{m.sourceGitSha='f'.repeat(40);},
		m=>{m.rulesetId='sha256:'+'f'.repeat(64);},m=>{m.buildId='sha256:'+'f'.repeat(64);},
		m=>{m.evidence='human player runs';},m=>{m.fixtureIds.pop();},
		m=>{delete m.fileSha256['bsod-pursuit-catch.tape.json'];},
		m=>{m.recordingChecks['bsod-pursuit-catch'].freshReplayPassed=false;},
		m=>{m.recordingChecks['bsod-pursuit-catch'].pageErrors=1;},
	]){
		const changed=JSON.parse(JSON.stringify(manifest));mutate(changed);
		expect(()=>validatePinnedHistoricalManifest(changed)).toThrow();
	}
	expect(()=>validatePinnedHistoricalManifest(manifest,{currentRevision:HISTORICAL_ARCHIVE_SIM_REVISION})).toThrow();
});

test('only exact manifest, tape and archived ruleset bytes can earn historical source-pinned status',()=>{
	const filename='bsod-pursuit-catch.tape.json';
	const tapeText=readFileSync(`tools/conformance/fixtures/cross-engine-sim6/${filename}`,'utf8');
	const rulesetText=readFileSync(`tools/ruleset/archive/${HISTORICAL_ARCHIVE_RULESET_ID.slice(7)}.json`,'utf8');
	const args={manifestSha256:sha(manifestText),tapeSha256:sha(tapeText),
		expectedTapeSha256:manifest.fileSha256[filename],rulesetSha256:sha(rulesetText),
		rulesetId:manifest.rulesetId,simRevision:manifest.simRevision,currentRevision:MUSEUM_CURRENT_SIM_REVISION};
	expect(classifyPinnedHistoricalCapture(args)).toBe('historical-source-pinned');
	for(const changed of [
		{...args,manifestSha256:'0'.repeat(64)},
		{...args,tapeSha256:'0'.repeat(64)},
		{...args,expectedTapeSha256:'1'.repeat(64)},
		{...args,rulesetSha256:'2'.repeat(64)},
		{...args,rulesetId:'sha256:'+'3'.repeat(64)},
		{...args,simRevision:MUSEUM_CURRENT_SIM_REVISION},
	])expect(()=>classifyPinnedHistoricalCapture(changed)).toThrow();
});

test('historical static pose viewer preserves the old tape and never exposes or recalculates its score',()=>{
	const text=readFileSync('tools/conformance/fixtures/cross-engine-sim6/bsod-pursuit-catch.tape.json','utf8');
	const tape=JSON.parse(text);
	const entry=openMuseumEntry(text,{name:'SIM6 — BSOD pursuit catch'});
	expect(tape.score).toBe(20); // Original tape bytes retain the old recorded field.
	expect(entry.classification).toBe('historical-claim');
	expect(entry.simRevision).toBe(HISTORICAL_ARCHIVE_SIM_REVISION);
	expect(entry).not.toHaveProperty('score');
	expect(entry).not.toHaveProperty('rank');
	expect(entry.svg).toContain('<svg');
	expect(entry.commentary).not.toMatch(/\d+|score|rank|leaderboard/);
});
