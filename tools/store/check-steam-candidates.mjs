#!/usr/bin/env node
/**
 * #447: provenance and image-dimension gate for authentic Steam screenshot
 * CANDIDATES. This does not create a store listing or approve an upload.
 *
 * Run: node tools/store/check-steam-candidates.mjs
 */
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../docs/store/steam');
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
const REQUIRED_MIN=5;
const MAX_PNG_BYTES=16*1024*1024;

export function inspectPng(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<45)return {ok:false,code:'not-png'};
 if(!bytes.subarray(0,8).equals(signature)||bytes.toString('ascii',12,16)!=='IHDR'||
   bytes.readUInt32BE(8)!==13||bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')
   return {ok:false,code:'not-png'};
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 if(width<1920||height<1080||width*9!==height*16)
   return {ok:false,code:'wrong-dimensions',width,height};
 return {ok:true,width,height,bytes:bytes.length};
}

/** @returns {{ok:boolean,errors:string[],screenshots:number}} */
export function verifySteamCandidates(manifest,folder=root){
 const errors=[];
 if(!manifest||manifest.schemaVersion!==1||!Array.isArray(manifest.screenshots))
   return {ok:false,errors:['bad-manifest-schema'],screenshots:0};
 if(manifest.status!=='illustrative-unapproved-candidates')errors.push('unreviewed-status-must-remain-explicit');
 if(!/^[a-f0-9]{40}$/.test(manifest.sourceGitHead||''))errors.push('missing-source-revision');
 if(manifest.screenshots.length<REQUIRED_MIN)errors.push('fewer-than-five-candidates');
 const seen=new Set();
 const base=resolve(folder,'screenshots/candidates');
 for(const item of manifest.screenshots){
  const name=item?.file;
  if(typeof name!=='string'||!/^\d\d-[a-z0-9-]+\.png$/.test(name)||seen.has(name)){
   errors.push('unsafe-or-duplicate-filename:'+String(name));continue;
  }
  seen.add(name);
  if(item.uploadApproved!==false)errors.push('candidate-cannot-claim-upload-approval:'+name);
  if(typeof item.pinned!=='boolean'||!['bridge','biomes'].includes(item.captureMode))
   errors.push('missing-capture-provenance:'+name);
  if(item.captureMode==='biomes' && (typeof item.source?.biome!=='string'||
    !name.includes(item.source.biome)))errors.push('biome-metadata-mismatch:'+name);
  if(item.captureMode==='bridge' && typeof item.source?.name!=='string')
   errors.push('bridge-metadata-missing:'+name);
  const full=resolve(base,name);
  if(!full.startsWith(base+sep)){errors.push('path-escape:'+name);continue;}
  let bytes;
  try{bytes=readFileSync(full);}catch{errors.push('missing-image:'+name);continue;}
  if(bytes.length>MAX_PNG_BYTES){errors.push('image-too-large:'+name);continue;}
  const png=inspectPng(bytes);
  if(!png.ok)errors.push(png.code+':'+name);
  if(createHash('sha256').update(bytes).digest('hex')!==item.sha256)
   errors.push('sha256-mismatch:'+name);
 }
 const copy=readFileSync(resolve(folder,'STORE-COPY-EN.md'),'utf8');
 const match=/^## Short description\s*\n([\s\S]*?)(?=\n## |$)/m.exec(copy);
 const short=match?.[1].trim()||'';
 if(!short||short.length>300)errors.push('short-description-over-300-or-missing:'+short.length);
 return {ok:errors.length===0,errors,screenshots:seen.size,shortDescriptionChars:short.length};
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const manifest=JSON.parse(readFileSync(resolve(root,'candidate-manifest.json'),'utf8'));
 const report=verifySteamCandidates(manifest);
 console.log(JSON.stringify(report,null,2));
 console.log('NOTICE: validated screenshot CANDIDATES only; no Steam upload, rights approval or desktop build claim.');
 if(!report.ok)process.exitCode=1;
}
