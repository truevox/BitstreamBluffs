#!/usr/bin/env node
import fs from 'node:fs';
import {verifySteamDiverseNaturalManifest} from './steam-diverse-natural-policy.mjs';

const root=process.cwd();
const manifestPath='docs/store/steam/diverse-natural-play-manifest.json';
const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
const sourceMode=process.argv.includes('--historical')?'pinned-commit':'working-tree';
const verdict=verifySteamDiverseNaturalManifest(manifest,root,{sourceMode});
if(!verdict.ok){
 console.error('FAIL_STEAM_DIVERSE_NATURAL_REVIEW_CANDIDATES',JSON.stringify(verdict));
 process.exitCode=1;
}else console.log('PASS_STEAM_DIVERSE_NATURAL_REVIEW_CANDIDATES',JSON.stringify({
 ...verdict,sourceGitHead:manifest.sourceGitHead,ownerApproval:false,
 steamUploadApproved:false,rightsCleared:false,sourceMode
}));
