#!/usr/bin/env node
/** Verify the source-pinned SIM6 museum fixtures without rewriting any evidence. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openMuseumEntry,MUSEUM_CURRENT_SIM_REVISION} from '../../src/systems/museum-of-bad-physics.js';
import {
	HISTORICAL_ARCHIVE_MANIFEST_SHA256,HISTORICAL_ARCHIVE_FIXTURE_IDS,
	HISTORICAL_ARCHIVE_RULESET_ID,HISTORICAL_ARCHIVE_SOURCE_GIT_SHA,
	classifyPinnedHistoricalCapture,validatePinnedHistoricalManifest,
} from '../../src/systems/museum/historicalArchive.js';

const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const hash=value=>createHash('sha256').update(value).digest('hex');
const manifestPath=resolve(root,'tools/conformance/fixtures/cross-engine-sim6/provenance-v1.json');
const rulesetPath=resolve(root,`tools/ruleset/archive/${HISTORICAL_ARCHIVE_RULESET_ID.slice(7)}.json`);
const manifestText=await readFile(manifestPath,'utf8');
const manifestSha256=hash(manifestText);
if(manifestSha256!==HISTORICAL_ARCHIVE_MANIFEST_SHA256)throw new Error('SIM6 provenance manifest bytes changed');
const manifest=JSON.parse(manifestText);
const provenance=validatePinnedHistoricalManifest(manifest);
const rulesetText=await readFile(rulesetPath,'utf8');
const rulesetSha256=hash(rulesetText);
const ruleset=JSON.parse(rulesetText);
if(rulesetSha256!==HISTORICAL_ARCHIVE_RULESET_ID.slice(7)||
	ruleset.format!=='bb-ruleset'||ruleset.simRevision!==provenance.simRevision)
	throw new Error('Archived SIM6 ruleset bytes do not match the provenance manifest');
execFileSync('git',['cat-file','-e',`${HISTORICAL_ARCHIVE_SOURCE_GIT_SHA}^{commit}`],{cwd:root,stdio:'ignore'});
const sourceRulesetText=execFileSync('git',['show',`${HISTORICAL_ARCHIVE_SOURCE_GIT_SHA}:tools/ruleset/archive/${HISTORICAL_ARCHIVE_RULESET_ID.slice(7)}.json`],{cwd:root,encoding:'utf8'});
if(hash(sourceRulesetText)!==rulesetSha256)
	throw new Error('Archived SIM6 ruleset does not match the exact bytes present in its pinned source commit');
let totalBytes=0;
for(const id of HISTORICAL_ARCHIVE_FIXTURE_IDS){
	const filename=`${id}.tape.json`;
	const path=resolve(root,'tools/conformance/fixtures/cross-engine-sim6',filename);
	const text=await readFile(path,'utf8');
	const tapeSha256=hash(text);totalBytes+=Buffer.byteLength(text);
	const tape=JSON.parse(text);
	if(tape.simRevision!==provenance.simRevision)throw new Error(`${id}: tape revision mismatch`);
	classifyPinnedHistoricalCapture({manifestSha256,tapeSha256,
		expectedTapeSha256:provenance.fileSha256[filename],rulesetSha256,
		rulesetId:provenance.rulesetId,simRevision:tape.simRevision,
		currentRevision:MUSEUM_CURRENT_SIM_REVISION});
	const entry=openMuseumEntry(text,{name:id});
	if(entry.classification!=='historical-claim'||Object.hasOwn(entry,'score')||Object.hasOwn(entry,'rank'))
		throw new Error(`${id}: static viewer promoted score or failed historical classification`);
	console.log(`PASS_SIM6_HISTORICAL ${id} ${tapeSha256}`);
}
console.log(`PASS_SIM6_ARCHIVE ${HISTORICAL_ARCHIVE_FIXTURE_IDS.length} tapes, ${totalBytes} bytes, SIM6 → current SIM${MUSEUM_CURRENT_SIM_REVISION}; original scores remain unrendered`);
