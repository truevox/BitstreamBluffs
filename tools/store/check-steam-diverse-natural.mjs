#!/usr/bin/env node
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {verifySteamDiverseNaturalManifest} from './steam-diverse-natural-policy.mjs';

const root=process.cwd();
const manifestPath='docs/store/steam/diverse-natural-play-manifest.json';
const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
const verdict=verifySteamDiverseNaturalManifest(manifest,root);
if(verdict.ok){
 try{
  execFileSync('git',['merge-base','--is-ancestor',manifest.sourceGitHead,'HEAD'],{cwd:root,stdio:'ignore'});
 }catch{verdict.ok=false;verdict.errors.push('capture-source-commit-not-ancestor');}
}
if(!verdict.ok){
 console.error('FAIL_STEAM_DIVERSE_NATURAL_REVIEW_CANDIDATES',JSON.stringify(verdict));
 process.exitCode=1;
}else console.log('PASS_STEAM_DIVERSE_NATURAL_REVIEW_CANDIDATES',JSON.stringify({
 ...verdict,sourceGitHead:manifest.sourceGitHead,ownerApproval:false,
 steamUploadApproved:false,rightsCleared:false
}));
