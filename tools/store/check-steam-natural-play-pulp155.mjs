#!/usr/bin/env node
/** #155 source-lock proof kept separate from #447's owner-facing marketing candidates. */
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {verifySteamNaturalReview} from './check-steam-natural-play.mjs';
const root=resolve(import.meta.dirname,'../..');
const dir=resolve(root,'docs/store/steam/pulp155-recapture');
const manifest=JSON.parse(readFileSync(resolve(dir,'natural-play-manifest.json')));
if(manifest.sourceGitHead!==manifest.recapture?.sourceCommit)
 throw new Error('PULP155_CAPTURE_COMMIT_MISMATCH');
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
execFileSync('git',['merge-base','--is-ancestor',manifest.sourceGitHead,head],{cwd:root});
const result=verifySteamNaturalReview(manifest,dir,{sourceMode:'working-tree'});
console.log(result.ok?'PASS_PULP155_SOURCE_PINNED_STEAM_RECAPTURE':'FAIL_PULP155_SOURCE_PINNED_STEAM_RECAPTURE',JSON.stringify(result));
if(!result.ok)process.exitCode=1;
